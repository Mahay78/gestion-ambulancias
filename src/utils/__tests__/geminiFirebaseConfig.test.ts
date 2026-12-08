import { beforeEach, describe, expect, it } from 'vitest';
import { extractGeminiApiKeyFromDoc } from '../firebaseSync';
import {
  GEMINI_KEY_UPDATED_EVENT,
  getSavedGeminiFreeKey,
  saveGeminiFreeKey,
} from '../aiAssistant';

const createMemoryStorage = () => {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
};

describe('Firebase shared Gemini API key helpers', () => {
  beforeEach(() => {
    (
      globalThis as unknown as {
        localStorage: ReturnType<typeof createMemoryStorage>;
      }
    ).localStorage = createMemoryStorage();
  });

  it('extracts trimmed key from geminiApiKey, apiKey, or key fields', () => {
    expect(
      extractGeminiApiKeyFromDoc({ geminiApiKey: '  AIzaTestPrimary123  ' })
    ).toBe('AIzaTestPrimary123');
    expect(extractGeminiApiKeyFromDoc({ apiKey: 'AIzaFallback1' })).toBe(
      'AIzaFallback1'
    );
    expect(extractGeminiApiKeyFromDoc({ key: 'AIzaFallback2' })).toBe(
      'AIzaFallback2'
    );
    expect(extractGeminiApiKeyFromDoc({ geminiApiKey: '   ' })).toBe('');
    expect(extractGeminiApiKeyFromDoc(null)).toBe('');
    expect(extractGeminiApiKeyFromDoc(undefined)).toBe('');
  });

  it('saves and clears Gemini API key in localStorage and emits update event', () => {
    const received: string[] = [];
    const mockWindow = {
      dispatchEvent: (ev: Event) => {
        if (ev.type === GEMINI_KEY_UPDATED_EVENT) {
          const detail = (ev as CustomEvent<{ key: string }>).detail;
          received.push(detail.key);
        }
        return true;
      },
    };
    (globalThis as unknown as { window?: unknown }).window = mockWindow;

    saveGeminiFreeKey('  AIzaSharedKey999  ');
    expect(getSavedGeminiFreeKey()).toBe('AIzaSharedKey999');

    saveGeminiFreeKey('   ');
    expect(getSavedGeminiFreeKey()).toBe('');
    expect(received).toEqual(['AIzaSharedKey999', '']);
  });
});
