import { nextPlannedSession, nextSessionLabel, normalizePlanning } from '../planning.js';
import { ACCENT_PRESETS, DEFAULT_ACCENT, applyAccent, normalizeHex } from '../theme.js';
import {
  clearAllUserData,
  getDataStats,
  getPreferences,
  updatePreferences,
} from '../db.js';
import { APP_VERSION } from '../config.js';
import {
  exportBackup,
  parseBackupFile,
  backupDescription,
  restoreBackup,
} from '../backup.js';
import {
  disableNotifications,
  enableNotifications,
  getPushState,
  sendTestNotification,
  updateNotificationSchedule,
} from '../push.js';
import {
  getServiceWorkerRegistration,
  isIOS,
  isSafari,
  isStandalone,
} from '../pwa.js';
import {
  confirmDialog,
  escapeHtml,
  icon,
  openSheet,
  pageHeading,
  switchControl,
  toast,
} from '../ui.js';
import {
  formatDateShort,
  formatStorageBytes,
} from '../format.js';
import { navigate } from '../nav.js';
import { restTimer } from '../rest-timer.js';

const DAYS = [
  { value: 1, short: 'Lu', long: 'Lundi' },
  { value: 2, short: 'Ma', long: 'Mardi' },
  { value: 3, short: 'Me', long: 'Mercredi' },
  { value: 4, short: 'Je', long: 'Jeudi' },
  { value: 5, short: 'Ve', long: 'Vendredi' },
  { value: 6, short: 'Sa', long: 'Samedi' },
  { value: 0, short: 'Di', long: 'Dimanche' },
];

function formatLastExport(prefs) {
  if (!prefs.lastExportAt) return 'Jamais';
  const date = new Date(prefs.lastExportAt);
  if (Number.isNaN(date.getTime())) return 'Jamais';
  return formatDateShort(date);
}

function appearanceSection(prefs) {
  const current = normalizeHex(prefs.accentColor) || DEFAULT_ACCENT;
  const isPreset = ACCENT_PRESETS.some((preset) => preset.hex === current);
  return `<div class="settings-section">
    <p class="settings-label">Apparence</p>
    <div class="settings-group">
      <div class="settings-row cv-accent-row">
        <span class="settings-row-icon">${icon('target', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Couleur d’accentuation</span>
          <span class="settings-row-sub">Progression, validations et records.</span>
        </span>
        <span class="cv-accent-current" style="background:${current}" aria-hidden="true"></span>
      </div>
      <div class="cv-swatches" role="radiogroup" aria-label="Couleur d’accentuation">
        ${ACCENT_PRESETS.map(
          (preset) => `<button type="button" class="cv-swatch ${preset.hex === current ? 'is-active' : ''}" role="radio" aria-checked="${preset.hex === current}" data-accent="${preset.hex}" style="--swatch:${preset.hex}" aria-label="${preset.label}"></button>`,
        ).join('')}
        <label class="cv-swatch cv-swatch-custom ${isPreset ? '' : 'is-active'}" style="--swatch:${current}" aria-label="Couleur personnalisée">
          ${icon('plus', { size: 16, strokeWidth: 2.2 })}
          <input type="color" value="${current.toLowerCase()}" data-accent-custom aria-label="Choisir une couleur personnalisée" />
        </label>
      </div>
      ${current !== DEFAULT_ACCENT ? `<button type="button" class="cv-accent-reset" data-accent="${DEFAULT_ACCENT}">Revenir au vert de la charte</button>` : ''}
    </div>
  </div>`;
}

