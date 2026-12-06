/** Export / restauration de toutes les données WORKOUT. */

import {
  exportAllData,
  importAllData,
  updatePreferences,
  validateBackup,
} from './db.js';
import { formatDateNumeric } from './format.js';

function filenameFor(date = new Date()) {
  const stem = date
    .toISOString()
    .slice(0, 16)
    .replace('T', '_')
    .replaceAll(':', '-');
  return `WORKOUT-sauvegarde_${stem}.json`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/**
 * Exporte et tente le partage natif iOS (Enregistrer dans Fichiers).
 * Retourne { status: 'shared'|'downloaded'|'cancelled', filename }.
 */
export async function exportBackup() {
  const data = await exportAllData();
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const filename = filenameFor(new Date());
  const file = new File([blob], filename, { type: 'application/json' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Sauvegarde WORKOUT',
        text: 'Sauvegarde locale de mes données WORKOUT.',
      });
      await updatePreferences({ lastExportAt: new Date().toISOString() });
      return { status: 'shared', filename, counts: summarize(data) };
    } catch (error) {
      if (error?.name === 'AbortError') {
        return { status: 'cancelled', filename, counts: summarize(data) };
      }
      console.warn('Partage indisponible, téléchargement de secours.', error);
    }
  }

  triggerDownload(blob, filename);
  await updatePreferences({ lastExportAt: new Date().toISOString() });
  return { status: 'downloaded', filename, counts: summarize(data) };
}

function summarize(exported) {
  return {
    sessions: exported?.data?.sessions?.length || 0,
    drafts: exported?.data?.drafts?.length || 0,
    exportedAt: exported?.exportedAt || null,
  };
}

export async function parseBackupFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné.');
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Ce fichier est trop volumineux pour être une sauvegarde WORKOUT.');
  }
  let text;
  try {
    text = await file.text();
  } catch {
    throw new Error('Impossible de lire le fichier.');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Le fichier n’est pas un JSON valide.');
  }
  validateBackup(parsed);
  return parsed;
}

export function backupDescription(backup) {
  const sessions = backup.data.sessions?.length || 0;
  const drafts = backup.data.drafts?.length || 0;
  let exportedAt = 'date inconnue';
  if (backup.exportedAt) {
    const date = new Date(backup.exportedAt);
    if (!Number.isNaN(date.getTime())) exportedAt = formatDateNumeric(date);
  }
  return {
    sessions,
    drafts,
    exportedAt,
    label: `${sessions} séance${sessions > 1 ? 's' : ''} · ${drafts} séance${
      drafts > 1 ? 's' : ''
    } en cours · sauvegarde du ${exportedAt}`,
  };
}

export async function restoreBackup(backup) {
  const result = await importAllData(backup);
  return result;
}
