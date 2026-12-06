import {
  deleteSession,
  getAllSessions,
  getSession,
  updateSessionNotes,
} from '../db.js';
import {
  compareSessions,
  filterSessionsByPeriod,
  getPreviousSessionForTemplate,
  groupSessionsByMonth,
  sessionProgressSummary,
  sessionSetCount,
  weightProgress,
  globalProgressPercent,
} from '../domain.js';
import {
  formatDateLong,
  formatDateShort,
  formatNumber,
  formatSet,
  formatSignedPercent,
  formatWorkoutDuration,
  charteDate,
  compactDuration,
} from '../format.js';
import {
  confirmDialog,
  emptyState,
  escapeHtml,
  icon,
  openSheet,
  pageHeading,
  toast,
} from '../ui.js';
import { navigate } from '../nav.js';
import { openWorkoutPicker } from '../start-workout.js';

function historyCardHtml(session, sessions) {
  const previous = getPreviousSessionForTemplate(
    sessions,
    session.templateId,
    session,
  );
  const progress = weightProgress(session, previous);
  const trend = progress.positive
    ? `<span class="cv-trend is-up">${icon('arrowUpRight', { size: 15, strokeWidth: 2.2 })}${escapeHtml(progress.label)}</span>`
    : `<span class="cv-trend">${icon(progress.positive === false ? 'arrowUpRight' : 'timer', { size: 13, strokeWidth: 2, className: progress.positive === false ? 'is-down' : '' })}${escapeHtml(progress.label)}</span>`;
  return `<a class="cv-history-card card-link" href="#/history/${encodeURIComponent(session.id)}" aria-label="${escapeHtml(charteDate(session.finishedAt || session.startedAt))}, ${escapeHtml(session.templateName)}">
    <span class="cv-history-main">
      <span class="cv-history-date">${escapeHtml(charteDate(session.finishedAt || session.startedAt))}</span>
      <span class="cv-history-meta">
        <span class="cv-history-duration">${icon('clock', { size: 17, strokeWidth: 1.9 })}${escapeHtml(compactDuration(session.durationSec))}</span>
        ${trend}
      </span>
    </span>
    ${icon('chevronRight', { size: 22, strokeWidth: 2.2, className: 'cv-chevron' })}
  </a>`;
}

function listHtml(sessions, period, grouped = false) {
  const filtered = filterSessionsByPeriod(sessions, period);
  if (!filtered.length) {
    return emptyState({
      iconName: 'calendar',
      title: 'Aucune séance sur cette période',
      text: 'Change de filtre ou termine un entraînement pour remplir ton historique.',
    });
  }
  if (!grouped) {
    return `<div class="cv-history-cards">${filtered.map((session) => historyCardHtml(session, sessions)).join('')}</div>`;
  }
  return groupSessionsByMonth(filtered)
    .map(
      (group) => `<section class="history-group">
        <div class="month-heading">${escapeHtml(
          new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(group.date),
        )}</div>
        <div class="cv-history-cards">
          ${group.sessions.map((session) => historyCardHtml(session, sessions)).join('')}
        </div>
      </section>`,
    )
    .join('');
}

function bestOf(sessions, field, trackings) {
  let best = null;
  for (const session of sessions) {
    for (const exercise of session.exercises || []) {
      if (!trackings.includes(exercise.tracking)) continue;
      for (const set of exercise.sets || []) {
        const value = Number(set[field]) || 0;
        if (value > 0 && (!best || value > best.value)) {
          best = { value, name: exercise.shortName || exercise.name };
        }
      }
    }
  }
  return best;
}

function statsCardHtml(sessions) {
  const bestWeight = bestOf(sessions, 'weight', ['weight-reps']);
  const bestReps = bestOf(sessions, 'reps', ['weight-reps', 'reps']);
  const percent = globalProgressPercent(sessions);
  const percentLabel = percent === null
    ? '—'
    : `${percent >= 0 ? '+' : '−'}${formatNumber(Math.abs(Math.round(percent)), 0)}%`;
  const lower = (text) => (text ? text.charAt(0).toLowerCase() + text.slice(1) : '');
  return `<section class="cv-stats" aria-label="Tes stats">
    <header class="cv-stats-head">
      <span class="cv-stats-title">${icon('barsFilled', { size: 24 })}Tes stats</span>
      <a class="cv-stats-more" href="#/progress">Voir plus ${icon('arrowRight', { size: 16, strokeWidth: 2 })}</a>
    </header>
    <div class="cv-stats-grid">
      <div class="cv-stat">
        <strong class="tnum">${bestWeight ? `${escapeHtml(formatNumber(bestWeight.value, 2))} kg` : '—'}</strong>
        <span>Meilleur poids${bestWeight ? `<br>(${escapeHtml(lower(bestWeight.name))})` : ''}</span>
      </div>
      <div class="cv-stat">
        <strong class="tnum">${bestReps ? `${bestReps.value} reps` : '—'}</strong>
        <span>Meilleur score${bestReps ? `<br>(${escapeHtml(lower(bestReps.name))})` : ''}</span>
      </div>
      <div class="cv-stat">
        <strong class="tnum">${escapeHtml(percentLabel)}</strong>
        <span>Progression<br>globale</span>
      </div>
    </div>
  </section>`;
}

