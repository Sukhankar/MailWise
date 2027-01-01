// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_STYLE,
  MAX_SENDER_NAME_LENGTH,
  MAX_STYLE_NOTES_LENGTH,
  STYLE_STORAGE_KEY,
  loadStyle,
  saveStyle,
} from './style';

beforeEach(() => {
  localStorage.clear();
});

describe('style storage', () => {
  it('returns defaults on empty or corrupt JSON', () => {
    expect(loadStyle()).toEqual(DEFAULT_STYLE);

    localStorage.setItem(STYLE_STORAGE_KEY, '{not-json');
    expect(loadStyle()).toEqual(DEFAULT_STYLE);

    localStorage.setItem(STYLE_STORAGE_KEY, JSON.stringify({ senderName: 123, styleNotes: null }));
    expect(loadStyle()).toEqual(DEFAULT_STYLE);
  });

  it('trims and caps senderName and styleNotes on save', () => {
    const saved = saveStyle({
      senderName: '  ' + 'a'.repeat(80) + '  ',
      styleNotes: '  ' + 'b'.repeat(350) + '  ',
    });

    expect(saved.senderName).toHaveLength(MAX_SENDER_NAME_LENGTH);
    expect(saved.styleNotes).toHaveLength(MAX_STYLE_NOTES_LENGTH);
    expect(loadStyle()).toEqual(saved);
  });
});
