import { getAllSessions, getProgram } from '../db.js';
import {
  chartSeries,
  exerciseRecords,
  exerciseStats,
  metricOptionsFor,
} from '../domain.js';
import {
  formatDateShort,
  formatKg,
  formatNumber,
  formatSeconds,
  formatSet,
} from '../format.js';
import {
  emptyState,
  escapeHtml,
  icon,
  openSheet,
  pageHeading,
  sectionHeading,
} from '../ui.js';
import { lineChart } from '../charts.js';
import { openWorkoutPicker } from '../start-workout.js';

function bestRecordValue(record) {
  const { exercise, stats } = record;
  if (exercise.tracking === 'weight-reps') {
    return stats.bestWeight === null ? '—' : formatKg(stats.bestWeight);
  }
  if (exercise.tracking === 'reps') {
    return stats.bestReps === null ? '—' : `${formatNumber(stats.bestReps, 0)} reps`;
  }
  if (exercise.tracking === 'duration') {
    const max = Math.max(0, ...stats.entries.map((entry) => entry.maxDuration || 0));
    return max ? formatSeconds(max) : '—';
  }
  const max = Math.max(0, ...stats.entries.map((entry) => entry.maxDistance || 0));
  return max ? `${formatNumber(max, 0)} m` : '—';
}

function statCards(exercise, stats) {
  if (!stats.entries.length) {
    return [
      { label: 'Dernier', value: '—' },
      { label: 'Record', value: '—' },
      { label: 'Séances', value: '0' },
    ];
  }
  if (exercise.tracking === 'weight-reps') {
    return [
      {
        label: 'Dernier poids',
        value: stats.lastWeight === null ? '—' : formatKg(stats.lastWeight),
        sub: formatDateShort(stats.lastDate),
      },
      {
        label: 'Meilleur poids',
        value: stats.bestWeight === null ? '—' : formatKg(stats.bestWeight),
        sub: 'record',
      },
      {
        label: 'Meilleures reps',
        value: stats.bestReps === null ? '—' : `${formatNumber(stats.bestReps, 0)} reps`,
        sub: 'record',
      },
    ];
  }
  if (exercise.tracking === 'reps') {
    return [
      {
        label: 'Dernières reps',
        value: stats.lastEntry?.maxReps ? `${formatNumber(stats.lastEntry.maxReps, 0)} reps` : '—',
        sub: formatDateShort(stats.lastDate),
      },
      {
        label: 'Record',
        value: stats.bestReps === null ? '—' : `${formatNumber(stats.bestReps, 0)} reps`,
        sub: 'record',
      },
      { label: 'Séances', value: String(stats.sessionsCount), sub: 'avec cet exercice' },
    ];
  }
  if (exercise.tracking === 'duration') {
    const best = Math.max(0, ...stats.entries.map((entry) => entry.maxDuration || 0));
    return [
      {
        label: 'Dernière durée',
        value: stats.lastEntry?.maxDuration
          ? formatSeconds(stats.lastEntry.maxDuration)
          : '—',
        sub: formatDateShort(stats.lastDate),
      },
      { label: 'Record', value: best ? formatSeconds(best) : '—', sub: 'durée max' },
      { label: 'Séances', value: String(stats.sessionsCount), sub: 'avec cet exercice' },
    ];
  }
  const bestDistance = Math.max(0, ...stats.entries.map((entry) => entry.maxDistance || 0));
  return [
    {
      label: 'Dernier poids',
      value: stats.lastWeight === null ? '—' : formatKg(stats.lastWeight),
      sub: formatDateShort(stats.lastDate),
    },
    {
      label: 'Meilleur poids',
      value: stats.bestWeight === null ? '—' : formatKg(stats.bestWeight),
      sub: 'record',
    },
    {
      label: 'Meilleure distance',
      value: bestDistance ? `${formatNumber(bestDistance, 0)} m` : '—',
      sub: 'record',
    },
  ];
}

function groupsFromRecords(records, templates, exercisesById) {
  const groups = [];
  for (const template of ['A', 'B', 'C'].map((id) => templates[id]).filter(Boolean)) {
    const rows = records.filter((record) =>
      template.exerciseIds.includes(record.exercise.id),
    );
    if (rows.length) groups.push({ template, rows });
  }
  return groups;
}

