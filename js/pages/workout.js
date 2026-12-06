import {
  completeDraft,
  deleteActiveDraft,
  getActiveDraft,
  getPreferences,
  getProgram,
  saveDraft,
  updatePreferences,
} from '../db.js';
import {
  addSet,
  buildSessionFromDraft,
  draftStats,
  isSetComplete,
  normalizeDraft,
  removeLastSet,
  setDelta,
  updateSetField,
  validateSet,
} from '../domain.js';
import {
  formatDateShort,
  formatElapsed,
  formatSet,
  formatTimer,
  formatWorkoutDuration,
} from '../format.js';
import {
  confirmDialog,
  emptyState,
  escapeHtml,
  icon,
  muscleFigure,
  openSheet,
  toast,
} from '../ui.js';
import { navigate } from '../nav.js';
import { restTimer } from '../rest-timer.js';
import { syncPlanningAfterSession } from '../planning.js';

/* --------------------------------------------------------------------------
 * Fragments HTML
 * ------------------------------------------------------------------------ */

function plannedSetsLabel(exercise) {
  if (!exercise) return '—';
  return exercise.setsMin === exercise.setsMax
    ? String(exercise.setsMin)
    : `${exercise.setsMin}–${exercise.setsMax}`;
}

function repFact(exercise) {
  if (!exercise) return { value: '—', label: '' };
  const range =
    exercise.repsMin === exercise.repsMax
      ? String(exercise.repsMin)
      : `${exercise.repsMin}–${exercise.repsMax}`;
  if (exercise.tracking === 'duration') return { value: range, label: 'secondes' };
  if (exercise.repsUnit === 'm') return { value: range, label: 'mètres' };
  return {
    value: range,
    label: exercise.per ? `reps / ${exercise.per}` : 'répétitions',
  };
}

function hasNumber(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
}

function displayInputNumber(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace('.', ',');
}

function stepperInput({
  exerciseIndex,
  setIndex,
  field,
  label,
  suffix = '',
  value,
  step,
  placeholder = '—',
  inputLabel,
}) {
  return `<div class="metric-field">
    <div class="metric-label">${escapeHtml(label)}${suffix ? `<span>${escapeHtml(suffix)}</span>` : ''}</div>
    <div class="stepper">
      <button type="button" class="stepper-button" data-action="step" data-ei="${exerciseIndex}" data-si="${setIndex}" data-field="${field}" data-delta="${-step}" aria-label="Diminuer ${escapeHtml(inputLabel || label)}">
        ${icon('minus', { size: 16 })}
      </button>
      <input
        type="text"
        inputmode="decimal"
        pattern="[0-9]*[.,]?[0-9]*"
        value="${escapeHtml(displayInputNumber(value))}"
        placeholder="${escapeHtml(placeholder)}"
        data-input
        data-ei="${exerciseIndex}"
        data-si="${setIndex}"
        data-field="${field}"
        aria-label="${escapeHtml(inputLabel || label)}, série ${setIndex + 1}"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="done"
      />
      <button type="button" class="stepper-button" data-action="step" data-ei="${exerciseIndex}" data-si="${setIndex}" data-field="${field}" data-delta="${step}" aria-label="Augmenter ${escapeHtml(inputLabel || label)}">
        ${icon('plus', { size: 16 })}
      </button>
    </div>
  </div>`;
}

function setFieldsHtml(exercise, exerciseIndex, setIndex, set) {
  if (exercise.tracking === 'weight-reps') {
    return `<div class="set-fields fields-2">
      ${stepperInput({
        exerciseIndex,
        setIndex,
        field: 'weight',
        label: 'Poids',
        suffix: 'kg',
        value: set.weight,
        step: exercise.weightStep || 2.5,
        inputLabel: 'le poids',
      })}
      ${stepperInput({
        exerciseIndex,
        setIndex,
        field: 'reps',
        label: 'Répétitions',
        suffix: exercise.per ? `/ ${exercise.per}` : '',
        value: set.reps,
        step: 1,
        inputLabel: 'les répétitions',
      })}
    </div>`;
  }
  if (exercise.tracking === 'reps') {
    return `<div class="set-fields fields-1">
      ${stepperInput({
        exerciseIndex,
        setIndex,
        field: 'reps',
        label: 'Répétitions',
        suffix: exercise.per ? `/ ${exercise.per}` : '',
        value: set.reps,
        step: 1,
        inputLabel: 'les répétitions',
      })}
    </div>`;
  }
  if (exercise.tracking === 'duration') {
    return `<div class="set-fields fields-1">
      ${stepperInput({
        exerciseIndex,
        setIndex,
        field: 'durationSec',
        label: 'Durée',
        suffix: 'secondes',
        value: set.durationSec,
        step: 5,
        inputLabel: 'la durée',
      })}
    </div>`;
  }
  return `<div class="set-fields fields-2">
    ${stepperInput({
      exerciseIndex,
      setIndex,
      field: 'weight',
      label: 'Poids',
      suffix: 'kg',
      value: set.weight,
      step: exercise.weightStep || 2.5,
      inputLabel: 'le poids',
    })}
    ${stepperInput({
      exerciseIndex,
      setIndex,
      field: 'distanceM',
      label: 'Distance',
      suffix: 'm',
      value: set.distanceM,
      step: 5,
      inputLabel: 'la distance',
    })}
  </div>`;
}

function previousBlock(exercise, definition) {
  if (!exercise.previous || !exercise.previous.sets.length) {
    return `<div class="previous-block">
      <div class="previous-label-row"><span class="previous-label">Dernière performance</span></div>
      <p class="previous-none">Aucune performance enregistrée. Renseigne tes valeurs puis valide chaque série.</p>
    </div>`;
  }
  return `<div class="previous-block">
    <div class="previous-label-row">
      <span class="previous-label">Dernière fois · <strong>${escapeHtml(formatDateShort(exercise.previous.date))}</strong></span>
    </div>
    <div class="previous-sets">
      ${exercise.previous.sets
        .map(
          (set, index) =>
            `<span class="previous-chip"><b>S${index + 1}</b>${escapeHtml(formatSet(definition || exercise, set, { compact: true }))}</span>`,
        )
        .join('')}
    </div>
  </div>`;
}

function exerciseFactsHtml(definition) {
  const reps = repFact(definition);
  return `<div class="exercise-facts">
    <div class="exercise-fact">
      <span class="exercise-fact-icon">${icon('dumbbell', { size: 16 })}</span>
      <span class="exercise-fact-value">${escapeHtml(plannedSetsLabel(definition))}</span>
      <span class="exercise-fact-label">séries</span>
    </div>
    <div class="exercise-fact">
      <span class="exercise-fact-icon">${icon('reset', { size: 16 })}</span>
      <span class="exercise-fact-value">${escapeHtml(reps.value)}</span>
      <span class="exercise-fact-label">${escapeHtml(reps.label)}</span>
    </div>
    <div class="exercise-fact">
      <span class="exercise-fact-icon">${icon('clock', { size: 16 })}</span>
      <span class="exercise-fact-value">${escapeHtml(definition?.restLabel || '—')}</span>
      <span class="exercise-fact-label">repos</span>
    </div>
  </div>`;
}

