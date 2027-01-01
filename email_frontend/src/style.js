export const STYLE_STORAGE_KEY = 'mailwise-style-v1';
export const MAX_SENDER_NAME_LENGTH = 60;
export const MAX_STYLE_NOTES_LENGTH = 300;
export const DEFAULT_STYLE = { senderName: '', styleNotes: '' };

function sanitizeStyle(input) {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_STYLE };
  }
  const senderName = typeof input.senderName === 'string'
    ? input.senderName.trim().slice(0, MAX_SENDER_NAME_LENGTH)
    : '';
  const styleNotes = typeof input.styleNotes === 'string'
    ? input.styleNotes.trim().slice(0, MAX_STYLE_NOTES_LENGTH)
    : '';
  return { senderName, styleNotes };
}

export function loadStyle() {
  try {
    const raw = localStorage.getItem(STYLE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STYLE };
    const parsed = JSON.parse(raw);
    return sanitizeStyle(parsed);
  } catch {
    return { ...DEFAULT_STYLE };
  }
}

export function saveStyle(style) {
  const clean = sanitizeStyle(style);
  try {
    localStorage.setItem(STYLE_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors
  }
  return clean;
}
