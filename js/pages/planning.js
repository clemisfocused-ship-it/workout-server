import { getPreferences, updatePreferences } from '../db.js';
import {
  BEFORE_OPTIONS,
  DAYS,
  MAX_REMINDERS,
  dayInfo,
  formatOffset,
  nextPlannedSession,
  nextSessionLabel,
  normalizePlanning,
  notificationsForDay,
} from '../planning.js';
import {
  disableNotifications,
  enableNotifications,
  getPushState,
  sendTestNotification,
  updateNotificationSchedule,
} from '../push.js';
import { escapeHtml, icon, toast } from '../ui.js';
import { goBack } from '../nav.js';

function daysSection(planning) {
  const count = planning.days.length;
  return `<section class="cv-plan-card">
    <div class="cv-plan-card-head">
      <h2>Jours d’entraînement</h2>
      <span>${count} séance${count > 1 ? 's' : ''} / semaine</span>
    </div>
    <div class="cv-plan-days" role="group" aria-label="Jours d’entraînement">
      ${DAYS.map((day) => {
        const on = planning.days.includes(day.value);
        return `<button type="button" class="cv-plan-day ${on ? 'is-on' : ''}" data-day="${day.value}" aria-pressed="${on}" aria-label="${day.long}">
          <span>${day.mid}</span>
          <i aria-hidden="true">${on ? icon('dumbbell', { size: 16, filled: true }) : ''}</i>
        </button>`;
      }).join('')}
    </div>
  </section>`;
}

function timesSection(planning) {
  if (!planning.days.length) return '';
  const ordered = DAYS.filter((day) => planning.days.includes(day.value));
  const rows = planning.sameTime
    ? `<label class="cv-plan-time-row">
        <span>Tous les jours</span>
        <input type="time" class="cv-plan-time" value="${planning.time}" data-time="all" />
      </label>`
    : ordered
        .map(
          (day) => `<label class="cv-plan-time-row">
            <span>${day.long}</span>
            <input type="time" class="cv-plan-time" value="${planning.times[day.value] || planning.time}" data-time="${day.value}" />
          </label>`,
        )
        .join('');
  return `<section class="cv-plan-card">
    <div class="cv-plan-card-head">
      <h2>Heure de la séance</h2>
    </div>
    <button type="button" class="cv-plan-switch-row" data-same-time aria-pressed="${planning.sameTime}">
      <span>Même heure tous les jours</span>
      <span class="switch ${planning.sameTime ? 'is-on' : ''}" aria-hidden="true"><span class="switch-thumb"></span></span>
    </button>
    <div class="cv-plan-times">${rows}</div>
  </section>`;
}

function reminderRow(reminder, index) {
  if (reminder.kind === 'day') {
    return `<div class="cv-plan-reminder">
      <span class="cv-plan-reminder-icon">${icon('bell', { size: 18 })}</span>
      <span class="cv-plan-reminder-main">
        <strong>Le jour même</strong>
      </span>
      <input type="time" class="cv-plan-time" value="${reminder.time}" data-reminder-time="${index}" aria-label="Heure du rappel" />
      <button type="button" class="cv-plan-remove" data-remove="${index}" aria-label="Supprimer ce rappel">${icon('x', { size: 16 })}</button>
    </div>`;
  }
  return `<div class="cv-plan-reminder">
    <span class="cv-plan-reminder-icon">${icon('timer', { size: 18 })}</span>
    <span class="cv-plan-reminder-main">
      <strong>${reminder.minutes ? 'Avant' : 'Début'}</strong>
    </span>
    <select class="cv-plan-select" data-reminder-offset="${index}" aria-label="Délai avant la séance">
      ${BEFORE_OPTIONS.map(
        (value) => `<option value="${value}" ${value === reminder.minutes ? 'selected' : ''}>${escapeHtml(value ? formatOffset(value) : 'À l’heure')}</option>`,
      ).join('')}
    </select>
    <button type="button" class="cv-plan-remove" data-remove="${index}" aria-label="Supprimer ce rappel">${icon('x', { size: 16 })}</button>
  </div>`;
}

function remindersSection(planning) {
  const full = planning.reminders.length >= MAX_REMINDERS;
  return `<section class="cv-plan-card">
    <div class="cv-plan-card-head">
      <h2>Rappels</h2>
      <span>${planning.reminders.length} notif${planning.reminders.length > 1 ? 's' : ''} par séance</span>
    </div>
    <div class="cv-plan-reminders">
      ${planning.reminders.length ? planning.reminders.map(reminderRow).join('') : '<p class="cv-plan-empty">Aucun rappel : tu ne recevras pas de notification.</p>'}
    </div>
    <div class="cv-plan-add">
      <button type="button" class="cv-plan-add-btn" data-add="day" ${full ? 'disabled' : ''}>${icon('plus', { size: 16, strokeWidth: 2.2 })} Le jour même</button>
      <button type="button" class="cv-plan-add-btn" data-add="before" ${full ? 'disabled' : ''}>${icon('plus', { size: 16, strokeWidth: 2.2 })} Avant la séance</button>
    </div>
    ${full ? `<p class="form-hint">${MAX_REMINDERS} rappels maximum par séance.</p>` : ''}
  </section>`;
}

