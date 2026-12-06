/** Composants d'interface partagés : icônes, overlays, toasts, helpers. */

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/** Haltère de la charte (mêmes proportions que l'icône de l'application). */
export const DUMBBELL_FILLED =
  '<rect x="1" y="10.3" width="1.25" height="3.4" rx=".45"/><rect x="2.85" y="7.75" width="1.85" height="8.5" rx=".55"/><rect x="5.3" y="5.95" width="2.45" height="12.1" rx=".65"/><rect x="8.3" y="10.85" width="7.4" height="2.3" rx=".2"/><rect x="16.25" y="5.95" width="2.45" height="12.1" rx=".65"/><rect x="19.3" y="7.75" width="1.85" height="8.5" rx=".55"/><rect x="21.75" y="10.3" width="1.25" height="3.4" rx=".45"/>';

/** Illustration anatomique discrète (buste) utilisée en tête d'exercice. */
export function muscleFigure(size = 52) {
  return `<svg class="muscle-figure" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="mf-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#5a5a60"/><stop offset="1" stop-color="#2a2a2e"/>
      </linearGradient>
    </defs>
    <path d="M26 6c0-3 3-5 6-5s6 2 6 5-2 7-6 7-6-4-6-7Z" fill="#3c3c41"/>
    <path d="M27 12h10l1 4H26Z" fill="#323236"/>
    <path d="M12 21c2-5 8-6 14-6h12c6 0 12 1 14 6l3 10-6 1-3-6v8H18v-8l-3 6-6-1Z" fill="url(#mf-g)"/>
    <path d="M18 22c4-3 10-3 13-2v11c-5 1-10 0-13-3Z" fill="#6a6a70"/>
    <path d="M46 22c-4-3-10-3-13-2v11c5 1 10 0 13-3Z" fill="#6a6a70"/>
    <g fill="#4a4a50">
      <rect x="25" y="34" width="6.4" height="5.4" rx="2"/><rect x="32.6" y="34" width="6.4" height="5.4" rx="2"/>
      <rect x="25.4" y="40.6" width="6" height="5.2" rx="2"/><rect x="32.6" y="40.6" width="6" height="5.2" rx="2"/>
      <rect x="25.8" y="47" width="5.6" height="5" rx="2"/><rect x="32.6" y="47" width="5.6" height="5" rx="2"/>
    </g>
    <path d="M18 34c2 8 3 16 4 24h20c1-8 2-16 4-24l-4 0c-1 6-2 12-3 18H25c-1-6-2-12-3-18Z" fill="#2f2f33"/>
    <path d="M9 31l6 1-2 12-6-2Z M55 31l-6 1 2 12 6-2Z" fill="#3a3a3f"/>
  </svg>`;
}

const PATHS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
  homeFilled:
    '<path d="M12 2.6 2.4 10.4a1 1 0 0 0 .63 1.78H4.5V20a1.5 1.5 0 0 0 1.5 1.5h3.75v-6.25h4.5v6.25H18a1.5 1.5 0 0 0 1.5-1.5v-7.82h1.47a1 1 0 0 0 .63-1.78Z" fill="currentColor" stroke="none"/>',
  history:
    '<rect x="3.5" y="11" width="4" height="9.5" rx="2"/><rect x="10" y="3.5" width="4" height="17" rx="2"/><rect x="16.5" y="7" width="4" height="13.5" rx="2"/>',
  progress: '<path d="m3 17.5 6-6 4 4 8-8.5"/><path d="M15.5 7H21v5.5"/>',
  barsFilled:
    '<rect x="4" y="13" width="4" height="8" rx="1.2" fill="currentColor" stroke="none"/><rect x="10" y="8" width="4" height="13" rx="1.2" fill="currentColor" stroke="none"/><rect x="16" y="3" width="4" height="18" rx="1.2" fill="currentColor" stroke="none"/>',
  dumbbellTilt:
    '<g transform="rotate(35 12 12)" fill="currentColor" stroke="none"><rect x="1" y="10.2" width="1.6" height="3.6" rx=".6"/><rect x="3.2" y="7.6" width="2.4" height="8.8" rx=".8"/><rect x="6.2" y="6" width="2.8" height="12" rx=".9"/><rect x="9" y="10.8" width="6" height="2.4"/><rect x="15" y="6" width="2.8" height="12" rx=".9"/><rect x="18.4" y="7.6" width="2.4" height="8.8" rx=".8"/><rect x="21.4" y="10.2" width="1.6" height="3.6" rx=".6"/></g>',
  pullup:
    '<path d="M2.5 5.5h19"/><path d="M5 5.5V20"/><path d="M19 5.5V20"/><path d="M3 20h4"/><path d="M17 20h4"/><path d="M9.5 5.5v3.2"/><path d="M14.5 5.5v3.2"/>',
  lunge:
    '<circle cx="13.2" cy="4.2" r="2.1" fill="currentColor" stroke="none"/><path d="M12.6 7.6 10.8 13" stroke-width="2.6"/><path d="M12.4 8.6 16.6 11.2M12.2 8.8 8.4 10.4" stroke-width="2"/><path d="M10.8 13 15.6 15.2 16.4 20.6M10.8 13 6.2 17.8 3 18.4" stroke-width="2.4"/>',
  kettlebell:
    '<path d="M2.5 5h19"/><path d="M4.5 3v4M19.5 3v4"/><circle cx="12" cy="9.3" r="1.7"/><path d="M8 5.2 10.2 12h3.6L16 5.2"/><path d="M10.2 12 9.4 20.5M13.8 12l.8 8.5"/>',
  user: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-3.8 4-5.8 7.5-5.8s6.3 2 7.5 5.8"/>',
  rotateCw: '<path d="M20 11.5A8 8 0 1 1 17.7 6"/><path d="M20 3.5V9h-5.5"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>',
  calendarGrid:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.6"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 13.6h.01M12 13.6h.01M16 13.6h.01M8 17h.01M12 17h.01M16 17h.01" stroke-width="2.4"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6h.09A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  dumbbell: '<path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M9 2h6"/><path d="M12 2v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4"/><path d="M8 3v4"/><path d="M3 10h18"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  'bell-off':
    '<path d="M18 8a6 6 0 0 0-9.3-5"/><path d="M6 8c0 7-3 7-3 9h13"/><path d="M10 21h4"/><path d="m2 2 20 20"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 6.5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  arrowLeft: '<path d="m15 18-6-6 6-6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14"/><path d="M16 5v14"/>',
  reset: '<path d="M3 4v6h6"/><path d="M3.5 14a9 9 0 1 0 2.1-9.4L3 10"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 21h16"/>',
  upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 21h16"/>',
  trash:
    '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 14h10l1-14"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  smartphone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  share: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  trophy:
    '<path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 5H4v2a4 4 0 0 0 4 4"/><path d="M16 5h4v2a4 4 0 0 1-4 4"/><path d="M12 13v4"/><path d="M8 21h8"/><path d="M9 17h6"/>',
  lightning: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
  more: '<circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/>',
  alert: '<path d="M12 9v5"/><path d="M12 17h.01"/><path d="M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-6.5 0-3.5-2-6-4.5-8.5-.6 2.6-1.7 3.8-3 4.5C11.5 9 10.5 6 9 3c0 4.5-4 7-4 12.5C5 19.3 8 22 12 22Z"/>',
  grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
};

