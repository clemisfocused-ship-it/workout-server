/** Service worker, installation et mise à jour de l'application. */

import { toast } from './ui.js';

let registrationPromise = null;
let reloading = false;
let reloadOnControllerChange = Boolean(navigator.serviceWorker?.controller);
let updateTimer = null;
let lastUpdateCheck = 0;

export function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    navigator.standalone === true
  );
}

export function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isSafari() {
  const ua = navigator.userAgent;
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome/.test(ua);
}

function showUpdateToast(registration) {
  toast('Une nouvelle version de WORKOUT est disponible.', {
    actionLabel: 'Mettre à jour',
    duration: 12000,
    onAction: () => {
      reloadOnControllerChange = true;
      const waiting = registration.waiting;
      if (waiting) {
        reloading = false;
        waiting.postMessage({ type: 'SKIP_WAITING' });
      } else {
        window.location.reload();
      }
    },
  });
}

function watchForUpdate(registration) {
  if (!navigator.serviceWorker.controller) return;
  if (registration.waiting) {
    showUpdateToast(registration);
  }
  registration.addEventListener('updatefound', () => {
    const next = registration.installing;
    if (!next) return;
    next.addEventListener('statechange', () => {
      if (next.state === 'installed' && navigator.serviceWorker.controller) {
        showUpdateToast(registration);
      }
    });
  });
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  if (registrationPromise) return registrationPromise;
  registrationPromise = (async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
        updateViaCache: 'none',
      });
      watchForUpdate(registration);

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloadOnControllerChange) return;
        if (reloading) return;
        reloading = true;
        window.location.reload();
      });

      const checkForUpdate = () => {
        if (document.visibilityState !== 'visible') return;
        if (Date.now() - lastUpdateCheck < 60 * 60 * 1000) return;
        lastUpdateCheck = Date.now();
        registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', checkForUpdate);
      window.clearInterval(updateTimer);
      updateTimer = window.setInterval(checkForUpdate, 60 * 60 * 1000);
      return registration;
    } catch (error) {
      console.warn('WORKOUT : service worker indisponible.', error);
      registrationPromise = null;
      return null;
    }
  })();
  return registrationPromise;
}

export async function getServiceWorkerRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  if (registrationPromise) return registrationPromise;
  return registerServiceWorker();
}
