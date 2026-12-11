import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_MANAGER_PROFILES,
  OWNER_MANAGER_ID,
  formatActorLabel,
  identifyManagerByPin,
  normalizeManagerProfiles,
  setManagerProfilePin,
} from '../managerProfiles';
import { updateManagerPin } from '../security';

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

describe('multi-manager personal PIN profiles', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage =
      createMemoryStorage();
  });

  it('seeds Fran (owner), Andrés, Tania, and Marie and protects owner status on normalize', () => {
    const names = DEFAULT_MANAGER_PROFILES.map((m) => m.name);
    expect(names).toEqual(['Fran', 'Andrés', 'Tania', 'Marie']);

    const fran = DEFAULT_MANAGER_PROFILES.find((m) => m.id === OWNER_MANAGER_ID);
    expect(fran?.isOwner).toBe(true);
    expect(fran?.active).toBe(true);

    const normalized = normalizeManagerProfiles([
      { id: OWNER_MANAGER_ID, name: 'Fran', isOwner: false, active: false },
      { id: 'mgr-tania', name: 'Tania', active: true },
    ]);
    expect(normalized[0].isOwner).toBe(true);
    expect(normalized[0].active).toBe(true);
  });

  it('assigns unique 4-6 digit PBKDF2 PINs, auto-identifies each manager, and blocks duplicates', async () => {
    let profiles = DEFAULT_MANAGER_PROFILES.map((m) => ({ ...m }));

    const r1 = await setManagerProfilePin(profiles, 'mgr-fran', '918273');
    expect(r1.ok).toBe(true);
    profiles = r1.profiles;

    const r2 = await setManagerProfilePin(profiles, 'mgr-andres', '4821');
    expect(r2.ok).toBe(true);
    profiles = r2.profiles;

    const r3 = await setManagerProfilePin(profiles, 'mgr-tania', '73915');
    expect(r3.ok).toBe(true);
    profiles = r3.profiles;

    const r4 = await setManagerProfilePin(profiles, 'mgr-marie', '6042');
    expect(r4.ok).toBe(true);
    profiles = r4.profiles;

    // Bloquear PIN duplicado con otro encargado
    const dup = await setManagerProfilePin(profiles, 'mgr-marie', '4821');
    expect(dup.ok).toBe(false);
    expect(dup.error).toContain('ya está en uso');

    // Autoidentificación directa solo con el PIN
    expect((await identifyManagerByPin('918273', profiles))?.name).toBe('Fran');
    expect((await identifyManagerByPin('4821', profiles))?.name).toBe('Andrés');
    expect((await identifyManagerByPin('73915', profiles))?.name).toBe('Tania');
    expect((await identifyManagerByPin('6042', profiles))?.name).toBe('Marie');
    expect(await identifyManagerByPin('0000', profiles)).toBeNull();

    // Un encargado desactivado no puede desbloquear
    const withInactive = profiles.map((p) =>
      p.id === 'mgr-andres' ? { ...p, active: false } : p
    );
    expect(await identifyManagerByPin('4821', withInactive)).toBeNull();
  });

  it('allows Fran (owner) to unlock with legacy PIN before setting a personal PIN and formats actor labels', async () => {
    await updateManagerPin('5519');
    const profiles = DEFAULT_MANAGER_PROFILES.map((m) => ({ ...m }));

    const matched = await identifyManagerByPin('5519', profiles);
    expect(matched?.id).toBe(OWNER_MANAGER_ID);
    expect(matched?.name).toBe('Fran');

    expect(formatActorLabel('Encargado', matched)).toBe('Fran (Dueño)');
    expect(
      formatActorLabel('Encargado', profiles.find((p) => p.id === 'mgr-tania'))
    ).toBe('Tania (Encargado)');
    expect(formatActorLabel('Operador', null)).toBe('Operador de Flota');
  });
});