function trainingSection(prefs) {
  return `<div class="settings-section">
    <p class="settings-label">Entraînement</p>
    <div class="settings-group">
      <div class="settings-row">
        <span class="settings-row-icon">${icon('timer', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Minuteur de repos automatique</span>
          <span class="settings-row-sub">Démarre le repos après chaque série validée.</span>
        </span>
        ${switchControl(prefs.autoStartRest, {
          action: 'toggle-auto-start',
          label: 'Minuteur de repos automatique',
        })}
      </div>
      <div class="settings-row">
        <span class="settings-row-icon">${icon('bell', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Signal sonore</span>
          <span class="settings-row-sub">Trois notes discrètes à la fin du repos.</span>
        </span>
        ${switchControl(prefs.restSound, {
          action: 'toggle-rest-sound',
          label: 'Signal sonore de fin de repos',
        })}
      </div>
      ${
        'vibrate' in navigator
          ? `<div class="settings-row">
              <span class="settings-row-icon">${icon('smartphone', { size: 17 })}</span>
              <span class="settings-row-main">
                <span class="settings-row-title">Vibration</span>
                <span class="settings-row-sub">Lorsque le navigateur le permet.</span>
              </span>
              ${switchControl(prefs.restVibration, {
                action: 'toggle-vibration',
                label: 'Vibration en fin de repos',
              })}
            </div>`
          : ''
      }
    </div>
  </div>`;
}

function notificationsSection(state) {
  const { prefs, pushState, busy, testing } = state;
  const days = prefs.notifications.days || [];
  const enabled = Boolean(prefs.notifications.enabled && pushState.subscribed);
  const canEnable =
    pushState.configured &&
    pushState.supported &&
    !pushState.needsInstall &&
    pushState.permission !== 'denied';
  let statusClass = 'notification-status';
  let status = '';
  let placeholder = '';

  if (!pushState.configured) {
    status = 'Non configuré';
    placeholder = `<div class="notification-placeholder">
      <strong>Service de notifications non configuré.</strong> Les rappels hors application ont besoin d’un petit serveur Web Push. Le guide de mise en place est fourni avec le projet (dossier <code>server/</code>).
      <button type="button" class="text-button" data-action="notifications-help">Comprendre le fonctionnement</button>
    </div>`;
  } else if (pushState.needsInstall) {
    status = 'Installation requise';
    placeholder = `<div class="notification-placeholder">
      <strong>Installe WORKOUT sur ton iPhone.</strong> Sur iOS, les notifications ne fonctionnent que dans l’application ajoutée à l’écran d’accueil.
      <button type="button" class="text-button" data-action="install-help">Voir les étapes d’installation</button>
    </div>`;
  } else if (!pushState.supported) {
    status = 'Indisponible';
    placeholder = `<div class="notification-placeholder">
      Ce navigateur ne prend pas en charge le Web Push. Sur iPhone, utilise iOS 16.4 ou une version ultérieure et ouvre WORKOUT depuis l’écran d’accueil.
    </div>`;
  } else if (pushState.permission === 'denied') {
    status = 'Refusées';
    statusClass += ' is-error';
    placeholder = `<div class="notification-placeholder">
      Les notifications sont bloquées dans les réglages iOS. Ouvre <strong>Réglages → Notifications → WORKOUT</strong> puis autorise les notifications.
    </div>`;
  } else if (enabled) {
    status = pushState.subscribed ? 'Actives' : 'À resynchroniser';
    statusClass += ' is-on';
  } else {
    status = 'Désactivées';
  }

  if (canEnable) {
    statusClass += enabled && pushState.subscribed ? ' is-on' : '';
  }

  const planning = normalizePlanning(prefs.notifications);
  const next = nextPlannedSession(planning);
  const scheduleEditor = `<a class="settings-row cv-plan-link" href="#/planning">
      <span class="settings-row-icon">${icon('calendar', { size: 17 })}</span>
      <span class="settings-row-main">
        <span class="settings-row-title">Planning et rappels</span>
        <span class="settings-row-sub">${escapeHtml(
          planning.days.length
            ? `${planning.days.length} jour${planning.days.length > 1 ? 's' : ''} · ${planning.reminders.length} rappel${planning.reminders.length > 1 ? 's' : ''} par séance${next ? ` · ${nextSessionLabel(next)}` : ''}`
            : 'Aucun jour choisi',
        )}</span>
      </span>
      ${icon('chevronRight', { size: 16, className: 'chevron' })}
    </a>
    ${
      enabled && canEnable
        ? `<div class="schedule-actions" style="padding:0 16px 14px"><button type="button" class="button button-secondary button-small" data-action="test-notification" ${testing ? 'disabled' : ''}>${testing ? 'Envoi…' : 'Envoyer un test'}</button></div>`
        : ''
    }`;

  return `<div class="settings-section">
    <p class="settings-label">Notifications</p>
    <div class="settings-group" data-notifications-section>
      <div class="settings-row">
        <span class="settings-row-icon">${icon('bell', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Rappels d’entraînement</span>
          <span class="settings-row-sub">${escapeHtml(
            enabled
              ? 'Envoyés selon ton planning.'
              : 'Des rappels selon ton planning d’entraînement.',
          )}</span>
        </span>
        <span class="${statusClass}"><span class="status-dot"></span>${escapeHtml(status)}</span>
        ${
          pushState.configured
            ? switchControl(enabled, {
                action: 'toggle-notifications',
                label: 'Activer les notifications',
                disabled: busy || !canEnable || pushState.permission === 'denied',
              })
            : ''
        }
      </div>
      ${placeholder}
      ${scheduleEditor}
    </div>
  </div>`;
}

