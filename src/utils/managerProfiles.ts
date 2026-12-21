import { ManagerProfile, UserRole } from '../types';
import {
  hashPinPbkdf2,
  isValidPersonalPin,
  verifyManagerPin,
  verifyPinAgainstHash,
} from './security';
import { STORAGE_KEY } from './storage';

const MANAGER_PROFILES_KEY = `${STORAGE_KEY}_manager_profiles`;
const ACTIVE_MANAGER_ID_KEY = `${STORAGE_KEY}_active_manager_id`;

export const OWNER_MANAGER_ID = 'mgr-fran';

export const DEFAULT_MANAGER_PROFILES: ManagerProfile[] = [
  {
    id: OWNER_MANAGER_ID,
    name: 'Fran',
    isOwner: true,
    active: true,
  },
  {
    id: 'mgr-andres',
    name: 'Andrés',
    isOwner: false,
    active: true,
  },
  {
    id: 'mgr-tania',
    name: 'Tania',
    isOwner: false,
    active: true,
  },
  {
    id: 'mgr-marie',
    name: 'Marie',
    isOwner: false,
    active: true,
  },
];

export function normalizeManagerProfiles(raw: unknown): ManagerProfile[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_MANAGER_PROFILES.map((p) => ({ ...p }));
  }

  const seen = new Set<string>();
  const cleaned: ManagerProfile[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);

    const isOwner = id === OWNER_MANAGER_ID || obj.isOwner === true;
    const pinHash =
      typeof obj.pinHash === 'string' && obj.pinHash.trim().length > 0
        ? obj.pinHash.trim()
        : undefined;

    cleaned.push({
      id,
      name,
      isOwner,
      // El dueño principal siempre permanece activo para evitar bloqueos irreversibles
      active: isOwner ? true : obj.active !== false,
      pinHash,
      updatedAt:
        typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    });
  }

  // Garantizar que el dueño (Fran) siempre exista en el listado
  if (!cleaned.some((p) => p.isOwner)) {
    cleaned.unshift({ ...DEFAULT_MANAGER_PROFILES[0] });
  }

  return cleaned;
}

export function loadLocalManagerProfiles(): ManagerProfile[] {
  try {
    const raw = localStorage.getItem(MANAGER_PROFILES_KEY);
    if (!raw) return DEFAULT_MANAGER_PROFILES.map((p) => ({ ...p }));
    return normalizeManagerProfiles(JSON.parse(raw));
  } catch {
    return DEFAULT_MANAGER_PROFILES.map((p) => ({ ...p }));
  }
}

export function saveLocalManagerProfiles(profiles: ManagerProfile[]): void {
  try {
    localStorage.setItem(
      MANAGER_PROFILES_KEY,
      JSON.stringify(normalizeManagerProfiles(profiles))
    );
  } catch {
    // ignorar errores de cuota
  }
}

export function loadActiveManagerId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_MANAGER_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveManagerId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_MANAGER_ID_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_MANAGER_ID_KEY);
    }
  } catch {
    // ignorar
  }
}

export function getOwnerManager(
  profiles: ManagerProfile[]
): ManagerProfile {
  return (
    profiles.find((p) => p.isOwner) ||
    profiles[0] ||
    DEFAULT_MANAGER_PROFILES[0]
  );
}

/**
 * Identifica a qué encargado corresponde el PIN introducido.
 * - Si se selecciona un encargado concreto (`preferredManagerId`), valida contra él.
 * - Si no se selecciona ninguno, busca entre todos los encargados activos con PIN.
 * - Mientras el dueño (Fran) aún no tenga un PIN personal guardado, acepta el PIN
 *   clásico de Encargado (`verifyManagerPin`) para garantizar acceso sin bloqueos.
 */
export async function identifyManagerByPin(
  pin: string,
  profiles: ManagerProfile[],
  preferredManagerId?: string
): Promise<ManagerProfile | null> {
  const clean = pin.trim();
  if (!isValidPersonalPin(clean)) return null;

  const activeProfiles = profiles.filter((p) => p.active);

  if (preferredManagerId) {
    const target = activeProfiles.find((p) => p.id === preferredManagerId);
    if (!target) return null;
    if (target.pinHash) {
      const ok = await verifyPinAgainstHash(clean, target.pinHash);
      return ok ? target : null;
    }
    if (target.isOwner) {
      const legacyOk = await verifyManagerPin(clean);
      return legacyOk ? target : null;
    }
    return null;
  }

  for (const profile of activeProfiles) {
    if (!profile.pinHash) continue;
    const ok = await verifyPinAgainstHash(clean, profile.pinHash);
    if (ok) return profile;
  }

  const owner = activeProfiles.find((p) => p.isOwner);
  if (owner && !owner.pinHash) {
    const legacyOk = await verifyManagerPin(clean);
    if (legacyOk) return owner;
  }

  return null;
}

export async function isPinInUseByAnotherManager(
  pin: string,
  profiles: ManagerProfile[],
  excludeManagerId?: string
): Promise<boolean> {
  const clean = pin.trim();
  if (!isValidPersonalPin(clean)) return false;
  for (const profile of profiles) {
    if (!profile.active || profile.id === excludeManagerId || !profile.pinHash) {
      continue;
    }
    if (await verifyPinAgainstHash(clean, profile.pinHash)) {
      return true;
    }
  }
  return false;
}

export async function setManagerProfilePin(
  profiles: ManagerProfile[],
  targetId: string,
  newPin: string
): Promise<{ ok: boolean; profiles: ManagerProfile[]; error?: string }> {
  const clean = newPin.trim();
  if (!isValidPersonalPin(clean)) {
    return {
      ok: false,
      profiles,
      error: 'El PIN debe tener entre 4 y 6 dígitos numéricos.',
    };
  }

  const target = profiles.find((p) => p.id === targetId);
  if (!target) {
    return { ok: false, profiles, error: 'Encargado no encontrado.' };
  }

  if (await isPinInUseByAnotherManager(clean, profiles, targetId)) {
    return {
      ok: false,
      profiles,
      error: 'Ese PIN ya está en uso por otro encargado. Elige uno diferente.',
    };
  }

  const pinHash = await hashPinPbkdf2(clean);
  if (!pinHash) {
    return { ok: false, profiles, error: 'No se pudo cifrar el PIN.' };
  }

  const nowIso = new Date().toISOString();
  const next = profiles.map((p) =>
    p.id === targetId ? { ...p, pinHash, updatedAt: nowIso } : p
  );
  return { ok: true, profiles: next };
}

export function formatActorLabel(
  role: UserRole,
  activeManager?: ManagerProfile | null
): string {
  if (role === 'Encargado') {
    if (activeManager?.name) {
      return activeManager.isOwner
        ? `${activeManager.name} (Dueño)`
        : `${activeManager.name} (Encargado)`;
    }
    return 'Encargado de Flota';
  }
  return 'Operador de Flota';
}
