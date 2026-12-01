import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadPendingSyncKeys,
  mergeCollectionById,
  savePendingSyncKeys,
} from '../syncMerge';
import { clearErrorLogs, getErrorLogs, recordAppError } from '../errorLogger';
import { collectAllDocumentAlerts, ensureAmbulanceDocuments } from '../expiryAlerts';
import { INITIAL_AMBULANCES } from '../../initialData';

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

describe('syncMerge', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage =
      createMemoryStorage();
  });

  it('uses remote items when there are no pending local changes', () => {
    const local = [{ id: '1', name: 'A' }, { id: '2', name: 'B' }];
    const remote = [{ id: '1', name: 'A-remote' }];
    expect(mergeCollectionById(local, remote, false)).toEqual(remote);
  });

  it('merges local pending changes with new remote items by id', () => {
    const local = [
      { id: '1', name: 'LocalEdit' },
      { id: '3', name: 'LocalNew' },
    ];
    const remote = [
      { id: '1', name: 'OldRemote' },
      { id: '2', name: 'RemoteNew' },
    ];
    const merged = mergeCollectionById(local, remote, true);
    expect(merged).toEqual([
      { id: '1', name: 'LocalEdit' },
      { id: '2', name: 'RemoteNew' },
      { id: '3', name: 'LocalNew' },
    ]);
  });

  it('persists and clears pending sync keys', () => {
    expect(loadPendingSyncKeys()).toEqual([]);
    savePendingSyncKeys(['ambulances', 'workOrders', 'ambulances']);
    expect(loadPendingSyncKeys()).toEqual(['ambulances', 'workOrders']);
    savePendingSyncKeys([]);
    expect(loadPendingSyncKeys()).toEqual([]);
  });
});

describe('errorLogger', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage =
      createMemoryStorage();
  });

  it('records and clears application errors', () => {
    clearErrorLogs();
    recordAppError('TestSource', new Error('Fallo de red'));
    const logs = getErrorLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0].source).toBe('TestSource');
    expect(logs[0].message).toBe('Fallo de red');
    clearErrorLogs();
    expect(getErrorLogs()).toHaveLength(0);
  });
});

describe('expiryAlerts fleet integration', () => {
  it('ensures 4 standard documents and detects expired dates', () => {
    const base = {
      ...INITIAL_AMBULANCES[0],
      itvExpiry: '2020-01-01',
      documents: undefined,
    };
    const docs = ensureAmbulanceDocuments(base);
    expect(docs).toHaveLength(4);
    const alerts = collectAllDocumentAlerts([{ ...base, documents: docs }], '2026-12-01');
    expect(alerts.some((a) => a.document.type === 'ITV' && a.level === 'expired')).toBe(true);
  });
});