function friendsSection() {
  return `<div class="settings-section">
    <p class="settings-label">Amis</p>
    <div class="settings-group">
      <a class="settings-row" href="#/friends">
        <span class="settings-row-icon">${icon('user', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Mes amis</span>
          <span class="settings-row-sub">Ajoute des amis et vois leur photo, leur citation et leurs totaux.</span>
        </span>
        ${icon('chevronRight', { size: 16, className: 'chevron' })}
      </a>
    </div>
  </div>`;
}

function dataSection(state) {
  const { prefs, dataStats } = state;
  const usage = dataStats.usage?.usage;
  return `<div class="settings-section">
    <p class="settings-label">Données</p>
    <div class="settings-group">
      <button type="button" class="settings-row" data-action="export-data">
        <span class="settings-row-icon">${icon('download', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Exporter mes données</span>
          <span class="settings-row-sub">Séances, séance en cours et préférences.</span>
        </span>
        <span class="settings-row-value">${escapeHtml(formatLastExport(prefs))}</span>
        ${icon('chevronRight', { size: 15, className: 'chevron' })}
      </button>
      <button type="button" class="settings-row" data-action="import-data">
        <span class="settings-row-icon">${icon('upload', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Restaurer une sauvegarde</span>
          <span class="settings-row-sub">Importer un fichier de sauvegarde WORKOUT.</span>
        </span>
        ${icon('chevronRight', { size: 15, className: 'chevron' })}
      </button>
      <div class="data-summary">
        <span>${dataStats.sessions} séance${dataStats.sessions > 1 ? 's' : ''}</span>
        <span class="sep"></span>
        <span>${dataStats.drafts ? '1 séance en cours' : 'Aucune séance en cours'}</span>
        ${
          usage
            ? `<span class="sep"></span><span>${escapeHtml(formatStorageBytes(usage))} utilisés</span>`
            : ''
        }
      </div>
    </div>
  </div>`;
}

function installSection() {
  if (isStandalone()) {
    return `<div class="settings-section">
      <p class="settings-label">Installation</p>
      <div class="settings-group">
        <div class="settings-row">
          <span class="settings-row-icon" style="color:var(--accent)">${icon(
            'check',
            { size: 17 },
          )}</span>
          <span class="settings-row-main">
            <span class="settings-row-title">Application installée</span>
            <span class="settings-row-sub">WORKOUT s’ouvre en mode plein écran.</span>
          </span>
        </div>
      </div>
    </div>`;
  }
  return `<div class="settings-section">
    <div class="install-banner">
      <span class="install-banner-icon">${icon('smartphone', { size: 19 })}</span>
      <div>
        <h3>Installer sur iPhone</h3>
        <p>Ajoute WORKOUT à l’écran d’accueil pour l’utiliser en plein écran et hors ligne.</p>
        <button type="button" class="text-button" data-action="install-help">Voir les étapes ${icon(
          'arrowRight',
          { size: 13 },
        )}</button>
      </div>
    </div>
  </div>`;
}

