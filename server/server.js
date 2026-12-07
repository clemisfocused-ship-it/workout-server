/**
 * WORKOUT — service Web Push + rappels programmés.
 *
 * Fonctionne avec un stockage JSON local (tests) ou Upstash Redis (gratuit,
 * recommandé en production pour survivre aux redéploiements).
 *
 * Variables d'environnement : voir .env.example
 */

import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import { IMPORT_MAX_BYTES, importAllowed, importConfigured, importProgram } from './import-ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv();

const PORT = Number(process.env.PORT) || 3001;
const VAPID_PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || '').trim();
const VAPID_PRIVATE_KEY = (process.env.VAPID_PRIVATE_KEY || '').trim();
const VAPID_SUBJECT = (process.env.VAPID_SUBJECT || 'mailto:workout@example.com').trim();
const API_KEY = (process.env.WORKOUT_API_KEY || '').trim();
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '*')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const USE_REDIS = Boolean(UPSTASH_URL && UPSTASH_TOKEN);
const DATA_FILE = path.join(__dirname, 'data', 'subscriptions.json');
const REDIS_KEY = 'workout:subscriptions';
const VERSION = '1.3.0';
const IMPORT_BODY_LIMIT = Math.ceil(IMPORT_MAX_BYTES * 1.4);
// Amis : adresse et clé publique Supabase (non secrètes).
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://zjjfvifvxlybouwtpxqq.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_KEY || 'sb_publishable_ulZ2u7F4sXcltN91pItmlw_Svs53cFf').trim();
const MAX_BODY = 256 * 1024;
const REMINDER_GRACE_MINUTES = 10;

if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.error(
    'WORKOUT push : VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY sont requis. Lance `npm run vapid`.',
  );
  process.exit(1);
}
try {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} catch (error) {
  console.error('WORKOUT push : clés VAPID invalides.', error);
  process.exit(1);
}

/* --------------------------------------------------------------------------
 * Persistance
 * ------------------------------------------------------------------------ */

let state = { subscriptions: {}, friendNotified: {} };
let writeChain = Promise.resolve();
let isChecking = false;