export function icon(name, { size = 24, className = '', strokeWidth = 1.8, filled = false } = {}) {
  const content = PATHS[name] || PATHS.info;
  if (name === 'dumbbell' && filled) {
    return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${DUMBBELL_FILLED}</svg>`;
  }
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`;
}

export function brandMark(size = 28) {
  return `<span class="brand-mark" style="--brand-size:${size}px" aria-hidden="true">${icon('dumbbell', { size: Math.round(size * 0.62), filled: true, strokeWidth: 0 })}</span>`;
}

/* --------------------------------------------------------------------------
 * Overlays : feuilles, dialogues, confirmations
 * ------------------------------------------------------------------------ */

let overlayCount = 0;
let overlayZ = 80;

function lockScroll() {
  overlayCount += 1;
  document.documentElement.classList.add('overlay-open');
}

function unlockScroll() {
  overlayCount = Math.max(0, overlayCount - 1);
  if (overlayCount === 0) document.documentElement.classList.remove('overlay-open');
}

function createOverlay(innerHtml, { className = '', dismissible = true, onClose } = {}) {
  const root = document.getElementById('overlay-root');
  // Un toast ancien ne doit jamais masquer une feuille ou un dialogue.
  document.getElementById('toast-root')?.replaceChildren();
  const previousFocus = document.activeElement;
  const wrapper = document.createElement('div');
  wrapper.className = `overlay ${className}`;
  wrapper.style.zIndex = String(++overlayZ);
  wrapper.innerHTML = `
    <div class="overlay-scrim" data-overlay-scrim></div>
    <div class="overlay-surface" role="dialog" aria-modal="true">${innerHtml}</div>
  `;
  root.append(wrapper);
  lockScroll();
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    wrapper.classList.remove('is-open');
    window.setTimeout(() => {
      wrapper.remove();
      unlockScroll();
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
      onClose?.(result);
    }, 300);
  };
  const onKeyDown = (event) => {
    if (root.lastElementChild !== wrapper) return;
    if (event.key === 'Escape' && dismissible) {
      event.preventDefault();
      close(false);
    }
    if (event.key === 'Tab') {
      const focusable = wrapper.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
  document.addEventListener('keydown', onKeyDown);
  if (dismissible) {
    wrapper.querySelector('[data-overlay-scrim]')?.addEventListener('click', () => close(false));
  }
  requestAnimationFrame(() => {
    wrapper.classList.add('is-open');
    const autofocus = wrapper.querySelector('[data-autofocus]');
    const first = wrapper.querySelector(
      'button:not(.sheet-close):not([disabled]), input, textarea, select',
    );
    (autofocus || first)?.focus({ preventScroll: true });
  });
  return { wrapper, close };
}

/**
 * Ouvre une feuille depuis le bas.
 * Retourne { close, el }.
 */
export function openSheet({
  title,
  subtitle = '',
  content = '',
  footer = '',
  className = '',
  dismissible = true,
  onMount,
  onClose,
} = {}) {
  const overlay = createOverlay(
    `<div class="sheet ${footer ? 'has-footer' : ''}">
      <div class="sheet-grabber" aria-hidden="true"></div>
      <header class="sheet-header">
        <div>
          <h2 class="sheet-title">${escapeHtml(title)}</h2>
          ${subtitle ? `<p class="sheet-subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        ${
          dismissible
            ? `<button type="button" class="icon-button sheet-close" data-overlay-close aria-label="Fermer">${icon('x', { size: 20 })}</button>`
            : ''
        }
      </header>
      <div class="sheet-body">${content}</div>
      ${footer ? `<footer class="sheet-footer">${footer}</footer>` : ''}
    </div>`,
    { className: `overlay-sheet ${className}`, dismissible, onClose },
  );
  overlay.wrapper.querySelector('[data-overlay-close]')?.addEventListener('click', () => overlay.close());
  onMount?.(overlay.wrapper, overlay.close);
  return overlay;
}

/** Boîte de confirmation. Résout true/false. */
export function confirmDialog({
  title,
  message = '',
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  danger = false,
  iconName = null,
} = {}) {
  return new Promise((resolve) => {
    let result = false;
    const overlay = createOverlay(
      `<div class="dialog ${danger ? 'dialog-danger' : ''}">
        ${iconName ? `<div class="dialog-icon">${icon(iconName, { size: 24 })}</div>` : ''}
        <h2 class="dialog-title">${escapeHtml(title)}</h2>
        ${message ? `<p class="dialog-message">${escapeHtml(message)}</p>` : ''}
        <div class="dialog-actions">
          <button type="button" class="button button-secondary" data-dialog-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="button" class="button ${danger ? 'button-danger' : 'button-primary'}" data-dialog-confirm data-autofocus>${escapeHtml(confirmLabel)}</button>
        </div>
      </div>`,
      {
        className: 'overlay-dialog',
        dismissible: true,
        onClose: () => resolve(result),
      },
    );
    const finish = (value) => {
      result = value;
      overlay.close();
    };
    overlay.wrapper.querySelector('[data-dialog-cancel]')?.addEventListener('click', () => finish(false));
    overlay.wrapper.querySelector('[data-dialog-confirm]')?.addEventListener('click', () => finish(true));
  });
}

/* --------------------------------------------------------------------------
 * Toasts
 * ------------------------------------------------------------------------ */

export function toast(message, { actionLabel = '', onAction = null, duration = 3400, tone = 'default' } = {}) {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.className = 'toast-region';
    root.setAttribute('aria-live', 'polite');
    document.body.append(root);
  }
  while (root.children.length >= 3) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.innerHTML = `
    <span class="toast-message">${escapeHtml(message)}</span>
    ${actionLabel ? `<button type="button" class="toast-action">${escapeHtml(actionLabel)}</button>` : ''}
  `;
  root.append(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    el.classList.remove('is-visible');
    window.setTimeout(() => el.remove(), 240);
  };
  const timer = window.setTimeout(remove, duration);
  el.querySelector('.toast-action')?.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
    onAction?.();
  });
  el.addEventListener('click', (event) => {
    if (event.target.closest('.toast-action')) return;
    clearTimeout(timer);
    remove();
  });
  return { remove };
}

/* --------------------------------------------------------------------------
 * Petits composants HTML
 * ------------------------------------------------------------------------ */

export function switchControl(checked, { action = '', label = '', disabled = false } = {}) {
  return `<button type="button" class="switch ${checked ? 'is-on' : ''}" role="switch" aria-checked="${checked}" ${
    action ? `data-action="${action}"` : ''
  } ${label ? `aria-label="${escapeHtml(label)}"` : ''} ${disabled ? 'disabled' : ''}><span></span></button>`;
}

export function emptyState({ iconName = 'dumbbell', title, text, action = '' }) {
  return `<div class="empty-state">
    <div class="empty-icon">${icon(iconName, { size: 26 })}</div>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(text)}</p>
    ${action}
  </div>`;
}

export function sectionHeading(title, action = '') {
  return `<div class="section-heading">
    <h2>${escapeHtml(title)}</h2>
    ${action}
  </div>`;
}

export function pageHeading({ eyebrow = '', title, subtitle = '', action = '' }) {
  return `<header class="page-heading">
    <div>
      ${eyebrow ? `<p class="eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
      <h1>${title}</h1>
      ${subtitle ? `<p class="page-subtitle">${subtitle}</p>` : ''}
    </div>
    ${action ? `<div class="page-heading-action">${action}</div>` : ''}
  </header>`;
}

export function setLoading(button, loading, label = '') {
  if (!button) return;
  if (loading) {
    button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-loading');
    if (label) button.innerHTML = `<span class="button-spinner" aria-hidden="true"></span>${escapeHtml(label)}`;
  } else {
    button.disabled = false;
    button.classList.remove('is-loading');
    if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
  }
}

export function trapNumericKeyboard(input) {
  input.setAttribute('inputmode', 'decimal');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('enterkeyhint', 'done');
}
