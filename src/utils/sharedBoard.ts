import { SharedBoardCategory, SharedBoardNotice } from '../types';
import { filterActiveItems, stampEntityUpdate } from './syncMerge';

export const SHARED_BOARD_CATEGORIES: SharedBoardCategory[] = [
  'Falta material / Compra',
  'Aviso Flota',
  'Taller / Gestión',
  'General',
];

export const createSharedBoardNotice = (params: {
  text: string;
  category: SharedBoardCategory;
  urgent: boolean;
  pinned?: boolean;
  ambulanceId?: string;
  photoUrl?: string;
  createdBy: string;
  nowIso?: string;
}): SharedBoardNotice => {
  const nowIso = params.nowIso || new Date().toISOString();
  const notice: SharedBoardNotice = {
    id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: params.text.trim(),
    category: params.category,
    urgent: Boolean(params.urgent),
    pinned: Boolean(params.pinned),
    createdBy: params.createdBy,
    createdAt: nowIso,
    done: false,
  };
  const cleanAmbId = params.ambulanceId?.trim();
  if (cleanAmbId) notice.ambulanceId = cleanAmbId;
  if (params.photoUrl) notice.photoUrl = params.photoUrl;
  return stampEntityUpdate(notice, nowIso);
};

export const toggleSharedBoardNoticeDone = (
  notice: SharedBoardNotice,
  done: boolean,
  actorLabel: string,
  resolutionNote?: string,
  nowIso = new Date().toISOString()
): SharedBoardNotice => {
  if (done) {
    const next: SharedBoardNotice = {
      ...notice,
      done: true,
      doneBy: actorLabel,
      doneAt: nowIso,
    };
    const cleanNote = resolutionNote?.trim() || notice.resolutionNote?.trim();
    if (cleanNote) {
      next.resolutionNote = cleanNote;
    } else {
      delete next.resolutionNote;
    }
    return stampEntityUpdate(next, nowIso);
  }
  const { doneBy: _db, doneAt: _da, resolutionNote: _rn, ...rest } = notice;
  return stampEntityUpdate(
    {
      ...rest,
      done: false,
    },
    nowIso
  );
};

export const toggleSharedBoardNoticePin = (
  notice: SharedBoardNotice,
  nowIso = new Date().toISOString()
): SharedBoardNotice =>
  stampEntityUpdate(
    {
      ...notice,
      pinned: !notice.pinned,
    },
    nowIso
  );

export const softDeleteSharedBoardNotice = (
  notice: SharedBoardNotice,
  nowIso = new Date().toISOString()
): SharedBoardNotice =>
  stampEntityUpdate(
    {
      ...notice,
      deletedAt: nowIso,
    },
    nowIso
  );

/**
 * Filtra tombstones y ordena las notas del Tablón Común:
 * - Pendientes: fijadas primero, luego urgentes, luego más recientes.
 * - Resueltas: más recientemente cerradas primero.
 */
export const partitionAndSortSharedBoard = (
  notices: SharedBoardNotice[]
): { pending: SharedBoardNotice[]; resolved: SharedBoardNotice[] } => {
  const active = filterActiveItems(notices);
  const pending = active
    .filter((n) => !n.done)
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      if (Boolean(a.urgent) !== Boolean(b.urgent)) return a.urgent ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  const resolved = active
    .filter((n) => n.done)
    .sort((a, b) =>
      (b.doneAt || b.updatedAt || b.createdAt).localeCompare(
        a.doneAt || a.updatedAt || a.createdAt
      )
    );
  return { pending, resolved };
};
