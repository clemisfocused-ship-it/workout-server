/**
 * Planning d'entraînement et rappels.
 *
 * Modèle (stocké dans preferences.notifications, envoyé tel quel au serveur) :
 * {
 *   enabled, timezone,
 *   days: [1, 3, 5],                 // 0 = dimanche … 6 = samedi
 *   time: '18:30',                   // heure de séance par défaut
 *   times: { '1': '18:30', ... },    // heure de séance propre à chaque jour
 *   reminders: [                     // rappels envoyés pour chaque séance
 *     { kind: 'day', time: '09:00' },     // le jour même à une heure fixe
 *     { kind: 'before', minutes: 60 },    // X minutes avant la séance (0 = à l'heure)
 *   ],
 *   nextLabel: 'Séance B — Tirage…',  // séance suivante (texte des notifications)
 *   lastSessionDate: '2026-12-06',    // pas de rappel si la séance du jour est faite
 * }
 */

export const DAYS = [
  { value: 1, short: 'L', mid: 'Lun', long: 'Lundi' },
  { value: 2, short: 'M', mid: 'Mar', long: 'Mardi' },
  { value: 3, short: 'M', mid: 'Mer', long: 'Mercredi' },
  { value: 4, short: 'J', mid: 'Jeu', long: 'Jeudi' },
  { value: 5, short: 'V', mid: 'Ven', long: 'Vendredi' },
  { value: 6, short: 'S', mid: 'Sam', long: 'Samedi' },
  { value: 0, short: 'D', mid: 'Dim', long: 'Dimanche' },
];

export const MAX_REMINDERS = 8;

export const BEFORE_OPTIONS = [0, 5, 10, 15, 30, 45, 60, 90, 120, 180, 240];

export const DEFAULT_REMINDERS = [
  { kind: 'day', time: '09:00' },
  { kind: 'before', minutes: 60 },
  { kind: 'before', minutes: 15 },
];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function dayInfo(value) {
  return DAYS.find((day) => day.value === Number(value)) || DAYS[0];
}

export function toMinutes(time) {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(total) {
  const value = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function formatOffset(minutes) {
  if (!minutes) return 'à l’heure de la séance';
  if (minutes < 60) return `${minutes} min avant`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''} avant`;
}

function durationLabel(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`;
}

function cleanReminder(reminder) {
  if (!reminder || typeof reminder !== 'object') return null;
  if (reminder.kind === 'day' && TIME_RE.test(reminder.time || '')) {
    return { kind: 'day', time: reminder.time };
  }
  if (reminder.kind === 'before') {
    const minutes = Math.round(Number(reminder.minutes));
    if (Number.isFinite(minutes) && minutes >= 0 && minutes <= 720) return { kind: 'before', minutes };
  }
  return null;
}

function reminderKey(reminder) {
  return reminder.kind === 'day' ? `day:${reminder.time}` : `before:${reminder.minutes}`;
}

export function sortReminders(reminders) {
  // Ordre chronologique approximatif : rappels « jour même » puis « avant » (du plus tôt au plus tard).
  return [...reminders].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'day' ? -1 : 1;
    return a.kind === 'day' ? toMinutes(a.time) - toMinutes(b.time) : b.minutes - a.minutes;
  });
}

