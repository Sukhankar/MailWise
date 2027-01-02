import { describe, expect, it } from 'vitest';
import { createSseParser } from './sse';

describe('createSseParser', () => {
  it('parses events split across multiple chunks', () => {
    const parser = createSseParser();

    expect(parser.feed('data:{"text":"Hel')).toEqual([]);
    expect(parser.feed('lo,"}\n\ndata:{"text":" world"}\n\n')).toEqual([
      { type: 'text', text: 'Hello,' },
      { type: 'text', text: ' world' },
    ]);
    expect(parser.isCompletedCleanly()).toBe(false);
  });

  it('handles CRLF line endings and multi-line data fields', () => {
    const parser = createSseParser();

    const events = parser.feed('data:{"text":\r\ndata:"line1\\nline2"}\r\n\r\n');
    expect(events).toEqual([{ type: 'text', text: 'line1\nline2' }]);
  });

  it('handles done and error events as clean completion', () => {
    const doneParser = createSseParser();
    expect(doneParser.feed('data:{"text":"Hi"}\n\nevent:done\ndata:{}\n\n')).toEqual([
      { type: 'text', text: 'Hi' },
      { type: 'done' },
    ]);
    expect(doneParser.isCompletedCleanly()).toBe(true);

    const errParser = createSseParser();
    expect(errParser.feed('event:error\ndata:{"error":"The AI service is busy."}\n\n')).toEqual([
      { type: 'error', error: 'The AI service is busy.' },
    ]);
    expect(errParser.isCompletedCleanly()).toBe(true);
  });

  it('marks incomplete when stream ends without done or error', () => {
    const parser = createSseParser();

    expect(parser.feed('data:{"text":"Partial"}\n\n')).toEqual([
      { type: 'text', text: 'Partial' },
    ]);
    expect(parser.isCompletedCleanly()).toBe(false);
  });

  it('parses out_of_scope event as clean completion', () => {
    const parser = createSseParser();
    expect(parser.feed('event:out_of_scope\ndata:{"message":"MailWise only writes email replies."}\n\n')).toEqual([
      { type: 'out_of_scope', message: 'MailWise only writes email replies.' },
    ]);
    expect(parser.isCompletedCleanly()).toBe(true);
  });
});