function previewSection(planning) {
  const next = nextPlannedSession(planning);
  if (!next) {
    return `<section class="cv-plan-card"><div class="cv-plan-card-head"><h2>Aperçu</h2></div><p class="cv-plan-empty">Choisis au moins un jour pour voir tes prochaines notifications.</p></section>`;
  }
  const items = notificationsForDay(planning, next.day);
  return `<section class="cv-plan-card">
    <div class="cv-plan-card-head">
      <h2>Aperçu</h2>
      <span>${escapeHtml(nextSessionLabel(next))}</span>
    </div>
    <div class="cv-plan-preview">
      ${
        items.length
          ? items
              .map(
                (item) => `<div class="cv-notif">
                  <span class="cv-notif-icon">${icon('dumbbell', { size: 18, filled: true })}</span>
                  <span class="cv-notif-main">
                    <span class="cv-notif-top"><strong>WORKOUT</strong><time>${item.previousDay ? `veille · ${item.atLabel}` : item.atLabel}</time></span>
                    <span class="cv-notif-title">${escapeHtml(item.title)}</span>
                    <span class="cv-notif-body">${escapeHtml(item.body)}</span>
                  </span>
                </div>`,
              )
              .join('')
          : '<p class="cv-plan-empty">Aucun rappel configuré.</p>'
      }
    </div>
  </section>`;
}

function pushSection(state) {
  const { pushState, planning, busy } = state;
  const active = Boolean(planning.enabled && pushState.subscribed);
  let note = '';
  let control = '';
  if (!pushState.configured) {
    note = 'Ton planning est enregistré. Pour recevoir les notifications sur l’iPhone, le petit serveur push (dossier <code>server/</code>) doit être déployé et renseigné dans <code>js/config.js</code>.';
  } else if (pushState.needsInstall) {
    note = 'Sur iPhone, ajoute d’abord WORKOUT à l’écran d’accueil (Safari → Partager → Sur l’écran d’accueil). Les notifications ne marchent que dans l’app installée (iOS 16.4+).';
  } else if (!pushState.supported) {
    note = 'Ce navigateur ne prend pas en charge les notifications push.';
  } else if (pushState.permission === 'denied') {
    note = 'Notifications bloquées : Réglages iPhone → Notifications → WORKOUT → Autoriser.';
  } else {
    control = `<button type="button" class="cv-plan-switch-row" data-toggle-push aria-pressed="${active}" ${busy ? 'disabled' : ''}>
        <span>Recevoir les notifications</span>
        <span class="switch ${active ? 'is-on' : ''}" aria-hidden="true"><span class="switch-thumb"></span></span>
      </button>
      ${active ? `<button type="button" class="button button-secondary button-small cv-plan-test" data-test-push ${state.testing ? 'disabled' : ''}>${state.testing ? 'Envoi…' : 'Envoyer une notification test'}</button>` : ''}`;
    note = active
      ? 'Les rappels arrivent même quand l’app est fermée. Pas de rappel si ta séance du jour est déjà enregistrée.'
      : 'Active-les pour être prévenu selon ton planning.';
  }
  return `<section class="cv-plan-card">
    <div class="cv-plan-card-head">
      <h2>Notifications</h2>
      <span class="cv-plan-status ${active ? 'is-on' : ''}"><span class="status-dot"></span>${active ? 'Actives' : pushState.configured ? 'Inactives' : 'Serveur non configuré'}</span>
    </div>
    ${control}
    <p class="cv-plan-note">${note}</p>
  </section>`;
}

function pageHtml(state) {
  return `<section class="page-enter cv-planning">
    <header class="cv-plan-head">
      <button type="button" class="cv-icon-plain" data-back aria-label="Retour">${icon('arrowLeft', { size: 26, strokeWidth: 2.2 })}</button>
      <h1>Planning</h1>
    </header>
    ${daysSection(state.planning)}
    ${timesSection(state.planning)}
    ${remindersSection(state.planning)}
    ${previewSection(state.planning)}
    ${pushSection(state)}
  </section>`;
}

