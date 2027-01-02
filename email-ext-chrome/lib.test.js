// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  DEFAULT_SETTINGS,
  GMAIL_SELECTORS,
  mergeSettings,
  parseErrorPayload,
  createSseParser,
  isDarkBackground,
  findComposeRoot,
  buildRequestContext,
  insertGeneratedReply,
  hasComposeWithoutToolbar,
} = require('./extension/lib.js');

describe('MailWiseLib Gmail DOM helpers', () => {
  it('uses subject and typed notes in compose mode, ignoring background thread', () => {
    document.body.innerHTML = `
      <div class="a3s aiL">Background thread email that must be ignored</div>
      <div role="dialog" id="new-compose">
        <input name="subjectbox" value="Q1 Roadmap" />
        <div role="textbox" g_editable="true">Mention timeline and budget<div class="gmail_signature">Best, Alex</div></div>
        <div class="btC"></div>
      </div>
    `;

    const toolbar = document.querySelector('#new-compose .btC');
    const root = findComposeRoot(toolbar, document);
    expect(root.id).toBe('new-compose');

    const ctx = buildRequestContext(root, document);
    expect(ctx).toEqual({
      emailContent: 'Subject: Q1 Roadmap\nNotes: Mention timeline and budget',
      mode: 'compose',
    });
  });

  it('returns null in compose mode when both subject and notes are empty', () => {
    document.body.innerHTML = `
      <div role="dialog" id="empty-compose">
        <input name="subjectbox" value="" />
        <div role="textbox" g_editable="true"><div class="gmail_signature">Best, Alex</div></div>
        <div class="btC"></div>
      </div>
    `;

    const root = findComposeRoot(document.querySelector('.btC'), document);
    expect(buildRequestContext(root, document)).toBeNull();
  });

  it('reads last 3 thread messages in inline reply mode', () => {
    document.body.innerHTML = `
      <div class="a3s aiL">Message 1</div>
      <div class="a3s aiL">Message 2</div>
      <div class="a3s aiL">Message 3</div>
      <div class="a3s aiL">Message 4</div>
      <div id="inline-reply">
        <div role="textbox" g_editable="true"></div>
        <div class="btC"></div>
      </div>
    `;

    const root = findComposeRoot(document.querySelector('#inline-reply .btC'), document);
    expect(root.id).toBe('inline-reply');

    const ctx = buildRequestContext(root, document);
    expect(ctx).toEqual({
      emailContent: 'Message 2\n\n---\n\nMessage 3\n\n---\n\nMessage 4',
      mode: 'reply',
    });
  });

  it('reads quoted text in popped-out reply dialog', () => {
    document.body.innerHTML = `
      <div class="a3s aiL">Unrelated background email</div>
      <div role="dialog" id="popout-reply">
        <div role="textbox" g_editable="true">
          <div class="gmail_quote">Can we meet at 3pm?</div>
        </div>
        <div class="btC"></div>
      </div>
    `;

    const root = findComposeRoot(document.querySelector('#popout-reply .btC'), document);
    expect(buildRequestContext(root, document)).toEqual({
      emailContent: 'Can we meet at 3pm?',
      mode: 'reply',
    });
  });

  it('inserts at top and replaces only [data-ai-reply] on regenerate, keeping user text and signature', () => {
    document.body.innerHTML = `
      <div role="textbox" g_editable="true" id="box">My typed note<div class="gmail_signature">-- Alex</div></div>
    `;
    const box = document.getElementById('box');
    let inputEvents = 0;
    box.addEventListener('input', () => {
      inputEvents += 1;
    });

    insertGeneratedReply(box, 'First AI draft', document);
    expect(box.querySelector('[data-ai-reply="true"]').textContent).toBe('First AI draft');
    expect(box.textContent).toContain('My typed note');
    expect(box.querySelector(GMAIL_SELECTORS.signature).textContent).toBe('-- Alex');

    insertGeneratedReply(box, 'Second AI draft', document);
    expect(box.querySelectorAll('[data-ai-reply="true"]').length).toBe(1);
    expect(box.querySelector('[data-ai-reply="true"]').textContent).toBe('Second AI draft');
    expect(box.textContent).toContain('My typed note');
    expect(box.querySelector(GMAIL_SELECTORS.signature).textContent).toBe('-- Alex');
    expect(inputEvents).toBe(2);
  });

  it('skips input event during streaming chunks and dispatches on completion', () => {
    document.body.innerHTML = `<div role="textbox" g_editable="true" id="stream-box"></div>`;
    const box = document.getElementById('stream-box');
    let inputEvents = 0;
    box.addEventListener('input', () => {
      inputEvents += 1;
    });

    insertGeneratedReply(box, 'Hello', document, { dispatchInput: false });
    expect(inputEvents).toBe(0);
    insertGeneratedReply(box, 'Hello world', document, { dispatchInput: true });
    expect(inputEvents).toBe(1);
    expect(box.querySelector('[data-ai-reply="true"]').textContent).toBe('Hello world');
  });

  it('parses SSE events across chunks, CRLF, done, and error', () => {
    const parser = createSseParser();
    expect(parser.feed('data:{"text":"Hi')).toEqual([]);
    expect(parser.feed('!"}\r\n\r\nevent:done\r\ndata:{}\r\n\r\n')).toEqual([
      { type: 'text', text: 'Hi!' },
      { type: 'done' },
    ]);
    expect(parser.isCompletedCleanly()).toBe(true);

    const errParser = createSseParser();
    expect(errParser.feed('event:error\ndata:{"error":"The AI service returned an error."}\n\n')).toEqual([
      { type: 'error', error: 'The AI service returned an error.' },
    ]);
    expect(errParser.isCompletedCleanly()).toBe(true);
  });

  it('validates stored settings and falls back to defaults on invalid values', () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);

    const merged = mergeSettings({
      tone: 'angry',
      length: 'short',
      language: 'xx',
      goal: 'accept',
      senderName: '  ' + 'a'.repeat(70) + '  ',
    });
    expect(merged).toEqual({
      tone: 'professional',
      length: 'short',
      language: 'auto',
      goal: 'accept',
      senderName: 'a'.repeat(60),
    });
  });

  it('detects dark background luminance and selector health', () => {
    document.body.innerHTML = `
      <div id="dark-parent" style="background-color: rgb(32, 33, 36);">
        <div id="transparent-child" style="background-color: rgba(0, 0, 0, 0);"></div>
      </div>
      <div id="light-box" style="background-color: rgb(255, 255, 255);"></div>
    `;
    expect(isDarkBackground(document.getElementById('transparent-child'), window)).toBe(true);
    expect(isDarkBackground(document.getElementById('light-box'), window)).toBe(false);

    document.body.innerHTML = `<div role="textbox" g_editable="true"></div>`;
    expect(hasComposeWithoutToolbar(document)).toBe(true);
    document.body.innerHTML = `<div role="textbox" g_editable="true"></div><div class="btC"></div>`;
    expect(hasComposeWithoutToolbar(document)).toBe(false);
  });

  it('parses out_of_scope SSE event and 422 out_of_scope error payload', () => {
    const parser = createSseParser();
    expect(parser.feed('event:out_of_scope\ndata:{"message":"I am MailWise."}\n\n')).toEqual([
      { type: 'out_of_scope', message: 'I am MailWise.' },
    ]);
    expect(parser.isCompletedCleanly()).toBe(true);

    expect(
      parseErrorPayload(422, { code: 'out_of_scope', error: 'I am MailWise.', requestId: '12345678' }, '12345678'),
    ).toEqual({
      outOfScope: true,
      message: 'I am MailWise.',
    });

    expect(
      parseErrorPayload(503, { error: 'Busy', requestId: '12345678-abcd' }, '12345678-abcd'),
    ).toEqual({
      outOfScope: false,
      message: 'Busy (ref: 12345678)',
    });
  });
});
