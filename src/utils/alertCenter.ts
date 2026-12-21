import {
  Ambulance,
  DismissedAlertRecord,
  ExternalWorkshop,
  PreventiveSchedule,
  SparePart,
  TirePosition,
  WorkOrder,
} from '../types';
import { collectAllDocumentAlerts } from './expiryAlerts';
import { getLocalDateString } from './dateUtils';
import { detectActiveWarranties } from './warrantyDetector';

export type AlertCategory =
  | 'Documentación'
  | 'Preventivo'
  | 'Neumáticos'
  | 'Baterías'
  | 'Almacén'
  | 'Revisión Garantía';

export interface UnifiedAlert {
  id: string;
  fingerprint: string;
  severity: 'critical' | 'warning';
  category: AlertCategory;
  title: string;
  detail: string;
  targetTab: 'fleet' | 'preventive' | 'parts' | 'workorders';
  ambulanceId?: string;
  scheduleId?: string;
  tirePosition?: TirePosition;
  partId?: string;
  workOrderId?: string;
}

export const buildUnifiedAlerts = (params: {
  ambulances: Ambulance[];
  preventiveSchedules: PreventiveSchedule[];
  spareParts: SparePart[];
  workOrders: WorkOrder[];
  workshops: ExternalWorkshop[];
  today?: string;
}): UnifiedAlert[] => {
  const today = params.today || getLocalDateString();
  const alerts: UnifiedAlert[] = [];

  // 1. Documentos <= 30d / vencidos
  collectAllDocumentAlerts(params.ambulances, today).forEach((d) => {
    alerts.push({
      id: `doc-${d.ambulanceId}-${d.document.id}`,
      fingerprint: `doc:${d.document.expiryDate}`,
      severity:
        d.level === 'expired' || d.level === 'days7' ? 'critical' : 'warning',
      category: 'Documentación',
      title: `${d.ambulanceCode} (${d.ambulancePlate}) — ${d.document.type}`,
      detail:
        d.daysRemaining < 0
          ? `Vencido hace ${Math.abs(d.daysRemaining)} días (${d.document.expiryDate})`
          : `Vence en ${d.daysRemaining} días (${d.document.expiryDate})`,
      targetTab: 'fleet',
      ambulanceId: d.ambulanceId,
    });
  });

  // 2. Preventivos vencidos o próximos
  params.preventiveSchedules.forEach((ps) => {
    const amb = params.ambulances.find((a) => a.id === ps.ambulanceId);
    if (!amb) return;
    const remKm = ps.nextDueKm ? ps.nextDueKm - amb.mileage : null;
    const diffDays = ps.nextDueDate
      ? Math.ceil(
          (new Date(`${ps.nextDueDate}T00:00:00`).getTime() -
            new Date(`${today}T00:00:00`).getTime()) /
            (1000 * 3600 * 24)
        )
      : null;
    const overdue =
      (remKm !== null && remKm <= 0) || (diffDays !== null && diffDays < 0);
    const soon =
      (remKm !== null && remKm <= 2500) || (diffDays !== null && diffDays <= 25);

    if (overdue || soon) {
      alerts.push({
        id: `prev-${ps.id}`,
        fingerprint: `prev:${ps.nextDueKm ?? ''}:${ps.nextDueDate ?? ''}`,
        severity: overdue ? 'critical' : 'warning',
        category: 'Preventivo',
        title: `${amb.code} — ${ps.title}`,
        detail: overdue
          ? 'Mantenimiento vencido'
          : `Próximo (${remKm !== null ? `${remKm.toLocaleString()} km` : ps.nextDueDate})`,
        targetTab: 'preventive',
        ambulanceId: amb.id,
        scheduleId: ps.id,
      });
    }
  });

  // 3. Neumáticos críticos y baterías bajas
  params.ambulances.forEach((amb) => {
    (amb.tires || [])
      .filter((t) => t.treadDepthMm < 3)
      .forEach((t) => {
        alerts.push({
          id: `tire-${amb.id}-${t.position}`,
          fingerprint: `tire:${t.treadDepthMm}`,
          severity: 'critical',
          category: 'Neumáticos',
          title: `${amb.code} — ${t.label} (${t.treadDepthMm} mm)`,
          detail: 'Dibujo por debajo de 3 mm',
          targetTab: 'fleet',
          ambulanceId: amb.id,
          tirePosition: t.position,
        });
      });

    if (
      amb.batteries &&
      (amb.batteries.starterStatus !== 'OK' || amb.batteries.auxStatus !== 'OK')
    ) {
      alerts.push({
        id: `batt-${amb.id}`,
        fingerprint: `batt:${amb.batteries.starterStatus}:${amb.batteries.auxStatus}`,
        severity:
          amb.batteries.starterStatus === 'Crítica' ||
          amb.batteries.auxStatus === 'Crítica'
            ? 'critical'
            : 'warning',
        category: 'Baterías',
        title: `${amb.code} — Tensión baja en batería`,
        detail: `Motor: ${amb.batteries.starterVoltage}V | Aux AGM: ${amb.batteries.auxVoltage}V`,
        targetTab: 'fleet',
        ambulanceId: amb.id,
      });
    }
  });

  // 4. Stock bajo mínimos
  params.spareParts
    .filter((p) => p.stockQuantity <= p.minStockAlert)
    .forEach((p) => {
      alerts.push({
        id: `stock-${p.id}`,
        fingerprint: `stock:${p.stockQuantity}:${p.minStockAlert}`,
        severity: p.stockQuantity === 0 ? 'critical' : 'warning',
        category: 'Almacén',
        title: `${p.name} (${p.sku})`,
        detail: `Stock: ${p.stockQuantity} uds. (mínimo: ${p.minStockAlert})`,
        targetTab: 'parts',
        partId: p.id,
      });
    });

  // 5. Garantías próximas a caducar (revisión post-reparación <= 20 días)
  params.ambulances.forEach((amb) => {
    detectActiveWarranties(
      amb.id,
      amb.mileage,
      params.workOrders,
      params.workshops
    )
      .filter((w) => w.daysRemaining !== null && w.daysRemaining <= 20)
      .forEach((w) => {
        alerts.push({
          id: `war-${w.workOrder.id}`,
          fingerprint: `war:${w.workOrder.id}`,
          severity: 'warning',
          category: 'Revisión Garantía',
          title: `${amb.code} — ${w.workOrder.code} (${w.workshop?.name || 'Taller'})`,
          detail: `Quedan ${w.daysRemaining} días de garantía (${w.warrantyText}). Verifica si hay reincidencia.`,
          targetTab: 'workorders',
          ambulanceId: amb.id,
          workOrderId: w.workOrder.id,
        });
      });
  });

  return alerts.sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1
  );
};