function historyHeadHtml() {
  return `<header class="cv-page-head">
    <h1>Historique</h1>
    <button type="button" class="cv-icon-plain" data-history-calendar aria-pressed="false" aria-label="Regrouper par mois">
      ${icon('calendarGrid', { size: 26, strokeWidth: 1.8 })}
    </button>
  </header>`;
}

export async function renderHistory() {
  const sessions = await getAllSessions();

  if (!sessions.length) {
    return {
      html: `<section class="page-enter cv-history">
        ${historyHeadHtml()}
        ${emptyState({
          iconName: 'history',
          title: 'Ton historique est vide',
          text: 'Chaque séance terminée sera conservée ici avec le détail des charges, des répétitions et tes notes.',
          action: `<button type="button" class="button button-primary" data-history-start>${icon('play', { size: 16 })} Commencer un workout</button>`,
        })}
      </section>`,
      mount(view) {
        view.querySelector('[data-history-start]')?.addEventListener('click', () => {
          openWorkoutPicker(sessions);
        });
      },
    };
  }

  const html = `<section class="page-enter cv-history">
    ${historyHeadHtml()}
    <div class="cv-filters" role="tablist" aria-label="Filtrer l’historique">
      <button type="button" class="cv-filter is-active" role="tab" aria-selected="true" data-filter="all">Toutes</button>
      <button type="button" class="cv-filter" role="tab" aria-selected="false" data-filter="3m">Derniers mois</button>
      <button type="button" class="cv-filter" role="tab" aria-selected="false" data-filter="year">Cette année</button>
    </div>
    <div class="history-list" data-history-list>${listHtml(sessions, 'all')}</div>
    ${statsCardHtml(sessions)}
  </section>`;

  return {
    html,
    mount(view) {
      const list = view.querySelector('[data-history-list]');
      let period = 'all';
      let grouped = false;
      view.querySelectorAll('[data-filter]').forEach((button) => {
        button.addEventListener('click', () => {
          view.querySelectorAll('[data-filter]').forEach((item) => {
            item.classList.toggle('is-active', item === button);
            item.setAttribute('aria-selected', item === button ? 'true' : 'false');
          });
          period = button.dataset.filter;
          list.innerHTML = listHtml(sessions, period, grouped);
        });
      });
      const calendar = view.querySelector('[data-history-calendar]');
      calendar?.addEventListener('click', () => {
        grouped = !grouped;
        calendar.setAttribute('aria-pressed', grouped ? 'true' : 'false');
        calendar.classList.toggle('is-active', grouped);
        list.innerHTML = listHtml(sessions, period, grouped);
      });
    },
  };
}

/* --------------------------------------------------------------------------
 * Détail
 * ------------------------------------------------------------------------ */

function volumeForExercise(exercise) {
  if (exercise.tracking === 'weight-reps') {
    return {
      value: (exercise.sets || []).reduce(
        (sum, set) => sum + (Number(set.weight) || 0) * (Number(set.reps) || 0),
        0,
      ),
      unit: 'kg',
    };
  }
  if (exercise.tracking === 'reps') {
    return {
      value: (exercise.sets || []).reduce((sum, set) => sum + (Number(set.reps) || 0), 0),
      unit: 'reps',
    };
  }
  if (exercise.tracking === 'duration') {
    return {
      value: (exercise.sets || []).reduce(
        (sum, set) => sum + (Number(set.durationSec) || 0),
        0,
      ),
      unit: 's',
    };
  }
  return {
    value: (exercise.sets || []).reduce(
      (sum, set) => sum + (Number(set.distanceM) || 0),
      0,
    ),
    unit: 'm',
  };
}

