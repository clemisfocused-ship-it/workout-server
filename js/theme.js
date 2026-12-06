/** Couleur d'accentuation personnalisable (le vert de la charte par défaut). */

export const DEFAULT_ACCENT = '#B6F36A';

export const ACCENT_PRESETS = [
  { hex: '#B6F36A', label: 'Vert charte' },
  { hex: '#5AC8FA', label: 'Bleu' },
  { hex: '#FF9F0A', label: 'Orange' },
  { hex: '#FF453A', label: 'Rouge' },
  { hex: '#BF5AF2', label: 'Violet' },
  { hex: '#FF6FB5', label: 'Rose' },
  { hex: '#FFD60A', label: 'Jaune' },
  { hex: '#FFFFFF', label: 'Blanc' },
];

export function normalizeHex(value) {
  const raw = String(value || '').trim().replace(/^#/, '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return /^[0-9a-f]{6}$/i.test(full) ? `#${full.toUpperCase()}` : null;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Applique la couleur à toute l'application (variables CSS). */
export function applyAccent(value) {
  const hex = normalizeHex(value) || DEFAULT_ACCENT;
  const rgb = hexToRgb(hex);
  const root = document.documentElement.style;
  root.setProperty('--accent', hex);
  root.setProperty('--accent-rgb', rgb.join(' '));
  // Texte posé sur l'accent : noir si la couleur est claire, blanc sinon.
  root.setProperty('--on-accent', luminance(rgb) > 0.32 ? '#0b0f05' : '#ffffff');
  try {
    localStorage.setItem('workout-accent', hex);
  } catch {
    /* stockage indisponible : la préférence reste en IndexedDB */
  }
  return hex;
}

/** Application immédiate au démarrage, avant la lecture d'IndexedDB. */
export function applyCachedAccent() {
  try {
    const cached = localStorage.getItem('workout-accent');
    if (cached) applyAccent(cached);
  } catch {
    /* ignoré */
  }
}
