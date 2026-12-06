/**
 * Logique métier : préremplissage, séries validées, comparaisons,
 * statistiques et génération des séances terminées.
 * Aucune dépendance au DOM : testable et réutilisable.
 */

import { formatKg, formatNumber, formatSet, formatDateShort } from './format.js';

export function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function hasValue(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
}

export function isSetComplete(exercise, set) {
  if (!exercise || !set) return false;
  switch (exercise.tracking) {
    case 'weight-reps':
      return hasValue(set.weight) && Number(set.weight) >= 0 && hasValue(set.reps) && Number(set.reps) > 0;
    case 'reps':
      return hasValue(set.reps) && Number(set.reps) > 0;
    case 'duration':
      return hasValue(set.durationSec) && Number(set.durationSec) > 0;
    case 'weight-distance':
      return (
        hasValue(set.weight) &&
        Number(set.weight) >= 0 &&
        hasValue(set.distanceM) &&
        Number(set.distanceM) > 0
      );
    default:
      return false;
  }
}

export function emptySetFor(exercise, previousSet = null) {
  return {
    weight: previousSet && hasValue(previousSet.weight) ? Number(previousSet.weight) : null,
    reps:
      previousSet && hasValue(previousSet.reps) && exercise.tracking !== 'duration'
        ? Number(previousSet.reps)
        : null,
    durationSec:
      previousSet && hasValue(previousSet.durationSec) ? Number(previousSet.durationSec) : null,
    distanceM:
      previousSet && hasValue(previousSet.distanceM) ? Number(previousSet.distanceM) : null,
    validated: false,
    validatedAt: null,
  };
}

/** Récupère la dernière performance d'un exercice dans une séance terminée. */
export function lastExercisePerformance(sessions, exerciseId) {
  for (const session of sessions) {
    const exercise = (session.exercises || []).find((item) => item.exerciseId === exerciseId);
    const sets = (exercise?.sets || []).filter((set) => set && set.validated !== false);
    if (exercise && sets.length > 0) {
      return {
        date: session.finishedAt || session.startedAt,
        sessionId: session.id,
        sessionName: session.templateName,
        exercise,
        sets,
      };
    }
  }
  return null;
}

export function getPreviousMap(sessions, exercises) {
  const map = new Map();
  for (const exercise of exercises) {
    map.set(exercise.id, lastExercisePerformance(sessions, exercise.id));
  }
  return map;
}

function previousSnapshot(performance) {
  if (!performance) return null;
  return {
    date: performance.date,
    sessionId: performance.sessionId,
    sessionName: performance.sessionName,
    sets: performance.sets.map((set) => ({
      weight: set.weight ?? null,
      reps: set.reps ?? null,
      durationSec: set.durationSec ?? null,
      distanceM: set.distanceM ?? null,
    })),
  };
}

/**
 * Prépare une séance vierge :
 * - champs préremplis avec la dernière performance (référence, non validée) ;
 * - aucune série n'est considérée comme enregistrée.
 */
export function createDraft({ template, exercises, sessions }) {
  const now = new Date().toISOString();
  return {
    id: 'current',
    version: 1,
    templateId: template.id,
    templateCode: template.code,
    templateName: template.name,
    startedAt: now,
    updatedAt: now,
    activeExerciseIndex: 0,
    notes: '',
    exercises: exercises.map((exercise) => {
      const previous = lastExercisePerformance(sessions, exercise.id);
      const previousSets = previous?.sets || [];
      const count = Math.max(1, exercise.setsMin || 1);
      const sets = Array.from({ length: count }, (_, index) => {
        const source =
          previousSets[index] || (previousSets.length ? previousSets[previousSets.length - 1] : null);
        return emptySetFor(exercise, source);
      });
      return {
        exerciseId: exercise.id,
        name: exercise.name,
        shortName: exercise.shortName,
        tracking: exercise.tracking,
        repsUnit: exercise.repsUnit,
        per: exercise.per,
        previous: previousSnapshot(previous),
        sets,
      };
    }),
  };
}

