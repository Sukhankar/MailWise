export function parseSseEvent(rawBlock) {
  let eventName = 'message';
  const dataLines = [];
  for (const line of rawBlock.split('\n')) {
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  return { eventName, data: dataLines.join('\n') };
}

export function createSseParser() {
  let buffer = '';
  let completedCleanly = false;

  return {
    feed(chunk) {
      buffer += chunk.replace(/\r\n/g, '\n');
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';

      const events = [];
      for (const block of parts) {
        if (!block.trim()) continue;
        const { eventName, data } = parseSseEvent(block);
        if (!data) continue;

        if (eventName === 'done') {
          completedCleanly = true;
          events.push({ type: 'done' });
          break;
        }
        const parsed = JSON.parse(data);
        if (eventName === 'error') {
          completedCleanly = true;
          events.push({ type: 'error', error: parsed.error || 'Stream error.' });
          break;
        }
        if (eventName === 'out_of_scope') {
          completedCleanly = true;
          events.push({ type: 'out_of_scope', message: parsed.message || '' });
          break;
        }
        if (parsed.text) {
          events.push({ type: 'text', text: parsed.text });
        }
      }
      return events;
    },
    isCompletedCleanly() {
      return completedCleanly;
    },
  };
}