function recordsHtml(groups, selectedId) {
  if (!groups.length) return '';
  return `<div class="records-section">
    ${sectionHeading('Tes records', '<span class="section-link">par exercice</span>')}
    ${groups
      .map(
        (group) => `<div class="records-group">
          <div class="records-group-label"><span class="code">${escapeHtml(
            group.template.code,
          )}</span> ${escapeHtml(group.template.name)}</div>
          <div class="records-group-list">
            ${group.rows
              .map(
                (record) => `<button type="button" class="record-row ${
                  record.exercise.id === selectedId ? 'is-selected' : ''
                }" data-record-exercise="${record.exercise.id}">
                  <span class="record-main">
                    <span class="record-name">${escapeHtml(record.exercise.name)}</span>
                    <span class="record-sub">Dernier : ${escapeHtml(
                      formatSet(record.exercise, record.lastSet, { compact: true }),
                    )}${record.lastDate ? ` · ${formatDateShort(record.lastDate)}` : ''}</span>
                  </span>
                  <span class="record-value">
                    <strong>${escapeHtml(bestRecordValue(record))}</strong>
                    <span>record</span>
                  </span>
                  ${icon('chevronRight', { size: 14, className: 'chevron' })}
                </button>`,
              )
              .join('')}
          </div>
        </div>`,
      )
      .join('')}
  </div>`;
}

