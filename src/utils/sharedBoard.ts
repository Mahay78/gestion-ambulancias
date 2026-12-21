import {
  Ambulance,
  FleetChecklist,
  PreventiveSchedule,
  SharedBoardCategory,
  SharedBoardNotice,
  SparePart,
  WorkOrder,
} from '../types';
import { getLocalDateString } from './dateUtils';
import { collectAllDocumentAlerts } from './expiryAlerts';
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
  return stampEntityUpdate(
    {
      id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: params.text.trim(),
      category: params.category,
      urgent: Boolean(params.urgent),
      pinned: Boolean(params.pinned),
      ambulanceId: params.ambulanceId?.trim() || undefined,
      photoUrl: params.photoUrl || undefined,
      createdBy: params.createdBy,
      createdAt: nowIso,
      done: false,
    },
    nowIso
  );
};

export const toggleSharedBoardNoticeDone = (
  notice: SharedBoardNotice,
  done: boolean,
  actorLabel: string,
  resolutionNote?: string,
  nowIso = new Date().toISOString()
): SharedBoardNotice => {
  if (done) {
    return stampEntityUpdate(
      {
        ...notice,
        done: true,
        doneBy: actorLabel,
        doneAt: nowIso,
        resolutionNote: resolutionNote?.trim() || notice.resolutionNote,
      },
      nowIso
    );
  }
  return stampEntityUpdate(
    {
      ...notice,
      done: false,
      doneBy: undefined,
      doneAt: undefined,
      resolutionNote: undefined,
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

export interface AutoSharedBoardItem {
  id: string;
  text: string;
  detail: string;
  category: SharedBoardCategory;
  urgent: boolean;
  sourceLabel:
    | 'Almacén'
    | 'Dotación'
    | 'Parte / Avería'
    | 'Documentación'
    | 'Preventivo'
    | 'Orden Taller';
  ambulanceId?: string;
  targetTab: 'parts' | 'pizarra' | 'fleet' | 'preventive' | 'workorders';
  onboardPartId?: string;
  checklistId?: string;
  checklistItemId?: string;
  workOrderId?: string;
}

/**
 * Recopila automáticamente en tiempo real todo lo que falta o requiere atención
 * en la flota para mostrarlo en el Tablón Común sin duplicar registros en Firestore.
 * Cuando se repone o cierra el origen, desaparece solo del tablón.
 */
export const collectAutoSharedBoardItems = (params: {
  ambulances: Ambulance[];
  spareParts: SparePart[];
  checklists: FleetChecklist[];
  workOrders: WorkOrder[];
  preventiveSchedules: PreventiveSchedule[];
  today?: string;
}): AutoSharedBoardItem[] => {
  const {
    ambulances,
    spareParts,
    checklists,
    workOrders,
    preventiveSchedules,
  } = params;
  const today = params.today || getLocalDateString();
  const ambById = new Map(ambulances.map((a) => [a.id, a]));
  const items: AutoSharedBoardItem[] = [];

  // 1. Repuestos agotados o bajo mínimos en Almacén
  for (const part of spareParts) {
    if (part.stockQuantity <= part.minStockAlert) {
      const isOut = part.stockQuantity <= 0;
      items.push({
        id: `auto-part-${part.id}`,
        text: isOut
          ? `AGOTADO en almacén: ${part.name}`
          : `Stock bajo en almacén: ${part.name}`,
        detail: `Quedan ${part.stockQuantity} ud(s). (mínimo ${part.minStockAlert})${
          part.warehouseLocation ? ` · Ubicación: ${part.warehouseLocation}` : ''
        }`,
        category: 'Falta material / Compra',
        urgent: isOut,
        sourceLabel: 'Almacén',
        targetTab: 'parts',
      });
    }
  }

  // 2. Dotación faltante a bordo de ambulancias
  const onboardMissingKeys = new Set<string>();
  for (const amb of ambulances) {
    for (const op of amb.onboardParts || []) {
      if (op.currentQty < op.requiredQty || op.status === 'Falta') {
        onboardMissingKeys.add(`${amb.id}:${op.partId}`);
        items.push({
          id: `auto-onboard-${amb.id}-${op.partId}`,
          text: `Falta dotación en ${amb.code}: ${op.partName}`,
          detail: `A bordo: ${op.currentQty} / Requeridas: ${op.requiredQty}`,
          category: 'Falta material / Compra',
          urgent: op.currentQty <= 0,
          sourceLabel: 'Dotación',
          ambulanceId: amb.id,
          onboardPartId: op.partId,
          targetTab: 'pizarra',
        });
      }
    }
  }

  // 3. Partes / Averías pendientes de asignar taller (cada avería independiente)
  for (const chk of checklists) {
    if (chk.workshopStatus !== 'Pendiente de Asignar Taller') continue;
    const amb = ambById.get(chk.ambulanceId);
    const ambLabel = amb ? amb.code : 'Unidad';
    const isDotacion =
      chk.generalObservations.includes('[DOTACIÓN UNIDAD') ||
      (chk.missingParts && chk.missingParts.length > 0);
    const sentSet = new Set(chk.sentItemIds || []);
    const faultItems = chk.items.filter(
      (i) =>
        (i.status === 'Avería' || i.status === 'Observación') &&
        !sentSet.has(i.id)
    );

    if (faultItems.length > 0) {
      for (const fi of faultItems) {
        items.push({
          id: `auto-chk-${chk.id}-${fi.id}`,
          text: `${ambLabel} · ${fi.status}: ${fi.label}`,
          detail: `${fi.comment ? `${fi.comment} · ` : ''}Parte del ${chk.date} por ${chk.inspectorName}`,
          category: isDotacion ? 'Falta material / Compra' : 'Aviso Flota',
          urgent:
            fi.status === 'Avería' &&
            chk.overallUrgency === 'Inmovilización Inmediata',
          sourceLabel: 'Parte / Avería',
          ambulanceId: chk.ambulanceId,
          checklistId: chk.id,
          checklistItemId: fi.id,
          targetTab: 'pizarra',
        });
      }
    } else if (sentSet.size === 0) {
      items.push({
        id: `auto-chk-${chk.id}`,
        text: `${ambLabel} · ${
          chk.generalObservations || 'Incidencia pendiente'
        }`,
        detail: `Parte del ${chk.date} por ${chk.inspectorName} · Urgencia: ${chk.overallUrgency}`,
        category: isDotacion ? 'Falta material / Compra' : 'Aviso Flota',
        urgent: chk.overallUrgency === 'Inmovilización Inmediata',
        sourceLabel: 'Parte / Avería',
        ambulanceId: chk.ambulanceId,
        checklistId: chk.id,
        targetTab: 'pizarra',
      });
    }
  }

  // 4. Órdenes de taller abiertas
  for (const wo of workOrders) {
    if (wo.status === 'Cerrada' || wo.deletedAt) continue;
    const amb = ambById.get(wo.ambulanceId);
    const ambLabel = amb ? amb.code : 'Unidad';
    const slaOverdue = Boolean(
      wo.estimatedExitDate && wo.estimatedExitDate < today
    );
    items.push({
      id: `auto-wo-${wo.id}`,
      text: `${wo.code} (${ambLabel}): ${wo.title}`,
      detail: `Estado: ${wo.status} · Prioridad: ${wo.priority}${
        slaOverdue ? ` · Retraso sobre fecha prevista (${wo.estimatedExitDate})` : ''
      }`,
      category: 'Taller / Gestión',
      urgent:
        slaOverdue ||
        wo.priority === 'Crítica (Urgente)' ||
        wo.priority === 'Alta',
      sourceLabel: 'Orden Taller',
      ambulanceId: wo.ambulanceId,
      workOrderId: wo.id,
      targetTab: 'workorders',
    });
  }

  // 5. Documentación vencida o próxima a vencer (<= 15 días)
  const docAlerts = collectAllDocumentAlerts(ambulances, today).filter(
    (a) => a.level === 'expired' || a.level === 'days7' || a.level === 'days15'
  );
  for (const alert of docAlerts) {
    items.push({
      id: `auto-doc-${alert.ambulanceId}-${alert.document.type}`,
      text: `${alert.ambulanceCode}: ${alert.document.type} (${
        alert.daysRemaining < 0
          ? `VENCIDA hace ${Math.abs(alert.daysRemaining)}d`
          : `vence en ${alert.daysRemaining}d`
      })`,
      detail: `Fecha límite: ${alert.document.expiryDate}`,
      category: 'Aviso Flota',
      urgent: alert.level === 'expired' || alert.level === 'days7',
      sourceLabel: 'Documentación',
      ambulanceId: alert.ambulanceId,
      targetTab: 'fleet',
    });
  }

  // 6. Mantenimientos preventivos vencidos o inminentes (<= 15d o <= 1500 km)
  for (const ps of preventiveSchedules) {
    const amb = ambById.get(ps.ambulanceId);
    if (!amb) continue;
    const remKm = ps.nextDueKm ? ps.nextDueKm - amb.mileage : null;
    const diffDays = ps.nextDueDate
      ? Math.ceil(
          (new Date(`${ps.nextDueDate}T00:00:00`).getTime() -
            new Date(`${today}T00:00:00`).getTime()) /
            (1000 * 3600 * 24)
        )
      : null;
    const isOverdue =
      (remKm !== null && remKm <= 0) || (diffDays !== null && diffDays < 0);
    const isSoon =
      (remKm !== null && remKm <= 1500) ||
      (diffDays !== null && diffDays <= 15);
    if (isOverdue || isSoon) {
      items.push({
        id: `auto-prev-${ps.id}`,
        text: `${amb.code}: ${ps.title} (${isOverdue ? 'VENCIDO' : 'PRÓXIMO'})`,
        detail: [
          remKm !== null ? `${remKm.toLocaleString()} km restantes` : '',
          ps.nextDueDate ? `Fecha: ${ps.nextDueDate}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        category: 'Taller / Gestión',
        urgent: isOverdue,
        sourceLabel: 'Preventivo',
        ambulanceId: amb.id,
        targetTab: 'preventive',
      });
    }
  }

  // Ordenar: urgentes primero, luego por categoría práctica (Falta material -> Flota -> Taller)
  const categoryRank: Record<SharedBoardCategory, number> = {
    'Falta material / Compra': 0,
    'Aviso Flota': 1,
    'Taller / Gestión': 2,
    General: 3,
  };

  return items.sort((a, b) => {
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    return categoryRank[a.category] - categoryRank[b.category];
  });
};