export const isAlertDismissed = (
  alert: Pick<UnifiedAlert, 'id' | 'fingerprint'>,
  dismissedAlerts: DismissedAlertRecord[]
): boolean => {
  const match = dismissedAlerts.find((r) => r.id === alert.id && !r.deletedAt);
  if (!match) return false;
  return match.fingerprint === alert.fingerprint;
};

export const filterActiveUnifiedAlerts = (
  alerts: UnifiedAlert[],
  dismissedAlerts: DismissedAlertRecord[]
): UnifiedAlert[] =>
  alerts.filter((al) => !isAlertDismissed(al, dismissedAlerts));

export const getActiveDismissedAlerts = (
  dismissedAlerts: DismissedAlertRecord[]
): DismissedAlertRecord[] =>
  dismissedAlerts
    .filter((r) => !r.deletedAt)
    .sort((a, b) => (b.dismissedAt || '').localeCompare(a.dismissedAt || ''));

export const createDismissedAlertRecord = (
  alert: UnifiedAlert,
  dismissedBy: string,
  note?: string,
  nowIso = new Date().toISOString()
): DismissedAlertRecord => {
  const cleanNote = note?.trim();
  const record: DismissedAlertRecord = {
    id: alert.id,
    fingerprint: alert.fingerprint,
    category: alert.category,
    title: alert.title,
    detail: alert.detail,
    dismissedBy: dismissedBy || 'Flota',
    dismissedAt: nowIso,
    updatedAt: nowIso,
  };
  if (cleanNote) {
    record.note = cleanNote;
  }
  return record;
};

export const upsertDismissedAlertRecord = (
  current: DismissedAlertRecord[],
  alert: UnifiedAlert,
  dismissedBy: string,
  note?: string,
  nowIso = new Date().toISOString()
): DismissedAlertRecord[] => {
  const nextRecord = createDismissedAlertRecord(alert, dismissedBy, note, nowIso);
  const filtered = current.filter((r) => r.id !== alert.id);
  return [nextRecord, ...filtered];
};

export const upsertDismissedAlertRecordsBulk = (
  current: DismissedAlertRecord[],
  alerts: UnifiedAlert[],
  dismissedBy: string,
  nowIso = new Date().toISOString()
): DismissedAlertRecord[] => {
  if (alerts.length === 0) return current;
  const incomingIds = new Set(alerts.map((a) => a.id));
  const incomingRecords = alerts.map((a) =>
    createDismissedAlertRecord(a, dismissedBy, undefined, nowIso)
  );
  const kept = current.filter((r) => !incomingIds.has(r.id));
  return [...incomingRecords, ...kept];
};

export const restoreDismissedAlertRecord = (
  current: DismissedAlertRecord[],
  alertId: string,
  nowIso = new Date().toISOString()
): DismissedAlertRecord[] =>
  current.map((r) => {
    if (r.id !== alertId) return r;
    const restored: DismissedAlertRecord = {
      id: r.id,
      fingerprint: r.fingerprint,
      category: r.category,
      title: r.title,
      detail: r.detail,
      dismissedBy: r.dismissedBy,
      dismissedAt: r.dismissedAt,
      updatedAt: nowIso,
      deletedAt: nowIso,
    };
    if (r.note) restored.note = r.note;
    return restored;
  });

export const restoreAllDismissedAlertRecords = (
  current: DismissedAlertRecord[],
  nowIso = new Date().toISOString()
): DismissedAlertRecord[] =>
  current.map((r) => {
    if (r.deletedAt) return r;
    const restored: DismissedAlertRecord = {
      id: r.id,
      fingerprint: r.fingerprint,
      category: r.category,
      title: r.title,
      detail: r.detail,
      dismissedBy: r.dismissedBy,
      dismissedAt: r.dismissedAt,
      updatedAt: nowIso,
      deletedAt: nowIso,
    };
    if (r.note) restored.note = r.note;
    return restored;
  });