export function normalizeDraft(draft) {
  if (!draft) return null;
  const normalized = clone(draft);
  normalized.notes = normalized.notes || '';
  normalized.activeExerciseIndex = Math.max(
    0,
    Math.min(
      Number(normalized.activeExerciseIndex) || 0,
      Math.max(0, (normalized.exercises || []).length - 1),
    ),
  );
  normalized.exercises = (normalized.exercises || []).map((exercise) => ({
    ...exercise,
    sets: (exercise.sets || []).map((set) => ({
      weight: hasValue(set.weight) ? Number(set.weight) : null,
      reps: hasValue(set.reps) ? Number(set.reps) : null,
      durationSec: hasValue(set.durationSec) ? Number(set.durationSec) : null,
      distanceM: hasValue(set.distanceM) ? Number(set.distanceM) : null,
      validated: Boolean(set.validated),
      validatedAt: set.validatedAt || null,
    })),
  }));
  return normalized;
}

export function draftStats(draft) {
  let totalSets = 0;
  let validatedSets = 0;
  for (const exercise of draft?.exercises || []) {
    totalSets += exercise.sets.length;
    validatedSets += exercise.sets.filter(
      (set) => set.validated && isSetComplete(exercise, set),
    ).length;
  }
  return {
    totalSets,
    validatedSets,
    exercises: draft?.exercises?.length || 0,
    progress: totalSets ? (validatedSets / totalSets) * 100 : 0,
  };
}

export function activeExercise(draft) {
  return draft?.exercises?.[draft.activeExerciseIndex] || null;
}

export function addSet(draft, exerciseIndex) {
  const exercise = draft.exercises[exerciseIndex];
  if (!exercise) return;
  const last = exercise.sets[exercise.sets.length - 1];
  exercise.sets.push(emptySetFor(exercise, last));
  draft.updatedAt = new Date().toISOString();
}

export function removeLastSet(draft, exerciseIndex) {
  const exercise = draft.exercises[exerciseIndex];
  if (!exercise || exercise.sets.length <= 1) return;
  exercise.sets.pop();
  draft.updatedAt = new Date().toISOString();
}

export function validateSet(draft, exerciseIndex, setIndex, validated = true) {
  const exercise = draft.exercises[exerciseIndex];
  const set = exercise?.sets?.[setIndex];
  if (!exercise || !set) return { ok: false, reason: 'Série introuvable.' };
  if (validated && !isSetComplete(exercise, set)) {
    return {
      ok: false,
      reason:
        exercise.tracking === 'duration'
          ? 'Renseigne la durée réalisée.'
          : exercise.tracking === 'weight-distance'
            ? 'Renseigne le poids et la distance.'
            : exercise.tracking === 'reps'
              ? 'Renseigne le nombre de répétitions.'
              : 'Renseigne le poids et le nombre de répétitions.',
    };
  }
  set.validated = validated;
  set.validatedAt = validated ? new Date().toISOString() : null;
  draft.updatedAt = new Date().toISOString();
  return { ok: true };
}

export function updateSetField(draft, exerciseIndex, setIndex, field, value) {
  const exercise = draft.exercises[exerciseIndex];
  const set = exercise?.sets?.[setIndex];
  if (!set) return;
  if (value === '' || value === null || value === undefined) {
    set[field] = null;
  } else {
    const normalized = String(value).replace(/\s/g, '').replace(',', '.');
    const number = Number(normalized);
    set[field] = Number.isFinite(number) ? number : null;
  }
  draft.updatedAt = new Date().toISOString();
}

/** Nettoyage final : on ne conserve QUE les séries validées. */
export function buildSessionFromDraft(draft, { finishedAt = new Date() } = {}) {
  const finish = finishedAt instanceof Date ? finishedAt : new Date(finishedAt);
  const started = new Date(draft.startedAt);
  const durationSec = Math.max(
    1,
    Math.round((finish.getTime() - (Number.isNaN(started.getTime()) ? finish.getTime() : started.getTime())) / 1000),
  );

  const exercises = (draft.exercises || [])
    .map((exercise) => {
      const validatedSets = (exercise.sets || [])
        .filter((set) => set.validated && isSetComplete(exercise, set))
        .map((set) => {
          const clean = {
            validated: true,
            validatedAt: set.validatedAt || finish.toISOString(),
          };
          if (exercise.tracking === 'weight-reps') {
            clean.weight = Number(set.weight);
            clean.reps = Number(set.reps);
          } else if (exercise.tracking === 'reps') {
            clean.reps = Number(set.reps);
          } else if (exercise.tracking === 'duration') {
            clean.durationSec = Number(set.durationSec);
          } else if (exercise.tracking === 'weight-distance') {
            clean.weight = Number(set.weight);
            clean.distanceM = Number(set.distanceM);
          }
          return clean;
        });
      if (!validatedSets.length) return null;
      return {
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        shortName: exercise.shortName,
        tracking: exercise.tracking,
        repsUnit: exercise.repsUnit,
        per: exercise.per,
        sets: validatedSets,
      };
    })
    .filter(Boolean);

  return {
    id: createId(),
    templateId: draft.templateId,
    templateCode: draft.templateCode,
    templateName: draft.templateName,
    startedAt: draft.startedAt,
    finishedAt: finish.toISOString(),
    durationSec,
    notes: (draft.notes || '').trim().slice(0, 2000),
    exercises,
    createdAt: new Date().toISOString(),
    programVersion: 1,
  };
}

