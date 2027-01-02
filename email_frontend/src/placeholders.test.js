import { describe, expect, it } from 'vitest';
import { findPlaceholders, formatPlaceholderNotice } from './placeholders';

describe('placeholders', () => {
  it('returns unique placeholders in order of first appearance', () => {
    const text = 'Hi [name], see you on [date] at [time]. Thanks again, [name]!';
    expect(findPlaceholders(text)).toEqual(['[name]', '[date]', '[time]']);
  });

  it('ignores empty brackets, whitespace-only brackets, markdown links, newlines, and >40 chars', () => {
    const over40 = `[${'a'.repeat(41)}]`;
    const exact40 = `[${'b'.repeat(40)}]`;
    const text = [
      'Empty [] and space [   ] ignored.',
      'Link [click here](https://example.com) ignored.',
      'Newline [line1\nline2] ignored.',
      `Too long ${over40} ignored, exact ${exact40} kept.`,
    ].join(' ');
    expect(findPlaceholders(text)).toEqual([exact40]);
  });

  it('formats singular, plural, and >5 placeholder notices', () => {
    expect(formatPlaceholderNotice([])).toBe('');
    expect(formatPlaceholderNotice(['[date]'])).toBe('Fill in 1 placeholder before sending: [date]');
    expect(formatPlaceholderNotice(['[a]', '[b]', '[c]', '[d]', '[e]', '[f]', '[g]'])).toBe(
      'Fill in 7 placeholders before sending: [a], [b], [c], [d], [e] and 2 more',
    );
  });
});
