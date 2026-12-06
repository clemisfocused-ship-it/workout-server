/**
 * Couche de persistance IndexedDB.
 *
 * Règle absolue : aucune migration ne supprime l'historique.
 * Le programme intégré peut être reseedé, jamais les séances.
 */

import {
  EXERCISES,
  TEMPLATES,
  PROGRAM_VERSION,
} from './program.js';

export const DB_NAME = 'workout-db';
export const DB_VERSION = 1;
const STORES = {
  sessions: 'sessions',
  drafts: 'drafts',
  exercises: 'exercises',
  templates: 'templates',
  settings: 'settings',
};

export const DEFAULT_PREFERENCES = {
  autoStartRest: true,
  restSound: true,
  restVibration: true,
  restOverrides: {},
  notifications: {
    enabled: false,
    days: [1, 3, 5],
    time: '18:30',
  },
  lastExportAt: null,
  createdAt: null,
  accentColor: '#B6F36A',
};

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB n’est pas disponible dans ce navigateur.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      // On ne supprime JAMAIS un store existant ici.
      if (!db.objectStoreNames.contains(STORES.sessions)) {
        const store = db.createObjectStore(STORES.sessions, { keyPath: 'id' });
        store.createIndex('finishedAt', 'finishedAt');
        store.createIndex('templateId', 'templateId');
      }
      if (!db.objectStoreNames.contains(STORES.drafts)) {
        db.createObjectStore(STORES.drafts, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.exercises)) {
        db.createObjectStore(STORES.exercises, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.templates)) {
        db.createObjectStore(STORES.templates, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.settings)) {
        db.createObjectStore(STORES.settings, { keyPath: 'key' });
      }
      // Placeholder pour de futures migrations. On se contente de créer
      // les nouveaux stores/indices sans toucher aux données.
      void event;
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () =>
      reject(request.error || new Error('Impossible d’ouvrir la base locale.'));
    request.onblocked = () =>
      reject(
        new Error(
          'La base locale est bloquée. Ferme les autres onglets WORKOUT puis réessaie.',
        ),
      );
  });
  return dbPromise;
}

function requestDone(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction annulée.'));
  });
}

async function getStore(storeName, mode = 'readonly') {
  const db = await openDatabase();
  const tx = db.transaction(storeName, mode);
  return { tx, store: tx.objectStore(storeName) };
}

async function getAllFrom(storeName) {
  const { tx, store } = await getStore(storeName);
  const request = store.getAll();
  const result = await requestDone(request);
  await transactionDone(tx);
  return result;
}

async function getFrom(storeName, key) {
  const { tx, store } = await getStore(storeName);
  const result = await requestDone(store.get(key));
  await transactionDone(tx);
  return result;
}

async function putOne(storeName, value) {
  const { tx, store } = await getStore(storeName, 'readwrite');
  store.put(value);
  await transactionDone(tx);
  return value;
}

async function deleteOne(storeName, key) {
  const { tx, store } = await getStore(storeName, 'readwrite');
  store.delete(key);
  await transactionDone(tx);
}

async function clearOne(storeName) {
  const { tx, store } = await getStore(storeName, 'readwrite');
  store.clear();
  await transactionDone(tx);
}

/* --------------------------------------------------------------------------
 * Initialisation & programme
 * ------------------------------------------------------------------------ */

export async function initDatabase() {
  await openDatabase();
  await seedProgram();
  if (!(await getSetting('preferences'))) {
    await setSetting('preferences', {
      ...structuredClone(DEFAULT_PREFERENCES),
      createdAt: new Date().toISOString(),
    });
  }
  // Demande au navigateur de ne pas purger nos données sous pression disque.
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      /* non bloquant */
    }
  }
  return true;
}

export async function seedProgram(force = false) {
  const currentVersion = await getSetting('programVersion');
  const dbExercises = await getAllFrom(STORES.exercises);
  const dbTemplates = await getAllFrom(STORES.templates);
  const needsSeed =
    force ||
    currentVersion !== PROGRAM_VERSION ||
    dbExercises.length !== EXERCISES.length ||
    dbTemplates.length !== TEMPLATES.length;

  if (!needsSeed) return false;

  const db = await openDatabase();
  const tx = db.transaction(
    [STORES.exercises, STORES.templates, STORES.settings],
    'readwrite',
  );
  const exerciseStore = tx.objectStore(STORES.exercises);
  const templateStore = tx.objectStore(STORES.templates);
  for (const exercise of EXERCISES) exerciseStore.put(exercise);
  for (const template of TEMPLATES) templateStore.put(template);
  tx.objectStore(STORES.settings).put({
    key: 'programVersion',
    value: PROGRAM_VERSION,
  });
  await transactionDone(tx);
  return true;
}

