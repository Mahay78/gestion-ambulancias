import { STORAGE_KEY } from './storage';

const PENDING_SYNC_KEYS_KEY = `${STORAGE_KEY}_pending_sync_keys`;

export interface SyncableRecord {
  id: string;
  updatedAt?: string;
  deletedAt?: string;
}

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

export const stampEntityUpdate = <T extends SyncableRecord>(
  item: T,
  iso = new Date().toISOString()
): T & { updatedAt: string } => ({
  ...item,
  updatedAt: iso,
});

const getEffectiveTimestamp = (item: SyncableRecord): number => {
  const candidates = [item.updatedAt, item.deletedAt].filter(
    (v): v is string => typeof v === 'string' && v.length > 0
  );
  let maxMs = 0;
  for (const iso of candidates) {
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs;
};

/**
 * Elimina registros marcados con `deletedAt` (tombstones) para mostrarlos en UI.
 */
export const filterActiveItems = <T extends SyncableRecord>(items: T[]): T[] =>
  items.filter((item) => !item.deletedAt);

/**
 * Compacta tombstones más antiguos que `maxAgeDays` para evitar crecimiento indefinido.
 */
export const compactTombstones = <T extends SyncableRecord>(
  items: T[],
  maxAgeDays = 30,
  nowMs = Date.now()
): T[] => {
  const cutoffMs = nowMs - maxAgeDays * 24 * 60 * 60 * 1000;
  return items.filter((item) => {
    if (!item.deletedAt) return true;
    const delMs = Date.parse(item.deletedAt);
    if (Number.isNaN(delMs)) return false;
    return delMs >= cutoffMs;
  });
};

/**
 * Marca un registro como eliminado con tombstone (`deletedAt` + `updatedAt`)
 * para que el borrado se sincronice entre dispositivos sin resucitar en fusiones,
 * y compacta tombstones antiguos (> 30 días).
 */
export const softDeleteById = <T extends SyncableRecord>(
  items: T[],
  id: string,
  nowIso = new Date().toISOString(),
  maxAgeDays = 30
): T[] =>
  compactTombstones(
    items.map((item) =>
      item.id === id ? { ...item, deletedAt: nowIso, updatedAt: nowIso } : item
    ),
    maxAgeDays,
    Date.parse(nowIso) || Date.now()
  );

/**
 * Marca múltiples registros como eliminados con tombstone (`deletedAt` + `updatedAt`).
 */
export const softDeleteWhere = <T extends SyncableRecord>(
  items: T[],
  predicate: (item: T) => boolean,
  nowIso = new Date().toISOString(),
  maxAgeDays = 30
): T[] =>
  compactTombstones(
    items.map((item) =>
      predicate(item) ? { ...item, deletedAt: nowIso, updatedAt: nowIso } : item
    ),
    maxAgeDays,
    Date.parse(nowIso) || Date.now()
  );

/**
 * Fusiona una colección remota con cambios locales pendientes por `id`.
 * - Si no hay cambios locales pendientes, adopta la colección remota.
 * - Si hay cambios locales pendientes, aplica Last-Write-Wins por `updatedAt`/`deletedAt`
 *   (y en empate o sin marcas temporales, prioriza el cambio local pendiente).
 */
export const mergeCollectionById = <T extends SyncableRecord>(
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
    if (!l || !l.id) continue;
    const existingRemote = merged.get(l.id);
    if (!existingRemote) {
      merged.set(l.id, l);
      continue;
    }

    const remoteTs = getEffectiveTimestamp(existingRemote);
    const localTs = getEffectiveTimestamp(l);

    if (remoteTs > localTs && remoteTs > 0) {
      merged.set(l.id, existingRemote);
    } else {
      merged.set(l.id, l);
    }
  }

  return Array.from(merged.values());
};

export interface BidirectionalMergeResult<T extends SyncableRecord> {
  merged: T[];
  localOnlyAdded: number;
  remoteOnlyAdded: number;
  localWins: number;
  remoteWins: number;
}

/**
 * Fusión bidireccional sin pérdida entre una colección local y una remota:
 * - Conserva TODOS los registros que solo existen en local y TODOS los que solo existen en la nube.
 * - Si un registro existe en ambos lados, aplica Last-Write-Wins por `updatedAt`/`deletedAt`
 *   (los registros remotos con timestamp vencen a copias locales antiguas sin timestamp).
 */
export const mergeCollectionBidirectionalWithStats = <T extends SyncableRecord>(
  localItems: T[],
  remoteItems: T[]
): BidirectionalMergeResult<T> => {
  const merged = new Map<string, T>();
  const remoteIds = new Set<string>();
  const localIds = new Set<string>();

  for (const r of remoteItems) {
    if (r && r.id) {
      merged.set(r.id, r);
      remoteIds.add(r.id);
    }
  }

  let localOnlyAdded = 0;
  let localWins = 0;
  let remoteWins = 0;

  for (const l of localItems) {
    if (!l || !l.id) continue;
    localIds.add(l.id);
    const existingRemote = merged.get(l.id);
    if (!existingRemote) {
      merged.set(l.id, l);
      localOnlyAdded += 1;
      continue;
    }

    const remoteTs = getEffectiveTimestamp(existingRemote);
    const localTs = getEffectiveTimestamp(l);

    if (remoteTs > localTs && remoteTs > 0) {
      merged.set(l.id, existingRemote);
      remoteWins += 1;
    } else if (localTs > remoteTs) {
      merged.set(l.id, l);
      localWins += 1;
    } else {
      // Mismo timestamp (o ambos sin marca temporal): priorizar estado local para no perder ediciones sin sellar
      merged.set(l.id, l);
    }
  }

  let remoteOnlyAdded = 0;
  for (const id of remoteIds) {
    if (!localIds.has(id)) {
      remoteOnlyAdded += 1;
    }
  }

  return {
    merged: Array.from(merged.values()),
    localOnlyAdded,
    remoteOnlyAdded,
    localWins,
    remoteWins,
  };
};
