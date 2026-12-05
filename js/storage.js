// Fortschritt und Einstellungen im Browser. Fehlertolerant, falls localStorage gesperrt ist.
import { MISSIONS } from './core/missions.js';

const KEY = 'frostlinie.v1';
const LEGACY_KEYS = ['kaltstart.v1'];

export const DEFAULT_PROGRESS = {
  completed: {},
  sound: true,
  motion: true,
};

function readStoredProgress() {
  let raw = localStorage.getItem(KEY);
  if (raw) return raw;
  for (const legacyKey of LEGACY_KEYS) {
    raw = localStorage.getItem(legacyKey);
    if (raw) return raw;
  }
  return null;
}

export function loadProgress() {
  try {
    const raw = readStoredProgress();
    if (!raw) return { ...DEFAULT_PROGRESS, completed: {} };
    const parsed = JSON.parse(raw);
    return {
      completed: parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {},
      sound: parsed.sound !== false,
      motion: parsed.motion !== false,
    };
  } catch {
    return { ...DEFAULT_PROGRESS, completed: {} };
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Privater Modus oder voller Speicher: Spiel läuft trotzdem.
  }
}

export function isUnlocked(index, progress) {
  if (index <= 0) return true;
  const previous = MISSIONS[index - 1];
  return Boolean(previous && progress.completed[previous.id]);
}

export function bestOf(id, progress) {
  return progress.completed[id] ?? null;
}

export function recordCompletion(id, rounds, progress) {
  const old = progress.completed[id];
  if (!old || rounds < old) progress.completed[id] = rounds;
  saveProgress(progress);
  return progress;
}

export function setSetting(key, value, progress) {
  if (key === 'sound' || key === 'motion') progress[key] = Boolean(value);
  saveProgress(progress);
  return progress;
}