export async function renderPlanning() {
  const prefs = await getPreferences();
  let pushState = { configured: false, supported: false, permission: 'unsupported', subscribed: false };
  try {
    pushState = await getPushState();
  } catch {
    /* l'écran reste utilisable sans push */
  }
  const state = {
    planning: normalizePlanning(prefs.notifications),
    pushState,
    busy: false,
    testing: false,
  };

  return {
    html: pageHtml(state),
    mount(view) {
      const controller = new AbortController();
      let syncTimer = null;

      function refresh() {
        const y = window.scrollY;
        view.innerHTML = pageHtml(state);
        window.scrollTo({ top: y, behavior: 'auto' });
      }

      async function save({ rerender = true } = {}) {
        state.planning = normalizePlanning(state.planning);
        try {
          await updatePreferences({ notifications: state.planning });
        } catch (error) {
          console.error(error);
          toast('Impossible d’enregistrer le planning.', { tone: 'error' });
        }
        if (rerender) refresh();
        if (state.planning.enabled && state.pushState.subscribed) {
          window.clearTimeout(syncTimer);
          syncTimer = window.setTimeout(() => {
            updateNotificationSchedule(state.planning).catch((error) => {
              console.error(error);
              toast('Planning enregistré, mais le serveur n’a pas pu être synchronisé.', { tone: 'error' });
            });
          }, 600);
        }
      }

      async function togglePush() {
        if (state.busy) return;
        state.busy = true;
        refresh();
        const active = state.planning.enabled && state.pushState.subscribed;
        try {
          if (active) {
            await disableNotifications();
            state.planning.enabled = false;
            toast('Notifications désactivées.', { tone: 'default' });
          } else {
            await enableNotifications(state.planning);
            state.planning.enabled = true;
            toast('Notifications activées selon ton planning.', { tone: 'success' });
          }
          await updatePreferences({ notifications: normalizePlanning(state.planning) });
          state.pushState = await getPushState();
        } catch (error) {
          console.error(error);
          toast(error.message || 'Action impossible pour le moment.', { tone: 'error', duration: 6000 });
        } finally {
          state.busy = false;
          refresh();
        }
      }

      view.addEventListener(
        'click',
        (event) => {
          const target = event.target;
          if (target.closest('[data-back]')) {
            goBack('settings');
            return;
          }
          const day = target.closest('[data-day]');
          if (day) {
            const value = Number(day.dataset.day);
            const days = state.planning.days.includes(value)
              ? state.planning.days.filter((item) => item !== value)
              : [...state.planning.days, value];
            state.planning.days = days;
            if (!state.planning.times[value]) state.planning.times[value] = state.planning.time;
            save();
            return;
          }
          if (target.closest('[data-same-time]')) {
            state.planning.sameTime = !state.planning.sameTime;
            if (state.planning.sameTime) {
              for (const key of Object.keys(state.planning.times)) state.planning.times[key] = state.planning.time;
            }
            save();
            return;
          }
          const remove = target.closest('[data-remove]');
          if (remove) {
            state.planning.reminders.splice(Number(remove.dataset.remove), 1);
            save();
            return;
          }
          const add = target.closest('[data-add]');
          if (add) {
            const existing = state.planning.reminders;
            if (add.dataset.add === 'day') {
              const candidates = ['08:00', '09:00', '12:00', '07:00', '10:00', '13:00', '16:00'];
              const time = candidates.find((value) => !existing.some((r) => r.kind === 'day' && r.time === value)) || '11:00';
              existing.push({ kind: 'day', time });
            } else {
              const minutes = [30, 60, 15, 120, 10, 0, 45, 90, 5, 180, 240].find(
                (value) => !existing.some((r) => r.kind === 'before' && r.minutes === value),
              );
              if (minutes === undefined) return;
              existing.push({ kind: 'before', minutes });
            }
            save();
            return;
          }
          if (target.closest('[data-toggle-push]')) {
            togglePush();
            return;
          }
          if (target.closest('[data-test-push]')) {
            state.testing = true;
            refresh();
            sendTestNotification(state.planning)
              .then(() => toast('Notification test envoyée.', { tone: 'success' }))
              .catch((error) => toast(error.message || 'Échec de l’envoi du test.', { tone: 'error' }))
              .finally(() => {
                state.testing = false;
                refresh();
              });
          }
        },
        { signal: controller.signal },
      );

      view.addEventListener(
        'change',
        (event) => {
          const target = event.target;
          if (target.matches('[data-time]')) {
            if (!target.value) return;
            if (target.dataset.time === 'all') {
              state.planning.time = target.value;
              for (const key of Object.keys(state.planning.times)) state.planning.times[key] = target.value;
            } else {
              state.planning.times[target.dataset.time] = target.value;
            }
            save();
          } else if (target.matches('[data-reminder-time]')) {
            if (!target.value) return;
            state.planning.reminders[Number(target.dataset.reminderTime)].time = target.value;
            save();
          } else if (target.matches('[data-reminder-offset]')) {
            state.planning.reminders[Number(target.dataset.reminderOffset)].minutes = Number(target.value);
            save();
          }
        },
        { signal: controller.signal },
      );

      return () => {
        window.clearTimeout(syncTimer);
        controller.abort();
      };
    },
  };
}

export { dayInfo };