function appSection() {
  return `<div class="settings-section">
    <p class="settings-label">Application</p>
    <div class="settings-group">
      <button type="button" class="settings-row" data-action="open-programme">
        <span class="settings-row-icon">${icon('dumbbell', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Programme intégré</span>
          <span class="settings-row-sub">Full Body · 3 séances en rotation.</span>
        </span>
        ${icon('chevronRight', { size: 15, className: 'chevron' })}
      </button>
      <div class="settings-row">
        <span class="settings-row-icon">${icon('shield', { size: 17 })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title">Données stockées sur cet appareil</span>
          <span class="settings-row-sub">Aucun compte, aucune publicité, aucune revente.</span>
        </span>
      </div>
    </div>
  </div>

  <div class="app-info">
    <span class="brand-mark" style="--brand-size:44px;margin:0 auto 10px">${icon(
      'dumbbell',
      { size: 27, filled: true },
    )}</span>
    <span class="wordmark">WORKOUT</span>
    <span class="signature">TRACK · IMPROVE · REPEAT</span>
    <span class="version">Version ${escapeHtml(APP_VERSION)} · Programme PDF intégré</span>
  </div>`;
}

function dangerSection() {
  return `<div class="settings-section">
    <p class="settings-label">Zone sensible</p>
    <div class="settings-group danger-zone">
      <button type="button" class="settings-row" data-action="reset-all">
        <span class="settings-row-icon" style="color:var(--danger)">${icon('trash', {
          size: 17,
        })}</span>
        <span class="settings-row-main">
          <span class="settings-row-title" style="color:var(--danger)">Effacer toutes mes données</span>
          <span class="settings-row-sub">Historique, séance en cours et préférences.</span>
        </span>
      </button>
    </div>
  </div>`;
}

function pageHtml(state) {
  return `<section class="page-enter" data-settings-page>
    ${pageHeading({
      eyebrow: 'Application',
      title: 'Paramètres',
      subtitle: 'Réglages, notifications et sauvegarde.',
    })}
    ${appearanceSection(state.prefs)}
    ${trainingSection(state.prefs)}
    ${notificationsSection(state)}
    ${friendsSection()}
    ${dataSection(state)}
    ${installSection()}
    ${appSection()}
    ${dangerSection()}
    <input type="file" accept="application/json,.json" data-backup-file hidden />
  </section>`;
}

function installGuide() {
  const ios = isIOS();
  const safari = isSafari();
  const stepPrefix = ios
    ? safari
      ? 'Ouvre WORKOUT dans Safari.'
      : 'Ouvre d’abord cette page dans Safari.'
    : 'Ouvre WORKOUT dans ton navigateur.';
  openSheet({
    title: 'Installer WORKOUT',
    subtitle: 'Une vraie application, sans App Store.',
    content: `<div class="install-steps">
      <div class="install-step">
        <span class="install-step-number">1</span>
        <div><strong>${escapeHtml(stepPrefix)}</strong><p>Sur iPhone, l’ajout à l’écran d’accueil se fait depuis Safari.</p></div>
      </div>
      <div class="install-step">
        <span class="install-step-number">2</span>
        <div><strong>Touche le bouton Partager</strong><p>Le carré avec une flèche vers le haut, en bas de l’écran.</p></div>
      </div>
      <div class="install-step">
        <span class="install-step-number">3</span>
        <div><strong>« Sur l’écran d’accueil »</strong><p>Puis confirme avec « Ajouter ». WORKOUT apparaît comme une application.</p></div>
      </div>
      <div class="install-step">
        <span class="install-step-number">4</span>
        <div><strong>Ouvre l’icône WORKOUT</strong><p>L’application s’affiche en plein écran et fonctionne hors connexion. Sur iOS 16.4+, les notifications deviennent disponibles après installation.</p></div>
      </div>
    </div>
    <div class="notice" style="margin-top:18px">${icon('info', { size: 16 })}<div>L’installation nécessite une adresse HTTPS. Les instructions d’hébergement sont fournies avec le projet.</div></div>`,
    footer: `<button type="button" class="button button-primary button-block" data-overlay-close-guide>Compris</button>`,
    onMount(wrapper, close) {
      wrapper.querySelector('[data-overlay-close-guide]')?.addEventListener('click', close);
    },
  });
}

