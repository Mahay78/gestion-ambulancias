import { beforeEach, describe, expect, it } from 'vitest';
import {
  hasCustomManagerPin,
  sha256Hex,
  updateManagerPin,
  verifyManagerPin,
} from '../security';
import { STORAGE_KEY } from '../storage';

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

describe('security PBKDF2 PIN management', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage =
      createMemoryStorage();
  });

  it('stores custom PIN with salted PBKDF2 and verifies correctly', async () => {
    expect(hasCustomManagerPin()).toBe(false);
    const saved = await updateManagerPin('4829');
    expect(saved).toBe(true);
    expect(hasCustomManagerPin()).toBe(true);

    const stored = localStorage.getItem(`${STORAGE_KEY}_manager_pin_hash`) || '';
    expect(stored.startsWith('pbkdf2$')).toBe(true);
    expect(stored).not.toContain('4829');

    expect(await verifyManagerPin('4829')).toBe(true);
    expect(await verifyManagerPin('0000')).toBe(false);
    expect(await verifyManagerPin('12')).toBe(false);
  });

  it('rejects non-4-digit PIN updates', async () => {
    expect(await updateManagerPin('123')).toBe(false);
    expect(await updateManagerPin('abcd')).toBe(false);
    expect(await updateManagerPin('12345')).toBe(false);
    expect(hasCustomManagerPin()).toBe(false);
  });

  it('maintains backwards compatibility with legacy SHA-256 stored PIN hashes', async () => {
    const legacyHash = await sha256Hex('7351');
    localStorage.setItem(`${STORAGE_KEY}_manager_pin_hash`, legacyHash);

    expect(await verifyManagerPin('7351')).toBe(true);
    expect(await verifyManagerPin('9999')).toBe(false);
  });
});