export function getPreviousSessionForTemplate(sessions, templateId, beforeSession = null) {
  return (
    sessions.find(
      (session) =>
        session.templateId === templateId &&
        (!beforeSession || new Date(session.finishedAt) < new Date(beforeSession.finishedAt)),
    ) || null
  );
}

export function nextTemplateId(sessions) {
  if (!sessions.length) return 'A';
  const map = { A: 'B', B: 'C', C: 'A' };
  return map[sessions[0].templateId] || 'A';
}

/* --------------------------------------------------------------------------
 * Calculs de performance
 * ------------------------------------------------------------------------ */

export function setPrimaryValue(exercise, set) {
  switch (exercise.tracking) {
    case 'weight-reps':
      return Number(set.weight) || 0;
    case 'reps':
      return Number(set.reps) || 0;
    case 'duration':
      return Number(set.durationSec) || 0;
    case 'weight-distance':
      return Number(set.distanceM) || 0;
    default:
      return 0;
  }
}

export function sessionVolume(session) {
  let total = 0;
  for (const exercise of session?.exercises || []) {
    if (exercise.tracking !== 'weight-reps') continue;
    for (const set of exercise.sets || []) {
      total += (Number(set.weight) || 0) * (Number(set.reps) || 0);
    }
  }
  return total;
}

export function sessionSetCount(session) {
  return (session?.exercises || []).reduce(
    (total, exercise) => total + (exercise.sets?.length || 0),
    0,
  );
}

function exerciseTotal(exercise) {
  const sets = exercise?.sets || [];
  if (!sets.length) return { value: 0, unit: '' };
  switch (exercise.tracking) {
    case 'weight-reps':
      return {
        value: sets.reduce((sum, set) => sum + (Number(set.weight) || 0) * (Number(set.reps) || 0), 0),
        unit: 'kg',
      };
    case 'reps':
      return {
        value: sets.reduce((sum, set) => sum + (Number(set.reps) || 0), 0),
        unit: 'reps',
      };
    case 'duration':
      return {
        value: sets.reduce((sum, set) => sum + (Number(set.durationSec) || 0), 0),
        unit: 's',
      };
    case 'weight-distance':
      return {
        value: sets.reduce((sum, set) => sum + (Number(set.distanceM) || 0), 0),
        unit: 'm',
      };
    default:
      return { value: 0, unit: '' };
  }
}

/** Comparaison exercice par exercice avec la séance précédente du même type. */
export function compareSessions(current, previous) {
  if (!current) return null;
  const previousExercises = new Map(
    (previous?.exercises || []).map((exercise) => [exercise.exerciseId, exercise]),
  );
  const perExercise = new Map();
  for (const exercise of current.exercises || []) {
    const old = previousExercises.get(exercise.exerciseId);
    if (!old) {
      perExercise.set(exercise.exerciseId, {
        currentValue: exerciseTotal(exercise).value,
        previousValue: null,
        delta: null,
        unit: exerciseTotal(exercise).unit,
      });
      continue;
    }
    const currentTotal = exerciseTotal(exercise);
    const previousTotal = exerciseTotal(old);
    perExercise.set(exercise.exerciseId, {
      currentValue: currentTotal.value,
      previousValue: previousTotal.value,
      delta: currentTotal.value - previousTotal.value,
      unit: currentTotal.unit,
    });
  }

  const currentVolume = sessionVolume(current);
  const previousVolume = sessionVolume(previous);
  const volumeDelta = previous ? currentVolume - previousVolume : null;
  const volumePercent =
    previous && previousVolume > 0 ? (volumeDelta / previousVolume) * 100 : null;

  return {
    previous,
    perExercise,
    currentVolume,
    previousVolume,
    volumeDelta,
    volumePercent,
    setsDelta: previous ? sessionSetCount(current) - sessionSetCount(previous) : null,
  };
}