function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const equals = line.indexOf('=');
    if (equals < 0) continue;
    const key = line.slice(0, equals).trim();
    let value = line.slice(equals + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

async function redisCommand(method, pathname, body) {
  const response = await fetch(`${UPSTASH_URL}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      ...(body ? { 'Content-Type': 'text/plain' } : {}),
    },
    body,
  });
  if (!response.ok) {
    throw new Error(`Upstash a répondu ${response.status}`);
  }
  return response.json();
}

async function readState() {
  if (USE_REDIS) {
    const payload = await redisCommand('GET', `/get/${encodeURIComponent(REDIS_KEY)}`);
    if (!payload?.result) return { subscriptions: {} };
    const raw = typeof payload.result === 'string' ? payload.result : JSON.stringify(payload.result);
    return normalizeState(JSON.parse(raw));
  }
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    return normalizeState(JSON.parse(raw));
  } catch (error) {
    if (error.code === 'ENOENT') return { subscriptions: {} };
    throw error;
  }
}

function normalizeState(candidate) {
  if (!candidate || typeof candidate !== 'object') return { subscriptions: {} };
  return {
    subscriptions:
      candidate.subscriptions && typeof candidate.subscriptions === 'object'
        ? candidate.subscriptions
        : {},
    friendNotified:
      candidate.friendNotified && typeof candidate.friendNotified === 'object'
        ? candidate.friendNotified
        : {},
  };
}

async function writeState() {
  const serialized = JSON.stringify(state);
  if (USE_REDIS) {
    await redisCommand('POST', `/set/${encodeURIComponent(REDIS_KEY)}`, serialized);
    return;
  }
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const temporary = `${DATA_FILE}.tmp`;
  await fs.writeFile(temporary, serialized, 'utf8');
  await fs.rename(temporary, DATA_FILE);
}

function persist() {
  const job = writeChain.then(writeState);
  writeChain = job.catch(() => {});
  return job;
}

/* --------------------------------------------------------------------------
 * Utilitaires HTTP
 * ------------------------------------------------------------------------ */

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function corsAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return null;
  if (ALLOWED_ORIGINS.includes('*')) return '*';
  return ALLOWED_ORIGINS.includes(origin) ? origin : undefined;
}

function applyHeaders(req, res) {
  const allowed = corsAllowed(req);
  if (allowed === undefined) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, message: 'Origine non autorisée.' }));
    return false;
  }
  res.setHeader('Access-Control-Allow-Origin', allowed || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, x-api-key',
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  return true;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readJson(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Corps de requête trop volumineux.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('JSON invalide.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function checkApiKey(req) {
  if (!API_KEY) return true;
  return req.headers['x-api-key'] === API_KEY;
}

const rateBuckets = new Map();
function rateLimit(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const current = rateBuckets.get(ip);
  if (!current || current.resetAt < now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  current.count += 1;
  if (current.count > 60) return false;
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of rateBuckets) {
    if (bucket.resetAt < now) rateBuckets.delete(ip);
  }
}, 120_000).unref();

function isValidEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateSubscription(subscription) {
  if (!isObject(subscription)) return 'Abonnement manquant.';
  if (!isValidEndpoint(subscription.endpoint)) return 'Endpoint push invalide.';
  if (!isObject(subscription.keys)) return 'Clés push manquantes.';
  if (
    typeof subscription.keys.p256dh !== 'string' ||
    subscription.keys.p256dh.length < 20 ||
    subscription.keys.p256dh.length > 300
  ) {
    return 'Clé p256dh invalide.';
  }
  if (
    typeof subscription.keys.auth !== 'string' ||
    subscription.keys.auth.length < 8 ||
    subscription.keys.auth.length > 100
  ) {
    return 'Clé auth invalide.';
  }
  return null;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_REMINDERS = 8;

function validateSchedule(schedule) {
  if (!isObject(schedule)) return 'Planning manquant.';
  const days = Array.isArray(schedule.days)
    ? [...new Set(schedule.days.map(Number).filter((day) => day >= 0 && day <= 6))]
    : [];
  if (!days.length) return 'Au moins un jour doit être sélectionné.';
  if (typeof schedule.time !== 'string' || !TIME_RE.test(schedule.time)) {
    return 'Heure invalide (format HH:MM).';
  }
  if (schedule.times !== undefined && !isObject(schedule.times)) return 'Heures de séance invalides.';
  for (const value of Object.values(schedule.times || {})) {
    if (typeof value !== 'string' || !TIME_RE.test(value)) return 'Heure de séance invalide.';
  }
  if (schedule.reminders !== undefined) {
    if (!Array.isArray(schedule.reminders) || schedule.reminders.length > MAX_REMINDERS) {
      return `Rappels invalides (${MAX_REMINDERS} maximum).`;
    }
  }
  if (typeof schedule.timezone !== 'string' || schedule.timezone.length > 80) {
    return 'Fuseau horaire invalide.';
  }
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: schedule.timezone }).format(new Date());
  } catch {
    return 'Fuseau horaire inconnu.';
  }
  return null;
}

function cleanReminder(reminder) {
  if (!isObject(reminder)) return null;
  if (reminder.kind === 'day' && TIME_RE.test(reminder.time || '')) return { kind: 'day', time: reminder.time };
  if (reminder.kind === 'before') {
    const minutes = Math.round(Number(reminder.minutes));
    if (Number.isFinite(minutes) && minutes >= 0 && minutes <= 720) return { kind: 'before', minutes };
  }
  return null;
}

function cleanSchedule(schedule) {
  const days = [...new Set(schedule.days.map(Number).filter((day) => day >= 0 && day <= 6))].sort();
  const times = {};
  for (const day of days) {
    const value = schedule.times?.[day] ?? schedule.times?.[String(day)];
    times[day] = TIME_RE.test(value || '') ? value : schedule.time;
  }
  // Ancien format (une seule heure) : un rappel à l'heure de la séance.
  const source = Array.isArray(schedule.reminders) ? schedule.reminders : [{ kind: 'before', minutes: 0 }];
  const seen = new Set();
  const reminders = [];
  for (const item of source) {
    const clean = cleanReminder(item);
    if (!clean) continue;
    const key = clean.kind === 'day' ? `day:${clean.time}` : `before:${clean.minutes}`;
    if (seen.has(key)) continue;
    seen.add(key);
    reminders.push(clean);
  }
  return {
    enabled: schedule.enabled !== false,
    days,
    time: schedule.time,
    times,
    reminders: reminders.slice(0, MAX_REMINDERS),
    timezone: schedule.timezone,
    nextLabel: typeof schedule.nextLabel === 'string' ? schedule.nextLabel.slice(0, 80) : '',
    lastSessionDate:
      typeof schedule.lastSessionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(schedule.lastSessionDate)
        ? schedule.lastSessionDate
        : '',
  };
}

function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function durationLabel(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`;
}

/** Même texte que js/planning.js côté application. */
function reminderMessage(reminder, sessionTime, nextLabel = '') {
  const label = nextLabel || 'Ta séance';
  const hour = sessionTime.replace(':', ' h ');
  if (reminder.kind === 'day') {
    return {
      title: 'Prêt à t’entraîner ? 💪',
      body: `${nextLabel || 'Une séance'} est prévue aujourd’hui à ${hour}.`,
    };
  }
  if (!reminder.minutes) {
    return { title: 'C’est l’heure ! 🏋️', body: `${label} commence maintenant. Track · Improve · Repeat.` };
  }
  return {
    title: `Séance dans ${durationLabel(reminder.minutes)}`,
    body: `${label} commence à ${hour}. Prépare tes affaires !`,
  };
}

/**
 * Événements de la semaine : pour chaque jour d'entraînement et chaque rappel,
 * le jour et la minute d'envoi (un rappel « avant » peut tomber la veille).
 */
function scheduleEvents(schedule) {
  const events = [];
  for (const day of schedule.days) {
    const sessionTime = schedule.times?.[day] || schedule.time;
    const session = toMinutes(sessionTime);
    for (const reminder of schedule.reminders || []) {
      let at = reminder.kind === 'day' ? toMinutes(reminder.time) : session - reminder.minutes;
      let weekday = day;
      if (at < 0) {
        at += 1440;
        weekday = (day + 6) % 7;
      }
      events.push({
        weekday,
        minutes: at,
        sessionDay: day,
        sameDay: weekday === day,
        sessionTime,
        reminder,
        id: `${day}:${reminder.kind === 'day' ? `d${reminder.time}` : `b${reminder.minutes}`}`,
      });
    }
  }
  return events;
}

/* --------------------------------------------------------------------------
 * Envoi des notifications
 * ------------------------------------------------------------------------ */

function reminderPayload() {
  return {
    title: 'WORKOUT',
    body: 'C’est l’heure de t’entraîner. Track · Improve · Repeat.',
    tag: 'workout-reminder',
    url: './',
  };
}

function testPayload() {
  return {
    title: 'WORKOUT · Test',
    body: 'Les notifications fonctionnent. À tout à l’heure pour la séance.',
    tag: 'workout-test',
    url: './',
  };
}

async function sendPush(subscription, payload) {
  try {
    const result = await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 3600,
      urgency: 'normal',
    });
    return { ok: true, statusCode: result.statusCode || 201 };
  } catch (error) {
    return {
      ok: false,
      statusCode: error.statusCode || 0,
      message: String(error.body || error.message || 'Erreur push'),
    };
  }
}

