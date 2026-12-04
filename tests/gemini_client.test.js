import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  GEMINI_API_KEY_STORAGE_KEY,
  GEMINI_DEFAULT_MODEL,
  getStoredGeminiApiKey,
  saveGeminiApiKey,
  clearGeminiApiKey,
  hasGeminiApiKey,
  callGeminiChat,
} from '../src/utils/gemini_client.js';

describe('Gemini API client', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    };
  });

  it('stores, reads, checks, and clears API keys safely', () => {
    expect(hasGeminiApiKey()).toBe(false);
    saveGeminiApiKey('  AIzaSyTestKey123456789  ');
    expect(getStoredGeminiApiKey()).toBe('AIzaSyTestKey123456789');
    expect(globalThis.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)).toBe('AIzaSyTestKey123456789');
    expect(hasGeminiApiKey()).toBe(true);
    clearGeminiApiKey();
    expect(hasGeminiApiKey()).toBe(false);
  });

  it('calls gemini-3.8-flash generateContent and falls back cleanly on 404/429', async () => {
    const seenUrls = [];
    const mockFetch = vi.fn(async (url, init) => {
      seenUrls.push(url);
      expect(init.method).toBe('POST');
      expect(init.headers['x-goog-api-key']).toBe('AIzaSyTestKey123456789');
      if (url.includes(GEMINI_DEFAULT_MODEL)) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ error: { message: 'Quota exceeded on primary' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Q1: What is the SI unit of electric charge?' }] } }],
        }),
      };
    });

    const result = await callGeminiChat({
      apiKey: 'AIzaSyTestKey123456789',
      messages: [{ role: 'user', text: 'Start 1-Hit Quiz' }],
      fetchImpl: mockFetch,
    });

    expect(GEMINI_DEFAULT_MODEL).toBe('gemini-3.8-flash');
    expect(seenUrls[0]).toContain('/models/gemini-3.8-flash:generateContent');
    expect(seenUrls[1]).toContain('/models/gemini-3.6-flash:generateContent');
    expect(result.text).toContain('SI unit of electric charge');
    expect(result.model).toBe('gemini-3.6-flash');
  });

  it('supports multimodal study source attachments and flags 429 rate-limit errors', async () => {
    const attachmentFetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      const parts = body.contents[0].parts;
      expect(parts).toHaveLength(3);
      expect(parts[0].inlineData).toEqual({ mimeType: 'image/png', data: 'AQID' });
      expect(parts[1].text).toContain('notes.py');
      expect(parts[2].text).toBe('Check my answer');
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Looks great!' }] } }] }),
      };
    });

    const okRes = await callGeminiChat({
      apiKey: 'AIzaSyTestKey123456789',
      messages: [{
        role: 'user',
        text: 'Check my answer',
        attachments: [
          { kind: 'inline', name: 'sheet.png', mimeType: 'image/png', base64: 'AQID' },
          { kind: 'text', name: 'notes.py', textContent: 'print("ok")' },
        ],
      }],
      fetchImpl: attachmentFetch,
    });
    expect(okRes.text).toBe('Looks great!');

    const rateFetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Quota exceeded' } }),
    }));
    await expect(callGeminiChat({
      apiKey: 'AIzaSyTestKey123456789',
      messages: [{ role: 'user', text: 'hi' }],
      fetchImpl: rateFetch,
    })).rejects.toMatchObject({ isRateLimit: true, status: 429 });
  });

  it('throws clear errors on missing key or HTTP failure', async () => {
    await expect(callGeminiChat({ apiKey: '', messages: [{ role: 'user', text: 'hi' }] }))
      .rejects.toThrow(/Missing Gemini API key/i);

    const failFetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'API key not valid' } }),
    }));
    await expect(callGeminiChat({
      apiKey: 'AIzaInvalidKey123456',
      messages: [{ role: 'user', text: 'hi' }],
      fetchImpl: failFetch,
    })).rejects.toThrow(/API key not valid/i);
  });
});
