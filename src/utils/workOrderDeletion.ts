import { Ambulance, AmbulanceStatus, FleetChecklist, WorkOrder } from '../types';
import { compactTombstones, filterActiveItems } from './syncMerge';

export interface DeleteWorkOrderOptions {
  restorePartsToStock: boolean;
  reopenSourceChecklists: boolean;
}

export interface StockRestorationEntry {
  partId: string;
  partName: string;
  quantity: number;
}

export interface WorkOrderDeletionEffects {
  targetWo: WorkOrder;
  nextWorkOrders: WorkOrder[];
  stockRestorations: StockRestorationEntry[];
  nextAmbulanceStatus?: AmbulanceStatus;
  reopenedChecklistIds: string[];
}

/**
 * Calcula de forma pura y determinista todos los efectos colaterales seguros
 * al eliminar una Orden de Taller:
 * 1. Marca tombstone (`deletedAt`/`updatedAt`) para sincronización offline/Firebase sin resurrección.
 * 2. Calcula los repuestos a devolver al almacén propio si `restorePartsToStock` está activo.
 * 3. Recalcula el estado de la ambulancia (`En taller` -> `Disponible` si no tiene otra OT activa en taller).
 * 4. Identifica los partes/checklists origen vinculados para reabrirlos en Pizarra si se solicita.
 */
export const computeWorkOrderDeletionEffects = (params: {
  woId: string;
  workOrders: WorkOrder[];
  ambulances: Ambulance[];
  checklists: FleetChecklist[];
  options: DeleteWorkOrderOptions;
  nowIso?: string;
}): WorkOrderDeletionEffects | null => {
  const { woId, workOrders, ambulances, checklists, options } = params;
  const targetWo = workOrders.find((w) => w.id === woId && !w.deletedAt);
  if (!targetWo) return null;

  const nowIso = params.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();

  const markedWorkOrders = workOrders.map((w) =>
    w.id === woId
      ? {
          ...w,
          deletedAt: nowIso,
          updatedAt: nowIso,
        }
      : w
  );
  const nextWorkOrders = compactTombstones(markedWorkOrders, 30, nowMs);

  // Repuestos a devolver al almacén (agrupados por partId)
  const stockMap = new Map<string, StockRestorationEntry>();
  if (options.restorePartsToStock) {
    for (const used of targetWo.partsUsed || []) {
      if (used.deductedFromStock !== true || used.quantity <= 0) continue;
      const existing = stockMap.get(used.partId);
      if (existing) {
        existing.quantity += used.quantity;
      } else {
        stockMap.set(used.partId, {
          partId: used.partId,
          partName: used.partName,
          quantity: used.quantity,
        });
      }
    }
  }
  const stockRestorations = Array.from(stockMap.values());

  // Recalcular estado de ambulancia solo si estaba "En taller"
  const amb = ambulances.find((a) => a.id === targetWo.ambulanceId);
  let nextAmbulanceStatus: AmbulanceStatus | undefined;
  if (amb && amb.status === 'En taller') {
    const remainingActive = filterActiveItems(nextWorkOrders);
    const hasOtherInShop = remainingActive.some(
      (other) =>
        other.ambulanceId === amb.id && other.status === 'En taller'
    );
    if (!hasOtherInShop) {
      nextAmbulanceStatus = 'Disponible';
    }
  }

  // Checklists/partes origen vinculados para reabrir en Pizarra
  const reopenedChecklistIds: string[] = [];
  if (options.reopenSourceChecklists) {
    for (const chk of checklists) {
      const isLinked =
        chk.linkedWorkOrderId === targetWo.id ||
        (Boolean(targetWo.sourceChecklistId) &&
          chk.id === targetWo.sourceChecklistId);
      if (isLinked) {
        reopenedChecklistIds.push(chk.id);
      }
    }
  }

  return {
    targetWo,
    nextWorkOrders,
    stockRestorations,
    nextAmbulanceStatus,
    reopenedChecklistIds,
  };
};
