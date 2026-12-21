import { describe, expect, it } from 'vitest';
import {
  createSharedBoardNotice,
  partitionAndSortSharedBoard,
  softDeleteSharedBoardNotice,
  toggleSharedBoardNoticeDone,
  toggleSharedBoardNoticePin,
} from '../sharedBoard';
import { mergeCollectionBidirectionalWithStats } from '../syncMerge';
import { stripUndefinedDeep } from '../firebaseSync';

describe('sharedBoard notices (Tablón Común)', () => {
  it('orders pending notices with pinned first, then urgent, then newest, and hides soft-deleted items', () => {
    const normalOld = createSharedBoardNotice({
      text: 'Comprar cinta americana',
      category: 'Falta material / Compra',
      urgent: false,
      createdBy: 'Operador',
      nowIso: '2026-12-21T08:00:00.000Z',
    });
    const urgentItem = createSharedBoardNotice({
      text: 'Falta fusible 30A para AMB-04',
      category: 'Falta material / Compra',
      urgent: true,
      ambulanceId: 'amb-4',
      createdBy: 'Encargado (Fran)',
      nowIso: '2026-12-21T08:10:00.000Z',
    });
    const pinnedItem = createSharedBoardNotice({
      text: 'Taller DieselSur cierra a las 15:00 el viernes',
      category: 'Taller / Gestión',
      urgent: false,
      pinned: true,
      createdBy: 'Encargado (Tania)',
      nowIso: '2026-12-21T07:00:00.000Z',
    });
    const deletedItem = softDeleteSharedBoardNotice(
      createSharedBoardNotice({
        text: 'Nota borrada',
        category: 'General',
        urgent: true,
        createdBy: 'Operador',
        nowIso: '2026-12-21T09:00:00.000Z',
      }),
      '2026-12-21T09:05:00.000Z'
    );

    const { pending, resolved } = partitionAndSortSharedBoard([
      normalOld,
      urgentItem,
      pinnedItem,
      deletedItem,
    ]);

    expect(resolved).toHaveLength(0);
    expect(pending.map((n) => n.id)).toEqual([
      pinnedItem.id,
      urgentItem.id,
      normalOld.id,
    ]);
  });

  it('toggles done, reopens, pins, and preserves tombstones across bidirectional sync merges', () => {
    const n1 = createSharedBoardNotice({
      text: 'Faltan bombillas H7 en nave',
      category: 'Falta material / Compra',
      urgent: true,
      createdBy: 'Operador',
      nowIso: '2026-12-21T08:00:00.000Z',
    });

    const doneN1 = toggleSharedBoardNoticeDone(
      n1,
      true,
      'Encargado (Andrés)',
      'Compradas 10 uds.',
      '2026-12-21T09:00:00.000Z'
    );
    expect(doneN1.done).toBe(true);
    expect(doneN1.doneBy).toBe('Encargado (Andrés)');
    expect(doneN1.resolutionNote).toBe('Compradas 10 uds.');

    const pinned = toggleSharedBoardNoticePin(doneN1, '2026-12-21T09:05:00.000Z');
    expect(pinned.pinned).toBe(true);

    const reopened = toggleSharedBoardNoticeDone(
      pinned,
      false,
      'Encargado (Fran)',
      undefined,
      '2026-12-21T09:10:00.000Z'
    );
    expect(reopened.done).toBe(false);
    expect(reopened.doneBy).toBeUndefined();

    // Sync merge keeps newer remote deletion tombstone over older local version
    const deletedRemote = softDeleteSharedBoardNotice(
      reopened,
      '2026-12-21T09:20:00.000Z'
    );
    const mergeRes = mergeCollectionBidirectionalWithStats(
      [reopened],
      [deletedRemote]
    );
    const { pending } = partitionAndSortSharedBoard(mergeRes.merged);
    expect(pending).toHaveLength(0);
  });

  it('never produces undefined properties for Firestore setDoc and strips nested undefined values', () => {
    const created = createSharedBoardNotice({
      text: 'Faltan guantes talla L',
      category: 'Falta material / Compra',
      urgent: false,
      createdBy: 'Encargado (Fran)',
    });
    expect(Object.values(created).some((v) => v === undefined)).toBe(false);
    expect('ambulanceId' in created).toBe(false);
    expect('photoUrl' in created).toBe(false);

    const done = toggleSharedBoardNoticeDone(created, true, 'Operador');
    expect(Object.values(done).some((v) => v === undefined)).toBe(false);

    const reopened = toggleSharedBoardNoticeDone(done, false, 'Operador');
    expect(Object.values(reopened).some((v) => v === undefined)).toBe(false);
    expect('doneBy' in reopened).toBe(false);

    const cleaned = stripUndefinedDeep({
      items: [{ id: '1', nested: { a: 1, b: undefined }, arr: [1, undefined, 2] }],
      extra: undefined,
    });
    expect(cleaned).toEqual({
      items: [{ id: '1', nested: { a: 1 }, arr: [1, 2] }],
    });
  });
});
