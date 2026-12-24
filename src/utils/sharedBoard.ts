import { Ambulance, SharedBoardCategory, SharedBoardNotice } from '../types';
import { filterActiveItems, stampEntityUpdate } from './syncMerge';

export const SHARED_BOARD_CATEGORIES: SharedBoardCategory[] = [
  'Falta material / Compra',
  'Aviso Flota',
  'Taller / Gestión',
  'General',
];

export const VEHICLE_MISSING_SUMMARY_PREFIX = '📋 Qué le falta a ';

export interface VehicleMissingSummaryItem {
  category:
    | 'Documento'
    | 'Preventivo'
    | 'Orden Taller'
    | 'Checklist / Parte'
    | 'Dotación'
    | 'Carrocería'
    | 'Neumáticos / Batería'
    | 'Nota Pizarra';
  urgency: 'critical' | 'warning' | 'info';
  title: string;
  detail?: string;
}

const SUMMARY_CATEGORY_ORDER: Record<VehicleMissingSummaryItem['category'], number> = {
  Dotación: 0,
  'Checklist / Parte': 1,
  'Neumáticos / Batería': 2,
  Documento: 3,
  Preventivo: 4,
  Carrocería: 5,
  'Nota Pizarra': 6,
  'Orden Taller': 7,
};

const formatSummaryBullet = (item: VehicleMissingSummaryItem): string => {
  const title = item.title.trim();
  if (item.category === 'Dotación' && item.detail) {
    const qtyMatch = item.detail.match(/A bordo:\s*(\d+)\s*\/\s*Requeridas:\s*(\d+)/i);
    if (qtyMatch) {
      return `• ${title} (${qtyMatch[1]}/${qtyMatch[2]})`;
    }
    const missingPart = item.detail.split('•')[0]?.trim();
    if (missingPart && /^faltan\b/i.test(missingPart)) {
      return `• ${title} (${missingPart})`;
    }
  }
  return `• ${title}`;
};

export const formatVehicleMissingSummaryText = (
  ambulance: Pick<Ambulance, 'code' | 'plate'>,
  items: VehicleMissingSummaryItem[]
): string => {
  const sorted = [...items].sort((a, b) => {
    const catDiff =
      (SUMMARY_CATEGORY_ORDER[a.category] ?? 99) -
      (SUMMARY_CATEGORY_ORDER[b.category] ?? 99);
    if (catDiff !== 0) return catDiff;
    const urgRank = { critical: 0, warning: 1, info: 2 };
    return urgRank[a.urgency] - urgRank[b.urgency];
  });
  const lines = sorted.map(formatSummaryBullet);
  return `${VEHICLE_MISSING_SUMMARY_PREFIX}${ambulance.code} (${ambulance.plate}):\n${lines.join('\n')}`;
};

export const findActiveVehicleSummaryNotice = (
  notices: SharedBoardNotice[],
  ambulanceId: string
): SharedBoardNotice | undefined =>
  filterActiveItems(notices).find(
    (n) =>
      !n.done &&
      n.ambulanceId === ambulanceId &&
      n.text.startsWith(VEHICLE_MISSING_SUMMARY_PREFIX)
  );

const resolveSummaryCategory = (
  items: VehicleMissingSummaryItem[]
): SharedBoardCategory => {
  if (items.some((i) => i.category === 'Dotación')) {
    return 'Falta material / Compra';
  }
  if (
    items.some(
      (i) =>
        i.category === 'Checklist / Parte' ||
        i.category === 'Preventivo' ||
        i.category === 'Neumáticos / Batería' ||
        i.category === 'Carrocería'
    )
  ) {
    return 'Taller / Gestión';
  }
  return 'Aviso Flota';
};

export const upsertVehicleMissingSummaryOnSharedBoard = (
  notices: SharedBoardNotice[],
  params: {
    ambulance: Pick<Ambulance, 'id' | 'code' | 'plate'>;
    items: VehicleMissingSummaryItem[];
    actorLabel: string;
    nowIso?: string;
  }
): {
  notices: SharedBoardNotice[];
  action: 'created' | 'updated' | 'resolved' | 'noop';
  noticeId?: string;
  itemCount: number;
} => {
  const nowIso = params.nowIso || new Date().toISOString();
  const existing = findActiveVehicleSummaryNotice(notices, params.ambulance.id);

  if (params.items.length === 0) {
    if (!existing) {
      return { notices, action: 'noop', itemCount: 0 };
    }
    const resolved = toggleSharedBoardNoticeDone(
      existing,
      true,
      params.actorLabel,
      'Unidad al día en Pizarra',
      nowIso
    );
    return {
      notices: notices.map((n) => (n.id === existing.id ? resolved : n)),
      action: 'resolved',
      noticeId: existing.id,
      itemCount: 0,
    };
  }

  const text = formatVehicleMissingSummaryText(params.ambulance, params.items);
  const category = resolveSummaryCategory(params.items);
  const urgent = params.items.some((i) => i.urgency === 'critical');

  if (existing) {
    const updated: SharedBoardNotice = stampEntityUpdate(
      {
        ...existing,
        text,
        category,
        urgent,
        done: false,
      },
      nowIso
    );
    return {
      notices: notices.map((n) => (n.id === existing.id ? updated : n)),
      action: 'updated',
      noticeId: existing.id,
      itemCount: params.items.length,
    };
  }

  const created = createSharedBoardNotice({
    text,
    category,
    urgent,
    ambulanceId: params.ambulance.id,
    createdBy: params.actorLabel,
    nowIso,
  });
  return {
    notices: [created, ...notices],
    action: 'created',
    noticeId: created.id,
    itemCount: params.items.length,
  };
};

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
