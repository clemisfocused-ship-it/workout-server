/**
 * Import d'un programme (PDF, photo ou texte) avec Gemini (offre gratuite de Google AI Studio).
 * La clé reste sur le serveur : variable d'environnement GEMINI_API_KEY.
 */

const geminiKey = () => (process.env.GEMINI_API_KEY || '').trim();
const preferredModel = () => (process.env.GEMINI_MODEL || 'gemini-flash-latest').trim();
const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';

export const IMPORT_MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const TRACKING = ['weight-reps', 'reps', 'duration', 'weight-distance'];

export function importConfigured() {
  return Boolean(geminiKey());
}

/* Limites : 8 imports / heure par IP, 150 / jour au total (le quota gratuit Google est partagé). */
const ipBuckets = new Map();
let daily = { day: '', count: 0 };
export function importAllowed(ip) {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  if (daily.day !== today) daily = { day: today, count: 0 };
  if (daily.count >= 150) return 'Limite du jour atteinte. Réessaie demain.';
  const bucket = ipBuckets.get(ip);
  if (!bucket || bucket.resetAt < now) ipBuckets.set(ip, { count: 1, resetAt: now + 3_600_000 });
  else if (++bucket.count > 8) return 'Trop d’imports d’affilée. Réessaie dans une heure.';
  daily.count += 1;
  return '';
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    programName: { type: 'STRING' },
    perWeek: { type: 'INTEGER' },
    seances: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          icon: { type: 'STRING' },
          exercises: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING' },
                tracking: { type: 'STRING', enum: TRACKING },
                sets: { type: 'INTEGER' },
                repsMin: { type: 'INTEGER' },
                repsMax: { type: 'INTEGER' },
                perSide: { type: 'BOOLEAN' },
                restSec: { type: 'INTEGER' },
                cue: { type: 'STRING' },
              },
              required: ['name', 'tracking', 'sets', 'repsMin', 'repsMax'],
            },
          },
        },
        required: ['name', 'exercises'],
      },
    },
  },
  required: ['programName', 'seances'],
};

const PROMPT = `Tu reçois un programme de musculation ou de sport (document, photo ou texte).
Extrais-le fidèlement en JSON, en français.
- programName : nom court du programme (max 30 caractères). Invente un nom simple s'il n'y en a pas.
- perWeek : nombre de séances par semaine indiqué (sinon le nombre de séances, entre 1 et 7).
- seances : au maximum 7 séances distinctes (si le document répète la même séance sur plusieurs semaines, ne la garde qu'une fois). name : max 40 caractères.
- icon : un mot parmi dumbbell, barbell, kettlebell, pullup, lunge, biceps, abs, lightning, flame, heart, pulse, bike, swim, rowing, jumpRope, boxing, yoga, mountain, target, timer, trophy, star.
- Pour chaque exercice : name (nom usuel en français, court) ; tracking = "weight-reps" (avec charge), "reps" (poids du corps), "duration" (gainage, cardio en secondes), "weight-distance" (portés en mètres) ;
  sets = nombre de séries ; repsMin / repsMax = fourchette de répétitions (ou de secondes pour duration, de mètres pour weight-distance ; si une seule valeur, mets-la deux fois) ;
  perSide = true si c'est par côté / par jambe / par bras ; restSec = repos en secondes si indiqué (sinon 90) ; cue = consigne utile très courte si présente, sinon "".
N'invente pas d'exercices absents du document. Si le document n'est pas un programme d'entraînement, renvoie seances = [].`;

let modelCache = { at: 0, list: [] };

