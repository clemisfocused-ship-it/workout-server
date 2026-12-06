import {
  deleteActiveDraft,
  getAllSessions,
  getActiveDraft,
  getPreferences,
  getProfile,
  getProgram,
} from '../db.js';
import { avatarHtml, openProfileSheet } from '../profile.js';
import { restTimer } from '../rest-timer.js';
import { nextPlannedSession, nextSessionLabel, normalizePlanning } from '../planning.js';
import {
  draftStats,
  getPreviousSessionForTemplate,
  nextTemplateId,
  sessionProgressSummary,
  weightProgress,
} from '../domain.js';
import {
  formatDateShort,
  greeting,
  charteDate,
  compactDuration,
} from '../format.js';
import {
  confirmDialog,
  escapeHtml,
  icon,
  toast,
} from '../ui.js';
import { navigate } from '../nav.js';
import { openWorkoutPicker, requestStartWorkout } from '../start-workout.js';

function sessionYearLabel(value) {
  return charteDate(value);
}

export async function renderHome() {
  const [{ templatesById }, sessions, draft, profile, prefs] = await Promise.all([
    getProgram(),
    getAllSessions(),
    getActiveDraft(),
    getProfile(),
    getPreferences(),
  ]);
  const planning = normalizePlanning(prefs.notifications);
  if (sessions[0]) {
    const d = new Date(sessions[0].finishedAt);
    planning.lastSessionDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const nextPlanned = nextPlannedSession(planning);

  const recommendedId = nextTemplateId(sessions);
  const lastSession = sessions[0] || null;
  const previousSame = lastSession
    ? getPreviousSessionForTemplate(sessions, lastSession.templateId, lastSession)
    : null;
  const progression = lastSession
    ? sessionProgressSummary(lastSession, previousSame)
    : null;
  const draftInfo = draft ? draftStats(draft) : null;

  const resumeCard =
    draft && draftInfo
      ? `<section class="resume-card" aria-label="Séance en cours">
          <div class="resume-top">
            <span class="live-label"><span class="live-dot"></span>Séance en cours</span>
            <span class="previous-date">${escapeHtml(formatDateShort(draft.startedAt))}</span>
          </div>
          <div class="resume-name">${escapeHtml(
            draft.templateName,
          )}</div>
          <p class="resume-meta">${draftInfo.validatedSets} série${draftInfo.validatedSets > 1 ? 's' : ''} validée${draftInfo.validatedSets > 1 ? 's' : ''} sur ${draftInfo.totalSets} · ${draftInfo.exercises} exercices</p>
          <div class="resume-progress">
            <div class="progress-track"><div class="progress-fill" style="width:${Math.max(2, Math.round(draftInfo.progress))}%"></div></div>
            <span>${Math.round(draftInfo.progress)} %</span>
          </div>
          <div class="resume-footer">
            <a class="button button-primary" href="#/workout/${encodeURIComponent(draft.templateId)}">
              Reprendre la séance ${icon('arrowRight', { size: 17 })}
            </a>
            <button type="button" class="text-button danger cv-abandon" data-abandon-draft>Abandonner la séance</button>
          </div>
        </section>`
      : '';

  const lastSessionCard = `<a href="${lastSession ? `#/history/${encodeURIComponent(lastSession.id)}` : '#/history'}" class="cv-last card-link" aria-label="Voir la dernière séance">
      <div class="cv-last-head">
        <div>
          <div class="cv-last-title">Dernière séance</div>
          <div class="cv-last-date">${escapeHtml(lastSession ? sessionYearLabel(lastSession.finishedAt) : 'Aucune séance pour l’instant')}</div>
        </div>
        ${icon('chevronRight', { size: 22, strokeWidth: 2.2, className: 'cv-chevron' })}
      </div>
      <div class="cv-last-metrics">
        <div class="cv-last-metric">
          ${icon('barsFilled', { size: 22 })}
          <span class="cv-last-value tnum">${escapeHtml(lastSession ? compactDuration(lastSession.durationSec) : '—')}</span>
          <span class="cv-last-label">Durée</span>
        </div>
        <span class="cv-last-divider" aria-hidden="true"></span>
        <div class="cv-last-metric">
          ${icon('dumbbellTilt', { size: 22 })}
          <span class="cv-last-value tnum">${escapeHtml(lastSession ? weightProgress(lastSession, previousSame).label : '—')}</span>
          <span class="cv-last-label">Progression</span>
        </div>
      </div>
    </a>`;

  const SESSION_ICONS = ['dumbbell', 'pullup', 'lunge'];
  const sessionCards = ['A', 'B', 'C']
    .map((id) => templatesById[id])
    .filter(Boolean)
    .map((template, index) => {
      const iconName = SESSION_ICONS[index] || 'dumbbell';
      const glyph = iconName === 'dumbbell'
        ? icon('dumbbell', { size: 40, filled: true })
        : icon(iconName, { size: 34, strokeWidth: 2 });
      return `<button type="button" class="cv-session" data-start-session="${template.id}" aria-label="Séance ${template.code}, ${escapeHtml(template.name)}${template.id === recommendedId ? ', suivante' : ''}">
        <span class="cv-session-icon">${glyph}</span>
        <span class="cv-session-main">
          <span class="cv-session-name">${escapeHtml(template.name)}</span>
          <span class="cv-session-sub">${template.exerciseIds.length} exercices</span>
        </span>
        ${icon('chevronRight', { size: 22, strokeWidth: 2.2, className: 'cv-chevron' })}
      </button>`;
    })
    .join('');

  const html = `<section class="home-page cv-home page-enter">
    <header class="cv-home-head">
      <div>
        <h1 class="cv-hello">${escapeHtml(greeting())} !</h1>
        <p class="cv-hello-sub">${escapeHtml(
          draft ? 'Ta séance est en cours.' : 'Prêt à t’entraîner ?',
        )} <span aria-hidden="true">💪</span></p>
      </div>
      <button type="button" class="cv-avatar-button" data-open-profile aria-label="Ouvrir mon profil">
        ${avatarHtml(profile, 44)}
      </button>
    </header>

    <div class="cv-chips">
    <div class="cv-total" aria-label="${sessions.length} séance${sessions.length > 1 ? 's' : ''} réalisée${sessions.length > 1 ? 's' : ''} au total">
      ${icon('trophy', { size: 18, strokeWidth: 1.9 })}
      <strong class="tnum">${sessions.length}</strong>
      <span>séance${sessions.length > 1 ? 's' : ''} au total</span>
    </div>
    <a class="cv-total cv-next-plan" href="#/planning" aria-label="Planning : ${escapeHtml(nextPlanned ? `prochaine séance ${nextSessionLabel(nextPlanned)}` : 'choisir mes jours')}">
      ${icon('calendar', { size: 17, strokeWidth: 1.9 })}
      <span>${escapeHtml(nextPlanned ? nextSessionLabel(nextPlanned) : 'Planifier')}</span>
    </a>
    </div>

    ${resumeCard}
    ${lastSessionCard}

    <h2 class="cv-section-title">Mes séances</h2>
    <div class="cv-session-list">${sessionCards}</div>

    <button type="button" class="cv-cta" data-open-picker>
      ${icon('play', { size: 20 })} Commencer un workout
    </button>
  </section>`;

  return {
    html,
    mount(view) {
      view.querySelector('[data-open-profile]')?.addEventListener('click', () =>
        openProfileSheet({ onChange: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }),
      );
      view.querySelector('[data-abandon-draft]')?.addEventListener('click', async () => {
        const confirmed = await confirmDialog({
          title: 'Abandonner la séance ?',
          message:
            'La séance en cours sera supprimée et ne comptera pas dans ton historique ni dans tes statistiques.',
          confirmLabel: 'Abandonner',
          cancelLabel: 'Garder la séance',
          danger: true,
          iconName: 'trash',
        });
        if (!confirmed) return;
        try {
          await deleteActiveDraft();
          restTimer.clear();
          toast('Séance abandonnée. Elle ne compte pas.', { tone: 'default' });
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (error) {
          console.error(error);
          toast('Impossible d’abandonner la séance.', { tone: 'error' });
        }
      });
      view.querySelector('[data-open-picker]')?.addEventListener('click', () => openWorkoutPicker(sessions));
      view.querySelectorAll('[data-start-session]').forEach((button) => {
        button.addEventListener('click', () => requestStartWorkout(button.dataset.startSession));
      });
    },
  };
}
