/**
 * Web Push côté client.
 * iOS 16.4+ : uniquement dans une PWA installée sur l'écran d'accueil.
 * Aucun faux positif : si le serveur n'est pas configuré, l'UI l'indique.
 */

import { PUSH_CONFIG, APP_VERSION } from './config.js';
import { getServiceWorkerRegistration, isIOS, isStandalone } from './pwa.js';
import { normalizePlanning } from './planning.js';

const REQUEST_TIMEOUT_MS = 20000;

export class PushError extends Error {
  constructor(message, code = 'unknown') {
    super(message);
    this.name = 'PushError';
    this.code = code;
  }
}

function baseUrl() {
  return (PUSH_CONFIG.serverUrl || '').replace(/\/+$/, '');
}

function headers() {
  return {
    'Content-Type': 'application/json',
    ...(PUSH_CONFIG.apiKey ? { 'x-api-key': PUSH_CONFIG.apiKey } : {}),
  };
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export function isPushConfigured() {
  return Boolean(PUSH_CONFIG.serverUrl && PUSH_CONFIG.vapidPublicKey);
}

export function pushEnvironment() {
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext;
  return {
    configured: isPushConfigured(),
    supported,
    permission: supported ? Notification.permission : 'unsupported',
    standalone: isStandalone(),
    ios: isIOS(),
    needsInstall: isIOS() && !isStandalone(),
    secure: window.isSecureContext,
  };
}

export async function getExistingSubscription() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function getPushState() {
  const env = pushEnvironment();
  const subscription = env.supported ? await getExistingSubscription() : null;
  return {
    ...env,
    subscribed: Boolean(subscription),
    endpoint: subscription?.endpoint || null,
  };
}

async function apiFetch(path, options = {}) {
  if (!isPushConfigured()) {
    throw new PushError(
      'Le service de notifications n’est pas configuré pour cette installation.',
      'not-configured',
    );
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl()}${path}`, {
      ...options,
      headers: { ...headers(), ...(options.headers || {}) },
      signal: controller.signal,
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      throw new PushError(
        payload?.message || `Le service de notifications a répondu ${response.status}.`,
        payload?.code || 'server-error',
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof PushError) throw error;
    if (error.name === 'AbortError') {
      throw new PushError(
        'Le service de notifications met trop de temps à répondre. Réessaie dans un instant.',
        'timeout',
      );
    }
    throw new PushError(
      'Impossible de joindre le service de notifications. Vérifie ta connexion.',
      'network',
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export function normalizeSchedule(schedule = {}) {
  const planning = normalizePlanning(schedule);
  return {
    ...planning,
    enabled: schedule.enabled !== false,
    days: planning.days.length ? planning.days : [1, 3, 5],
  };
}

function uint8ToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function subscriptionUsesCurrentKey(subscription) {
  try {
    const rawKey = subscription?.options?.applicationServerKey;
    if (!rawKey) return true;
    const expected = PUSH_CONFIG.vapidPublicKey.replace(/=+$/, '');
    return uint8ToBase64Url(new Uint8Array(rawKey)) === expected;
  } catch {
    return false;
  }
}

async function getSubscriptionOrThrow() {
  const subscription = await getExistingSubscription();
  if (!subscription) {
    throw new PushError(
      'Active d’abord les notifications pour créer un abonnement.',
      'no-subscription',
    );
  }
  return subscription;
}

async function sendSubscription(subscription, schedule) {
  return apiFetch('/api/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      schedule: normalizeSchedule(schedule),
      appVersion: APP_VERSION,
      platform: 'web',
    }),
  });
}

/** Demande la permission puis crée l'abonnement (doit partir d'un clic). */
export async function enableNotifications(schedule) {
  const env = pushEnvironment();
  if (!env.configured) {
    throw new PushError(
      'Le service de notifications n’est pas encore configuré. Consulte les instructions d’installation.',
      'not-configured',
    );
  }
  if (!env.supported) {
    throw new PushError(
      'Ce navigateur ne prend pas en charge les notifications push.',
      'unsupported',
    );
  }
  if (env.needsInstall) {
    throw new PushError(
      'Sur iPhone, ajoute d’abord WORKOUT à l’écran d’accueil. Les notifications ne sont disponibles que dans l’application installée (iOS 16.4+).',
      'needs-install',
    );
  }
  if (Notification.permission === 'denied') {
    throw new PushError(
      'Les notifications sont refusées. Autorise-les dans Réglages → Notifications → WORKOUT.',
      'denied',
    );
  }
  if (Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new PushError(
        'Tu n’as pas autorisé les notifications. Tu peux réessayer plus tard.',
        'denied',
      );
    }
  }

  const registration = await getServiceWorkerRegistration();
  if (!registration) {
    throw new PushError(
      'Le service worker n’est pas disponible. Recharge l’application puis réessaie.',
      'no-sw',
    );
  }
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !subscriptionUsesCurrentKey(subscription)) {
    try {
      await subscription.unsubscribe();
    } catch {
      /* ignoré */
    }
    subscription = null;
  }
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(PUSH_CONFIG.vapidPublicKey),
      });
    } catch (error) {
      console.error(error);
      throw new PushError(
        'Impossible de créer l’abonnement push. Vérifie que la clé VAPID publique correspond au serveur.',
        'subscribe-failed',
      );
    }
  }

  try {
    await sendSubscription(subscription, { ...schedule, enabled: true });
  } catch (error) {
    // Évite un abonnement local orphelin si le serveur n'a pas pu l'enregistrer.
    try {
      await subscription.unsubscribe();
    } catch {
      /* ignoré */
    }
    throw error;
  }
  return subscription;
}

export async function updateNotificationSchedule(schedule) {
  const subscription = await getSubscriptionOrThrow();
  return sendSubscription(subscription, { ...schedule, enabled: true });
}

export async function disableNotifications() {
  const subscription = await getExistingSubscription();
  let serverError = null;
  if (subscription && isPushConfigured()) {
    try {
      await apiFetch('/api/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
    } catch (error) {
      serverError = error;
      console.warn('Désabonnement serveur impossible', error);
    }
  }
  if (subscription) {
    try {
      await subscription.unsubscribe();
    } catch {
      /* ignoré */
    }
  }
  return { serverError };
}

export async function sendTestNotification(schedule) {
  const subscription = await getSubscriptionOrThrow();
  return apiFetch('/api/test', {
    method: 'POST',
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      schedule: normalizeSchedule(schedule),
    }),
  });
}

export async function checkPushServer() {
  if (!isPushConfigured()) return { ok: false, configured: false };
  try {
    const payload = await apiFetch('/health', { method: 'GET' });
    return { ok: true, configured: true, ...payload };
  } catch (error) {
    return { ok: false, configured: true, error: error.message };
  }
}