function notificationsHelp() {
  openSheet({
    title: 'Notifications hors application',
    subtitle: 'Une infrastructure minimale est nécessaire.',
    content: `<div style="display:flex;flex-direction:column;gap:14px">
      <div class="notice">${icon('info', { size: 16 })}<div>Contrairement aux notifications locales, un iPhone verrouillé ne peut pas recevoir un rappel sans Web Push ni serveur. L’app ne prétend donc pas que tout fonctionne par magie.</div></div>
      <div class="rule-item"><div><div class="rule-item-title">1. Déployer le petit serveur</div><p>Le dossier <code>server/</code> contient un service d’envoi prêt à l’emploi. Il gère les abonnements et la programmation des rappels.</p></div></div>
      <div class="rule-item"><div><div class="rule-item-title">2. Relier l’application</div><p>Indique l’URL du serveur et la clé VAPID publique dans <code>js/config.js</code>, puis redéploie l’application.</p></div></div>
      <div class="rule-item"><div><div class="rule-item-title">3. Depuis l’app installée</div><p>Active les rappels ici et choisis tes jours. iOS 16.4 ou plus est requis, avec l’app ajoutée à l’écran d’accueil.</p></div></div>
      <div class="notice notice-danger">${icon('alert', { size: 16 })}<div>Sans cette configuration, aucun rappel ne sera envoyé, même si l’interrupteur est visible. C’est volontaire et affiché clairement.</div></div>
    </div>`,
    footer: `<button type="button" class="button button-primary button-block" data-overlay-close-help>Fermer</button>`,
    onMount(wrapper, close) {
      wrapper.querySelector('[data-overlay-close-help]')?.addEventListener('click', close);
    },
  });
}

