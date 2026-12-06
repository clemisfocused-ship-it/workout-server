/* WORKOUT — Service Worker
 * Stratégie : réseau d'abord (données fraîches), cache en secours (hors ligne).
 * Aucune donnée utilisateur ne transite ici : tout est dans IndexedDB.
 */

const CACHE_PREFIX = 'workout-';
const CACHE_VERSION = 'v3.2.1-charte';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/app.css',
  './assets/css/charte.css',
  './assets/fonts/inter-latin-var.woff2',
  './assets/fonts/inter-latin-ext-var.woff2',
  './assets/icons/icon-32.png',
  './assets/icons/icon-120.png',
  './assets/icons/icon-152.png',
  './assets/icons/icon-167.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-1024.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/maskable-192.png',
  './assets/icons/maskable-512.png',
  './js/main.js',
  './js/config.js',
  './js/db.js',
  './js/program.js',
  './js/format.js',
  './js/domain.js',
  './js/ui.js',
  './js/nav.js',
  './js/start-workout.js',
  './js/rest-timer.js',
  './js/charts.js',
  './js/pwa.js',
  './js/theme.js',
  './js/profile.js',
  './js/planning.js',
  './js/pages/planning.js',
  './js/social.js',
  './js/pages/friends.js',
  './js/push.js',
  './js/pages/home.js',
  './js/pages/workout.js',
  './js/pages/history.js',
  './js/pages/progress.js',
  './js/pages/settings.js',
  './js/pages/programme.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch((error) => console.warn('WORKOUT precache partiel', error)),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isAppAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.css') ||
      url.pathname.endsWith('.webmanifest') ||
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('index.html'))
  );
}

async function networkFirst(request, fallbackRequest = request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    const fallback = await cache.match(fallbackRequest);
    if (fallback) return fallback;
    throw new Error('Ressource indisponible hors ligne');
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }

  if (isAppAsset(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.includes('/assets/icons/') ||
    url.pathname.includes('/assets/fonts/')
  ) {
    event.respondWith(cacheFirst(request));
  }
});

/* --------------------------------------------------------------------------
 * Notifications push
 * ------------------------------------------------------------------------ */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: 'WORKOUT',
      body: event.data ? event.data.text() : 'C’est l’heure de s’entraîner.',
    };
  }
  const title = payload.title || 'WORKOUT';
  const options = {
    body: payload.body || 'C’est l’heure de s’entraîner.',
    icon: './assets/icons/icon-192.png',
    badge: './assets/icons/icon-192.png',
    tag: payload.tag || 'workout-reminder',
    renotify: true,
    data: {
      url: payload.url || './',
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(
    event.notification.data?.url || './',
    self.registration.scope,
  ).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate?.(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(targetUrl) : null;
    }),
  );
});