/* --------------------------------------------------------------------------
 * Amis
 * ------------------------------------------------------------------------ */

async function supabaseGet(pathname, accessToken) {
  const response = await fetch(`${SUPABASE_URL}${pathname}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` },
  });
  return response.ok ? response.json() : null;
}

async function supabaseUserId(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken || accessToken.length > 4000) return null;
  const user = await supabaseGet('/auth/v1/user', accessToken);
  return user?.id || null;
}

/**
 * Prévient l'autre personne : demande que j'ai envoyée, ou demande que je viens
 * d'accepter. Les liens sont relus dans Supabase avec mes propres droits.
 */
async function sendFriendEvents(userId, accessToken) {
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const links = await supabaseGet(
    `/rest/v1/friendships?select=id,requester,addressee,status&created_at=gte.${since}`,
    accessToken,
  );
  if (!Array.isArray(links)) return 0;
  const events = [];
  for (const link of links) {
    if (link.status === 'pending' && link.requester === userId) {
      events.push({ key: `${link.id}:pending`, to: link.addressee, kind: 'request' });
    } else if (link.status === 'accepted' && link.addressee === userId) {
      events.push({ key: `${link.id}:accepted`, to: link.requester, kind: 'accepted' });
    }
  }
  const pending = events.filter((event) => !state.friendNotified[event.key]);
  if (!pending.length) return 0;
  const me = await supabaseGet(`/rest/v1/profiles?id=eq.${userId}&select=name`, accessToken);
  const name = String(me?.[0]?.name || '').slice(0, 40) || 'Quelqu’un';
  let sent = 0;
  for (const event of pending) {
    for (const [endpoint, record] of Object.entries(state.subscriptions)) {
      if (record.userId !== event.to) continue;
      const result = await sendPush(record.subscription, {
        title: event.kind === 'request' ? 'Nouvelle demande d’ami 👋' : 'Demande acceptée 💪',
        body: event.kind === 'request' ? `${name} veut t’ajouter sur WORKOUT.` : `${name} est maintenant ton ami.`,
        tag: `workout-friend-${event.key}`,
        url: './#/friends',
      });
      if (result.ok) {
        state.friendNotified[event.key] = Date.now();
        sent += 1;
      } else if (result.statusCode === 404 || result.statusCode === 410) {
        delete state.subscriptions[endpoint];
      }
    }
  }
  await persist();
  return sent;
}