export async function getProgram() {
  const [exercises, templates] = await Promise.all([
    getAllFrom(STORES.exercises),
    getAllFrom(STORES.templates),
  ]);
  const exercisesById = Object.fromEntries(exercises.map((e) => [e.id, e]));
  const templatesById = Object.fromEntries(templates.map((t) => [t.id, t]));
  return { exercises, templates, exercisesById, templatesById };
}

/* --------------------------------------------------------------------------
 * Réglages
 * ------------------------------------------------------------------------ */

export async function getSetting(key) {
  const record = await getFrom(STORES.settings, key);
  return record ? record.value : undefined;
}

export async function setSetting(key, value) {
  await putOne(STORES.settings, { key, value });
  return value;
}

export async function getPreferences() {
  const stored = (await getSetting('preferences')) || {};
  return {
    ...structuredClone(DEFAULT_PREFERENCES),
    ...stored,
    notifications: {
      ...DEFAULT_PREFERENCES.notifications,
      ...(stored.notifications || {}),
    },
    restOverrides: { ...(stored.restOverrides || {}) },
  };
}

export async function savePreferences(preferences) {
  const merged = {
    ...structuredClone(DEFAULT_PREFERENCES),
    ...preferences,
    notifications: {
      ...DEFAULT_PREFERENCES.notifications,
      ...(preferences.notifications || {}),
    },
    restOverrides: { ...(preferences.restOverrides || {}) },
  };
  await setSetting('preferences', merged);
  return merged;
}

export async function updatePreferences(patch) {
  const current = await getPreferences();
  const next = {
    ...current,
    ...patch,
    notifications: patch.notifications
      ? { ...current.notifications, ...patch.notifications }
      : current.notifications,
    restOverrides: patch.restOverrides
      ? { ...current.restOverrides, ...patch.restOverrides }
      : current.restOverrides,
  };
  await setSetting('preferences', next);
  return next;
}

/* --------------------------------------------------------------------------
 * Profil (photo, nom, citation)
 * ------------------------------------------------------------------------ */

export const DEFAULT_PROFILE = { name: '', quote: '', photo: null };

export async function getProfile() {
  return { ...DEFAULT_PROFILE, ...((await getSetting('profile')) || {}) };
}

export async function saveProfile(profile) {
  const clean = {
    name: String(profile.name || '').trim().slice(0, 40),
    quote: String(profile.quote || '').trim().slice(0, 240),
    photo: typeof profile.photo === 'string' && profile.photo.startsWith('data:image/') ? profile.photo : null,
    updatedAt: new Date().toISOString(),
  };
  await setSetting('profile', clean);
  return clean;
}

/* --------------------------------------------------------------------------
 * Séances terminées
 * ------------------------------------------------------------------------ */

export async function saveSession(session) {
  return putOne(STORES.sessions, session);
}

export async function getSession(id) {
  return getFrom(STORES.sessions, id);
}

export async function getAllSessions() {
  const sessions = await getAllFrom(STORES.sessions);
  return sessions.sort(
    (a, b) => new Date(b.finishedAt || b.startedAt) - new Date(a.finishedAt || a.startedAt),
  );
}

export async function getRecentSessions(limit = 20) {
  const sessions = await getAllSessions();
  return sessions.slice(0, limit);
}

export async function updateSessionNotes(id, notes) {
  const session = await getSession(id);
  if (!session) throw new Error('Séance introuvable.');
  session.notes = notes;
  session.updatedAt = new Date().toISOString();
  await saveSession(session);
  return session;
}

export async function deleteSession(id) {
  await deleteOne(STORES.sessions, id);
}

/* --------------------------------------------------------------------------
 * Séance en cours
 * ------------------------------------------------------------------------ */

export const ACTIVE_DRAFT_ID = 'current';

export async function getActiveDraft() {
  return getFrom(STORES.drafts, ACTIVE_DRAFT_ID);
}

export async function saveDraft(draft) {
  const record = { ...draft, id: ACTIVE_DRAFT_ID };
  await putOne(STORES.drafts, record);
  return record;
}

export async function deleteActiveDraft() {
  await deleteOne(STORES.drafts, ACTIVE_DRAFT_ID);
}

/**
 * Sauvegarde la séance terminée ET supprime le brouillon dans une seule
 * transaction : jamais de doublon, jamais de perte.
 */
export async function completeDraft(session) {
  const db = await openDatabase();
  const tx = db.transaction([STORES.sessions, STORES.drafts], 'readwrite');
  tx.objectStore(STORES.sessions).put(session);
  tx.objectStore(STORES.drafts).delete(ACTIVE_DRAFT_ID);
  await transactionDone(tx);
  return session;
}