/** Modèles Flash disponibles avec la clé : le préféré d'abord, puis les plus récents, les « lite » en dernier recours. */
async function candidateModels() {
  if (Date.now() - modelCache.at < 6 * 3_600_000 && modelCache.list.length) return modelCache.list;
  let names = [];
  try {
    const response = await fetch(`${API_ROOT}/models?pageSize=200`, { headers: { 'x-goog-api-key': geminiKey() } });
    if (response.ok) {
      const { models = [] } = await response.json();
      names = models
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((name) => /flash/.test(name) && !/image|tts|live|audio|thinking|exp|preview/.test(name));
    }
  } catch {}
  const byNewest = (a, b) => b.localeCompare(a, 'en', { numeric: true });
  const full = names.filter((n) => !/lite/.test(n) && n !== preferredModel()).sort(byNewest);
  const lite = names.filter((n) => /lite/.test(n) && n !== preferredModel()).sort(byNewest);
  const list = [preferredModel(), ...full.slice(0, 2), ...lite.slice(0, 1)];
  modelCache = { at: Date.now(), list };
  return list;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callGemini(model, parts) {
  return fetch(`${API_ROOT}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey() },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
    signal: AbortSignal.timeout(90_000),
  });
}

const clampInt = (value, min, max, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const cleanText = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

function sanitize(raw) {
  const seances = (Array.isArray(raw?.seances) ? raw.seances : [])
    .slice(0, 7)
    .map((s) => ({
      name: cleanText(s.name, 40) || 'Séance',
      icon: cleanText(s.icon, 20),
      exercises: (Array.isArray(s.exercises) ? s.exercises : [])
        .slice(0, 20)
        .map((e) => {
          const tracking = TRACKING.includes(e.tracking) ? e.tracking : 'weight-reps';
          const [repsMin, repsMax] = [clampInt(e.repsMin, 1, 999, 8), clampInt(e.repsMax, 1, 999, 0)]
            .map((v, i, arr) => v || arr[0])
            .sort((x, y) => x - y);
          return {
            name: cleanText(e.name, 50),
            tracking,
            sets: clampInt(e.sets, 1, 10, 3),
            repsMin,
            repsMax,
            perSide: Boolean(e.perSide),
            restSec: clampInt(e.restSec, 0, 600, 90),
            cue: cleanText(e.cue, 140),
          };
        })
        .filter((e) => e.name),
    }))
    .filter((s) => s.exercises.length);
  return {
    programName: cleanText(raw?.programName, 30) || 'Programme importé',
    perWeek: clampInt(raw?.perWeek, 1, 7, Math.max(1, seances.length)),
    seances,
  };
}

/** body : { data (base64), mimeType } ou { text }. */
export async function importProgram(body) {
  if (!geminiKey()) throw Object.assign(new Error('Import pas encore activé sur le serveur.'), { status: 503 });
  const parts = [{ text: PROMPT }];
  if (typeof body.text === 'string' && body.text.trim()) {
    parts.push({ text: `Programme :\n${body.text.slice(0, 30_000)}` });
  } else if (typeof body.data === 'string' && ALLOWED_MIME.has(body.mimeType)) {
    if (body.data.length * 0.75 > IMPORT_MAX_BYTES) throw Object.assign(new Error('Fichier trop lourd (12 Mo max).'), { status: 413 });
    parts.push({ inline_data: { mime_type: body.mimeType, data: body.data } });
  } else {
    throw Object.assign(new Error('Envoie un PDF, une photo ou du texte.'), { status: 400 });
  }

  let model = '';
  let response = null;
  for (const candidate of await candidateModels()) {
    model = candidate;
    response = await callGemini(model, parts);
    if (response.ok) break;
    // Modèle absent, saturé ou quota de ce modèle épuisé : on passe au suivant.
    if (![404, 429, 500, 503].includes(response.status)) break;
    if (response.status !== 404) await wait(1200);
  }
  if (response.status === 429) throw Object.assign(new Error('Quota gratuit Google atteint. Réessaie un peu plus tard.'), { status: 429 });
  if (response.status === 503 || response.status === 500) {
    throw Object.assign(new Error('Les serveurs de Google sont saturés. Réessaie dans quelques minutes.'), { status: 503 });
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`[import] Gemini ${model} ${response.status}: ${detail.slice(0, 300)}`);
    let reason = '';
    try {
      reason = JSON.parse(detail)?.error?.message || '';
    } catch {}
    throw Object.assign(new Error('L’analyse a échoué. Réessaie, ou colle le texte du programme.'), {
      status: 502,
      detail: `${model} ${response.status} ${reason}`.slice(0, 240),
    });
  }
  const payload = await response.json();
  const text = payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Réponse illisible. Réessaie.'), { status: 502 });
  }
  const program = sanitize(raw);
  if (!program.seances.length) throw Object.assign(new Error('Aucune séance trouvée dans ce document.'), { status: 422 });
  return { program, model };
}