function setRowsHtml(draftExercise, definition, exerciseIndex) {
  return draftExercise.sets
    .map((set, setIndex) => {
      const previousSet =
        draftExercise.previous?.sets?.[setIndex] ||
        draftExercise.previous?.sets?.[draftExercise.previous.sets.length - 1] ||
        null;
      const delta = set.validated && previousSet
        ? setDelta(definition || draftExercise, set, previousSet)
        : null;
      const previousRef = previousSet
        ? formatSet(definition || draftExercise, previousSet, { compact: true })
        : '';
      return `<div class="set-row ${set.validated ? 'is-validated' : ''}" data-set-row="${exerciseIndex}-${setIndex}">
        <div class="set-top">
          <div class="set-label">
            <strong>Série ${setIndex + 1}</strong>
            ${previousRef ? `<span class="set-ref">Réf. ${escapeHtml(previousRef)}</span>` : ''}
          </div>
          ${delta ? `<span class="set-delta ${delta.positive ? 'is-positive' : 'is-negative'}">${escapeHtml(delta.text)}</span>` : ''}
          <button
            type="button"
            class="set-check"
            data-action="toggle-set"
            data-ei="${exerciseIndex}"
            data-si="${setIndex}"
            aria-pressed="${set.validated ? 'true' : 'false'}"
            aria-label="${set.validated ? 'Retirer la validation de la série' : 'Valider la série'} ${setIndex + 1}"
            title="${set.validated ? 'Série validée' : 'Valider la série'}"
          >
            ${icon('check', { size: 15, strokeWidth: 2.4 })}
          </button>
        </div>
        ${setFieldsHtml(definition || draftExercise, exerciseIndex, setIndex, set)}
      </div>`;
    })
    .join('');
}

/* --------------------------------------------------------------------------
 * Page
 * ------------------------------------------------------------------------ */

