const PLACEHOLDER_REGEX = /\[([^[\]\r\n]{1,40})\](?!\()/g;

export function findPlaceholders(text) {
  if (typeof text !== 'string' || !text) {
    return [];
  }
  const seen = new Set();
  for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
    if (!match[1].trim()) {
      continue;
    }
    seen.add(match[0]);
  }
  return Array.from(seen);
}

export function formatPlaceholderNotice(placeholders) {
  if (!Array.isArray(placeholders) || placeholders.length === 0) {
    return '';
  }
  const count = placeholders.length;
  const noun = count === 1 ? 'placeholder' : 'placeholders';
  const listed = placeholders.slice(0, 5).join(', ');
  const extra = count > 5 ? ` and ${count - 5} more` : '';
  return `Fill in ${count} ${noun} before sending: ${listed}${extra}`;
}