export function sessionProgressSummary(session, previous) {
  if (!previous) {
    return { label: 'Première fois', positive: null, detail: 'Aucune référence' };
  }
  const currentVolume = sessionVolume(session);
  const previousVolume = sessionVolume(previous);
  if (currentVolume > 0 && previousVolume > 0) {
    const delta = currentVolume - previousVolume;
    const pct = (delta / previousVolume) * 100;
    if (Math.round(pct) === 0) {
      return { label: 'Volume stable', positive: null, detail: 'vs séance précédente' };
    }
    return {
      label: `${pct > 0 ? '+' : '−'}${formatNumber(Math.abs(Math.round(pct)), 0)} %`,
      positive: pct > 0,
      detail: `de volume vs ${formatDateShort(previous.finishedAt)}`,
    };
  }
  const delta = sessionSetCount(session) - sessionSetCount(previous);
  if (delta === 0) {
    return { label: 'Séance complétée', positive: null, detail: `vs ${formatDateShort(previous.finishedAt)}` };
  }
  return {
    label: `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${Math.abs(delta) > 1 ? 'séries' : 'série'}`,
    positive: delta > 0,
    detail: `vs ${formatDateShort(previous.finishedAt)}`,
  };
}

export function setDelta(exercise, currentSet, previousSet) {
  if (!currentSet || !previousSet) return null;
  if (exercise.tracking === 'weight-reps') {
    const cw = Number(currentSet.weight) || 0;
    const pw = Number(previousSet.weight) || 0;
    if (cw !== pw) return { positive: cw > pw, text: `${cw > pw ? '+' : '−'}${formatKg(Math.abs(cw - pw))}` };
    const cr = Number(currentSet.reps) || 0;
    const pr = Number(previousSet.reps) || 0;
    if (cr !== pr) {
      return {
        positive: cr > pr,
        text: `${cr > pr ? '+' : '−'}${Math.abs(cr - pr)} ${Math.abs(cr - pr) > 1 ? 'reps' : 'rep'}`,
      };
    }
    return null;
  }
  if (exercise.tracking === 'reps') {
    const delta = (Number(currentSet.reps) || 0) - (Number(previousSet.reps) || 0);
    if (!delta) return null;
    return { positive: delta > 0, text: `${delta > 0 ? '+' : '−'}${Math.abs(delta)} reps` };
  }
  if (exercise.tracking === 'duration') {
    const delta = (Number(currentSet.durationSec) || 0) - (Number(previousSet.durationSec) || 0);
    if (!delta) return null;
    return { positive: delta > 0, text: `${delta > 0 ? '+' : '−'}${Math.abs(delta)} s` };
  }
  if (exercise.tracking === 'weight-distance') {
    const delta = (Number(currentSet.distanceM) || 0) - (Number(previousSet.distanceM) || 0);
    if (delta) return { positive: delta > 0, text: `${delta > 0 ? '+' : '−'}${Math.abs(delta)} m` };
    const wd = (Number(currentSet.weight) || 0) - (Number(previousSet.weight) || 0);
    if (wd) return { positive: wd > 0, text: `${wd > 0 ? '+' : '−'}${formatKg(Math.abs(wd))}` };
  }
  return null;
}

function bestSetForExercise(exercise) {
  const sets = exercise?.sets || [];
  if (!sets.length) return null;
  if (exercise.tracking === 'weight-reps') {
    return [...sets].sort(
      (a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0) || (Number(b.reps) || 0) - (Number(a.reps) || 0),
    )[0];
  }
  if (exercise.tracking === 'reps') {
    return [...sets].sort((a, b) => (Number(b.reps) || 0) - (Number(a.reps) || 0))[0];
  }
  if (exercise.tracking === 'duration') {
    return [...sets].sort((a, b) => (Number(b.durationSec) || 0) - (Number(a.durationSec) || 0))[0];
  }
  if (exercise.tracking === 'weight-distance') {
    return [...sets].sort(
      (a, b) => (Number(b.distanceM) || 0) - (Number(a.distanceM) || 0) || (Number(b.weight) || 0) - (Number(a.weight) || 0),
    )[0];
  }
  return sets[0];
}

