/**
 * Démarrage / reprise d'une séance.
 * Un seul brouillon actif à la fois : il n'est remplacé qu'après confirmation.
 */

import {
  getActiveDraft,
  getAllSessions,
  getProgram,
  saveDraft,
} from './db.js';
import {
  createDraft,
  draftStats,
  nextTemplateId,
} from './domain.js';
import {
  formatTarget,
  formatWorkoutDuration,
} from './format.js';
import { confirmDialog, escapeHtml, icon, openSheet, toast } from './ui.js';
import { navigate } from './nav.js';
import { restTimer } from './rest-timer.js';

function exercisesHtml(template, exercisesById) {
  return template.exerciseIds
    .map((id, index) => {
      const exercise = exercisesById[id];
      if (!exercise) return '';
      return `<div class="program-exercise">
        <span class="program-exercise-index">${String(index + 1).padStart(2, '0')}</span>
        <span class="program-exercise-name">${escapeHtml(exercise.name)}</span>
        <span class="program-exercise-target">${escapeHtml(formatTarget(exercise))}</span>
      </div>`;
    })
    .join('');
}

function startButtonLabel(draft, templateId) {
  if (!draft) return 'Démarrer la séance';
  if (draft.templateId === templateId) return 'Reprendre la séance';
  return 'Remplacer la séance en cours';
}

export async function requestStartWorkout(templateId, { onBeforeStart } = {}) {
  const [{ templatesById, exercisesById }, sessions, currentDraft] = await Promise.all([
    getProgram(),
    getAllSessions(),
    getActiveDraft(),
  ]);
  const template = templatesById[templateId];
  if (!template) {
    toast('Séance introuvable.', { tone: 'error' });
    return;
  }

  const sameDraft = currentDraft?.templateId === templateId;
  const otherDraft = currentDraft && !sameDraft;
  const stats = currentDraft ? draftStats(currentDraft) : null;

  const statusHtml = sameDraft
    ? `<div class="notice" style="margin-bottom:16px">
        ${icon('info', { size: 17 })}
        <div>Une séance de ce type est déjà en cours. Reprends-la pour ne rien perdre.</div>
      </div>`
    : otherDraft
      ? `<div class="notice notice-danger" style="margin-bottom:16px">
          ${icon('alert', { size: 17 })}
          <div>Ta séance <strong>${escapeHtml(currentDraft.templateName)}</strong> est en cours (${stats.validatedSets}/${stats.totalSets} ${
            stats.totalSets > 1 ? 'séries validées' : 'série validée'
          }). Elle sera abandonnée si tu démarres cette séance.</div>
        </div>`
      : '';

  const content = `
    ${statusHtml}
    <div class="exercise-facts" style="margin-top:0;margin-bottom:16px">
      <div class="exercise-fact">
        <span class="exercise-fact-icon">${icon('dumbbell', { size: 16 })}</span>
        <span class="exercise-fact-value">${template.exerciseIds.length}</span>
        <span class="exercise-fact-label">exercices</span>
      </div>
      <div class="exercise-fact">
        <span class="exercise-fact-icon">${icon('target', { size: 16 })}</span>
        <span class="exercise-fact-value">${escapeHtml(template.focus[0])}</span>
        <span class="exercise-fact-label">dominante</span>
      </div>
      <div class="exercise-fact">
        <span class="exercise-fact-icon">${icon('clock', { size: 16 })}</span>
        <span class="exercise-fact-value">60–85</span>
        <span class="exercise-fact-label">minutes</span>
      </div>
    </div>
    <p class="form-label">Déroulé de la séance</p>
    <div class="program-exercise-list" style="margin-top:0">
      ${exercisesHtml(template, exercisesById)}
    </div>
    <div class="program-note">
      ${escapeHtml(template.warmup)}
    </div>
  `;

  const footer = `
    <button type="button" class="button button-primary button-block" data-start>
      ${sameDraft ? icon('play', { size: 16 }) : icon('play', { size: 16 })}
      ${escapeHtml(startButtonLabel(currentDraft, templateId))}
    </button>
    ${sameDraft ? `<p class="form-hint" style="text-align:center;margin:0">Séance en cours · ${formatWorkoutDuration((Date.now() - new Date(currentDraft.startedAt).getTime()) / 1000)}</p>` : ''}
  `;

  const sheet = openSheet({
    title: template.name,
    subtitle: template.focus.join(' · '),
    content,
    footer,
    onMount(wrapper, close) {
      wrapper.querySelector('[data-start]')?.addEventListener('click', async () => {
        const button = wrapper.querySelector('[data-start]');
        if (button.disabled) return;
        if (sameDraft) {
          close();
          window.location.hash = `#/workout/${templateId}`;
          return;
        }
        if (otherDraft) {
          const confirmed = await confirmDialog({
            title: 'Abandonner la séance en cours ?',
            message: `La séance « ${currentDraft.templateName} » en cours sera supprimée. Ton historique déjà enregistré n’est pas concerné.`,
            confirmLabel: 'Abandonner et continuer',
            cancelLabel: 'Revenir',
            danger: true,
            iconName: 'alert',
          });
          if (!confirmed) {
            return;
          }
          close();
        } else {
          close();
        }
        button.disabled = true;
        try {
          onBeforeStart?.();
          const freshSessions = await getAllSessions();
          const draft = createDraft({
            template,
            exercises: template.exerciseIds.map((id) => exercisesById[id]).filter(Boolean),
            sessions: freshSessions,
          });
          await saveDraft(draft);
          restTimer.clear();
          navigate('workout', templateId);
        } catch (error) {
          console.error(error);
          button.disabled = false;
          toast('Impossible de démarrer la séance. Réessaie.', { tone: 'error' });
        }
      });
    },
  });
  return sheet;
}

const PICKER_ICONS = ['dumbbell', 'pullup', 'lunge'];

export async function openWorkoutPicker(sessions) {
  const { templatesById } = await getProgram();
  const recommended = nextTemplateId(sessions);

  const content = `
    <div class="cv-session-list cv-picker">
      ${['A', 'B', 'C']
        .map((id) => templatesById[id])
        .filter(Boolean)
        .map((template, index) => {
          const iconName = PICKER_ICONS[index] || 'dumbbell';
          const glyph = iconName === 'dumbbell'
            ? icon('dumbbell', { size: 40, filled: true })
            : icon(iconName, { size: 34, strokeWidth: 2 });
          const isRecommended = template.id === recommended;
          return `<button type="button" class="cv-session" data-pick="${template.id}" aria-label="${escapeHtml(template.name)}${isRecommended ? ', suivante' : ''}">
            <span class="cv-session-icon">${glyph}</span>
            <span class="cv-session-main">
              <span class="cv-session-name">${escapeHtml(template.name)}</span>
              <span class="cv-session-sub">${isRecommended ? '<span class="cv-next-tag">Suivante</span> · ' : ''}${template.exerciseIds.length} exercices</span>
            </span>
            ${icon('chevronRight', { size: 22, strokeWidth: 2.2, className: 'cv-chevron' })}
          </button>`;
        })
        .join('')}
    </div>
  `;

  const sheet = openSheet({
    title: 'Commencer un workout',
    subtitle: 'Choisis ta séance.',
    content,
    onMount(wrapper, close) {
      wrapper.querySelectorAll('[data-pick]').forEach((button) => {
        button.addEventListener('click', () => {
          const id = button.dataset.pick;
          close();
          window.setTimeout(() => requestStartWorkout(id), 240);
        });
      });
    },
  });
  return sheet;
}