function exerciseDeltaBadge(exercise, comparison) {
  const info = comparison?.perExercise?.get(exercise.exerciseId);
  if (!info || info.previousValue === null || info.previousValue === undefined) {
    return '';
  }
  const total = volumeForExercise(exercise);
  if (!total.value) return '';
  const delta = info.delta || 0;
  if (Math.abs(delta) < 0.01) {
    return `<span class="exercise-volume">= ${escapeHtml(formatNumber(total.value, 0))} ${total.unit}</span>`;
  }
  const sign = delta > 0 ? '+' : '−';
  return `<span class="exercise-volume ${delta > 0 ? 'is-positive' : ''}">${sign}${escapeHtml(
    formatNumber(Math.abs(delta), 0),
  )} ${total.unit}</span>`;
}

function comparisonHtml(session, previous, comparison) {
  if (!previous) {
    return `<div class="comparison-banner">
      <div class="comparison-icon">${icon('trophy', { size: 18 })}</div>
      <div class="comparison-copy">
        <strong>Première séance de ce type</strong>
        <p>Cette séance devient ta référence. Les prochaines performances seront comparées automatiquement à celle-ci.</p>
      </div>
    </div>`;
  }
  const progression = sessionProgressSummary(session, previous);
  let detail = `Comparée à la séance du ${formatDateShort(previous.finishedAt)}`;
  if (comparison.volumePercent !== null) {
    detail = `Volume ${formatSignedPercent(comparison.volumePercent)} (${formatNumber(
      comparison.currentVolume,
      0,
    )} kg contre ${formatNumber(comparison.previousVolume, 0)} kg) · ${formatDateShort(
      previous.finishedAt,
    )}`;
  } else if (comparison.setsDelta !== null) {
    detail = `${comparison.setsDelta >= 0 ? '+' : '−'}${Math.abs(comparison.setsDelta)} série${
      Math.abs(comparison.setsDelta) > 1 ? 's' : ''
    } · ${formatDateShort(previous.finishedAt)}`;
  }
  return `<div class="comparison-banner">
    <div class="comparison-icon ${progression.positive ? '' : 'is-neutral'}">${icon('progress', { size: 18 })}</div>
    <div class="comparison-copy">
      <strong>${escapeHtml(progression.label)} ${progression.positive ? '· en progrès' : ''}</strong>
      <p>${escapeHtml(detail)}</p>
    </div>
  </div>`;
}

function notesBlockHtml(note) {
  return `<div class="detail-notes" data-notes-block>
    <div class="detail-notes-head">
      <span>Note de séance</span>
      <button type="button" class="text-button ${note ? '' : 'accent'}" data-action="edit-note">${note ? 'Modifier' : 'Ajouter'}</button>
    </div>
    ${note ? `<p>${escapeHtml(note)}</p>` : `<p style="color:var(--muted-dim)">Aucune note pour cette séance.</p>`}
  </div>`;
}