export async function renderSettings() {
  const [prefs, dataStats] = await Promise.all([getPreferences(), getDataStats()]);
  await getServiceWorkerRegistration().catch(() => {});
  let pushState = {
    configured: false,
    supported: false,
    permission: 'unsupported',
    standalone: isStandalone(),
    ios: isIOS(),
    needsInstall: isIOS() && !isStandalone(),
  };
  try {
    pushState = await getPushState();
  } catch {
    /* l'UI reste fonctionnelle même si le push est indisponible */
  }

  const state = {
    prefs,
    dataStats,
    pushState,
    busy: false,
    testing: false,
  };

  return {
    html: pageHtml(state),
    mount(view) {
      const controller = new AbortController();
      let scheduleSyncTimer = null;

      function refresh() {
        const scroll = window.scrollY;
        view.innerHTML = pageHtml(state);
        window.scrollTo({ top: scroll, behavior: 'auto' });
      }

      async function savePrefs(patch) {
        try {
          state.prefs = await updatePreferences(patch);
          restTimer.configure({
            sound: state.prefs.restSound,
            vibration: state.prefs.restVibration,
          });
          return true;
        } catch (error) {
          console.error(error);
          toast('Impossible d’enregistrer ce réglage.', { tone: 'error' });
          return false;
        }
      }

      async function setAccent(value, { rerender = true } = {}) {
        const hex = applyAccent(value);
        if (await savePrefs({ accentColor: hex })) {
          if (rerender) refresh();
        }
      }

      view.addEventListener(
        'click',
        (event) => {
          const swatch = event.target.closest('[data-accent]');
          if (swatch) setAccent(swatch.dataset.accent);
        },
        { signal: controller.signal },
      );
      view.addEventListener(
        'input',
        (event) => {
          if (event.target.matches('[data-accent-custom]')) {
            applyAccent(event.target.value);
          }
        },
        { signal: controller.signal },
      );
      view.addEventListener(
        'change',
        (event) => {
          if (event.target.matches('[data-accent-custom]')) setAccent(event.target.value);
        },
        { signal: controller.signal },
      );

      function syncScheduleSoon() {
        window.clearTimeout(scheduleSyncTimer);
        scheduleSyncTimer = window.setTimeout(async () => {
          if (!state.prefs.notifications.enabled) return;
          try {
            await updateNotificationSchedule(state.prefs.notifications);
          } catch (error) {
            console.error(error);
            toast(
              'Le réglage est enregistré localement, mais le serveur n’a pas pu être synchronisé.',
              { tone: 'error' },
            );
          }
        }, 500);
      }

      async function handleToggleNotifications(button) {
        if (state.busy) return;
        state.busy = true;
        view.querySelectorAll('[data-action="toggle-notifications"]').forEach((el) => {
          el.disabled = true;
        });
        const currentlyActive = Boolean(
          state.prefs.notifications.enabled && state.pushState.subscribed,
        );
        if (currentlyActive) {
          try {
            const result = await disableNotifications();
            state.prefs.notifications.enabled = false;
            await savePrefs({ notifications: { ...state.prefs.notifications, enabled: false } });
            state.pushState = await getPushState();
            state.busy = false;
            refresh();
            toast('Rappels désactivés.', { tone: 'default' });
            if (result.serverError) {
              console.warn(result.serverError);
            }
          } catch (error) {
            console.error(error);
            state.busy = false;
            refresh();
            toast('Impossible de désactiver les notifications pour le moment.', {
              tone: 'error',
            });
          }
          return;
        }

        try {
          await enableNotifications(state.prefs.notifications);
          state.prefs.notifications.enabled = true;
          await savePrefs({ notifications: { ...state.prefs.notifications, enabled: true } });
          state.pushState = await getPushState();
          state.busy = false;
          refresh();
          toast('Notifications activées. Tu peux envoyer un test.', { tone: 'success' });
        } catch (error) {
          console.error(error);
          state.busy = false;
          refresh();
          toast(error.message || 'Impossible d’activer les notifications.', {
            tone: 'error',
            duration: 6000,
          });
          if (error.code === 'needs-install') {
            window.setTimeout(installGuide, 350);
          }
        }
      }

      async function handleExport(button) {
        button.disabled = true;
        try {
          const result = await exportBackup();
          if (result.status === 'cancelled') return;
          state.prefs.lastExportAt = new Date().toISOString();
          refresh();
          toast(
            result.status === 'shared'
              ? 'Sauvegarde prête. Enregistre-la dans Fichiers.'
              : 'Sauvegarde téléchargée.',
            { tone: 'success' },
          );
        } catch (error) {
          console.error(error);
          toast('Impossible d’exporter les données.', { tone: 'error' });
        } finally {
          button.disabled = false;
        }
      }

      async function handleImportFile(file) {
        if (!file) return;
        try {
          const backup = await parseBackupFile(file);
          const description = backupDescription(backup);
          const confirmed = await confirmDialog({
            title: 'Restaurer cette sauvegarde ?',
            message: `${description.label}.\n\nLes données actuelles de cette installation seront remplacées. Le programme intégré est conservé.`,
            confirmLabel: 'Restaurer',
            cancelLabel: 'Annuler',
            danger: true,
            iconName: 'upload',
          });
          if (!confirmed) return;
          await restoreBackup(backup);
          toast('Sauvegarde restaurée. Rechargement…', { tone: 'success' });
          window.setTimeout(() => window.location.reload(), 650);
        } catch (error) {
          console.error(error);
          toast(error.message || 'La sauvegarde est invalide.', {
            tone: 'error',
            duration: 5500,
          });
        }
      }

      async function resetAll() {
        const confirmed = await confirmDialog({
          title: 'Effacer toutes les données ?',
          message:
            'Tout l’historique, la séance en cours et les préférences seront définitivement supprimés de cet appareil. Le programme intégré sera conservé. Pense à exporter une sauvegarde avant.',
          confirmLabel: 'Tout effacer',
          cancelLabel: 'Annuler',
          danger: true,
          iconName: 'trash',
        });
        if (!confirmed) return;
        try {
          if (state.prefs.notifications.enabled) {
            await disableNotifications().catch((error) => console.warn(error));
          }
          await clearAllUserData();
          toast('Données effacées.', { tone: 'default' });
          window.setTimeout(() => {
            window.location.hash = '#/home';
            window.location.reload();
          }, 450);
        } catch (error) {
          console.error(error);
          toast('Impossible d’effacer les données.', { tone: 'error' });
        }
      }

      view.addEventListener(
        'click',
        (event) => {
          const actionEl = event.target.closest('[data-action]');
          if (!actionEl) return;
          const action = actionEl.dataset.action;
          switch (action) {
            case 'toggle-auto-start': {
              const value = !state.prefs.autoStartRest;
              state.prefs.autoStartRest = value;
              actionEl.classList.toggle('is-on', value);
              actionEl.setAttribute('aria-checked', String(value));
              savePrefs({ autoStartRest: value });
              break;
            }
            case 'toggle-rest-sound': {
              const value = !state.prefs.restSound;
              state.prefs.restSound = value;
              actionEl.classList.toggle('is-on', value);
              actionEl.setAttribute('aria-checked', String(value));
              restTimer.configure({
                sound: state.prefs.restSound,
                vibration: state.prefs.restVibration,
              });
              savePrefs({ restSound: value });
              break;
            }
            case 'toggle-vibration': {
              const value = !state.prefs.restVibration;
              state.prefs.restVibration = value;
              actionEl.classList.toggle('is-on', value);
              actionEl.setAttribute('aria-checked', String(value));
              savePrefs({ restVibration: value });
              break;
            }
            case 'toggle-notifications':
              handleToggleNotifications(actionEl);
              break;
            case 'test-notification':
              if (state.testing) return;
              state.testing = true;
              actionEl.disabled = true;
              actionEl.textContent = 'Envoi…';
              sendTestNotification(state.prefs.notifications)
                .then(() => toast('Notification test envoyée.', { tone: 'success' }))
                .catch((error) => {
                  console.error(error);
                  toast(error.message || 'Échec de l’envoi du test.', { tone: 'error' });
                })
                .finally(() => {
                  state.testing = false;
                  if (document.body.contains(actionEl)) {
                    actionEl.disabled = false;
                    actionEl.textContent = 'Envoyer un test';
                  }
                });
              break;
            case 'export-data':
              handleExport(actionEl);
              break;
            case 'import-data':
              view.querySelector('[data-backup-file]')?.click();
              break;
            case 'install-help':
              installGuide();
              break;
            case 'notifications-help':
              notificationsHelp();
              break;
            case 'open-programme':
              navigate('programme');
              break;
            case 'reset-all':
              resetAll();
              break;
            default:
              break;
          }
        },
        { signal: controller.signal },
      );

      view.addEventListener(
        'click',
        (event) => {
          const dayButton = event.target.closest('[data-day]');
          if (!dayButton) return;
          const day = Number(dayButton.dataset.day);
          const selected = new Set(state.prefs.notifications.days || []);
          if (selected.has(day)) {
            if (selected.size === 1) {
              toast('Choisis au moins un jour pour le rappel.', { tone: 'default' });
              return;
            }
            selected.delete(day);
          } else {
            selected.add(day);
          }
          state.prefs.notifications.days = [...selected];
          dayButton.classList.toggle('is-active', selected.has(day));
          dayButton.setAttribute('aria-pressed', selected.has(day) ? 'true' : 'false');
          savePrefs({ notifications: { ...state.prefs.notifications } });
          syncScheduleSoon();
        },
        { signal: controller.signal },
      );

      view.addEventListener(
        'change',
        (event) => {
          if (event.target.matches('[data-notif-time]')) {
            const value = event.target.value;
            if (!value) return;
            state.prefs.notifications.time = value;
            savePrefs({ notifications: { ...state.prefs.notifications } });
            syncScheduleSoon();
            return;
          }
          if (event.target.matches('[data-backup-file]')) {
            const input = event.target;
            const file = input.files?.[0];
            input.value = '';
            handleImportFile(file);
          }
        },
        { signal: controller.signal },
      );

      // S'assure que le service worker est prêt pour un éventuel abonnement.
      getServiceWorkerRegistration().catch(() => {});

      return () => {
        window.clearTimeout(scheduleSyncTimer);
        controller.abort();
      };
    },
  };
}
