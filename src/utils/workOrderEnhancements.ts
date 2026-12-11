import {
  Ambulance,
  ExternalWorkshop,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkOrderTimelineEvent,
} from '../types';
import { getLocalDateString } from './dateUtils';
import { stampEntityUpdate } from './syncMerge';

export type WorkOrderStatusFilter = 'Todas' | WorkOrderStatus | 'Con retraso (SLA)';

export interface WorkOrderFilterState {
  status: WorkOrderStatusFilter;
  workshopId: string; // 'Todos' o id de taller
  ambulanceId: string; // 'Todas' o id de ambulancia
  priority: 'Todas' | WorkOrderPriority;
  dateFrom: string; // YYYY-MM-DD o ''
  dateTo: string; // YYYY-MM-DD o ''
  query: string;
}

export const DEFAULT_WORK_ORDER_FILTERS: WorkOrderFilterState = {
  status: 'Todas',
  workshopId: 'Todos',
  ambulanceId: 'Todas',
  priority: 'Todas',
  dateFrom: '',
  dateTo: '',
  query: '',
};

export interface WorkOrderSlaStatus {
  state: 'none' | 'on_track' | 'due_today' | 'overdue' | 'completed_on_time' | 'completed_late';
  daysDiff: number;
  label: string;
}

const parseIsoDayMs = (dateStr?: string): number | null => {
  if (!dateStr) return null;
  const clean = dateStr.slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  return isNaN(d.getTime()) ? null : d.getTime();
};

export function getWorkOrderSlaStatus(
  wo: Pick<WorkOrder, 'status' | 'estimatedExitDate' | 'exitDate' | 'completedAt'>,
  todayStr: string = getLocalDateString()
): WorkOrderSlaStatus {
  const estMs = parseIsoDayMs(wo.estimatedExitDate);
  if (estMs === null) {
    return { state: 'none', daysDiff: 0, label: '' };
  }

  if (wo.status === 'Cerrada' || wo.status === 'Reparada') {
    const doneMs = parseIsoDayMs(wo.exitDate || wo.completedAt || todayStr);
    if (doneMs === null) {
      return { state: 'none', daysDiff: 0, label: '' };
    }
    const diffDays = Math.round((doneMs - estMs) / (1000 * 3600 * 24));
    if (diffDays > 0) {
      return {
        state: 'completed_late',
        daysDiff: diffDays,
        label: `Entregada con +${diffDays}d de retraso`,
      };
    }
    return {
      state: 'completed_on_time',
      daysDiff: Math.abs(diffDays),
      label: 'Entregada en plazo',
    };
  }

  const todayMs = parseIsoDayMs(todayStr);
  if (todayMs === null) {
    return { state: 'none', daysDiff: 0, label: '' };
  }
  const diffDays = Math.round((todayMs - estMs) / (1000 * 3600 * 24));
  if (diffDays > 0) {
    return {
      state: 'overdue',
      daysDiff: diffDays,
      label: `Retraso +${diffDays} ${diffDays === 1 ? 'día' : 'días'}`,
    };
  }
  if (diffDays === 0) {
    return {
      state: 'due_today',
      daysDiff: 0,
      label: 'Prevista hoy',
    };
  }
  const remaining = Math.abs(diffDays);
  return {
    state: 'on_track',
    daysDiff: remaining,
    label: `En plazo (${remaining}d)`,
  };
}

export function countActiveWorkOrderFilters(filters: WorkOrderFilterState): number {
  let count = 0;
  if (filters.status !== 'Todas') count += 1;
  if (filters.workshopId !== 'Todos') count += 1;
  if (filters.ambulanceId !== 'Todas') count += 1;
  if (filters.priority !== 'Todas') count += 1;
  if (filters.dateFrom) count += 1;
  if (filters.dateTo) count += 1;
  if (filters.query.trim()) count += 1;
  return count;
}

