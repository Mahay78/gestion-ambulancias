import { describe, expect, it } from 'vitest';
import {
  compactTombstones,
  filterActiveItems,
  mergeCollectionBidirectionalWithStats,
  mergeCollectionById,
  softDeleteById,
  softDeleteWhere,
  stampEntityUpdate,
} from '../syncMerge';

describe('syncMerge LWW and tombstones', () => {
  it('resolves conflicts by newer updatedAt timestamp when local changes are pending', () => {
    const local = [
      { id: '1', name: 'OlderLocal', updatedAt: '2026-12-01T10:00:00.000Z' },
      { id: '2', name: 'NewerLocal', updatedAt: '2026-12-01T12:00:00.000Z' },
      { id: '3', name: 'OnlyLocal', updatedAt: '2026-12-01T12:05:00.000Z' },
    ];
    const remote = [
      { id: '1', name: 'NewerRemote', updatedAt: '2026-12-01T11:00:00.000Z' },
      { id: '2', name: 'OlderRemote', updatedAt: '2026-12-01T09:00:00.000Z' },
      { id: '4', name: 'OnlyRemote', updatedAt: '2026-12-01T11:30:00.000Z' },
    ];

    const merged = mergeCollectionById(local, remote, true);
    const byId = new Map(merged.map((m) => [m.id, m.name]));

    expect(byId.get('1')).toBe('NewerRemote');
    expect(byId.get('2')).toBe('NewerLocal');
    expect(byId.get('3')).toBe('OnlyLocal');
    expect(byId.get('4')).toBe('OnlyRemote');
  });

  it('prevents resurrection when remote tombstone is newer than local edit', () => {
    const local: Array<{ id: string; name: string; updatedAt?: string; deletedAt?: string }> = [
      { id: '1', name: 'StaleEdit', updatedAt: '2026-12-01T08:00:00.000Z' },
    ];
    const remote: Array<{ id: string; name: string; updatedAt?: string; deletedAt?: string }> = [
      {
        id: '1',
        name: 'StaleEdit',
        updatedAt: '2026-12-01T08:00:00.000Z',
        deletedAt: '2026-12-01T09:30:00.000Z',
      },
    ];

    const merged = mergeCollectionById(local, remote, true);
    expect(merged[0].deletedAt).toBe('2026-12-01T09:30:00.000Z');
    expect(filterActiveItems(merged)).toHaveLength(0);
  });

  it('compacts tombstones older than maxAgeDays while keeping recent ones', () => {
    const nowMs = Date.parse('2026-12-08T12:00:00.000Z');
    const items = [
      { id: 'active', name: 'Active' },
      { id: 'recent-del', name: 'Recent', deletedAt: '2026-12-01T12:00:00.000Z' },
      { id: 'old-del', name: 'Old', deletedAt: '2026-10-01T12:00:00.000Z' },
    ];

    const compacted = compactTombstones(items, 30, nowMs);
    expect(compacted.map((i) => i.id)).toEqual(['active', 'recent-del']);
  });

  it('stamps entity updatedAt ISO timestamp', () => {
    const stamped = stampEntityUpdate({ id: 'x', label: 'test' }, '2026-12-08T10:00:00.000Z');
    expect(stamped.updatedAt).toBe('2026-12-08T10:00:00.000Z');
  });

  it('merges local and remote collections bidirectionally without losing records and reports accurate stats', () => {
    const local: Array<{ id: string; name: string; updatedAt?: string }> = [
      { id: 'seed-untouched', name: 'DefaultSeed' },
      { id: 'edited-local', name: 'LocalFresh', updatedAt: '2026-12-21T10:00:00.000Z' },
      { id: 'created-offline', name: 'OfflineWorkOrder', updatedAt: '2026-12-21T10:05:00.000Z' },
    ];
    const remote: Array<{ id: string; name: string; updatedAt?: string }> = [
      { id: 'seed-untouched', name: 'EditedInCloud', updatedAt: '2026-12-20T09:00:00.000Z' },
      { id: 'edited-local', name: 'CloudOlder', updatedAt: '2026-12-20T08:00:00.000Z' },
      { id: 'created-colleague', name: 'ColleagueChecklist', updatedAt: '2026-12-21T09:30:00.000Z' },
    ];

    const res = mergeCollectionBidirectionalWithStats(local, remote);
    const byId = new Map(res.merged.map((m) => [m.id, m.name]));

    expect(byId.get('seed-untouched')).toBe('EditedInCloud');
    expect(byId.get('edited-local')).toBe('LocalFresh');
    expect(byId.get('created-offline')).toBe('OfflineWorkOrder');
    expect(byId.get('created-colleague')).toBe('ColleagueChecklist');
    expect(res.localOnlyAdded).toBe(1);
    expect(res.remoteOnlyAdded).toBe(1);
    expect(res.localWins).toBe(1);
    expect(res.remoteWins).toBe(1);
  });

  it('softDeleteById and softDeleteWhere prevent deleted items from resurrecting during bidirectional merge', () => {
    const remote = [
      { id: 'p-1', ambId: 'a-1', name: 'Filtro', updatedAt: '2026-12-20T10:00:00.000Z' },
      { id: 'p-2', ambId: 'a-1', name: 'Bujía', updatedAt: '2026-12-20T10:00:00.000Z' },
      { id: 'p-3', ambId: 'a-2', name: 'Faro', updatedAt: '2026-12-20T10:00:00.000Z' },
    ];

    const deletedOne = softDeleteById(remote, 'p-1', '2026-12-21T10:00:00.000Z');
    const mergedOne = mergeCollectionBidirectionalWithStats(deletedOne, remote);
    expect(filterActiveItems(mergedOne.merged).map((x) => x.id)).toEqual(['p-2', 'p-3']);

    const deletedByAmb = softDeleteWhere(
      remote,
      (item) => item.ambId === 'a-1',
      '2026-12-21T11:00:00.000Z'
    );
    const mergedMany = mergeCollectionBidirectionalWithStats(deletedByAmb, remote);
    expect(filterActiveItems(mergedMany.merged).map((x) => x.id)).toEqual(['p-3']);
  });
});
