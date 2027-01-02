export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080/api/email/generate';
export const BASE_API_URL = API_URL.replace(/\/generate$/, '');
export const STREAM_URL = `${API_URL}/stream`;
export const OPTIONS_URL = `${API_URL}/options`;
export const REFINE_STREAM_URL = `${BASE_API_URL}/refine/stream`;
export const SUMMARIZE_URL = `${BASE_API_URL}/summarize`;
export const HEALTH_URL = (() => {
  try {
    return `${new URL(API_URL).origin}/health`;
  } catch {
    return '/health';
  }
})();

export const TONES = [
  { value: '', label: 'None' },
  { value: 'professional', label: 'Professional' },
  { value: 'casual', label: 'Casual' },
  { value: 'friendly', label: 'Friendly' },
];

export const LENGTHS = [
  { value: '', label: 'Default' },
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'detailed', label: 'Detailed' },
];

export const INTENTS = [
  { value: 'accept', label: 'Accept' },
  { value: 'decline', label: 'Decline politely' },
  { value: 'more_info', label: 'Ask for more info' },
  { value: 'follow_up', label: 'Follow up' },
];

export const LANGUAGES = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'mr', label: 'Marathi' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'ar', label: 'Arabic' },
  { value: 'ja', label: 'Japanese' },
  { value: 'zh', label: 'Chinese' },
];

export const REFINE_ACTIONS = [
  { value: 'shorten', label: 'Shorten' },
  { value: 'lengthen', label: 'Lengthen' },
  { value: 'more_formal', label: 'More formal' },
  { value: 'more_casual', label: 'More casual' },
  { value: 'fix_grammar', label: 'Fix grammar' },
  { value: 'custom', label: 'Custom' },
];

export const SAMPLE_EMAIL =
  'Hi team,\n\nCan we move Thursday\'s Q3 roadmap sync to 3:00 PM? Also please send over any updated timeline notes before the call so we can finalize the milestones.\n\nThanks,\nJordan';

export function formatErrorWithRef(message, requestId) {
  if (!requestId) return message;
  return `${message} (ref: ${String(requestId).slice(0, 8)})`;
}
