const LOCALE = 'fr-FR';

export function formatNumber(value, maxFractionDigits = 2) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) {
    return '—';
  }
  return new Intl.NumberFormat(LOCALE, {
    maximumFractionDigits: maxFractionDigits,
  }).format(Number(value));
}

export function formatKg(value) {
  return `${formatNumber(value, 2)} kg`;
}

export function formatMeters(value) {
  return `${formatNumber(value, 1)} m`;
}

export function formatSeconds(value) {
  const seconds = Math.max(0, Math.round(Number(value) || 0));
  if (seconds < 60) return `${seconds} s`;
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${mins} min ${rest} s` : `${mins} min`;
}

export function formatTimer(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function formatElapsed(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Durée d'une séance terminée, format court. */
export function formatWorkoutDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (sec < 60) return '< 1 min';
  const totalMinutes = Math.round(sec / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

export function capitalize(text = '') {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const dateShort = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const dateLong = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const monthYear = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const dayMonth = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function asDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateShort(value) {
  const date = asDate(value);
  if (!date) return '—';
  return capitalize(dateShort.format(date).replace(',', ''));
}

export function formatDateLong(value) {
  const date = asDate(value);
  if (!date) return '—';
  return capitalize(dateLong.format(date));
}

export function formatMonthYear(value) {
  const date = asDate(value);
  if (!date) return '—';
  return capitalize(monthYear.format(date));
}

export function formatDayMonth(value) {
  const date = asDate(value);
  if (!date) return '—';
  return dateShort.format(date).replace(',', '');
}

export function formatDateNumeric(value) {
  const date = asDate(value);
  if (!date) return '—';
  return fullDate.format(date);
}

export function isSameDay(a, b) {
  const da = asDate(a);
  const db = asDate(b);
  if (!da || !db) return false;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function formatRelativeDate(value) {
  const date = asDate(value);
  if (!date) return '—';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (isSameDay(date, today)) return 'Aujourd’hui';
  if (isSameDay(date, yesterday)) return 'Hier';
  return formatDateShort(date);
}

export function formatSigned(value, suffix = '') {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return '0';
  return `${n > 0 ? '+' : '−'}${formatNumber(Math.abs(n), 2)}${suffix}`;
}

export function formatSignedPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || Math.round(n) === 0) return '0 %';
  return `${n > 0 ? '+' : '−'}${formatNumber(Math.abs(Math.round(n)), 0)} %`;
}

export function plural(count, singular, pluralForm) {
  return `${count} ${Number(count) > 1 ? pluralForm : singular}`;
}

/** « 8–12 reps », « 30–45 s », « 20–40 m ». */
export function formatTarget(exercise) {
  if (!exercise) return '';
  const range =
    exercise.repsMin === exercise.repsMax
      ? `${exercise.repsMin}`
      : `${exercise.repsMin}–${exercise.repsMax}`;
  if (exercise.tracking === 'duration') return `${range} s`;
  if (exercise.repsUnit === 'm') return `${range} m`;
  return `${range} reps${exercise.per ? ` / ${exercise.per}` : ''}`;
}

/** Ex. « 40 kg × 12 reps ». */
export function formatSet(exercise, set, { compact = false } = {}) {
  if (!exercise || !set) return '—';
  const per = exercise.per ? ` / ${exercise.per}` : '';
  if (exercise.tracking === 'weight-reps') {
    const reps = compact ? formatNumber(set.reps, 1) : `${formatNumber(set.reps, 1)} reps${per}`;
    return `${formatKg(set.weight)} × ${reps}`;
  }
  if (exercise.tracking === 'reps') {
    return `${formatNumber(set.reps, 1)} reps${per}`;
  }
  if (exercise.tracking === 'duration') {
    return formatSeconds(set.durationSec);
  }
  if (exercise.tracking === 'weight-distance') {
    return `${formatKg(set.weight)} × ${formatMeters(set.distanceM)}`;
  }
  return '—';
}

export function restDurationLabel(seconds) {
  return formatSeconds(seconds);
}

export function firstSetLabel(exercise, set) {
  return formatSet(exercise, set);
}

export function formatStorageBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Ko';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${formatNumber(bytes / (1024 * 1024), 1)} Mo`;
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 5) return 'Bonne nuit';
  if (hour < 12) return 'Bonjour';
  if (hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

/** Date façon charte : « Sam. 16 Nov. 2024 ». */
export function charteDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(date).replace('.', '');
  const month = new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(date).replace('.', '');
  const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const monthLabel = month.length > 4 ? `${cap(month.slice(0, 4))}.` : cap(month) + (month.length === 3 ? '.' : '');
  return `${cap(day)}. ${date.getDate()} ${monthLabel} ${date.getFullYear()}`;
}

/** Durée façon charte : « 1h 12min », « 48min ». */
export function compactDuration(seconds) {
  const totalMinutes = Math.round(Math.max(0, Number(seconds) || 0) / 60);
  if (totalMinutes < 1) return '< 1min';
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (!h) return `${m}min`;
  return `${h}h ${String(m).padStart(2, '0')}min`;
}