export async function renderProgress() {
  const [sessions, program] = await Promise.all([getAllSessions(), getProgram()]);
  const { exercises, exercisesById, templatesById } = program;
  const records = exerciseRecords(sessions, exercises);

  if (!sessions.length) {
    return {
      html: `<section class="page-enter">
        ${pageHeading({
          eyebrow: 'Suivi',
          title: 'Progression',
          subtitle: 'Tes charges, tes records, ton évolution.',
        })}
        ${emptyState({
          iconName: 'progress',
          title: 'Pas encore de données',
          text: 'Termine une séance pour visualiser l’évolution de chaque exercice, tes records et tes meilleures séries.',
          action: `<button type="button" class="button button-primary" data-progress-start>${icon(
            'play',
            { size: 16 },
          )} Commencer un workout</button>`,
        })}
      </section>`,
      mount(view) {
        view.querySelector('[data-progress-start]')?.addEventListener('click', () => {
          openWorkoutPicker(sessions);
        });
      },
    };
  }

  const firstSessionExercise = (sessions[0]?.exercises || []).find(
    (exercise) => exercisesById[exercise.exerciseId],
  );
  let selectedId =
    firstSessionExercise?.exerciseId ||
    records[0]?.exercise.id ||
    exercises[0]?.id;

  let currentExercise = exercisesById[selectedId] || exercises[0];
  let currentStats = exerciseStats(sessions, currentExercise);
  let currentMetric = metricOptionsFor(currentExercise)[0]?.id || 'weight';
  let groups = groupsFromRecords(records, templatesById, exercisesById);

  function metricButtons(exercise) {
    const options = metricOptionsFor(exercise);
    if (options.length <= 1) return '';
    return `<div class="chart-metric-tabs">
      ${options
        .map(
          (option) =>
            `<button type="button" class="chart-metric-tab ${
              option.id === currentMetric ? 'is-active' : ''
            }" data-metric="${option.id}">${escapeHtml(option.label)}</button>`,
        )
        .join('')}
    </div>`;
  }

  function contentHtml() {
    const options = metricOptionsFor(currentExercise);
    const metric = options.find((option) => option.id === currentMetric) || options[0];
    const series = chartSeries(currentStats, currentMetric);
    const cards = statCards(currentExercise, currentStats);
    return `<div class="progress-section" data-progress-main>
      <button type="button" class="exercise-selector" data-select-exercise aria-label="Choisir un exercice">
        <span class="exercise-selector-copy">
          <span>Exercice</span>
          <strong>${escapeHtml(currentExercise.name)}</strong>
        </span>
        <span class="chart-unit">${currentStats.entries.length} séance${
          currentStats.entries.length > 1 ? 's' : ''
        }</span>
        ${icon('chevronDown', { size: 16, className: 'chevron' })}
      </button>

      <div class="stat-grid">
        ${cards
          .map(
            (card) => `<div class="stat-card">
              <div class="stat-card-label">${escapeHtml(card.label)}</div>
              <div class="stat-card-value">${escapeHtml(card.value)}</div>
              ${card.sub ? `<div class="stat-card-sub">${escapeHtml(card.sub)}</div>` : ''}
            </div>`,
          )
          .join('')}
      </div>

      <div class="chart-card">
        <div class="chart-head">
          <div>
            <div class="chart-title">${escapeHtml(metric?.label || 'Évolution')}</div>
            <div class="chart-unit">${escapeHtml(metric?.unit || '')} · par séance</div>
          </div>
          ${metricButtons(currentExercise)}
        </div>
        ${lineChart({
          points: series,
          unit: metric?.unit || '',
          metricLabel: metric?.label || '',
        })}
      </div>

      ${recordsHtml(groups, selectedId)}
    </div>`;
  }

  const html = `<section class="page-enter">
    ${pageHeading({
      eyebrow: 'Suivi',
      title: 'Progression',
      subtitle: 'Choisis un exercice et suis son évolution.',
    })}

    <div class="progress-hero">
      <div>
        <div class="big-number tnum">${sessions.length}</div>
        <div class="hero-label">Séance${sessions.length > 1 ? 's' : ''} réalisée${
          sessions.length > 1 ? 's' : ''
        }</div>
      </div>
      <div class="progress-hero-side">
        <p class="eyebrow">Dernière</p>
        <strong>${escapeHtml(formatDateShort(sessions[0].finishedAt || sessions[0].startedAt))}</strong>
      </div>
    </div>

    <div data-progress-content>${contentHtml()}</div>
  </section>`;

  return {
    html,
    mount(view) {
      const controller = new AbortController();
      const content = view.querySelector('[data-progress-content]');

      function redraw({ scrollToChart = false } = {}) {
        content.innerHTML = contentHtml();
        if (scrollToChart) {
          content.querySelector('.exercise-selector')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }
      }

      function chooseExercise(exerciseId) {
        const next = exercisesById[exerciseId];
        if (!next) return;
        selectedId = exerciseId;
        currentExercise = next;
        currentStats = exerciseStats(sessions, next);
        currentMetric = metricOptionsFor(next)[0]?.id || 'weight';
        redraw({ scrollToChart: true });
      }

      function openExercisePicker() {
        const groupsForPicker = ['A', 'B', 'C']
          .map((id) => templatesById[id])
          .filter(Boolean);
        const contentHtmlSheet = groupsForPicker
          .map(
            (template) => `<div class="picker-group">
              <p class="picker-group-label">Séance ${template.code} · ${escapeHtml(
                template.name,
              )}</p>
              <div class="picker-list">
                ${template.exerciseIds
                  .map((id) => exercisesById[id])
                  .filter(Boolean)
                  .map(
                    (exercise) => `<button type="button" class="picker-item ${
                      exercise.id === selectedId ? 'is-active' : ''
                    }" data-pick-exercise="${exercise.id}">
                      <span style="flex:1">${escapeHtml(exercise.name)}</span>
                      ${icon('check', { size: 16, className: 'check' })}
                    </button>`,
                  )
                  .join('')}
              </div>
            </div>`,
          )
          .join('');
        const sheet = openSheet({
          title: 'Choisir un exercice',
          subtitle: 'Sélectionne un mouvement pour voir sa courbe.',
          content: contentHtmlSheet,
          onMount(wrapper, close) {
            wrapper.querySelectorAll('[data-pick-exercise]').forEach((button) => {
              button.addEventListener('click', () => {
                const id = button.dataset.pickExercise;
                close();
                chooseExercise(id);
              });
            });
          },
        });
        void sheet;
      }

      view.addEventListener(
        'click',
        (event) => {
          const recordButton = event.target.closest('[data-record-exercise]');
          if (recordButton) {
            chooseExercise(recordButton.dataset.recordExercise);
            return;
          }
          const selector = event.target.closest('[data-select-exercise]');
          if (selector) {
            openExercisePicker();
            return;
          }
          const metricButton = event.target.closest('[data-metric]');
          if (metricButton) {
            currentMetric = metricButton.dataset.metric;
            redraw();
            return;
          }
          const point = event.target.closest('[data-chart-point]');
          if (point) {
            const caption = content.querySelector('[data-chart-caption]');
            if (caption) caption.textContent = point.dataset.caption || '';
            content.querySelectorAll('.chart-point-group').forEach((group) => {
              group.classList.toggle('is-selected', group === point);
            });
          }
        },
        { signal: controller.signal },
      );

      view.addEventListener(
        'keydown',
        (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          const point = event.target.closest('[data-chart-point]');
          if (!point) return;
          event.preventDefault();
          point.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        },
        { signal: controller.signal },
      );

      return () => controller.abort();
    },
  };
}
