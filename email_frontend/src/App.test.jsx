// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { addEntry, loadHistory } from './history';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockHealthOkThen(nextResponseFactory) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    if (String(url).endsWith('/health')) {
      return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    }
    return nextResponseFactory();
  });
}

describe('App', () => {
  it('shows empty state and fills sample email when clicking Try sample email', () => {
    mockHealthOkThen(() => Promise.resolve(new Response('', { status: 200 })));
    render(<App />);

    expect(screen.getByText('Your reply will appear here.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try sample email' }));
    const input = screen.getByLabelText('Email');
    expect(input.value).toContain('Q3 roadmap sync');
  });

  it('displays backend JSON error with requestId and retries on Retry click', async () => {
    const encoder = new TextEncoder();
    let generateCalls = 0;
    mockHealthOkThen(() => {
      generateCalls += 1;
      if (generateCalls === 1) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: 'The AI service is busy. Please try again in a moment.',
              requestId: '12345678-abcd-efgh',
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      const okStream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data:{"text":"Retried reply"}\n\nevent:done\ndata:{}\n\n'));
          controller.close();
        },
      });
      return Promise.resolve(
        new Response(okStream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
      );
    });

    render(<App />);

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'Can we meet tomorrow?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));

    await waitFor(() => {
      expect(
        screen.getByText('The AI service is busy. Please try again in a moment. (ref: 12345678)'),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Reply').value).toBe('Retried reply');
    });
    expect(generateCalls).toBe(2);
  });

  it('shows refine error in reply panel and keeps original reply intact', async () => {
    const encoder = new TextEncoder();
    mockHealthOkThen(() => {
      const failStream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data:{"text":"Partial refine"}\n\n'));
          controller.enqueue(encoder.encode('event:error\ndata:{"error":"The AI service is busy."}\n\n'));
          controller.close();
        },
      });
      return Promise.resolve(
        new Response(failStream, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream',
            'X-Request-Id': 'abcdef12-3456',
          },
        }),
      );
    });

    render(<App />);

    const replyBox = screen.getByLabelText('Reply');
    fireEvent.change(replyBox, { target: { value: 'Original user reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Shorten' }));

    await waitFor(() => {
      expect(screen.getByText('The AI service is busy. (ref: abcdef12)')).toBeTruthy();
    });
    expect(replyBox.value).toBe('Original user reply');
  });

  it('supports Ctrl+Enter to generate and ignores Esc when a Select menu is open', async () => {
    let abortSignal;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (String(url).endsWith('/health')) {
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
      }
      abortSignal = init?.signal;
      return new Promise(() => {});
    });

    render(<App />);

    const input = screen.getByLabelText('Email');
    fireEvent.change(input, { target: { value: 'Hello' } });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/generate/stream'),
        expect.any(Object),
      );
    });

    const listbox = document.createElement('ul');
    listbox.setAttribute('role', 'listbox');
    document.body.appendChild(listbox);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(abortSignal.aborted).toBe(false);

    listbox.remove();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(abortSignal.aborted).toBe(true);
  });

  it('saves complete 3-chunk stream to history and skips failed streams', async () => {
    const encoder = new TextEncoder();
    mockHealthOkThen(() => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data:{"text":"One "}\n\n'));
          controller.enqueue(encoder.encode('data:{"text":"two "}\n\n'));
          controller.enqueue(encoder.encode('data:{"text":"three"}\n\nevent:done\ndata:{}\n\n'));
          controller.close();
        },
      });
      return Promise.resolve(
        new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
      );
    });

    render(<App />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Full email body' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Reply').value).toBe('One two three');
    });
    expect(loadHistory()).toHaveLength(1);
    expect(loadHistory()[0].reply).toBe('One two three');
    expect(loadHistory()[0].emailContent).toBe('Full email body');

    // Failed stream should not add a second history entry
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Busy' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    await waitFor(() => {
      expect(screen.getByText('Busy')).toBeTruthy();
    });
    expect(loadHistory()).toHaveLength(1);
  });

  it('restores entry from History drawer, confirms clear, and Esc closes drawer without stopping stream', async () => {
    addEntry({
      kind: 'generate',
      emailContent: 'Saved full email content',
      reply: 'Saved reply text',
      options: { tone: 'casual', length: 'short', language: 'hi', intent: 'accept' },
    });

    let abortSignal;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (String(url).endsWith('/health')) {
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
      }
      abortSignal = init?.signal;
      return new Promise(() => {});
    });

    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(screen.getByText("Opening an entry replaces what's on screen.")).toBeTruthy();

    fireEvent.click(screen.getByText('Saved reply text'));
    expect(screen.getByLabelText('Email').value).toBe('Saved full email content');
    expect(screen.getByLabelText('Reply').value).toBe('Saved reply text');

    // Start streaming, open drawer, press Esc -> drawer closes, stream stays active
    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));
    await waitFor(() => expect(abortSignal).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(screen.getByText('Saved only in this browser.')).toBeTruthy();
    fireEvent.keyDown(document.querySelector('[role="presentation"]'), { key: 'Escape' });
    expect(abortSignal.aborted).toBe(false);

    // Stop stream, reopen drawer, clear with confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
    expect(screen.getByText('Delete all saved replies?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(loadHistory()).toEqual([]);
  });

  it('saves My style, omits empty style fields, and discards edits on Cancel', async () => {
    const capturedPayloads = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (String(url).endsWith('/health')) {
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
      }
      capturedPayloads.push(JSON.parse(init.body));
      return Promise.resolve(
        new Response('event:done\ndata:{}\n\n', {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      );
    });

    render(<App />);

    // Empty style -> senderName and styleNotes omitted
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));
    await waitFor(() => expect(capturedPayloads).toHaveLength(1));
    expect('senderName' in capturedPayloads[0]).toBe(false);
    expect('styleNotes' in capturedPayloads[0]).toBe(false);

    // Open My style, save values -> included in next request and "Using your style" shown
    fireEvent.click(screen.getByRole('button', { name: 'My style' }));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Alex' } });
    fireEvent.change(screen.getByLabelText('How you write'), { target: { value: 'No exclamation marks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    expect(screen.getByText(/Using your style/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));
    await waitFor(() => expect(capturedPayloads).toHaveLength(2));
    expect(capturedPayloads[1].senderName).toBe('Alex');
    expect(capturedPayloads[1].styleNotes).toBe('No exclamation marks');

    // Type, Cancel, reopen -> saved value shown, not discarded edit
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Temporary' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'My style' }));
    expect(screen.getByLabelText('Your name').value).toBe('Alex');
  });

  it('renders 3 options, picks one into reply + history, omits empty style, and supports Retry', async () => {
    const encoder = new TextEncoder();
    const capturedBodies = [];
    let optionCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (String(url).endsWith('/health')) {
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
      }
      if (String(url).endsWith('/generate/options')) {
        capturedBodies.push(JSON.parse(init.body));
        optionCalls += 1;
        if (optionCalls === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ error: 'The AI service returned an error. Please try again.', requestId: 'opt12345-9999' }),
              { status: 502, headers: { 'Content-Type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ options: ['Direct reply.', 'Warm reply.', 'Question?'] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data:{"text":"Streamed"}\n\nevent:done\ndata:{}\n\n'));
          controller.close();
        },
      });
      return Promise.resolve(new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
    });

    render(<App />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Meeting?' } });
    fireEvent.click(screen.getByRole('button', { name: '3 options' }));

    await waitFor(() => {
      expect(screen.getByText('The AI service returned an error. Please try again. (ref: opt12345)')).toBeTruthy();
    });
    expect(loadHistory()).toEqual([]);
    expect('senderName' in capturedBodies[0]).toBe(false);
    expect('styleNotes' in capturedBodies[0]).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByText('Option 1')).toBeTruthy();
      expect(screen.getByText('Option 2')).toBeTruthy();
      expect(screen.getByText('Option 3')).toBeTruthy();
    });
    expect(optionCalls).toBe(2);
    expect(loadHistory()).toEqual([]);

    fireEvent.click(screen.getAllByRole('button', { name: 'Use this' })[1]);
    expect(screen.getByLabelText('Reply').value).toBe('Warm reply.');
    expect(loadHistory()).toHaveLength(1);
    expect(loadHistory()[0].reply).toBe('Warm reply.');
  });

  it('aborts pending options request on unmount and ignores late response', async () => {
    let resolveLateOptions;
    let optionsSignal;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (String(url).endsWith('/health')) {
        return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
      }
      optionsSignal = init?.signal;
      return new Promise((resolve) => {
        resolveLateOptions = resolve;
      });
    });

    const { unmount } = render(<App />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: '3 options' }));
    await waitFor(() => expect(resolveLateOptions).toBeDefined());

    expect(screen.getByRole('button', { name: 'Generate reply' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Summarize' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: '3 options' }).disabled).toBe(true);

    unmount();
    expect(optionsSignal.aborted).toBe(true);

    resolveLateOptions(
      new Response(JSON.stringify({ options: ['Stale 1', 'Stale 2', 'Stale 3'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await Promise.resolve();
  });

  it('shows waking-up line after 5s with no chunk, hides it on first chunk, and skips it if chunk arrives before 5s', async () => {
    vi.useFakeTimers();
    try {
      const encoder = new TextEncoder();
      let streamController;
      let callCount = 0;

      mockHealthOkThen(() => {
        callCount += 1;
        const stream = new ReadableStream({
          start(controller) {
            streamController = controller;
          },
        });
        return Promise.resolve(
          new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
        );
      });

      render(<App />);
      fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Hello' } });
      fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4900);
      });
      expect(screen.queryByText('Waking up the server. This can take up to a minute.')).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(screen.getByText('Waking up the server. This can take up to a minute.')).toBeTruthy();

      await act(async () => {
        streamController.enqueue(encoder.encode('data:{"text":"First chunk"}\n\nevent:done\ndata:{}\n\n'));
        streamController.close();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.queryByText('Waking up the server. This can take up to a minute.')).toBeNull();
      expect(screen.getByLabelText('Reply').value).toBe('First chunk');

      fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(screen.queryByText('Waking up the server. This can take up to a minute.')).toBeNull();

      await act(async () => {
        streamController.enqueue(encoder.encode('data:{"text":"Fast chunk"}\n\nevent:done\ndata:{}\n\n'));
        streamController.close();
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(callCount).toBe(2);
      expect(screen.queryByText('Waking up the server. This can take up to a minute.')).toBeNull();
      expect(screen.getByLabelText('Reply').value).toBe('Fast chunk');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows info alert and saves nothing to history on out_of_scope stream event and 422 response', async () => {
    const encoder = new TextEncoder();
    const outMsg = "I'm MailWise, an AI assistant that writes email replies.";
    let mode = 'stream';
    mockHealthOkThen(() => {
      if (mode === 'stream') {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(`event:out_of_scope\ndata:${JSON.stringify({ message: outMsg })}\n\n`),
            );
            controller.close();
          },
        });
        return Promise.resolve(
          new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream', 'X-Request-Id': '11223344-5566' },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ error: outMsg, code: 'out_of_scope', requestId: '11223344-5566' }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Which AI are you?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));

    await waitFor(() => {
      expect(screen.getByText(outMsg)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByText(/ref:/)).toBeNull();
    expect(loadHistory()).toEqual([]);

    mode = 'options';
    fireEvent.click(screen.getByRole('button', { name: '3 options' }));
    await waitFor(() => {
      expect(screen.getByText(outMsg)).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(loadHistory()).toEqual([]);
  });

  it('shows placeholder notice for reply with placeholders and removes it when edited away', async () => {
    const encoder = new TextEncoder();
    mockHealthOkThen(() => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data:{"text":"Hi [name], let us meet on [date]."}\n\nevent:done\ndata:{}\n\n',
            ),
          );
          controller.close();
        },
      });
      return Promise.resolve(
        new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
      );
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Can we meet?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate reply' }));

    await waitFor(() => {
      expect(
        screen.getByText('Fill in 2 placeholders before sending: [name], [date]'),
      ).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Reply'), {
      target: { value: 'Hi Alex, let us meet on Friday.' },
    });
    expect(screen.queryByText(/Fill in .* before sending:/)).toBeNull();
  });
});
