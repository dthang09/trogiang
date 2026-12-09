import type { FormulaItem, QuestionSolution } from '@/lib/exam-schema';

export const HISTORY_STORAGE_KEY = 'trogiang_history_v1';
export const MAX_HISTORY_ITEMS = 20;

export interface SavedExam {
  id: string;
  createdAt: string;
  title: string;
  grade: string;
  studentLevel: string;
  questions: QuestionSolution[];
  formulas: FormulaItem[];
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) {
    return storage;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Loads saved exam history from localStorage (newest first).
 * Returns an empty array when unavailable, empty, or corrupted.
 */
export function loadHistory(storage?: Storage): SavedExam[] {
  const target = resolveStorage(storage);
  if (!target) {
    return [];
  }

  try {
    const raw = target.getItem(HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return (parsed as SavedExam[]).slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

/**
 * Saves or updates an exam entry at the top of history, capping at 20 items
 * and evicting oldest entries if storage quota is exceeded.
 */
export function saveExamToHistory(
  exam: SavedExam,
  storage?: Storage,
): SavedExam[] {
  const target = resolveStorage(storage);
  const existing = loadHistory(target ?? undefined);
  const next = [exam, ...existing.filter((item) => item.id !== exam.id)].slice(
    0,
    MAX_HISTORY_ITEMS,
  );

  if (!target) {
    return next;
  }

  let candidate = next;
  while (candidate.length > 0) {
    try {
      target.setItem(HISTORY_STORAGE_KEY, JSON.stringify(candidate));
      return candidate;
    } catch {
      candidate = candidate.slice(0, -1);
    }
  }

  return [];
}

/**
 * Removes the exam matching `id` from local history and persists the remainder.
 */
export function deleteExamFromHistory(
  id: string,
  storage?: Storage,
): SavedExam[] {
  const target = resolveStorage(storage);
  const remaining = loadHistory(target ?? undefined).filter(
    (item) => item.id !== id,
  );

  if (target) {
    try {
      target.setItem(HISTORY_STORAGE_KEY, JSON.stringify(remaining));
    } catch {
      // Ignore storage write failure during deletion.
    }
  }

  return remaining;
}
