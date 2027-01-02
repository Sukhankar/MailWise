import { useCallback, useEffect, useRef } from 'react';
import { createSseParser } from './sse';
import { formatErrorWithRef } from './constants';

export function useStreamingRequest() {
  const abortControllerRef = useRef(null);

  const stop = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const stream = useCallback(async (url, payload, { onChunk, onDone, onError, onOutOfScope }) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Server error (status ${response.status}). Please try again.`;
        let requestId = response.headers.get('X-Request-Id');
        try {
          const errJson = await response.json();
          if (response.status === 422 && errJson?.code === 'out_of_scope' && errJson?.error) {
            onOutOfScope?.(errJson.error);
            return;
          }
          if (errJson?.error) message = errJson.error;
          if (errJson?.requestId) requestId = errJson.requestId;
        } catch {
          // Non-JSON error body; keep status fallback
        }
        onError(formatErrorWithRef(message, requestId));
        return;
      }

      if (!response.body) {
        onError('Streaming is not supported by this browser.');
        return;
      }

      const streamRequestId = response.headers.get('X-Request-Id');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const events = parser.feed(decoder.decode(value, { stream: true }));
        for (const evt of events) {
          if (evt.type === 'done') {
            onDone();
            return;
          }
          if (evt.type === 'error') {
            onError(formatErrorWithRef(evt.error, streamRequestId));
            return;
          }
          if (evt.type === 'out_of_scope') {
            onOutOfScope?.(evt.message);
            return;
          }
          if (evt.type === 'text') {
            onChunk(evt.text);
          }
        }
      }

      if (!parser.isCompletedCleanly()) {
        onError(formatErrorWithRef('Connection interrupted — the reply may be incomplete.', streamRequestId));
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        return;
      }
      onError('Connection interrupted while streaming.');
    }
  }, []);

  return { stream, stop };
}
