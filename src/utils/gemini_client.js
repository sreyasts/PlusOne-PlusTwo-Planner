/**
 * HSS Planner - Direct Google Gemini API Client & Web Launch Helper
 * Connects browser sessions directly to Google Gemini (gemini-2.5-flash)
 * using the student's own Google AI Studio API key stored locally.
 */

export const GEMINI_API_KEY_STORAGE_KEY = 'hss_gemini_api_key';
export const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash';
export const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
export const GEMINI_WEB_APP_URL = 'https://gemini.google.com/app';
export const GEMINI_AI_STUDIO_KEY_URL = 'https://aistudio.google.com/apikey';

export function getStoredGeminiApiKey() {
  try {
    if (typeof localStorage === 'undefined') return '';
    return String(localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(apiKey) {
  const cleaned = String(apiKey || '').trim();
  try {
    if (typeof localStorage !== 'undefined') {
      if (cleaned) {
        localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return cleaned;
}

export function clearGeminiApiKey() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasGeminiApiKey() {
  return getStoredGeminiApiKey().length > 10;
}

/**
 * Call Gemini REST API (generateContent) with multi-turn chat history.
 * @param {Object} params
 * @param {string} [params.apiKey]
 * @param {string} [params.model]
 * @param {string} [params.systemInstruction]
 * @param {Array<{role: 'user'|'model', text: string}>} params.messages
 * @param {typeof fetch} [params.fetchImpl]
 * @returns {Promise<{text: string, model: string}>}
 */
export async function callGeminiChat({
  apiKey,
  model = GEMINI_DEFAULT_MODEL,
  systemInstruction = '',
  messages = [],
  fetchImpl = typeof globalThis.fetch === 'function' ? globalThis.fetch : null,
} = {}) {
  const key = String(apiKey || getStoredGeminiApiKey() || '').trim();
  if (!key) {
    throw new Error('Missing Gemini API key. Paste your Google AI Studio API key to connect.');
  }
  if (!fetchImpl) {
    throw new Error('Fetch API is not available in this environment.');
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('At least one message is required for Gemini chat.');
  }

  const contents = messages.map(msg => ({
    role: msg.role === 'model' ? 'model' : 'user',
    parts: [{ text: String(msg.text || '') }],
  }));

  const payload = {
    contents,
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 2048,
    },
  };

  if (systemInstruction && String(systemInstruction).trim().length > 0) {
    payload.systemInstruction = {
      parts: [{ text: String(systemInstruction).trim() }],
    };
  }

  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let errDetail = '';
    try {
      const errJson = await response.json();
      errDetail = errJson?.error?.message || '';
    } catch {
      // Ignore parse failure
    }
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(errDetail || 'Invalid or unauthorized Gemini API key. Check your key in Google AI Studio.');
    }
    if (response.status === 429) {
      throw new Error(errDetail || 'Gemini API rate limit reached. Wait a moment and try again.');
    }
    throw new Error(errDetail || `Gemini API error (HTTP ${response.status}).`);
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map(part => part?.text || '').join('').trim()
    : '';

  if (!text) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  return { text, model };
}