/** Statistiques complètes pour un exercice donné. */
export function exerciseStats(sessions, exercise) {
  const entries = [];
  for (const session of [...sessions].reverse()) {
    const data = (session.exercises || []).find((item) => item.exerciseId === exercise.id);
    if (!data || !data.sets?.length) continue;
    const bestSet = bestSetForExercise({ ...exercise, sets: data.sets });
    const totals = exerciseTotal({ ...exercise, sets: data.sets });
    let maxWeight = null;
    let maxReps = null;
    let maxDuration = null;
    let maxDistance = null;
    for (const set of data.sets) {
      if (hasValue(set.weight)) maxWeight = Math.max(maxWeight ?? 0, Number(set.weight));
      if (hasValue(set.reps)) maxReps = Math.max(maxReps ?? 0, Number(set.reps));
      if (hasValue(set.durationSec)) maxDuration = Math.max(maxDuration ?? 0, Number(set.durationSec));
      if (hasValue(set.distanceM)) maxDistance = Math.max(maxDistance ?? 0, Number(set.distanceM));
    }
    entries.push({
      session,
      exercise: data,
      date: session.finishedAt || session.startedAt,
      sets: data.sets,
      bestSet,
      total: totals.value,
      unit: totals.unit,
      maxWeight,
      maxReps,
      maxDuration,
      maxDistance,
      volume: sessionVolume({ exercises: [data] }),
    });
  }

  const lastEntry = entries[entries.length - 1] || null;
  let bestWeight = null;
  let bestWeightEntry = null;
  let bestReps = null;
  let bestRepsEntry = null;
  let bestPrimary = null;
  let bestPrimaryEntry = null;
  for (const entry of entries) {
    if (entry.maxWeight !== null && (bestWeight === null || entry.maxWeight > bestWeight)) {
      bestWeight = entry.maxWeight;
      bestWeightEntry = entry;
    }
    if (entry.maxReps !== null && (bestReps === null || entry.maxReps > bestReps)) {
      bestReps = entry.maxReps;
      bestRepsEntry = entry;
    }
    if (entry.total > 0 && (bestPrimary === null || entry.total > bestPrimary)) {
      bestPrimary = entry.total;
      bestPrimaryEntry = entry;
    }
  }

  return {
    exercise,
    entries,
    sessionsCount: entries.length,
    lastEntry,
    lastSet: lastEntry?.bestSet || null,
    lastDate: lastEntry?.date || null,
    lastWeight: lastEntry?.maxWeight ?? null,
    bestWeight,
    bestWeightEntry,
    bestReps,
    bestRepsEntry,
    bestSet: lastEntry?.bestSet || null,
    bestPrimary,
    bestPrimaryEntry,
    lastTotal: lastEntry?.total ?? null,
    unit: entries[0]?.unit || '',
  };
}

export function metricOptionsFor(exercise) {
  switch (exercise.tracking) {
    case 'weight-reps':
      return [
        { id: 'weight', label: 'Charge max', unit: 'kg' },
        { id: 'volume', label: 'Volume', unit: 'kg' },
        { id: 'reps', label: 'Répétitions', unit: 'reps' },
      ];
    case 'reps':
      return [{ id: 'reps', label: 'Répétitions', unit: 'reps' }];
    case 'duration':
      return [{ id: 'duration', label: 'Durée', unit: 's' }];
    case 'weight-distance':
      return [
        { id: 'distance', label: 'Distance', unit: 'm' },
        { id: 'weight', label: 'Charge', unit: 'kg' },
      ];
    default:
      return [];
  }
}

export function chartSeries(stats, metric) {
  return stats.entries
    .map((entry) => {
      let value = 0;
      if (metric === 'weight') value = entry.maxWeight || 0;
      else if (metric === 'volume') value = entry.volume || 0;
      else if (metric === 'reps') value = entry.maxReps || 0;
      else if (metric === 'duration') value = entry.maxDuration || 0;
      else if (metric === 'distance') value = entry.maxDistance || 0;
      return {
        value,
        date: entry.date,
        label: formatSet(stats.exercise, entry.bestSet),
        sessionId: entry.session.id,
      };
    })
    .filter((point) => point.value > 0);
}

