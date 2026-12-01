import { STORAGE_KEY } from './storage';

const PENDING_SYNC_KEYS_KEY = `${STORAGE_KEY}_pending_sync_keys`;

export const loadPendingSyncKeys = (): string[] => {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_KEYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((k): k is string => typeof k === 'string')
      : [];
  } catch {
    return [];
  }
};

export const savePendingSyncKeys = (keys: Iterable<string>): void => {
  try {
    const arr = Array.from(new Set(keys));
    if (arr.length === 0) {
      localStorage.removeItem(PENDING_SYNC_KEYS_KEY);
    } else {
      localStorage.setItem(PENDING_SYNC_KEYS_KEY, JSON.stringify(arr));
    }
  } catch {
    // ignorar
  }
};

/**
 * Fusiona una colección remota con cambios locales pendientes por `id`,
 * evitando que dos dispositivos en paralelo se pisen registros nuevos.
 */
export const mergeCollectionById = <T extends { id: string }>(
  localItems: T[],
  remoteItems: T[],
  hasPendingLocalChanges: boolean
): T[] => {
  if (!hasPendingLocalChanges) {
    return remoteItems;
  }
  const merged = new Map<string, T>();
  for (const r of remoteItems) {
    if (r && r.id) merged.set(r.id, r);
  }
  for (const l of localItems) {
    if (l && l.id) merged.set(l.id, l);
  }
  return Array.from(merged.values());
};