export async function renderHistoryDetail(sessionId) {
  const [session, sessions] = await Promise.all([getSession(sessionId), getAllSessions()]);

  if (!session) {
    return {
      html: `<section class="page-enter">
        <header class="back-header">
          <a class="back-link" href="#/history" aria-label="Retour à l’historique">${icon('arrowLeft', { size: 18 })}</a>
          <span class="back-title">Historique</span>
        </header>
        ${emptyState({
          iconName: 'alert',
          title: 'Séance introuvable',
          text: 'Cette séance n’existe pas ou a été supprimée.',
          action: `<a class="button button-secondary" href="#/history">Retour à l’historique</a>`,
        })}
      </section>`,
    };
  }

  const previous = getPreviousSessionForTemplate(sessions, session.templateId, session);
  const comparison = compareSessions(session, previous);
  const setCount = sessionSetCount(session);
  const exerciseCount = (session.exercises || []).length;

  const exercisesHtml = (session.exercises || [])
    .map((exercise) => {
      const totals = volumeForExercise(exercise);
      return `<article class="detail-exercise">
        <div class="detail-exercise-head">
          <div>
            <h3>${escapeHtml(exercise.name)}</h3>
            <p class="form-hint" style="margin-top:3px">${totals.value ? `${formatNumber(totals.value, 0)} ${totals.unit} au total` : ''}</p>
          </div>
          ${exerciseDeltaBadge(exercise, comparison)}
        </div>
        <div class="detail-sets">
          ${(exercise.sets || [])
            .map(
              (set, index) => `<div class="detail-set">
                <span class="detail-set-index">Série ${index + 1}</span>
                <span class="detail-set-value">${escapeHtml(formatSet(exercise, set))}</span>
              </div>`,
            )
            .join('')}
        </div>
      </article>`;
    })
    .join('');

  const html = `<section class="page-enter">
    <header class="back-header">
      <a class="back-link" href="#/history" aria-label="Retour à l’historique">${icon('arrowLeft', { size: 18 })}</a>
      <span class="back-title">Historique</span>
      <button type="button" class="icon-button" data-action="delete-session" aria-label="Supprimer cette séance">${icon(
        'trash',
        { size: 17 },
      )}</button>
    </header>

    <div class="detail-title-block">
      <p class="eyebrow">Séance</p>
      <h1>${escapeHtml(session.templateName)}</h1>
      <div class="detail-meta">
        <span>${icon('calendar', { size: 13 })} ${escapeHtml(formatDateLong(session.finishedAt))}</span>
        <span>${icon('clock', { size: 13 })} ${escapeHtml(formatWorkoutDuration(session.durationSec))}</span>
      </div>
    </div>

    <div class="history-stats-row">
      <div class="history-stat"><strong>${escapeHtml(formatWorkoutDuration(session.durationSec))}</strong><span>Durée</span></div>
      <div class="history-stat"><strong>${exerciseCount}</strong><span>Exercices</span></div>
      <div class="history-stat"><strong>${setCount}</strong><span>Séries</span></div>
    </div>

    ${comparisonHtml(session, previous, comparison)}

    <div class="detail-exercises">${exercisesHtml}</div>

    <div data-notes-container>${notesBlockHtml(session.notes)}</div>

    <div class="detail-actions">
      <button type="button" class="text-button" data-action="delete-session">${icon('trash', {
        size: 13,
      })} Supprimer cette séance</button>
    </div>
  </section>`;

  return {
    html,
    mount(view) {
      const controller = new AbortController();

      async function editNote() {
        const content = `
          <label class="form-label" for="edit-session-note">Note de séance</label>
          <textarea class="textarea" id="edit-session-note" maxlength="1000" placeholder="Sensations, technique, repères pour la prochaine fois…" data-note-text>${escapeHtml(
            session.notes || '',
          )}</textarea>
          <p class="form-hint">Cette note est facultative et ne modifie aucune performance.</p>
        `;
        const footer = `<button type="button" class="button button-primary button-block" data-save-note>Enregistrer la note</button>`;
        const sheet = openSheet({
          title: 'Note de séance',
          subtitle: formatDateShort(session.finishedAt),
          content,
          footer,
          onMount(wrapper, close) {
            wrapper.querySelector('[data-save-note]')?.addEventListener('click', async () => {
              const textarea = wrapper.querySelector('[data-note-text]');
              const button = wrapper.querySelector('[data-save-note]');
              button.disabled = true;
              button.textContent = 'Enregistrement…';
              try {
                const updated = await updateSessionNotes(session.id, textarea.value.trim());
                session.notes = updated.notes;
                const container = view.querySelector('[data-notes-container]');
                if (container) container.innerHTML = notesBlockHtml(session.notes);
                close();
                toast(session.notes ? 'Note enregistrée.' : 'Note supprimée.', {
                  tone: 'success',
                });
              } catch (error) {
                console.error(error);
                button.disabled = false;
                button.textContent = 'Enregistrer la note';
                toast('Impossible d’enregistrer la note.', { tone: 'error' });
              }
            });
          },
        });
        void sheet;
      }

      async function removeSession() {
        const confirmed = await confirmDialog({
          title: 'Supprimer cette séance ?',
          message:
            'Cette séance sera définitivement retirée de l’historique. Cette action est irréversible. Les autres séances ne sont pas concernées.',
          confirmLabel: 'Supprimer',
          cancelLabel: 'Annuler',
          danger: true,
          iconName: 'trash',
        });
        if (!confirmed) return;
        try {
          await deleteSession(session.id);
          navigate('history', '', { replace: true });
          toast('Séance supprimée.', { tone: 'default' });
        } catch (error) {
          console.error(error);
          toast('Impossible de supprimer la séance.', { tone: 'error' });
        }
      }

      view.addEventListener(
        'click',
        (event) => {
          const action = event.target.closest('[data-action]')?.dataset.action;
          if (action === 'edit-note') editNote();
          if (action === 'delete-session') removeSession();
        },
        { signal: controller.signal },
      );

      return () => controller.abort();
    },
  };
}