/* --------------------------------------------------------------------------
 * Planificateur
 * ------------------------------------------------------------------------ */

function localDateTime(timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const weekday = weekdayMap[map.weekday];
    if (weekday === undefined) return null;
    const hour = Number(map.hour);
    const minute = Number(map.minute);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    return {
      weekday,
      minutes: hour * 60 + minute,
      dateKey: `${map.year}-${map.month}-${map.day}`,
      label: `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`,
    };
  } catch {
    return null;
  }
}

async function checkSchedules() {
  if (isChecking) return;
  isChecking = true;
  try {
    let changed = false;
    for (const [endpoint, record] of Object.entries(state.subscriptions)) {
      const schedule = record.schedule?.reminders ? record.schedule : record.schedule && cleanSchedule(record.schedule);
      if (!schedule?.enabled) continue;
      const local = localDateTime(schedule.timezone);
      if (!local) continue;
      const sent = Array.isArray(record.sentKeys) ? record.sentKeys : [];
      for (const event of scheduleEvents(schedule)) {
        if (event.weekday !== local.weekday) continue;
        const difference = local.minutes - event.minutes;
        if (difference < 0 || difference > REMINDER_GRACE_MINUTES) continue;
        // Séance du jour déjà enregistrée : on ne relance pas.
        if (event.sameDay && schedule.lastSessionDate === local.dateKey) continue;
        const key = `${local.dateKey}:${event.id}`;
        if (sent.includes(key)) continue;

        const message = reminderMessage(event.reminder, event.sessionTime, schedule.nextLabel);
        const result = await sendPush(record.subscription, {
          ...message,
          tag: `workout-${event.id}`,
          url: './',
        });
        if (result.ok) {
          sent.push(key);
          record.sentKeys = sent.slice(-60);
          record.lastSentAt = new Date().toISOString();
          changed = true;
          console.log(`[rappel] « ${message.title} » (${schedule.timezone} ${local.label})`);
        } else if (result.statusCode === 404 || result.statusCode === 410) {
          delete state.subscriptions[endpoint];
          changed = true;
          console.warn('[rappel] abonnement expiré supprimé');
          break;
        } else {
          console.warn(`[rappel] échec ${result.statusCode}: ${result.message.slice(0, 160)}`);
        }
      }
    }
    if (changed) await persist();
  } catch (error) {
    console.error('[planificateur]', error);
  } finally {
    isChecking = false;
  }
}