/* --------------------------------------------------------------------------
 * Sauvegarde / restauration
 * ------------------------------------------------------------------------ */

export async function exportAllData() {
  const [sessions, drafts, exercises, templates, settings] = await Promise.all([
    getAllFrom(STORES.sessions),
    getAllFrom(STORES.drafts),
    getAllFrom(STORES.exercises),
    getAllFrom(STORES.templates),
    getAllFrom(STORES.settings),
  ]);
  return {
    app: 'WORKOUT',
    exportVersion: 1,
    dbVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      sessions,
      drafts,
      exercises,
      templates,
      settings,
    },
  };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateBackup(backup) {
  if (!isObject(backup)) throw new Error('Le fichier ne contient pas un objet JSON valide.');
  if (backup.app !== 'WORKOUT') {
    throw new Error('Ce fichier n’est pas une sauvegarde WORKOUT.');
  }
  if (!isObject(backup.data)) {
    throw new Error('La sauvegarde est incomplète (données manquantes).');
  }
  const { sessions, drafts, settings } = backup.data;
  if (!Array.isArray(sessions)) throw new Error('Les séances sont manquantes dans la sauvegarde.');
  if (drafts !== undefined && !Array.isArray(drafts)) {
    throw new Error('La séance en cours est invalide dans la sauvegarde.');
  }
  if (settings !== undefined && !Array.isArray(settings)) {
    throw new Error('Les préférences sont invalides dans la sauvegarde.');
  }
  for (const session of sessions) {
    if (!isObject(session) || !session.id || !Array.isArray(session.exercises)) {
      throw new Error('Une séance de la sauvegarde est corrompue.');
    }
  }
  return true;
}

/**
 * Restaure l'historique, les brouillons et les préférences.
 * Le programme intégré n'est pas remplacé par une ancienne copie : il est
 * reseedé avec la version actuelle de l'application pour éviter les conflits.
 */
export async function importAllData(backup) {
  validateBackup(backup);
  const sessions = backup.data.sessions;
  const drafts = backup.data.drafts || [];
  const settings = (backup.data.settings || []).filter(
    (record) =>
      isObject(record) &&
      typeof record.key === 'string' &&
      ['preferences', 'programVersion', 'profile'].includes(record.key),
  );

  const previous = await getAllFrom(STORES.settings);
  const preserved = previous.filter(
    (record) =>
      isObject(record) &&
      typeof record.key === 'string' &&
      !['preferences', 'programVersion', 'profile'].includes(record.key),
  );

  const db = await openDatabase();
  const tx = db.transaction(
    [STORES.sessions, STORES.drafts, STORES.settings],
    'readwrite',
  );
  try {
    const sessionStore = tx.objectStore(STORES.sessions);
    sessionStore.clear();
    for (const session of sessions) sessionStore.put(session);

    const draftStore = tx.objectStore(STORES.drafts);
    draftStore.clear();
    for (const draft of drafts) {
      if (isObject(draft) && draft.id) draftStore.put(draft);
    }

    const settingStore = tx.objectStore(STORES.settings);
    settingStore.clear();
    for (const record of preserved) settingStore.put(record);
    for (const record of settings) settingStore.put(record);

    await transactionDone(tx);
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* déjà terminée */
    }
    throw error;
  }

  await seedProgram(true);
  return {
    sessions: sessions.length,
    drafts: drafts.length,
  };
}

export async function clearUserData() {
  const db = await openDatabase();
  const tx = db.transaction([STORES.sessions, STORES.drafts], 'readwrite');
  tx.objectStore(STORES.sessions).clear();
  tx.objectStore(STORES.drafts).clear();
  await transactionDone(tx);
}

/** Réinitialisation complète demandée explicitement par l'utilisateur. */
export async function clearAllUserData() {
  const db = await openDatabase();
  const tx = db.transaction(
    [STORES.sessions, STORES.drafts, STORES.settings],
    'readwrite',
  );
  tx.objectStore(STORES.sessions).clear();
  tx.objectStore(STORES.drafts).clear();
  tx.objectStore(STORES.settings).clear();
  await transactionDone(tx);
  await seedProgram(true);
  await setSetting('preferences', {
    ...structuredClone(DEFAULT_PREFERENCES),
    createdAt: new Date().toISOString(),
  });
}

export async function getDataStats() {
  const [sessions, drafts] = await Promise.all([
    getAllFrom(STORES.sessions),
    getAllFrom(STORES.drafts),
  ]);
  let usage = null;
  if (navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      usage = { usage: estimate.usage || 0, quota: estimate.quota || 0 };
    } catch {
      usage = null;
    }
  }
  return { sessions: sessions.length, drafts: drafts.length, usage };
}

export const dbStores = STORES;
