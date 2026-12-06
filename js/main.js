import { initDatabase, getPreferences } from './db.js';
import { applyAccent, applyCachedAccent } from './theme.js';

applyCachedAccent();
import { icon, toast } from './ui.js';
import { parseRoute } from './nav.js';
import { renderHome } from './pages/home.js';
import { renderHistory, renderHistoryDetail } from './pages/history.js';
import { renderProgress } from './pages/progress.js';
import { renderSettings } from './pages/settings.js';
import { renderWorkout } from './pages/workout.js';
import { renderProgramme } from './pages/programme.js';
import { renderPlanning } from './pages/planning.js';
import { renderFriends } from './pages/friends.js';

const TABS = [
  { id: 'home', label: 'Accueil', icon: 'home', iconActive: 'homeFilled', href: '#/home' },
  { id: 'history', label: 'Historique', icon: 'history', href: '#/history' },
  { id: 'progress', label: 'Progression', icon: 'progress', href: '#/progress' },
  { id: 'settings', label: 'Paramètres', icon: 'settings', href: '#/settings' },
];

const ROUTE_TITLES = {
  home: 'WORKOUT',
  history: 'Historique · WORKOUT',
  progress: 'Progression · WORKOUT',
  settings: 'Paramètres · WORKOUT',
  workout: 'Séance en cours · WORKOUT',
  programme: 'Programme · WORKOUT',
  planning: 'Planning · WORKOUT',
  friends: 'Amis · WORKOUT',
};

let currentCleanup = null;
let renderToken = 0;
let shellReady = false;

function buildTabbar() {
  return `<nav class="tabbar" id="tabbar" aria-label="Navigation principale">
    ${TABS.map(
      (tab) => `<a class="tab-item" data-tab="${tab.id}" href="${tab.href}">
        <span class="tab-icon tab-icon-off">${icon(tab.icon, { size: 25, strokeWidth: 1.7 })}</span>
        <span class="tab-icon tab-icon-on">${icon(tab.iconActive || tab.icon, { size: 25, strokeWidth: 2 })}</span>
        <span>${tab.label}</span>
      </a>`,
    ).join('')}
  </nav>`;
}

function ensureShell() {
  if (shellReady) return;
  const app = document.getElementById('app');
  app.innerHTML = `<main id="view" class="view"></main>${buildTabbar()}
    <div id="page-announcer" class="sr-only" aria-live="polite"></div>`;
  shellReady = true;
}

function setActiveTab(activeId) {
  document.querySelectorAll('.tab-item').forEach((item) => {
    const isActive = item.dataset.tab === activeId;
    item.classList.toggle('is-active', isActive);
    if (isActive) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}

function resolveRoute(route) {
  const valid = ['home', 'history', 'progress', 'settings', 'workout', 'programme', 'planning', 'friends'];
  if (!valid.includes(route.name)) return { ...route, name: 'home', id: null };
  return route;
}

async function resolvePage(route) {
  switch (route.name) {
    case 'home':
      return {
        ...(await renderHome()),
        activeTab: 'home',
        title: ROUTE_TITLES.home,
      };
    case 'history':
      if (route.id) {
        return {
          ...(await renderHistoryDetail(route.id)),
          activeTab: 'history',
          title: 'Détail de séance · WORKOUT',
        };
      }
      return {
        ...(await renderHistory()),
        activeTab: 'history',
        title: ROUTE_TITLES.history,
      };
    case 'progress':
      return {
        ...(await renderProgress()),
        activeTab: 'progress',
        title: ROUTE_TITLES.progress,
      };
    case 'settings':
      return {
        ...(await renderSettings()),
        activeTab: 'settings',
        title: ROUTE_TITLES.settings,
      };
    case 'programme':
      return {
        ...(await renderProgramme()),
        activeTab: 'settings',
        title: ROUTE_TITLES.programme,
      };
    case 'planning':
      return {
        ...(await renderPlanning()),
        activeTab: 'settings',
        title: ROUTE_TITLES.planning,
      };
    case 'friends':
      return {
        ...(await renderFriends()),
        activeTab: 'settings',
        title: ROUTE_TITLES.friends,
      };
    case 'workout':
      return {
        ...(await renderWorkout(route.id)),
        activeTab: null,
        title: ROUTE_TITLES.workout,
      };
    default:
      return null;
  }
}

function renderFatalError(error) {
  const view = document.getElementById('view');
  if (!view) return;
  view.innerHTML = `<section class="page-enter" style="min-height:70dvh;display:flex;flex-direction:column;justify-content:center">
    <div class="card">
      <div class="empty-icon">${icon('alert', { size: 24 })}</div>
      <h2>Impossible de charger WORKOUT</h2>
      <p class="page-subtitle">${error?.message ? String(error.message).replace(/[<>&]/g, '') : 'Une erreur inattendue est survenue.'}</p>
      <p class="form-hint">Tes données locales n’ont pas été effacées.</p>
      <button type="button" class="button button-primary button-block" style="margin-top:18px" onclick="window.location.reload()">Recharger l’application</button>
    </div>
  </section>`;
}

async function renderRoute() {
  const token = ++renderToken;
  const route = resolveRoute(parseRoute());

  try {
    const page = await resolvePage(route);
    if (token !== renderToken || !page) return;

    ensureShell();
    if (typeof currentCleanup === 'function') {
      try {
        currentCleanup();
      } catch (error) {
        console.error('cleanup', error);
      }
    }
    currentCleanup = null;

    const view = document.getElementById('view');
    view.classList.remove('page-enter');
    view.innerHTML = page.html;

    document.body.dataset.route = route.name;
    document.title = page.title || ROUTE_TITLES.home;
    setActiveTab(page.activeTab);
    if (document.body.dataset.route !== 'workout') {
      document.getElementById('tabbar').style.removeProperty('visibility');
    }

    // Force la réexécution de l'animation d'entrée.
    void view.offsetWidth;
    view.classList.add('page-enter');
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (typeof page.mount === 'function') {
      currentCleanup = await page.mount(view, route);
    }

    const announcer = document.getElementById('page-announcer');
    if (announcer && route.name !== 'workout') {
      announcer.textContent = page.title?.split(' · ')[0] || '';
    }
  } catch (error) {
    console.error(error);
    if (token === renderToken) {
      ensureShell();
      document.body.dataset.route = route.name;
      renderFatalError(error);
      toast('Erreur de chargement. Tes données restent intactes.', { tone: 'error' });
    }
  }
}

async function boot() {
  try {
    await initDatabase();
    try {
      applyAccent((await getPreferences()).accentColor);
    } catch (error) {
      console.warn('Couleur d’accent', error);
    }
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/home');
    }
    await renderRoute();
    import('./social.js').then((m) => m.syncIfSignedIn()).catch(() => {});
    window.addEventListener('hashchange', renderRoute);
    if ('serviceWorker' in navigator && window.isSecureContext) {
      // Enregistré après le premier rendu, sans bloquer l'application.
      import('./pwa.js')
        .then((module) => module.registerServiceWorker())
        .catch((error) => console.warn('Service worker indisponible', error));
    }
  } catch (error) {
    console.error(error);
    ensureShell();
    renderFatalError(error);
  }
}

boot();