/* --------------------------------------------------------------------------
 * Routes
 * ------------------------------------------------------------------------ */

async function handleRequest(req, res) {
  if (!applyHeaders(req, res)) return;
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'GET' && pathname === '/') {
    sendJson(res, 200, {
      name: 'WORKOUT push',
      version: VERSION,
      health: '/health',
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      version: VERSION,
      storage: USE_REDIS ? 'upstash-redis' : 'json-file',
      subscriptions: Object.keys(state.subscriptions).length,
      scheduler: true,
      vapidPublicKey: VAPID_PUBLIC_KEY,
      programImport: importConfigured(),
      now: new Date().toISOString(),
    });
    return;
  }

  if (req.method === 'POST' && pathname.startsWith('/api/')) {
    if (!checkApiKey(req)) {
      sendJson(res, 401, { ok: false, code: 'unauthorized', message: 'Clé API invalide.' });
      return;
    }
    if (!rateLimit(req)) {
      sendJson(res, 429, { ok: false, message: 'Trop de requêtes. Réessaie dans une minute.' });
      return;
    }
    let body;
    try {
      body = await readJson(req, pathname === '/api/import-program' ? IMPORT_BODY_LIMIT : MAX_BODY);
    } catch (error) {
      sendJson(res, error.status || 400, { ok: false, message: error.message });
      return;
    }

    if (pathname === '/api/import-program') {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
      const refusal = importConfigured() ? importAllowed(ip) : '';
      if (refusal) {
        sendJson(res, 429, { ok: false, message: refusal });
        return;
      }
      try {
        const { program, model } = await importProgram(body);
        sendJson(res, 200, { ok: true, program, model });
      } catch (error) {
        sendJson(res, error.status || 500, { ok: false, message: error.message || 'Import impossible.', detail: error.detail });
      }
      return;
    }

    if (pathname === '/api/subscribe') {
      const subscriptionError = validateSubscription(body.subscription);
      if (subscriptionError) {
        sendJson(res, 400, { ok: false, code: 'invalid-subscription', message: subscriptionError });
        return;
      }
      const scheduleError = validateSchedule(body.schedule);
      if (scheduleError) {
        sendJson(res, 400, { ok: false, code: 'invalid-schedule', message: scheduleError });
        return;
      }
      const endpoint = body.subscription.endpoint;
      const existing = state.subscriptions[endpoint];
      state.subscriptions[endpoint] = {
        subscription: body.subscription,
        schedule: cleanSchedule(body.schedule),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        sentKeys: Array.isArray(existing?.sentKeys) ? existing.sentKeys : [],
        lastSentAt: existing?.lastSentAt || null,
        userId: existing?.userId || null,
        platform: typeof body.platform === 'string' ? body.platform.slice(0, 40) : 'web',
        appVersion:
          typeof body.appVersion === 'string' ? body.appVersion.slice(0, 30) : undefined,
      };
      try {
        await persist();
      } catch (error) {
        console.error('Persistance impossible', error);
        sendJson(res, 500, {
          ok: false,
          code: 'storage-error',
          message: 'Impossible d’enregistrer l’abonnement côté serveur.',
        });
        return;
      }
      console.log(`[abonnement] ${new URL(endpoint).host} · jours ${body.schedule.days.join(',')} · ${state.subscriptions[endpoint].schedule.reminders.length} rappel(s) · ${body.schedule.timezone}`);
      sendJson(res, 200, {
        ok: true,
        subscriptions: Object.keys(state.subscriptions).length,
      });
      return;
    }

    if (pathname === '/api/link-account') {
      const record = state.subscriptions[body?.endpoint];
      if (!record) {
        sendJson(res, 404, { ok: false, code: 'no-subscription', message: 'Abonnement introuvable.' });
        return;
      }
      if (body.unlink) {
        record.userId = null;
      } else {
        const userId = await supabaseUserId(body.accessToken);
        if (!userId) {
          sendJson(res, 401, { ok: false, message: 'Session expirée.' });
          return;
        }
        record.userId = userId;
      }
      await persist();
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/friend-event') {
      const userId = await supabaseUserId(body?.accessToken);
      if (!userId) {
        sendJson(res, 401, { ok: false, message: 'Session expirée.' });
        return;
      }
      const sent = await sendFriendEvents(userId, body.accessToken);
      sendJson(res, 200, { ok: true, sent });
      return;
    }

    if (pathname === '/api/unsubscribe') {
      const endpoint = body?.endpoint;
      if (typeof endpoint !== 'string') {
        sendJson(res, 400, { ok: false, message: 'Endpoint manquant.' });
        return;
      }
      if (state.subscriptions[endpoint]) {
        delete state.subscriptions[endpoint];
        try {
          await persist();
        } catch (error) {
          console.error('Persistance impossible', error);
          sendJson(res, 500, { ok: false, message: 'Impossible de mettre à jour le stockage.' });
          return;
        }
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/test') {
      let subscription = null;
      if (body?.subscription?.endpoint && state.subscriptions[body.subscription.endpoint]) {
        subscription = state.subscriptions[body.subscription.endpoint].subscription;
      } else if (body?.subscription) {
        const error = validateSubscription(body.subscription);
        if (error) {
          sendJson(res, 400, { ok: false, message: error });
          return;
        }
        subscription = body.subscription;
      } else if (body?.endpoint && state.subscriptions[body.endpoint]) {
        subscription = state.subscriptions[body.endpoint].subscription;
      }
      if (!subscription) {
        sendJson(res, 404, {
          ok: false,
          code: 'no-subscription',
          message: 'Abonnement introuvable. Active d’abord les notifications.',
        });
        return;
      }
      const result = await sendPush(subscription, testPayload());
      if (!result.ok) {
        sendJson(res, 502, {
          ok: false,
          code: 'push-failed',
          message: `Le service push a refusé l’envoi (${result.statusCode}).`,
        });
        return;
      }
      sendJson(res, 200, { ok: true, statusCode: result.statusCode });
      return;
    }
  }

  sendJson(res, 404, { ok: false, message: 'Route inconnue.' });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error('Erreur serveur', error);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, message: 'Erreur interne.' });
    } else {
      res.end();
    }
  });
});

async function start() {
  state = await readState();
  server.listen(PORT, () => {
    console.log(`WORKOUT push ${VERSION} — port ${PORT}`);
    console.log(`Stockage : ${USE_REDIS ? 'Upstash Redis' : DATA_FILE}`);
    console.log(
      `Abonnements chargés : ${Object.keys(state.subscriptions).length} · rappels actifs`,
    );
  });
  setTimeout(checkSchedules, 5_000).unref();
  setInterval(checkSchedules, 30_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('Arrêt du service push…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 4_000).unref();
  });
}

start().catch((error) => {
  console.error('Démarrage impossible', error);
  process.exit(1);
});