export async function renderWorkout(templateId) {
  const [rawDraft, program, preferences] = await Promise.all([
    getActiveDraft(),
    getProgram(),
    getPreferences(),
  ]);
  const draft = normalizeDraft(rawDraft);

  if (!draft || !draft.exercises?.length) {
    return {
      html: `<section class="workout-page page-enter" style="padding:calc(var(--safe-top) + 20px) 20px">
        <div class="workout-header" style="padding:0">
          <button type="button" class="icon-button icon-button-soft" data-action="go-home" aria-label="Retour à l’accueil">${icon('arrowLeft', { size: 19 })}</button>
        </div>
        <div style="margin-top:70px">
          ${emptyState({
            iconName: 'dumbbell',
            title: 'Aucune séance en cours',
            text: 'Choisis une séance depuis l’accueil pour commencer un entraînement.',
            action: `<button type="button" class="button button-primary" data-action="go-home">Retour à l’accueil</button>`,
          })}
        </div>
      </section>`,
      mount(view) {
        view.querySelectorAll('[data-action="go-home"]').forEach((button) =>
          button.addEventListener('click', () => navigate('home')),
        );
      },
    };
  }

  const template =
    program.templatesById[draft.templateId] || {
      id: draft.templateId,
      code: draft.templateCode,
      name: draft.templateName,
      exerciseIds: draft.exercises.map((exercise) => exercise.exerciseId),
      focus: [],
      note: '',
      warmup: '',
    };

  if (templateId !== draft.templateId) {
    const nextHash = `#/workout/${encodeURIComponent(draft.templateId)}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }
  if (!Number.isInteger(draft.activeExerciseIndex)) draft.activeExerciseIndex = 0;
  draft.activeExerciseIndex = Math.min(draft.activeExerciseIndex, draft.exercises.length - 1);

  let view = null;
  const controller = new AbortController();
  const definitions = new Map();
  for (const draftExercise of draft.exercises) {
    const def = program.exercisesById[draftExercise.exerciseId];
    definitions.set(
      draftExercise.exerciseId,
      def || {
        id: draftExercise.exerciseId,
        name: draftExercise.name,
        tracking: draftExercise.tracking,
        repsUnit: draftExercise.repsUnit,
        per: draftExercise.per,
        setsMin: draftExercise.sets.length,
        setsMax: draftExercise.sets.length,
        repsMin: 1,
        repsMax: 1,
        restLabel: '—',
        restSec: 90,
        weightStep: 2.5,
        cue: '',
      },
    );
  }

  let activeIndex = draft.activeExerciseIndex;
  let selectedSet = null;
  let saveState = 'saved';
  let saveDebounce = null;
  let saveQueue = Promise.resolve();
  let saveGeneration = 0;
  let isEnding = false;
  let elapsedInterval = null;
  let restUnsubscribe = null;
  let previousRunning = restTimer.snapshot().running;

  restTimer.configure({
    sound: preferences.restSound,
    vibration: preferences.restVibration,
  });

  function currentDraftExercise() {
    return draft.exercises[activeIndex];
  }

  function currentDefinition() {
    const data = currentDraftExercise();
    return data ? definitions.get(data.exerciseId) : null;
  }

  function effectiveRest(def) {
    const override = preferences.restOverrides?.[def.id];
    const seconds = Number(override ?? def.restSec ?? 120);
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 120;
  }

  function syncRestToExercise() {
    const def = currentDefinition();
    if (!def) return;
    restTimer.syncForExercise({
      durationSec: effectiveRest(def),
      exerciseId: def.id,
      exerciseName: def.name,
    });
  }

  function elapsedSeconds() {
    const started = new Date(draft.startedAt).getTime();
    return Number.isNaN(started) ? 0 : Math.max(0, Math.floor((Date.now() - started) / 1000));
  }

  function saveStateLabel() {
    if (saveState === 'saving') return 'Sauvegarde…';
    if (saveState === 'error') return 'Sauvegarde impossible — réessaie';
    return 'Sauvegardé localement';
  }

  function updateSaveIndicator() {
    const el = view.querySelector('[data-save-state]');
    if (!el) return;
    el.innerHTML = `<span class="status-dot"></span>${escapeHtml(saveStateLabel())}`;
    el.classList.toggle('is-saving', saveState === 'saving');
    if (saveState === 'error') el.classList.add('text-danger');
    else el.classList.remove('text-danger');
  }

  function enqueueSave() {
    if (isEnding) return;
    const generation = ++saveGeneration;
    saveState = 'saving';
    updateSaveIndicator();
    const task = saveQueue
      .catch(() => {})
      .then(() => saveDraft(draft))
      .then(() => {
        if (generation === saveGeneration) {
          saveState = 'saved';
          updateSaveIndicator();
        }
      })
      .catch((error) => {
        console.error(error);
        if (generation === saveGeneration) {
          saveState = 'error';
          updateSaveIndicator();
        }
      });
    saveQueue = task.catch(() => {});
    return task;
  }

  function scheduleSave(delay = 350) {
    if (isEnding) return;
    saveState = 'saving';
    updateSaveIndicator();
    window.clearTimeout(saveDebounce);
    saveDebounce = window.setTimeout(() => {
      saveDebounce = null;
      enqueueSave();
    }, delay);
  }

  async function drainSaves() {
    window.clearTimeout(saveDebounce);
    saveDebounce = null;
    await saveQueue.catch(() => {});
  }

  function flushOnHide() {
    if (isEnding) return;
    window.clearTimeout(saveDebounce);
    saveDebounce = null;
    saveDraft(draft).catch((error) => console.error(error));
  }

  function renderProgress() {
    const percent = ((activeIndex + 1) / draft.exercises.length) * 100;
    const fill = view.querySelector('[data-workout-progress]');
    if (fill) fill.style.width = `${Math.max(0, percent)}%`;
    const count = view.querySelector('[data-workout-count]');
    if (count) count.textContent = `${activeIndex + 1} / ${draft.exercises.length}`;
  }

  function selectedSetIndex() {
    const data = currentDraftExercise();
    if (!data) return 0;
    if (Number.isInteger(selectedSet) && selectedSet >= 0 && selectedSet < data.sets.length) {
      return selectedSet;
    }
    const next = data.sets.findIndex((set) => !set.validated);
    return next === -1 ? data.sets.length - 1 : next;
  }

  function restLabelSeconds(def) {
    return `${effectiveRest(def)}s`;
  }

  function factsHtml(data, def) {
    const si = selectedSetIndex();
    const prev =
      data.previous?.sets?.[si] ||
      data.previous?.sets?.[data.previous.sets.length - 1] ||
      null;
    const reps = repFact(def);
    const sets = `${plannedSetsLabel(def)} séries`;
    let f1;
    let f2;
    const last = '(dernière fois)';
    switch (def?.tracking) {
      case 'weight-reps':
        f1 = prev && hasNumber(prev.weight)
          ? { icon: 'kettlebell', value: `${displayInputNumber(prev.weight)} kg`, label: last }
          : { icon: 'kettlebell', value: sets, label: 'prévues' };
        f2 = prev && hasNumber(prev.reps)
          ? { icon: 'repeat', value: `${prev.reps} reps`, label: last }
          : { icon: 'repeat', value: `${reps.value} reps`, label: 'objectif' };
        break;
      case 'reps':
        f1 = { icon: 'kettlebell', value: sets, label: 'prévues' };
        f2 = prev && hasNumber(prev.reps)
          ? { icon: 'repeat', value: `${prev.reps} reps`, label: last }
          : { icon: 'repeat', value: `${reps.value} reps`, label: 'objectif' };
        break;
      case 'duration':
        f1 = { icon: 'kettlebell', value: sets, label: 'prévues' };
        f2 = prev && hasNumber(prev.durationSec)
          ? { icon: 'repeat', value: `${prev.durationSec} s`, label: last }
          : { icon: 'repeat', value: `${reps.value} s`, label: 'objectif' };
        break;
      default:
        f1 = prev && hasNumber(prev.weight)
          ? { icon: 'kettlebell', value: `${displayInputNumber(prev.weight)} kg`, label: last }
          : { icon: 'kettlebell', value: sets, label: 'prévues' };
        f2 = prev && hasNumber(prev.distanceM)
          ? { icon: 'repeat', value: `${prev.distanceM} m`, label: last }
          : { icon: 'repeat', value: `${reps.value} m`, label: 'objectif' };
    }
    const f3 = { icon: 'clock', value: restLabelSeconds(def), label: 'repos' };
    return `<div class="cv-w-facts">
      ${[f1, f2, f3]
        .map(
          (fact) => `<div class="cv-w-fact">
            ${icon(fact.icon, { size: 22, strokeWidth: 1.8 })}
            <strong class="tnum">${escapeHtml(fact.value)}</strong>
            <span>${escapeHtml(fact.label)}</span>
          </div>`,
        )
        .join('<span class="cv-w-fact-sep" aria-hidden="true"></span>')}
    </div>`;
  }

  function bigStepper({ field, label, value, step, inputLabel }) {
    const si = selectedSetIndex();
    return `<div class="cv-w-field">
      <div class="cv-w-field-label">${escapeHtml(label)}</div>
      <div class="cv-w-stepper">
        <input
          type="text"
          inputmode="decimal"
          pattern="[0-9]*[.,]?[0-9]*"
          value="${escapeHtml(displayInputNumber(value))}"
          placeholder="—"
          data-input
          data-ei="${activeIndex}"
          data-si="${si}"
          data-field="${field}"
          aria-label="${escapeHtml(inputLabel)}, série ${si + 1}"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="done"
        />
        <button type="button" class="cv-w-step" data-action="step" data-ei="${activeIndex}" data-si="${si}" data-field="${field}" data-delta="${-step}" aria-label="Diminuer ${escapeHtml(inputLabel)}">${icon('minus', { size: 20, strokeWidth: 2 })}</button>
        <button type="button" class="cv-w-step" data-action="step" data-ei="${activeIndex}" data-si="${si}" data-field="${field}" data-delta="${step}" aria-label="Augmenter ${escapeHtml(inputLabel)}">${icon('plus', { size: 20, strokeWidth: 2 })}</button>
      </div>
    </div>`;
  }

  function inputsHtml(data, def) {
    const si = selectedSetIndex();
    const set = data.sets[si] || {};
    const tracking = def?.tracking || data.tracking;
    const weightStep = def?.weightStep || 2.5;
    const repsLabel = def?.per ? `Répétitions / ${def.per}` : 'Répétitions';
    let fields;
    if (tracking === 'weight-reps') {
      fields = [
        bigStepper({ field: 'weight', label: 'Poids (kg)', value: set.weight, step: weightStep, inputLabel: 'le poids' }),
        bigStepper({ field: 'reps', label: repsLabel, value: set.reps, step: 1, inputLabel: 'les répétitions' }),
      ];
    } else if (tracking === 'reps') {
      fields = [bigStepper({ field: 'reps', label: repsLabel, value: set.reps, step: 1, inputLabel: 'les répétitions' })];
    } else if (tracking === 'duration') {
      fields = [bigStepper({ field: 'durationSec', label: 'Durée (s)', value: set.durationSec, step: 5, inputLabel: 'la durée' })];
    } else {
      fields = [
        bigStepper({ field: 'weight', label: 'Poids (kg)', value: set.weight, step: weightStep, inputLabel: 'le poids' }),
        bigStepper({ field: 'distanceM', label: 'Distance (m)', value: set.distanceM, step: 5, inputLabel: 'la distance' }),
      ];
    }
    return `<div class="cv-w-inputs ${fields.length === 1 ? 'is-single' : ''}">${fields.join('')}</div>`;
  }

  function restRingHtml(snapshot) {
    const r = 31;
    const c = 2 * Math.PI * r;
    const remaining = Math.max(0, Math.min(1, 1 - (snapshot.progress || 0)));
    return `<svg class="cv-rest-ring" viewBox="0 0 76 76" width="76" height="76" aria-hidden="true">
      <circle cx="38" cy="38" r="${r}" class="cv-rest-ring-bg"/>
      <circle cx="38" cy="38" r="${r}" class="cv-rest-ring-fg" data-rest-ring stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - remaining)).toFixed(2)}" transform="rotate(-90 38 38)"/>
    </svg>`;
  }

  function restStripHtml() {
    const snapshot = restTimer.snapshot();
    const label = snapshot.finished ? 'Repos terminé' : snapshot.running ? 'Repos en cours' : 'Repos';
    return `<div class="cv-rest ${snapshot.running ? 'is-running' : ''} ${snapshot.finished ? 'is-finished' : ''}" data-rest-strip>
      <button type="button" class="cv-rest-info" data-action="timer-sheet" aria-label="Minuteur de repos, ${snapshot.formatted}. Modifier la durée">
        <span class="cv-rest-label">${icon('clock', { size: 21, strokeWidth: 1.9 })}<span data-rest-label>${escapeHtml(label)}</span></span>
        <span class="cv-rest-time tnum" data-rest-time>${snapshot.formatted}</span>
      </button>
      ${restRingHtml(snapshot)}
      <div class="cv-rest-actions">
        <button type="button" class="cv-rest-btn" data-action="timer-toggle" aria-label="${snapshot.running ? 'Mettre le repos en pause' : 'Démarrer le repos'}">
          ${icon(snapshot.running ? 'pause' : 'play', { size: 19, strokeWidth: 2.2 })}
        </button>
        <button type="button" class="cv-rest-btn" data-action="timer-reset" aria-label="Réinitialiser le minuteur de repos">
          ${icon('rotateCw', { size: 20, strokeWidth: 2 })}
        </button>
      </div>
    </div>`;
  }

  function setSummary(def, set) {
    return isSetComplete(def, set) ? formatSet(def, set, { compact: true }) : '—';
  }

  function setListHtml(data, def) {
    const si = selectedSetIndex();
    const validatedCount = data.sets.filter((set) => set.validated && isSetComplete(def || data, set)).length;
    const rows = data.sets
      .map((set, index) => {
        const previousSet =
          data.previous?.sets?.[index] ||
          data.previous?.sets?.[data.previous.sets.length - 1] ||
          null;
        const delta = set.validated && previousSet ? setDelta(def || data, set, previousSet) : null;
        const ref = previousSet ? formatSet(def || data, previousSet, { compact: true }) : '';
        return `<div class="cv-set ${set.validated ? 'is-validated' : ''} ${index === si ? 'is-selected' : ''}" data-set-row="${activeIndex}-${index}">
          <button type="button" class="cv-set-main" data-action="select-set" data-si="${index}" aria-label="Modifier la série ${index + 1}">
            <span class="cv-set-num">Série ${index + 1}</span>
            <span class="cv-set-value tnum" data-set-summary="${activeIndex}-${index}">${escapeHtml(setSummary(def || data, set))}</span>
            ${ref ? `<span class="cv-set-ref">Réf. ${escapeHtml(ref)}</span>` : ''}
            ${delta ? `<span class="set-delta ${delta.positive ? 'is-positive' : 'is-negative'}">${escapeHtml(delta.text)}</span>` : ''}
          </button>
          <button
            type="button"
            class="set-check"
            data-action="toggle-set"
            data-ei="${activeIndex}"
            data-si="${index}"
            aria-pressed="${set.validated ? 'true' : 'false'}"
            aria-label="${set.validated ? 'Retirer la validation de la série' : 'Valider la série'} ${index + 1}"
          >${icon('check', { size: 15, strokeWidth: 2.4 })}</button>
        </div>`;
      })
      .join('');
    return `<div class="cv-sets">
      <div class="cv-sets-head">
        <h2>Séries</h2>
        <span>${validatedCount} / ${data.sets.length} validée${data.sets.length > 1 ? 's' : ''}</span>
      </div>
      <div class="cv-set-list">${rows}</div>
      <div class="add-set-row">
        <button type="button" class="add-set" data-action="add-set">${icon('plus', { size: 15 })} Ajouter une série</button>
        ${data.sets.length > 1 ? `<button type="button" class="remove-set" data-action="remove-set">Retirer la dernière</button>` : ''}
      </div>
      <p class="form-hint cv-sets-hint">Seules les séries validées seront enregistrées dans l’historique.</p>
    </div>`;
  }

  function exercisePanelHtml() {
    const data = currentDraftExercise();
    const def = currentDefinition();
    const si = selectedSetIndex();
    const set = data.sets[si];
    const allValidated = data.sets.every((item) => item.validated);
    const isLast = activeIndex === draft.exercises.length - 1;
    let validateButton;
    if (allValidated) {
      validateButton = `<button type="button" class="cv-validate is-secondary" data-action="add-set">${icon('plus', { size: 20, strokeWidth: 2.2 })} Ajouter une série</button>`;
    } else if (set?.validated) {
      validateButton = `<button type="button" class="cv-validate is-done" data-action="select-next" aria-label="Série ${si + 1} validée, passer à la série suivante">${icon('check', { size: 20, strokeWidth: 2.4 })} Série ${si + 1} validée</button>`;
    } else {
      validateButton = `<button type="button" class="cv-validate" data-action="validate-primary" data-si="${si}" aria-label="Valider la série ${si + 1}">${icon('check', { size: 21, strokeWidth: 2.4 })} Valider la série</button>`;
    }
    const nextButton = isLast
      ? `<button type="button" class="cv-next" data-action="finish-open">Terminer la séance ${icon('arrowRight', { size: 18, strokeWidth: 2 })}</button>`
      : `<button type="button" class="cv-next" data-action="next-exercise">Passer à l’exercice ${icon('arrowRight', { size: 18, strokeWidth: 2 })}</button>`;
    return `<div class="cv-w-ex">
      <div class="cv-w-ex-head">
        ${muscleFigure(56)}
        <h1 class="cv-w-ex-name">${escapeHtml(def?.shortName || def?.name || data.name)}</h1>
      </div>
      ${def?.name && def?.shortName && def.name !== def.shortName ? `<p class="cv-w-ex-full">${escapeHtml(def.name)}</p>` : ''}
      ${factsHtml(data, def)}
      <div class="cv-w-setline"><span>Série ${si + 1} sur ${data.sets.length}</span>${def?.cue ? `<button type="button" class="cv-w-cue-btn" data-action="show-cue">${icon('info', { size: 15 })} Consigne</button>` : ''}</div>
      ${inputsHtml(data, def)}
      ${validateButton}
      ${restStripHtml()}
      ${nextButton}
      ${setListHtml(data, def)}
      ${template.note ? `<div class="session-note"><strong>À retenir</strong>${escapeHtml(template.note)}</div>` : ''}
      <div class="workout-save-state ${saveState === 'saving' ? 'is-saving' : ''}" data-save-state>
        <span class="status-dot"></span>${escapeHtml(saveStateLabel())}
      </div>
    </div>`;
  }

  function stepRailHtml() {
    return '';
  }

  function dockHtml() {
    return '';
  }

  function pageHtml() {
    const percent = ((activeIndex + 1) / draft.exercises.length) * 100;
    return `<section class="workout-page cv-workout">
      <header class="cv-w-head">
        <button type="button" class="cv-icon-plain" data-action="exit" aria-label="Quitter la séance et revenir à l’accueil">
          ${icon('arrowLeft', { size: 26, strokeWidth: 2.2 })}
        </button>
        <div class="cv-w-title">${escapeHtml(template.name)}</div>
        <button type="button" class="cv-icon-plain" data-action="menu" aria-label="Options de la séance">
          ${icon('more', { size: 26, strokeWidth: 2.4 })}
        </button>
      </header>
      <div class="cv-w-count"><span data-workout-count>${activeIndex + 1} / ${draft.exercises.length}</span><span class="cv-w-elapsed">${icon('clock', { size: 13 })}<span data-elapsed>${formatElapsed(elapsedSeconds())}</span></span></div>
      <div class="cv-w-track" role="progressbar" aria-label="Progression de la séance" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}">
        <div class="cv-w-fill" data-workout-progress style="width:${percent}%"></div>
      </div>
      <div data-exercise-panel>${exercisePanelHtml()}</div>
    </section>`;
  }

  function updateTimerStrip(snapshot = restTimer.snapshot()) {
    const strip = view.querySelector('[data-rest-strip]');
    if (!strip) return;
    const label = snapshot.finished ? 'Repos terminé' : snapshot.running ? 'Repos en cours' : 'Repos';
    strip.classList.toggle('is-running', snapshot.running);
    strip.classList.toggle('is-finished', snapshot.finished);
    const labelEl = strip.querySelector('[data-rest-label]');
    const timeEl = strip.querySelector('[data-rest-time]');
    if (labelEl) labelEl.textContent = label;
    if (timeEl) timeEl.textContent = snapshot.formatted;
    const ring = strip.querySelector('[data-rest-ring]');
    if (ring) {
      const c = 2 * Math.PI * 31;
      const remaining = Math.max(0, Math.min(1, 1 - (snapshot.progress || 0)));
      ring.setAttribute('stroke-dashoffset', (c * (1 - remaining)).toFixed(2));
    }
    const toggle = strip.querySelector('[data-action="timer-toggle"]');
    if (toggle) {
      toggle.innerHTML = icon(snapshot.running ? 'pause' : 'play', { size: 19, strokeWidth: 2.2 });
      toggle.setAttribute('aria-label', snapshot.running ? 'Mettre le repos en pause' : 'Démarrer le repos');
    }
    const info = strip.querySelector('[data-action="timer-sheet"]');
    if (info) info.setAttribute('aria-label', `Minuteur de repos, ${snapshot.formatted}. Modifier la durée`);
  }

  function openMenuSheet() {
    const items = draft.exercises
      .map((exercise, index) => {
        const def = definitions.get(exercise.exerciseId);
        const done =
          exercise.sets.length > 0 &&
          exercise.sets.every((set) => set.validated && isSetComplete(def || exercise, set));
        return `<button type="button" class="cv-menu-ex ${index === activeIndex ? 'is-active' : ''} ${done ? 'is-done' : ''}" data-jump="${index}">
          <span class="cv-menu-num">${done ? icon('check', { size: 14, strokeWidth: 2.6 }) : index + 1}</span>
          <span>${escapeHtml(def?.shortName || def?.name || exercise.name)}</span>
        </button>`;
      })
      .join('');
    openSheet({
      title: template.name,
      subtitle: 'Séance en cours',
      content: `<p class="form-label">Exercices</p><div class="cv-menu-list">${items}</div>`,
      footer: `<button type="button" class="button button-primary button-block" data-menu-finish>${icon('check', { size: 17 })} Terminer la séance</button>
        <button type="button" class="button button-secondary button-block" data-menu-timer>${icon('timer', { size: 17 })} Durée du repos</button>
        <button type="button" class="text-button danger" data-menu-abandon>Abandonner la séance (ne compte pas)</button>`,
      onMount(wrapper, close) {
        wrapper.querySelectorAll('[data-jump]').forEach((button) => {
          button.addEventListener('click', () => {
            close();
            changeExercise(Number(button.dataset.jump));
          });
        });
        wrapper.querySelector('[data-menu-finish]')?.addEventListener('click', () => {
          close();
          window.setTimeout(openFinishSheet, 320);
        });
        wrapper.querySelector('[data-menu-abandon]')?.addEventListener('click', () => {
          abandonWorkout({ close });
        });
        wrapper.querySelector('[data-menu-timer]')?.addEventListener('click', () => {
          close();
          window.setTimeout(openTimerSheet, 320);
        });
      },
    });
  }

  function updateElapsed() {
    const el = view.querySelector('[data-elapsed]');
    if (el) el.textContent = formatElapsed(elapsedSeconds());
  }

  function rerender({ scrollToTop = false, preserveScroll = true } = {}) {
    const y = window.scrollY;
    view.innerHTML = pageHtml();
    updateTimerStrip();
    updateSaveIndicator();
    if (scrollToTop) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else if (preserveScroll) {
      window.scrollTo({ top: y, behavior: 'auto' });
    }
  }

  function getExerciseRow(ei, si) {
    return view.querySelector(`[data-set-row="${ei}-${si}"]`);
  }

  function refreshRowValidation(ei, si) {
    const data = draft.exercises[ei];
    const set = data?.sets?.[si];
    const row = getExerciseRow(ei, si);
    if (!data || !set || !row) return;
    row.classList.toggle('is-validated', Boolean(set.validated));
    const check = row.querySelector('[data-action="toggle-set"]');
    if (check) {
      check.setAttribute('aria-pressed', set.validated ? 'true' : 'false');
      check.setAttribute(
        'aria-label',
        `${set.validated ? 'Retirer la validation de la série' : 'Valider la série'} ${si + 1}`,
      );
      check.title = set.validated ? 'Série validée' : 'Valider la série';
    }
    const deltaEl = row.querySelector('.set-delta');
    if (deltaEl) deltaEl.remove();
    const def = definitions.get(data.exerciseId) || data;
    const validatedCount = data.sets.filter(
      (item) => item.validated && isSetComplete(def, item),
    ).length;
    const heading = view.querySelector('.sets-heading span');
    if (heading) heading.textContent = `${validatedCount} / ${data.sets.length} validée${data.sets.length > 1 ? 's' : ''}`;
    const rail = view.querySelector('.step-rail');
    if (rail) rail.outerHTML = stepRailHtml();
    renderProgress();
  }

  function handleInput(event) {
    const input = event.target.closest('[data-input]');
    if (!input) return;
    const ei = Number(input.dataset.ei);
    const si = Number(input.dataset.si);
    const field = input.dataset.field;
    updateSetField(draft, ei, si, field, input.value);
    const data = draft.exercises[ei];
    const set = data?.sets?.[si];
    const def = data ? definitions.get(data.exerciseId) : null;
    const summary = view.querySelector(`[data-set-summary="${ei}-${si}"]`);
    if (summary && set) summary.textContent = setSummary(def || data, set);
    if (set?.validated && !isSetComplete(def || data, set)) {
      set.validated = false;
      set.validatedAt = null;
      scheduleSave();
      rerender({ preserveScroll: true });
      const again = view.querySelector(`[data-input][data-ei="${ei}"][data-si="${si}"][data-field="${field}"]`);
      if (again) {
        again.focus({ preventScroll: true });
        const end = again.value.length;
        try { again.setSelectionRange(end, end); } catch { /* ignoré */ }
      }
      return;
    }
    scheduleSave();
  }

  function handleStep(button) {
    const ei = Number(button.dataset.ei);
    const si = Number(button.dataset.si);
    const field = button.dataset.field;
    const delta = Number(button.dataset.delta);
    const data = draft.exercises[ei];
    const set = data?.sets?.[si];
    if (!set) return;
    const current = Number(set[field] ?? 0);
    const next = Math.max(0, Math.round((current + delta) * 100) / 100);
    updateSetField(draft, ei, si, field, String(next));
    const input = view.querySelector(
      `[data-input][data-ei="${ei}"][data-si="${si}"][data-field="${field}"]`,
    );
    if (input) input.value = String(next).replace('.', ',');
    if (set.validated && !isSetComplete(data, set)) {
      set.validated = false;
      set.validatedAt = null;
      refreshRowValidation(ei, si);
    }
    scheduleSave();
    rerender({ preserveScroll: true });
  }

  function startRestAfterValidation() {
    const def = currentDefinition();
    if (!def) return;
    const duration = effectiveRest(def);
    if (preferences.autoStartRest) {
      restTimer.start({ durationSec: duration, exerciseId: def.id, exerciseName: def.name });
    } else {
      restTimer.applyDuration(duration, {
        exerciseId: def.id,
        exerciseName: def.name,
        autoStart: false,
      });
    }
  }

  function markSetValidated(ei, si, validate) {
    const data = draft.exercises[ei];
    const def = data ? definitions.get(data.exerciseId) : null;
    const result = validateSet(draft, ei, si, validate);
    if (!result.ok) {
      toast(result.reason, { tone: 'error' });
      selectedSet = si;
      rerender({ preserveScroll: true });
      const inputs = [...view.querySelectorAll('.cv-w-inputs [data-input]')];
      const target = inputs.find((input) => !input.value.trim()) || inputs[0];
      target?.focus();
      return false;
    }
    if (validate) {
      if (preferences.restVibration && navigator.vibrate) {
        try {
          navigator.vibrate(12);
        } catch {
          /* ignoré */
        }
      }
      startRestAfterValidation();
      const nextOpen = data.sets.findIndex((set, index) => index > si && !set.validated);
      // Confort : une série suivante encore vide reprend les valeurs saisies
      // (non validée : rien n'est enregistré tant qu'elle n'est pas validée).
      if (nextOpen !== -1) {
        const source = data.sets[si];
        const target = data.sets[nextOpen];
        const fields = ['weight', 'reps', 'durationSec', 'distanceM'];
        const targetEmpty = fields.every((key) => target[key] === null || target[key] === undefined || target[key] === '');
        if (targetEmpty) {
          for (const key of fields) {
            if (source[key] !== null && source[key] !== undefined && source[key] !== '') target[key] = source[key];
          }
        }
      }
      const anyOpen = data.sets.findIndex((set) => !set.validated);
      selectedSet = nextOpen !== -1 ? nextOpen : anyOpen !== -1 ? anyOpen : si;
    }
    enqueueSave();
    rerender({ preserveScroll: true });
    return true;
  }

  function changeExercise(index, { scrollToTop = true } = {}) {
    const next = Math.max(0, Math.min(index, draft.exercises.length - 1));
    if (next === activeIndex) return;
    activeIndex = next;
    selectedSet = null;
    draft.activeExerciseIndex = next;
    draft.updatedAt = new Date().toISOString();
    scheduleSave(0);
    syncRestToExercise();
    rerender({ scrollToTop });
  }

  function addNewSet() {
    addSet(draft, activeIndex);
    selectedSet = currentDraftExercise().sets.length - 1;
    scheduleSave();
    syncRestToExercise();
    rerender({ preserveScroll: true });
  }

  async function removeSet() {
    const data = currentDraftExercise();
    if (!data || data.sets.length <= 1) return;
    const last = data.sets[data.sets.length - 1];
    if (last.validated) {
      const confirmed = await confirmDialog({
        title: 'Retirer cette série ?',
        message: 'La dernière série de cet exercice est validée. Elle sera retirée de la séance en cours.',
        confirmLabel: 'Retirer',
        cancelLabel: 'Annuler',
        danger: true,
      });
      if (!confirmed) return;
    }
    removeLastSet(draft, activeIndex);
    selectedSet = null;
    scheduleSave();
    rerender({ preserveScroll: true });
  }

  async function openTimerSheet() {
    const def = currentDefinition();
    if (!def) return;
    const exerciseId = def.id;
    const exerciseName = def.name;
    const startingDuration = effectiveRest(def);
    let selectedDuration = restTimer.state.exerciseId === exerciseId
      ? restTimer.state.durationSec
      : startingDuration;
    let unsubscribe = null;
    let sheet;
    let wrapperRef = null;

    function presetButton(value) {
      return `<button type="button" class="timer-preset ${Number(selectedDuration) === value ? 'is-active' : ''}" data-preset="${value}">${formatTimer(value)}</button>`;
    }

    function sheetTimeHtml() {
      const snapshot = restTimer.snapshot();
      return snapshot.formatted;
    }

    function updateSheet() {
      const wrapper = wrapperRef;
      if (!wrapper) return;
      const timeEl = wrapper.querySelector('[data-sheet-time]');
      const snapshot = restTimer.snapshot();
      if (timeEl) timeEl.textContent = snapshot.formatted;
      const subtitle = wrapper.querySelector('[data-sheet-status]');
      if (subtitle) {
        subtitle.textContent = snapshot.finished
          ? 'Repos terminé'
          : snapshot.running
            ? 'Repos en cours'
            : `Prêt · ${formatTimer(snapshot.remainingSec)}`;
      }
      const main = wrapper.querySelector('[data-sheet-toggle]');
      if (main) {
        main.innerHTML = snapshot.running
          ? `${icon('pause', { size: 17 })} Mettre en pause`
          : `${icon('play', { size: 17 })} ${
              snapshot.remainingSec < snapshot.durationSec && !snapshot.finished
                ? 'Reprendre le repos'
                : 'Démarrer le repos'
            }`;
      }
      const customValue = Number(wrapper.querySelector('[data-custom]')?.value || 0);
      wrapper.querySelectorAll('[data-preset]').forEach((button) => {
        button.classList.toggle(
          'is-active',
          Number(button.dataset.preset) === customValue,
        );
      });
    }

    async function applySelectedDuration({ autoStart = false } = {}) {
      const duration = Math.max(1, Math.min(3600, Math.round(Number(selectedDuration) || 1)));
      selectedDuration = duration;
      preferences.restOverrides = {
        ...preferences.restOverrides,
        [exerciseId]: duration,
      };
      restTimer.applyDuration(duration, {
        exerciseId,
        exerciseName,
        autoStart,
      });
      try {
        await updatePreferences({ restOverrides: { [exerciseId]: duration } });
      } catch (error) {
        console.error(error);
        toast('La durée n’a pas pu être mémorisée, mais reste active.', { tone: 'error' });
      }
      updateSheet();
    }

    const content = `
      <div class="timer-hero">
        <div class="timer-hero-time tnum" data-sheet-time>${escapeHtml(sheetTimeHtml())}</div>
        <p class="timer-hero-label" data-sheet-status>Prêt</p>
      </div>
      <p class="form-label" style="margin-top:12px">Durée du repos</p>
      <div class="timer-presets">
        ${[30, 60, 90, 120, 150, 180].map(presetButton).join('')}
      </div>
      <div class="timer-custom">
        <label for="timer-custom-seconds">Durée personnalisée</label>
        <input id="timer-custom-seconds" type="number" inputmode="numeric" min="1" max="3600" step="5" value="${selectedDuration}" data-custom />
        <span>secondes</span>
      </div>
      <div class="timer-adjust">
        <button type="button" class="button button-secondary button-small" data-adjust="-15">${icon('minus', { size: 15 })} 15 s</button>
        <button type="button" class="button button-secondary button-small" data-adjust="15">${icon('plus', { size: 15 })} 15 s</button>
      </div>
      <p class="timer-hint">${icon('info', { size: 14 })}<span>Cette durée est mémorisée pour ${escapeHtml(exerciseName)}. Le minuteur reste visible en bas de l’écran.</span></p>
    `;
    const footer = `
      <button type="button" class="button button-primary button-block" data-sheet-toggle>${icon('play', { size: 17 })} Démarrer le repos</button>
      <button type="button" class="button button-secondary button-block" data-sheet-reset>Réinitialiser</button>
    `;

    sheet = openSheet({
      title: 'Minuteur de repos',
      subtitle: exerciseName,
      content,
      footer,
      onMount(wrapper) {
        wrapperRef = wrapper;
        unsubscribe = restTimer.subscribe(() => updateSheet());
        updateSheet();
        wrapper.querySelectorAll('[data-preset]').forEach((button) => {
          button.addEventListener('click', () => {
            selectedDuration = Number(button.dataset.preset);
            const input = wrapper.querySelector('[data-custom]');
            if (input) input.value = String(selectedDuration);
            applySelectedDuration({ autoStart: restTimer.state.running });
            updateSheet();
          });
        });
        wrapper.querySelector('[data-custom]')?.addEventListener('change', (event) => {
          const value = Number(event.target.value);
          if (!Number.isFinite(value) || value < 1) return;
          selectedDuration = value;
          applySelectedDuration({ autoStart: restTimer.state.running });
          updateSheet();
        });
        wrapper.querySelectorAll('[data-adjust]').forEach((button) => {
          button.addEventListener('click', () => {
            const delta = Number(button.dataset.adjust);
            selectedDuration = Math.max(1, Math.min(3600, Number(selectedDuration) + delta));
            const input = wrapper.querySelector('[data-custom]');
            if (input) input.value = String(selectedDuration);
            applySelectedDuration({ autoStart: restTimer.state.running });
            updateSheet();
          });
        });
        wrapper.querySelector('[data-sheet-toggle]')?.addEventListener('click', () => {
          if (restTimer.state.running) {
            restTimer.pause();
          } else if (restTimer.state.remainingSec > 0 && !restTimer.state.finished) {
            restTimer.resume();
          } else {
            applySelectedDuration({ autoStart: true });
          }
          updateSheet();
        });
        wrapper.querySelector('[data-sheet-reset]')?.addEventListener('click', () => {
          restTimer.applyDuration(selectedDuration, {
            exerciseId,
            exerciseName,
            autoStart: false,
          });
          updateSheet();
        });
      },
      onClose() {
        if (unsubscribe) unsubscribe();
        unsubscribe = null;
        wrapperRef = null;
      },
    });
    updateSheet();
    return sheet;
  }

  function completedSummary() {
    let setCount = 0;
    let exerciseCount = 0;
    for (const exercise of draft.exercises) {
      const def = definitions.get(exercise.exerciseId) || exercise;
      const valid = exercise.sets.filter(
        (set) => set.validated && isSetComplete(def, set),
      );
      setCount += valid.length;
      if (valid.length) exerciseCount += 1;
    }
    return { setCount, exerciseCount };
  }

  async function abandonWorkout({ close } = {}) {
    const confirmed = await confirmDialog({
      title: 'Abandonner la séance ?',
      message:
        'La séance en cours sera supprimée et ne comptera ni dans l’historique ni dans les statistiques. Les séances déjà enregistrées ne sont pas concernées.',
      confirmLabel: 'Abandonner',
      cancelLabel: 'Continuer la séance',
      danger: true,
      iconName: 'trash',
    });
    if (!confirmed) return;
    isEnding = true;
    window.clearTimeout(saveDebounce);
    await saveQueue.catch(() => {});
    try {
      await deleteActiveDraft();
      restTimer.clear();
      close?.();
      navigate('home', '', { replace: true });
      toast('Séance abandonnée.', { tone: 'default' });
    } catch (error) {
      console.error(error);
      isEnding = false;
      toast('Impossible d’abandonner la séance. Réessaie.', { tone: 'error' });
    }
  }

  function openFinishSheet() {
    const summary = completedSummary();
    const duration = formatWorkoutDuration(elapsedSeconds());
    const content = `
      <div class="finish-summary">
        <div class="finish-stat"><strong>${summary.setCount}</strong><span>séries</span></div>
        <div class="finish-stat"><strong>${summary.exerciseCount}</strong><span>exercices</span></div>
        <div class="finish-stat"><strong>${escapeHtml(duration)}</strong><span>durée</span></div>
      </div>
      ${
        summary.setCount === 0
          ? `<div class="finish-warning">${icon('alert', { size: 16 })}<span>Aucune série valide. Valide au moins une série pour enregistrer cette séance, ou abandonne-la.</span></div>`
          : ''
      }
      <label class="form-label" for="session-notes">Note de séance <span style="text-transform:none;letter-spacing:0;color:var(--muted-dim)">(facultatif)</span></label>
      <textarea class="textarea" id="session-notes" maxlength="1000" placeholder="Sensations, technique, chose à ajuster la prochaine fois…" data-finish-notes>${escapeHtml(draft.notes || '')}</textarea>
      <p class="form-hint">${
        summary.setCount === 0
          ? 'Aucune série ne sera enregistrée.'
          : summary.setCount === 1
            ? '1 série validée sera enregistrée dans l’historique.'
            : `${summary.setCount} séries validées seront enregistrées dans l’historique.`
      }</p>
    `;
    const footer = `
      <button type="button" class="button button-primary button-block" data-finish-save ${summary.setCount === 0 ? 'disabled' : ''}>
        ${icon('check', { size: 17 })} Enregistrer la séance
      </button>
      <button type="button" class="text-button danger" data-finish-abandon>Abandonner la séance</button>
    `;
    const sheet = openSheet({
      title: 'Terminer la séance',
      subtitle: 'Terminer la séance',
      content,
      footer,
      onMount(wrapper, close) {
        let saving = false;
        const textarea = wrapper.querySelector('[data-finish-notes]');
        textarea?.addEventListener('input', () => {
          draft.notes = textarea.value;
          scheduleSave();
        });
        wrapper.querySelector('[data-finish-abandon]')?.addEventListener('click', () => {
          abandonWorkout({ close });
        });
        wrapper.querySelector('[data-finish-save]')?.addEventListener('click', async () => {
          if (saving) return;
          saving = true;
          const button = wrapper.querySelector('[data-finish-save]');
          button.disabled = true;
          button.innerHTML = `<span class="button-spinner"></span>Enregistrement…`;
          isEnding = true;
          window.clearTimeout(saveDebounce);
          await saveQueue.catch(() => {});
          try {
            const session = buildSessionFromDraft(draft);
            if (!session.exercises.length) {
              throw new Error('Aucune série valide à enregistrer.');
            }
            const saved = await completeDraft(session);
            syncPlanningAfterSession();
            restTimer.clear();
            close();
            navigate('history', saved.id, { replace: true });
            toast('Séance enregistrée. Beau travail.', { tone: 'success' });
          } catch (error) {
            console.error(error);
            isEnding = false;
            saving = false;
            button.disabled = false;
            button.innerHTML = `${icon('check', { size: 17 })} Enregistrer la séance`;
            toast(error.message || 'Impossible d’enregistrer la séance.', { tone: 'error' });
          }
        });
      },
    });
    return sheet;
  }

  function handleClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    switch (action) {
      case 'exit':
        if (saveDebounce) {
          window.clearTimeout(saveDebounce);
          saveDebounce = null;
          enqueueSave();
        }
        toast('Séance en cours sauvegardée.', { tone: 'default' });
        navigate('home');
        break;
      case 'toggle-set': {
        const ei = Number(actionEl.dataset.ei);
        const si = Number(actionEl.dataset.si);
        const current = draft.exercises[ei]?.sets?.[si];
        if (!current) return;
        markSetValidated(ei, si, !current.validated);
        break;
      }
      case 'validate-primary': {
        const si = Number(actionEl.dataset.si);
        markSetValidated(activeIndex, si, true);
        break;
      }
      case 'step':
        handleStep(actionEl);
        break;
      case 'select-set':
        selectedSet = Number(actionEl.dataset.si);
        rerender({ preserveScroll: true });
        break;
      case 'select-next': {
        const data = currentDraftExercise();
        const open = data.sets.findIndex((set) => !set.validated);
        selectedSet = open === -1 ? null : open;
        rerender({ preserveScroll: true });
        break;
      }
      case 'menu':
        openMenuSheet();
        break;
      case 'show-cue': {
        const def = currentDefinition();
        if (def?.cue) toast(def.cue, { tone: 'default' });
        break;
      }
      case 'add-set':
        addNewSet();
        break;
      case 'remove-set':
        removeSet();
        break;
      case 'jump':
        changeExercise(Number(actionEl.dataset.index));
        break;
      case 'next-exercise':
        changeExercise(activeIndex + 1);
        break;
      case 'skip':
        changeExercise(activeIndex + 1);
        break;
      case 'finish-open':
        openFinishSheet();
        break;
      case 'timer-sheet':
        openTimerSheet();
        break;
      case 'timer-toggle':
        if (restTimer.state.running) restTimer.pause();
        else restTimer.resume();
        updateTimerStrip();
        break;
      case 'timer-reset':
        restTimer.reset(restTimer.state.durationSec);
        updateTimerStrip();
        break;
      default:
        break;
    }
  }

  function handleKeydown(event) {
    if (event.key !== 'Enter') return;
    const input = event.target.closest('[data-input]');
    if (!input) return;
    event.preventDefault();
    input.blur();
  }

  const initialHtml = pageHtml();

  return {
    html: initialHtml,
    async mount(mountedView) {
      view = mountedView || document.getElementById('view');
      syncRestToExercise();

      restUnsubscribe = restTimer.subscribe((snapshot) => {
        updateTimerStrip(snapshot);
        if (previousRunning && !snapshot.running && snapshot.finished) {
          toast('Repos terminé · À toi de jouer.', { tone: 'success' });
        }
        previousRunning = snapshot.running;
      });

      view.addEventListener('click', handleClick, { signal: controller.signal });
      view.addEventListener('input', handleInput, { signal: controller.signal });
      view.addEventListener('keydown', handleKeydown, { signal: controller.signal });
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.visibilityState === 'hidden') flushOnHide();
        },
        { signal: controller.signal },
      );
      window.addEventListener('pagehide', flushOnHide, { signal: controller.signal });

      elapsedInterval = window.setInterval(updateElapsed, 1000);
      updateElapsed();
      updateSaveIndicator();

      return () => {
        window.clearInterval(elapsedInterval);
        elapsedInterval = null;
        restUnsubscribe?.();
        restUnsubscribe = null;
        controller.abort();
        if (!isEnding) {
          if (restTimer.state.running) restTimer.pause();
          window.clearTimeout(saveDebounce);
          saveDraft(draft).catch((error) => console.error('save on exit', error));
        }
      };
    },
  };
}
