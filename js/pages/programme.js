import { getProgram } from '../db.js';
import { PROGRAM_META } from '../program.js';
import { escapeHtml, icon, sectionHeading } from '../ui.js';

function setsRepsLabel(exercise) {
  const sets =
    exercise.setsMin === exercise.setsMax
      ? String(exercise.setsMin)
      : `${exercise.setsMin}–${exercise.setsMax}`;
  const range =
    exercise.repsMin === exercise.repsMax
      ? String(exercise.repsMin)
      : `${exercise.repsMin}–${exercise.repsMax}`;
  if (exercise.tracking === 'duration') return `${sets} × ${range} s`;
  if (exercise.repsUnit === 'm') return `${sets} × ${range} m`;
  return `${sets} × ${range}${exercise.per ? ` / ${exercise.per}` : ''}`;
}

function sessionAccordion(template, exercisesById, index) {
  return `<details class="program-accordion" ${index === 0 ? 'open' : ''}>
    <summary>
      <span class="session-code">${escapeHtml(template.code)}</span>
      <span class="program-accordion-summary-main">
        <h3>Séance ${escapeHtml(template.code)} — ${escapeHtml(template.name)}</h3>
        <p>${escapeHtml(template.focus.join(' · '))} · ${template.exerciseIds.length} exercices</p>
      </span>
      <span class="chevron-down">${icon('chevronDown', { size: 17 })}</span>
    </summary>
    <div class="program-accordion-body">
      <div class="program-note"><strong>Échauffement.</strong> ${escapeHtml(template.warmup)}</div>
      ${template.exerciseIds
        .map((id, exerciseIndex) => {
          const exercise = exercisesById[id];
          if (!exercise) return '';
          return `<div class="program-exercise-block">
            <div class="program-exercise-block-top">
              <span class="program-exercise-block-name"><span style="color:var(--muted-dim);font-variant-numeric:tabular-nums;margin-right:6px">${String(
                exerciseIndex + 1,
              ).padStart(2, '0')}</span>${escapeHtml(exercise.name)}</span>
              <span class="program-exercise-block-target">${escapeHtml(
                setsRepsLabel(exercise),
              )}</span>
            </div>
            <p class="program-exercise-block-cue">${escapeHtml(exercise.cue)}</p>
            <div class="program-exercise-block-meta">
              <span>Repos ${escapeHtml(exercise.restLabel)}</span>
              <span>${escapeHtml(exercise.setsMin === exercise.setsMax ? `${exercise.setsMin} séries` : `${exercise.setsMin} à ${exercise.setsMax} séries`)}</span>
            </div>
          </div>`;
        })
        .join('')}
      <div class="program-note"><strong>À retenir.</strong> ${escapeHtml(template.note)}</div>
    </div>
  </details>`;
}

export async function renderProgramme() {
  const { templatesById, exercisesById } = await getProgram();
  const sessions = ['A', 'B', 'C'].map((id) => templatesById[id]).filter(Boolean);
  const weekdays = ['Lundi', 'Mercredi', 'Vendredi'];

  const html = `<section class="page-enter">
    <header class="back-header">
      <a class="back-link" href="#/settings" aria-label="Retour aux paramètres">${icon(
        'arrowLeft',
        { size: 18 },
      )}</a>
      <span class="back-title">Paramètres</span>
    </header>

    <div class="program-hero">
      <p class="eyebrow">Programme intégré</p>
      <h1>${escapeHtml(PROGRAM_META.title.replace('Programme ', ''))}</h1>
      <p style="color:var(--accent);font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;margin-top:4px">${escapeHtml(
        PROGRAM_META.subtitle,
      )}</p>
      <p>${escapeHtml(PROGRAM_META.intro)}</p>
      <div class="program-hero-meta">
        <span class="meta-pill">${icon('calendar', { size: 13 })} ${escapeHtml(
          PROGRAM_META.frequency,
        )}</span>
        <span class="meta-pill">${icon('clock', { size: 13 })} ${escapeHtml(
          PROGRAM_META.duration,
        )}</span>
        <span class="meta-pill">${icon('repeat', { size: 13 })} Rotation A → B → C</span>
      </div>
    </div>

    <div class="settings-section">
      ${sectionHeading('Organisation', '<span class="section-link">3 séances</span>')}
      <div class="card card-flat">
        <div class="program-schedule">
          ${sessions
            .map(
              (template, index) => `<div class="program-schedule-item">
                <strong>Séance ${escapeHtml(template.code)}</strong>
                <span>${weekdays[index]}</span>
              </div>`,
            )
            .join('')}
        </div>
        <p class="program-note">Si tu t’entraînes 2 fois par semaine, continue simplement la rotation : Semaine 1 → A puis B ; Semaine 2 → C puis A ; Semaine 3 → B puis C.</p>
      </div>
    </div>

    <div class="settings-section">
      ${sectionHeading('Les séances')}
      <div>
        ${sessions.map((template, index) => sessionAccordion(template, exercisesById, index)).join('')}
      </div>
    </div>

    <div class="settings-section">
      ${sectionHeading('Règles de progression')}
      <div class="card card-flat rules-list">
        ${PROGRAM_META.principles
          .map(
            (principle) => `<div class="rule-item">
              <span class="settings-row-icon">${icon('target', { size: 16 })}</span>
              <div>
                <div class="rule-item-title">${escapeHtml(principle.title)}</div>
                <p>${escapeHtml(principle.text)}</p>
              </div>
            </div>`,
          )
          .join('')}
      </div>
    </div>

    <div class="settings-section">
      ${sectionHeading('Démarrage & sécurité')}
      <div class="card card-flat rules-list">
        ${PROGRAM_META.safety
          .map(
            (line) => `<div class="rule-item">
              <span class="settings-row-icon">${icon('shield', { size: 16 })}</span>
              <p style="color:var(--muted)">${escapeHtml(line)}</p>
            </div>`,
          )
          .join('')}
      </div>
    </div>

    <div class="settings-section">
      ${sectionHeading('Repères pour bien progresser')}
      <div class="card card-flat">
        <p style="color:var(--muted);font-size:11px;line-height:1.6">${escapeHtml(
          PROGRAM_META.closing,
        )}</p>
        <p style="margin-top:9px;color:var(--muted);font-size:11px;line-height:1.6">${escapeHtml(
          PROGRAM_META.cardio,
        )}</p>
      </div>
    </div>

    <p style="margin:26px 4px 0;color:var(--muted-dim);font-size:9.5px;line-height:1.6;text-align:center">Source : ${escapeHtml(
      PROGRAM_META.source,
    )}<br />Aucun exercice ni consigne n’a été ajouté ou modifié par l’application.</p>

    <div class="home-footer">
      ${icon('dumbbell', { size: 13 })}
      <span>Track · Improve · Repeat</span>
    </div>
  </section>`;

  return { html };
}