export function normalizePlanning(raw = {}) {
  const days = Array.isArray(raw.days)
    ? [...new Set(raw.days.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
    : [1, 3, 5];
  const time = TIME_RE.test(raw.time || '') ? raw.time : '18:30';
  const times = {};
  for (const day of days) {
    const value = raw.times?.[day] ?? raw.times?.[String(day)];
    times[day] = TIME_RE.test(value || '') ? value : time;
  }
  const seen = new Set();
  const source = Array.isArray(raw.reminders) ? raw.reminders : DEFAULT_REMINDERS;
  const reminders = [];
  for (const item of source) {
    const clean = cleanReminder(item);
    if (!clean || seen.has(reminderKey(clean))) continue;
    seen.add(reminderKey(clean));
    reminders.push(clean);
    if (reminders.length >= MAX_REMINDERS) break;
  }
  return {
    enabled: Boolean(raw.enabled),
    timezone: raw.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
    days,
    time,
    times,
    reminders: sortReminders(reminders),
    sameTime: raw.sameTime !== undefined ? Boolean(raw.sameTime) : days.every((day) => times[day] === time),
    nextLabel: typeof raw.nextLabel === 'string' ? raw.nextLabel.slice(0, 80) : '',
    lastSessionDate: typeof raw.lastSessionDate === 'string' ? raw.lastSessionDate.slice(0, 10) : '',
  };
}

/** Texte d'une notification (identique côté serveur). */
export function reminderMessage(reminder, sessionTime, nextLabel = '') {
  const label = nextLabel || 'Ta séance';
  if (reminder.kind === 'day') {
    return {
      title: 'Prêt à t’entraîner ? 💪',
      body: `${nextLabel || 'Une séance'} est prévue aujourd’hui à ${sessionTime.replace(':', ' h ')}.`,
    };
  }
  if (!reminder.minutes) {
    return {
      title: 'C’est l’heure ! 🏋️',
      body: `${label} commence maintenant. Track · Improve · Repeat.`,
    };
  }
  return {
    title: `Séance dans ${durationLabel(reminder.minutes)}`,
    body: `${label} commence à ${sessionTime.replace(':', ' h ')}. Prépare tes affaires !`,
  };
}

/** Notifications d'une journée d'entraînement, triées par heure d'envoi. */
export function notificationsForDay(planning, day) {
  const sessionTime = planning.times[day] || planning.time;
  const session = toMinutes(sessionTime);
  return planning.reminders
    .map((reminder) => {
      const at = reminder.kind === 'day' ? toMinutes(reminder.time) : session - reminder.minutes;
      return {
        reminder,
        at,
        atLabel: fromMinutes(at),
        previousDay: at < 0,
        ...reminderMessage(reminder, sessionTime, planning.nextLabel),
      };
    })
    .sort((a, b) => a.at - b.at);
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Prochaine séance planifiée à partir de maintenant (date + heure). */
export function nextPlannedSession(planning, from = new Date()) {
  if (!planning.days.length) return null;
  for (let offset = 0; offset < 8; offset += 1) {
    const date = new Date(from);
    date.setDate(from.getDate() + offset);
    const day = date.getDay();
    if (!planning.days.includes(day)) continue;
    const time = planning.times[day] || planning.time;
    const [h, m] = time.split(':').map(Number);
    date.setHours(h, m, 0, 0);
    if (date < from) continue;
    if (offset === 0 && planning.lastSessionDate === dateKey(from)) continue;
    return { date, day, time, offset };
  }
  return null;
}

export function nextSessionLabel(next) {
  if (!next) return '';
  const time = next.time.replace(':', ' h ');
  if (next.offset === 0) return `Aujourd’hui à ${time}`;
  if (next.offset === 1) return `Demain à ${time}`;
  return `${dayInfo(next.day).long} à ${time}`;
}

export { dateKey as localDateKey };

/**
 * Après une séance enregistrée : met à jour le texte des rappels (séance
 * suivante) et la date de dernière séance, puis resynchronise le serveur.
 * Ne bloque jamais l'enregistrement.
 */
export async function syncPlanningAfterSession() {
  try {
    const [{ getPreferences, updatePreferences, getAllSessions, getProgram }, { nextTemplateId }] =
      await Promise.all([import('./db.js'), import('./domain.js')]);
    const [prefs, sessions, program] = await Promise.all([getPreferences(), getAllSessions(), getProgram()]);
    const template = program.templatesById[nextTemplateId(sessions)];
    const planning = normalizePlanning({
      ...prefs.notifications,
      nextLabel: template ? `Séance ${template.code} — ${template.name}` : '',
      lastSessionDate: sessions[0] ? dateKey(new Date(sessions[0].finishedAt)) : '',
    });
    await updatePreferences({ notifications: planning });
    if (planning.enabled) {
      const { updateNotificationSchedule } = await import('./push.js');
      await updateNotificationSchedule(planning);
    }
  } catch (error) {
    console.warn('Synchronisation du planning', error);
  }
  import('./social.js').then((m) => m.syncIfSignedIn()).catch(() => {});
}
