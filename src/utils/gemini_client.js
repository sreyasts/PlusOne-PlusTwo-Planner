/**
 * HSS Planner - Direct Google Gemini API Client & Web Launch Helper
 * Connects browser sessions directly to modern Google Gemini (Gemini 3.8 Flash primary,
 * with automatic fallback to Gemini 3.6 Flash / gemini-flash-latest)
 * using the student's own Google AI Studio API key stored locally.
 */

export const GEMINI_API_KEY_STORAGE_KEY = 'hss_gemini_api_key';
export const GEMINI_DEFAULT_MODEL = 'gemini-3.8-flash';
export const GEMINI_MODEL_CANDIDATES = Object.freeze([
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-flash-latest',
]);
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

  const contents = messages.map(msg => {
    const parts = [];
    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments) {
        if (att?.kind === 'inline' && att.base64 && att.mimeType) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64,
            },
          });
        } else if (att?.kind === 'text' && att.textContent) {
          parts.push({
            text: `[Attached Study Source: ${att.name || 'notes.txt'}]\n${att.textContent}`,
          });
        }
      }
    }
    if (msg.text && String(msg.text).trim().length > 0) {
      parts.push({ text: String(msg.text) });
    }
    if (parts.length === 0) {
      parts.push({ text: 'Please analyze the attached study material.' });
    }
    return {
      role: msg.role === 'model' ? 'model' : 'user',
      parts,
    };
  });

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

  const candidateModels = model && model !== GEMINI_DEFAULT_MODEL
    ? [model, ...GEMINI_MODEL_CANDIDATES.filter(m => m !== model)]
    : [...GEMINI_MODEL_CANDIDATES];

  let lastError = null;

  for (const activeModel of candidateModels) {
    const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(activeModel)}:generateContent`;
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      const text = Array.isArray(parts)
        ? parts.map(part => part?.text || '').join('').trim()
        : '';

      if (!text) {
        throw new Error('Gemini returned an empty response. Please try again.');
      }

      return { text, model: activeModel };
    }

    let errDetail = '';
    try {
      const errJson = await response.json();
      errDetail = errJson?.error?.message || '';
    } catch {
      // Ignore parse failure
    }

    if (response.status === 401 || response.status === 403 || (response.status === 400 && /api key/i.test(errDetail))) {
      throw new Error(errDetail || 'Invalid or unauthorized Gemini API key. Check your key in Google AI Studio.');
    }

    // Retry next candidate model if current model is unavailable (404) or rate-limited (429)
    if (response.status === 404 || response.status === 429) {
      const err = new Error(errDetail || `Gemini API ${response.status === 429 ? 'rate limit reached' : 'model unavailable'} (${activeModel}).`);
      err.status = response.status;
      err.isRateLimit = response.status === 429 || /quota|rate/i.test(errDetail);
      lastError = err;
      continue;
    }

    throw new Error(errDetail || `Gemini API error (HTTP ${response.status}).`);
  }

  throw lastError || new Error('Gemini API is currently unavailable. Please try again shortly.');
}
