// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HISTORY_STORAGE_KEY,
  MAX_HISTORY_ENTRIES,
  addEntry,
  clearHistory,
  formatRelativeTime,
  loadHistory,
  removeEntry,
} from './history';

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('history storage', () => {
  it('stores newest first, caps at 20, and skips duplicate replies', () => {
    for (let i = 1; i <= 25; i++) {
      addEntry({
        kind: 'generate',
        emailContent: `Email   number  ${i}`,
        reply: `Reply ${i}`,
        options: { tone: 'professional', length: 'short', language: 'en', intent: '' },
      });
    }

    const entries = loadHistory();
    expect(entries).toHaveLength(MAX_HISTORY_ENTRIES);
    expect(entries[0].reply).toBe('Reply 25');
    expect(entries[0].emailPreview).toBe('Email number 25');
    expect(entries[19].reply).toBe('Reply 6');

    addEntry({
      kind: 'generate',
      emailContent: 'Different email',
      reply: 'Reply 25',
      options: {},
    });
    expect(loadHistory()).toHaveLength(MAX_HISTORY_ENTRIES);
  });

  it('drops corrupt JSON and invalid entries missing emailContent', () => {
    localStorage.setItem(HISTORY_STORAGE_KEY, '{not-json');
    expect(loadHistory()).toEqual([]);

    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify([
        { id: 'old', createdAt: '2027-01-01T00:00:00Z', kind: 'generate', emailPreview: 'hi', reply: 'ok', options: {} },
        {
          id: 'valid',
          createdAt: '2027-01-01T00:00:00Z',
          kind: 'refine',
          emailContent: 'Full email',
          emailPreview: 'Full email',
          reply: 'Refined',
          options: {},
        },
      ]),
    );
    const loaded = loadHistory();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('valid');
  });

  it('handles QuotaExceededError by dropping oldest entries and retrying once', () => {
    addEntry({ kind: 'generate', emailContent: 'E1', reply: 'R1', options: {} });
    addEntry({ kind: 'generate', emailContent: 'E2', reply: 'R2', options: {} });

    const originalSetItem = Storage.prototype.setItem;
    let firstCall = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (firstCall) {
        firstCall = false;
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      return originalSetItem.call(this, key, value);
    });

    const result = addEntry({ kind: 'generate', emailContent: 'E3', reply: 'R3', options: {} });
    expect(result).toHaveLength(1);
    expect(result[0].reply).toBe('R3');
  });

  it('supports removeEntry and clearHistory', () => {
    addEntry({ kind: 'generate', emailContent: 'E1', reply: 'R1', options: {} });
    const entries = addEntry({ kind: 'generate', emailContent: 'E2', reply: 'R2', options: {} });
    expect(entries).toHaveLength(2);

    const afterRemove = removeEntry(entries[0].id);
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0].reply).toBe('R1');

    expect(clearHistory()).toEqual([]);
    expect(loadHistory()).toEqual([]);
  });

  it('formats relative time with a fixed now', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    expect(formatRelativeTime('2027-01-01T11:59:45Z', now)).toBe('Just now');
    expect(formatRelativeTime('2027-01-01T11:55:00Z', now)).toBe('5 min ago');
    expect(formatRelativeTime('2027-01-01T10:00:00Z', now)).toBe('2 hr ago');
    expect(formatRelativeTime('2026-12-28T12:00:00Z', now)).toBe(
      new Date('2026-12-28T12:00:00Z').toLocaleDateString(),
    );
  });
});