export function filterWorkOrders(
  workOrders: WorkOrder[],
  filters: WorkOrderFilterState,
  ambulances: Ambulance[],
  workshops: ExternalWorkshop[],
  todayStr: string = getLocalDateString()
): WorkOrder[] {
  const q = filters.query.trim().toLowerCase();
  const ambMap = new Map(ambulances.map((a) => [a.id, a]));
  const wsMap = new Map(workshops.map((w) => [w.id, w]));

  return workOrders.filter((wo) => {
    if (filters.status === 'Con retraso (SLA)') {
      const sla = getWorkOrderSlaStatus(wo, todayStr);
      if (sla.state !== 'overdue') return false;
    } else if (filters.status !== 'Todas' && wo.status !== filters.status) {
      return false;
    }

    if (filters.workshopId !== 'Todos' && wo.workshopId !== filters.workshopId) {
      return false;
    }

    if (filters.ambulanceId !== 'Todas' && wo.ambulanceId !== filters.ambulanceId) {
      return false;
    }

    if (filters.priority !== 'Todas' && wo.priority !== filters.priority) {
      return false;
    }

    const refDate = (wo.entryDate || wo.createdAt || '').slice(0, 10);
    if (filters.dateFrom && (!refDate || refDate < filters.dateFrom)) {
      return false;
    }
    if (filters.dateTo && (!refDate || refDate > filters.dateTo)) {
      return false;
    }

    if (q) {
      const amb = ambMap.get(wo.ambulanceId);
      const ws = wsMap.get(wo.workshopId);
      const haystack = [
        wo.code,
        wo.title,
        wo.description,
        wo.workshopReport,
        wo.reportedBy,
        wo.type,
        amb?.code,
        amb?.plate,
        amb?.brand,
        amb?.model,
        ws?.name,
        ...wo.partsUsed.flatMap((p) => [p.partName, p.sku]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

const STOPWORDS = new Set([
  'para',
  'como',
  'pero',
  'esta',
  'este',
  'esto',
  'unas',
  'unos',
  'todo',
  'toda',
  'fallo',
  'averia',
  'avería',
  'revision',
  'revisión',
  'taller',
  'unidad',
  'ambulancia',
  'cambio',
  'parte',
  'orden',
]);

const extractKeywords = (text: string): Set<string> => {
  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ');
  const tokens = normalized.split(/\s+/).filter((t) => t.length >= 4 && !STOPWORDS.has(t));
  return new Set(tokens);
};

export interface WorkOrderReincidenceMatch {
  previousWo: WorkOrder;
  workshopName: string;
  daysAgo: number;
  sameWorkshop: boolean;
  sharedKeywords: string[];
}

export function detectWorkOrderReincidence(
  wo: WorkOrder,
  allWorkOrders: WorkOrder[],
  workshops: ExternalWorkshop[],
  todayStr: string = getLocalDateString(),
  windowDays: number = 90
): WorkOrderReincidenceMatch[] {
  const currentRefMs = parseIsoDayMs(wo.entryDate || wo.createdAt || todayStr);
  if (currentRefMs === null) return [];
  const currentKeywords = extractKeywords(`${wo.title} ${wo.description}`);
  const wsMap = new Map(workshops.map((w) => [w.id, w.name]));

  const matches: WorkOrderReincidenceMatch[] = [];
  for (const prev of allWorkOrders) {
    if (prev.id === wo.id) continue;
    if (prev.deletedAt) continue;
    if (prev.ambulanceId !== wo.ambulanceId) continue;

    const prevRefMs = parseIsoDayMs(prev.exitDate || prev.completedAt || prev.entryDate || prev.createdAt);
    if (prevRefMs === null) continue;

    const daysDiff = Math.round((currentRefMs - prevRefMs) / (1000 * 3600 * 24));
    // Solo órdenes anteriores (o el mismo día) dentro de la ventana de 90 días
    if (daysDiff < 0 || daysDiff > windowDays) continue;

    const prevKeywords = extractKeywords(
      `${prev.title} ${prev.description} ${prev.workshopReport || ''}`
    );
    const sharedKeywords = Array.from(currentKeywords).filter((k) =>
      prevKeywords.has(k)
    );
    const sameWorkshop = Boolean(wo.workshopId && prev.workshopId === wo.workshopId);

    // Considerar reincidencia relevante si coincide taller o hay palabras clave comunes o fue en los últimos 30 días
    if (sharedKeywords.length > 0 || sameWorkshop || daysDiff <= 30) {
      matches.push({
        previousWo: prev,
        workshopName: wsMap.get(prev.workshopId) || 'Taller Externo',
        daysAgo: daysDiff,
        sameWorkshop,
        sharedKeywords,
      });
    }
  }

  return matches.sort((a, b) => {
    // Priorizar coincidencias con palabras clave compartidas, luego más recientes
    if (b.sharedKeywords.length !== a.sharedKeywords.length) {
      return b.sharedKeywords.length - a.sharedKeywords.length;
    }
    return a.daysAgo - b.daysAgo;
  });
}

export function appendWorkOrderTimelineEvent(
  existing: WorkOrderTimelineEvent[] | undefined,
  event: Omit<WorkOrderTimelineEvent, 'id' | 'at'> & { at?: string }
): WorkOrderTimelineEvent[] {
  const at = event.at || new Date().toISOString();
  const entry: WorkOrderTimelineEvent = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at,
    by: event.by,
    action: event.action,
    detail: event.detail,
  };
  return [...(existing || []), entry].slice(-50);
}

export function buildDisplayWorkOrderTimeline(
  wo: WorkOrder
): WorkOrderTimelineEvent[] {
  if (wo.timeline && wo.timeline.length > 0) {
    return wo.timeline;
  }

  // Fallback sintético para órdenes anteriores al registro de línea de tiempo
  const items: WorkOrderTimelineEvent[] = [
    {
      id: `syn-created-${wo.id}`,
      at: wo.entryDate || wo.createdAt,
      by: wo.reportedBy || 'Flota',
      action: 'Orden registrada',
      detail: `${wo.title} (${wo.priority})`,
    },
  ];
  if (wo.partsDeliveryDate && wo.partsUsed.length > 0) {
    items.push({
      id: `syn-parts-${wo.id}`,
      at: wo.partsDeliveryDate,
      by: wo.partsDeliveredBy || wo.reportedBy || 'Flota',
      action: 'Repuestos entregados al taller',
      detail: `${wo.partsUsed.reduce((a, b) => a + b.quantity, 0)} uds. entregadas${
        wo.partsReceivedBy ? ` (recibe: ${wo.partsReceivedBy})` : ''
      }`,
    });
  }
  if (wo.reopenedAt) {
    items.push({
      id: `syn-reopen-${wo.id}`,
      at: wo.reopenedAt,
      by: 'Encargado de Flota',
      action: 'Orden reabierta',
      detail: wo.reopenReason || 'Reapertura registrada',
    });
  }
  if (wo.status === 'Cerrada' && (wo.completedAt || wo.exitDate)) {
    items.push({
      id: `syn-closed-${wo.id}`,
      at: wo.completedAt || wo.exitDate || wo.createdAt,
      by: 'Encargado de Flota',
      action: 'Orden cerrada',
      detail: wo.workshopReport || 'Cierre de orden de taller',
    });
  }
  return items;
}

export function formatTimelineTimestamp(at: string): string {
  if (!at) return '';
  if (at.length <= 10) return at;
  const d = new Date(at);
  if (isNaN(d.getTime())) return at;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function buildReopenedWorkOrder(
  wo: WorkOrder,
  targetStatus: 'En taller' | 'Asignada',
  reason: string,
  actor: string,
  nowIso: string = new Date().toISOString()
): WorkOrder {
  const cleanReason = reason.trim() || 'Reapertura solicitada por Encargado';
  const todayStr = nowIso.slice(0, 10);
  const nextTimeline = appendWorkOrderTimelineEvent(wo.timeline, {
    at: nowIso,
    by: actor,
    action: 'Orden reabierta',
    detail: `Cerrada → ${targetStatus} • Motivo: ${cleanReason}`,
  });

  return stampEntityUpdate(
    {
      ...wo,
      status: targetStatus,
      completedAt: undefined,
      exitDate: undefined,
      reopenedAt: todayStr,
      reopenReason: cleanReason,
      timeline: nextTimeline,
    },
    nowIso
  );
}
