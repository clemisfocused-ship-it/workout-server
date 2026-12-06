import {
  formatDateShort,
  formatDayMonth,
  formatNumber,
} from './format.js';
import { escapeHtml } from './ui.js';

function compactValue(value) {
  if (value >= 1000000) return `${formatNumber(value / 1000000, 1)}M`;
  if (value >= 1000) return `${formatNumber(value / 1000, 1)}k`;
  if (Number.isInteger(value)) return String(value);
  return formatNumber(value, 2).replace(/,00$/, '');
}

function niceStep(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  let niceFraction;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;
  return niceFraction * 10 ** exponent;
}

function smoothPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const previous = points[i - 1];
    const current = points[i];
    const midX = (previous.x + current.x) / 2;
    path += ` C ${midX} ${previous.y}, ${midX} ${current.y}, ${current.x} ${current.y}`;
  }
  return path;
}

/**
 * Graphique en courbe responsive (SVG, aucune dépendance).
 * points : [{ value, date, label }]
 */
export function lineChart({ points, unit = '', metricLabel = '' }) {
  if (!points.length) {
    return `<div class="chart-empty">Aucune performance sur cet exercice pour le moment.<br />Valide une série pour démarrer le suivi.</div>`;
  }

  const width = 320;
  const height = 186;
  const padding = { top: 16, right: 10, bottom: 30, left: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const values = points.map((point) => Number(point.value) || 0);
  let min = Math.min(...values);
  let max = Math.max(...values);

  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.08);
    min = Math.max(0, min - pad);
    max += pad;
  }
  if (max <= min) max = min + 1;

  const step = niceStep((max - min) / 4);
  let niceMin = Math.max(0, Math.floor(min / step) * step);
  let niceMax = Math.ceil(max / step) * step;
  if (niceMax <= niceMin) niceMax = niceMin + step * 4;
  min = niceMin;
  max = niceMax;
  const tickValues = [];
  for (let value = niceMin; value <= niceMax + step / 2; value += step) {
    tickValues.push(Number(value.toFixed(6)));
  }
  if (tickValues.length < 2) tickValues.push(niceMax);

  const xFor = (index) =>
    padding.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const yFor = (value) =>
    padding.top + innerH - ((value - min) / (max - min)) * innerH;

  const plotted = points.map((point, index) => ({
    ...point,
    x: Number(xFor(index).toFixed(2)),
    y: Number(yFor(point.value).toFixed(2)),
  }));

  const path = smoothPath(plotted);
  const areaPath = `${path} L ${plotted[plotted.length - 1].x} ${
    padding.top + innerH
  } L ${plotted[0].x} ${padding.top + innerH} Z`;

  const grid = tickValues
    .slice()
    .reverse()
    .map((value) => ({
      y: yFor(value),
      label: compactValue(value),
    }));

  const xLabelIndexes = [...new Set([
    0,
    Math.floor((points.length - 1) / 2),
    points.length - 1,
  ])].filter((index) => index >= 0);

  const lastPoint = plotted[plotted.length - 1];
  const previousPoint = plotted[plotted.length - 2] || null;
  const delta = previousPoint ? lastPoint.value - previousPoint.value : null;
  const caption = previousPoint
    ? `${formatDateShort(lastPoint.date)} · ${formatNumber(lastPoint.value, 1)} ${unit}${
        delta === 0
          ? ''
          : ` · ${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta), 1)} ${unit}`
      }`
    : `${formatDateShort(lastPoint.date)} · ${formatNumber(lastPoint.value, 1)} ${unit} · première référence`;

  const captionFor = (point) => {
    const index = plotted.indexOf(point);
    const before = index > 0 ? plotted[index - 1] : null;
    const pointDelta = before ? point.value - before.value : null;
    return `${formatDateShort(point.date)} · ${formatNumber(point.value, 1)} ${unit}${
      pointDelta === null
        ? ' · première référence'
        : pointDelta === 0
          ? ''
          : ` · ${pointDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(pointDelta), 1)} ${unit}`
    }`;
  };

  return `<div class="chart-wrap">
    <svg
      class="chart-svg"
      viewBox="0 0 ${width} ${height}"
      role="img"
      aria-label="Évolution ${escapeHtml(metricLabel)} — ${escapeHtml(
        points.length ? captionFor(lastPoint) : '',
      )}"
    >
      <defs>
        <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style="stop-color:var(--accent)" stop-opacity="0.22" />
          <stop offset="100%" style="stop-color:var(--accent)" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid
        .map(
          (tick) =>
            `<line class="chart-grid-line" x1="${padding.left}" y1="${tick.y}" x2="${
              width - padding.right
            }" y2="${tick.y}" /><text class="chart-axis-label" x="${
              padding.left - 7
            }" y="${tick.y + 3}" text-anchor="end">${escapeHtml(tick.label)}</text>`,
        )
        .join('')}
      ${
        points.length > 1
          ? `<path class="chart-area" d="${areaPath}" /><path class="chart-line" d="${path}" />`
          : ''
      }
      ${plotted
        .map((point, index) => {
          const previous = index > 0 ? plotted[index - 1] : null;
          const pointDelta = previous ? point.value - previous.value : 0;
          const positive = index === plotted.length - 1 && pointDelta > 0;
          return `<g class="chart-point-group" data-chart-point data-caption="${escapeHtml(
            captionFor(point),
          )}" tabindex="0" role="button" aria-label="${escapeHtml(captionFor(point))}">
            <circle cx="${point.x}" cy="${point.y}" r="14" fill="transparent" />
            <circle class="chart-point ${index === plotted.length - 1 ? 'is-last' : ''}" cx="${
              point.x
            }" cy="${point.y}" r="${index === plotted.length - 1 ? 4.4 : 3.2}" />
            ${positive ? `<circle cx="${point.x}" cy="${point.y}" r="7" fill="none" style="stroke:var(--accent)" stroke-opacity="0.22" stroke-width="1.2" />` : ''}
          </g>`;
        })
        .join('')}
      ${xLabelIndexes
        .map(
          (index) =>
            `<text class="chart-axis-label" x="${plotted[index].x}" y="${
              height - 9
            }" text-anchor="${
              points.length === 1 ? 'middle' : index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'
            }">${escapeHtml(formatDayMonth(plotted[index].date))}</text>`,
        )
        .join('')}
    </svg>
  </div>
  <div class="chart-caption">
    <span data-chart-caption>${escapeHtml(caption)}</span>
    <span class="chart-unit">${escapeHtml(unit)}</span>
  </div>`;
}
