import { describe, it, expect } from 'vitest';
import {
  deleteExamFromHistory,
  HISTORY_STORAGE_KEY,
  loadHistory,
  MAX_HISTORY_ITEMS,
  saveExamToHistory,
  type SavedExam,
} from '@/lib/history';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function makeExam(id: string, title = `Đề ${id}`): SavedExam {
  return {
    id,
    createdAt: '2026-12-09T10:00:00.000Z',
    title,
    grade: '11',
    studentLevel: 'average',
    questions: [
      {
        number: 'Câu 1',
        type: 'mcq',
        summary: 'Tính đạo hàm',
        answer: 'A',
        steps: ['Bước 1: áp dụng công thức'],
        teachingTip: 'Nhắc lại quy tắc cơ bản',
      },
    ],
    formulas: [{ title: 'Đạo hàm', content: "$(x^n)' = nx^{n-1}$" }],
  };
}

describe('local history storage', () => {
  it('returns empty array when storage is empty or contains corrupted JSON', () => {
    const emptyStorage = createMemoryStorage();
    expect(loadHistory(emptyStorage)).toEqual([]);

    const corruptedStorage = createMemoryStorage({
      [HISTORY_STORAGE_KEY]: '{not-valid-json',
    });
    expect(loadHistory(corruptedStorage)).toEqual([]);

    const nonArrayStorage = createMemoryStorage({
      [HISTORY_STORAGE_KEY]: JSON.stringify({ foo: 'bar' }),
    });
    expect(loadHistory(nonArrayStorage)).toEqual([]);
  });

  it('inserts newest first, updates existing id by moving to top, and caps at 20 items', () => {
    const storage = createMemoryStorage();

    for (let i = 1; i <= MAX_HISTORY_ITEMS + 3; i += 1) {
      saveExamToHistory(makeExam(`id-${i}`), storage);
    }

    const loaded = loadHistory(storage);
    expect(loaded).toHaveLength(MAX_HISTORY_ITEMS);
    expect(loaded[0].id).toBe(`id-${MAX_HISTORY_ITEMS + 3}`);
    expect(loaded[loaded.length - 1].id).toBe('id-4');

    const updated = saveExamToHistory(makeExam('id-10', 'Đề cập nhật'), storage);
    expect(updated).toHaveLength(MAX_HISTORY_ITEMS);
    expect(updated[0].id).toBe('id-10');
    expect(updated[0].title).toBe('Đề cập nhật');
    expect(updated.filter((item) => item.id === 'id-10')).toHaveLength(1);
  });

  it('deletes matching id and preserves other entries', () => {
    const storage = createMemoryStorage();
    saveExamToHistory(makeExam('a'), storage);
    saveExamToHistory(makeExam('b'), storage);
    saveExamToHistory(makeExam('c'), storage);

    const remaining = deleteExamFromHistory('b', storage);
    expect(remaining.map((e) => e.id)).toEqual(['c', 'a']);
    expect(loadHistory(storage).map((e) => e.id)).toEqual(['c', 'a']);
  });

  it('gracefully evicts oldest items when setItem throws QuotaExceededError', () => {
    const base = createMemoryStorage();
    saveExamToHistory(makeExam('old-1'), base);
    saveExamToHistory(makeExam('old-2'), base);

    let attempts = 0;
    const quotaStorage: Storage = {
      ...base,
      get length() {
        return base.length;
      },
      clear: () => base.clear(),
      getItem: (key) => base.getItem(key),
      key: (idx) => base.key(idx),
      removeItem: (key) => base.removeItem(key),
      setItem(key: string, value: string) {
        attempts += 1;
        const parsed = JSON.parse(value) as SavedExam[];
        if (parsed.length > 2) {
          const err = new Error('Quota exceeded');
          err.name = 'QuotaExceededError';
          throw err;
        }
        base.setItem(key, value);
      },
    };

    const result = saveExamToHistory(makeExam('new-3'), quotaStorage);
    expect(attempts).toBeGreaterThan(1);
    expect(result.map((e) => e.id)).toEqual(['new-3', 'old-2']);
    expect(loadHistory(quotaStorage).map((e) => e.id)).toEqual(['new-3', 'old-2']);
  });
});