/** Liste compacte de tous les exercices déjà travaillés. */
export function exerciseRecords(sessions, exercises) {
  const rows = [];
  for (const exercise of exercises) {
    const stats = exerciseStats(sessions, exercise);
    if (!stats.entries.length) continue;
    rows.push({
      exercise,
      stats,
      lastSet: stats.lastSet,
      lastDate: stats.lastDate,
      bestWeight: stats.bestWeight,
      bestReps: stats.bestReps,
      bestPrimary: stats.bestPrimary,
    });
  }
  return rows;
}

export function groupSessionsByMonth(sessions) {
  const groups = [];
  for (const session of sessions) {
    const date = new Date(session.finishedAt || session.startedAt);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    let group = groups.find((item) => item.key === key);
    if (!group) {
      group = { key, date, sessions: [] };
      groups.push(group);
    }
    group.sessions.push(session);
  }
  return groups;
}

export function filterSessionsByPeriod(sessions, period) {
  if (period === 'all') return sessions;
  const now = new Date();
  const cutoff = new Date();
  if (period === '3m') cutoff.setMonth(now.getMonth() - 3);
  if (period === 'year') cutoff.setFullYear(now.getFullYear(), 0, 1);
  return sessions.filter((session) => new Date(session.finishedAt || session.startedAt) >= cutoff);
}

export function findExercise(exercises, exerciseId) {
  return exercises.find((exercise) => exercise.id === exerciseId) || null;
}

export function totalLifetimeStats(sessions) {
  return {
    sessions: sessions.length,
    sets: sessions.reduce((sum, session) => sum + sessionSetCount(session), 0),
    timeSec: sessions.reduce((sum, session) => sum + (Number(session.durationSec) || 0), 0),
  };
}

/**
 * Progression de charge façon charte (« +2,5 kg ») entre une séance et la
 * précédente du même type : somme des écarts de charge maximale sur les
 * exercices avec poids présents dans les deux séances.
 */
export function weightProgress(session, previous) {
  if (!session) return { label: '—', value: null, positive: null };
  if (!previous) return { label: 'Première', value: null, positive: null };
  const prevMax = new Map();
  for (const exercise of previous.exercises || []) {
    if (exercise.tracking !== 'weight-reps' && exercise.tracking !== 'weight-distance') continue;
    const max = Math.max(0, ...(exercise.sets || []).map((set) => Number(set.weight) || 0));
    if (max > 0) prevMax.set(exercise.exerciseId, max);
  }
  let delta = 0;
  let compared = 0;
  for (const exercise of session.exercises || []) {
    if (!prevMax.has(exercise.exerciseId)) continue;
    const max = Math.max(0, ...(exercise.sets || []).map((set) => Number(set.weight) || 0));
    if (max <= 0) continue;
    delta += max - prevMax.get(exercise.exerciseId);
    compared += 1;
  }
  if (!compared) return { label: '+0 kg', value: 0, positive: null };
  const rounded = Math.round(delta * 100) / 100;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '+';
  return {
    label: `${sign}${formatNumber(Math.abs(rounded), 2)} kg`,
    value: rounded,
    positive: rounded > 0 ? true : rounded < 0 ? false : null,
  };
}

/** Progression globale (%) : charge max moyenne, premières vs dernières séances. */
export function globalProgressPercent(sessions) {
  const ordered = [...sessions].reverse();
  const first = new Map();
  const last = new Map();
  for (const session of ordered) {
    for (const exercise of session.exercises || []) {
      if (exercise.tracking !== 'weight-reps') continue;
      const max = Math.max(0, ...(exercise.sets || []).map((set) => Number(set.weight) || 0));
      if (max <= 0) continue;
      if (!first.has(exercise.exerciseId)) first.set(exercise.exerciseId, max);
      last.set(exercise.exerciseId, max);
    }
  }
  let ratioSum = 0;
  let count = 0;
  for (const [id, start] of first) {
    const end = last.get(id);
    if (!start || !end) continue;
    ratioSum += (end - start) / start;
    count += 1;
  }
  if (!count) return null;
  return (ratioSum / count) * 100;
}
