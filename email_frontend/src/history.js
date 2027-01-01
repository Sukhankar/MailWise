export const HISTORY_STORAGE_KEY = 'mailwise-history-v1';
export const MAX_HISTORY_ENTRIES = 20;
const MAX_EMAIL_CONTENT_LENGTH = 10000;
const PREVIEW_LENGTH = 120;

function isValidEntry(entry) {
  return Boolean(
    entry &&
      typeof entry === 'object' &&
      typeof entry.id === 'string' &&
      entry.id.length > 0 &&
      typeof entry.createdAt === 'string' &&
      (entry.kind === 'generate' || entry.kind === 'refine') &&
      typeof entry.emailContent === 'string' &&
      entry.emailContent.length <= MAX_EMAIL_CONTENT_LENGTH &&
      typeof entry.emailPreview === 'string' &&
      typeof entry.reply === 'string' &&
      entry.options &&
      typeof entry.options === 'object',
  );
}

function buildPreview(text) {
  const collapsed = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (collapsed.length <= PREVIEW_LENGTH) return collapsed;
  return `${collapsed.slice(0, PREVIEW_LENGTH - 1)}…`;
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function saveEntries(entries) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries));
    return entries;
  } catch (err) {
    if (err?.name === 'QuotaExceededError' && entries.length > 1) {
      const trimmed = entries.slice(0, Math.max(1, Math.floor(entries.length / 2)));
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch {
        return entries;
      }
    }
    return entries;
  }
}

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function addEntry({ kind, emailContent, reply, options }) {
  const current = loadHistory();
  if (!reply || !String(reply).trim()) {
    return current;
  }
  if (current.length > 0 && current[0].reply === reply) {
    return current;
  }

  const safeEmailContent = String(emailContent ?? '').slice(0, MAX_EMAIL_CONTENT_LENGTH);
  const entry = {
    id: generateId(),
    createdAt: new Date().toISOString(),
    kind: kind === 'refine' ? 'refine' : 'generate',
    emailContent: safeEmailContent,
    emailPreview: buildPreview(safeEmailContent),
    reply: String(reply),
    options: {
      tone: options?.tone ?? '',
      length: options?.length ?? '',
      language: options?.language ?? 'auto',
      intent: options?.intent ?? '',
    },
  };

  const next = [entry, ...current].slice(0, MAX_HISTORY_ENTRIES);
  return saveEntries(next);
}

export function removeEntry(id) {
  const next = loadHistory().filter((entry) => entry.id !== id);
  return saveEntries(next);
}

export function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return [];
}

export function formatRelativeTime(isoString, now = new Date()) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} hr ago`;

  return date.toLocaleDateString();
}
