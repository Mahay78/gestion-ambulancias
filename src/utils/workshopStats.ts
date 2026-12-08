import { ExternalWorkshop, WorkOrder } from '../types';

export interface WorkshopOperationalStats {
  workshop: ExternalWorkshop;
  totalOrders: number;
  activeOrdersCount: number;
  closedOrdersCount: number;
  avgDowntimeDays: number;
  completionRate: number;
  repeatReturnCount: number;
}

const parseDateMs = (dateStr?: string): number | null => {
  if (!dateStr) return null;
  const ms = Date.parse(`${dateStr.slice(0, 10)}T00:00:00`);
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Calcula estadísticas operativas por taller externo sin campos económicos:
 * volumen de órdenes, tiempo medio parado (días), tasa de cierre y
 * reincidencias (misma ambulancia regresando al mismo taller en <= 90 días).
 */
export const computeWorkshopStats = (
  workshops: ExternalWorkshop[],
  workOrders: WorkOrder[],
  nowMs = Date.now()
): WorkshopOperationalStats[] => {
  const stats = workshops.map((workshop) => {
    const orders = workOrders.filter((wo) => wo.workshopId === workshop.id);
    const closedOrders = orders.filter(
      (wo) => wo.status === 'Reparada' || wo.status === 'Cerrada'
    );
    const activeOrdersCount = orders.filter(
      (wo) => wo.status !== 'Cerrada'
    ).length;

    const daysList = orders.map((wo) => {
      const startMs = parseDateMs(wo.entryDate || wo.createdAt);
      if (startMs === null) return 0;
      const endMs = parseDateMs(wo.exitDate) ?? nowMs;
      const diffDays = Math.max(
        0,
        Math.round((endMs - startMs) / (1000 * 3600 * 24))
      );
      return Number.isNaN(diffDays) ? 0 : diffDays;
    });

    const avgDowntimeDays =
      daysList.length > 0
        ? Number(
            (daysList.reduce((a, b) => a + b, 0) / daysList.length).toFixed(1)
          )
        : 0;

    const completionRate =
      orders.length > 0
        ? Math.round((closedOrders.length / orders.length) * 100)
        : 0;

    // Detectar reincidencias: misma ambulancia en el mismo taller en <= 90 días
    const ordersByAmb = new Map<string, number[]>();
    for (const wo of orders) {
      const ms = parseDateMs(wo.entryDate || wo.createdAt);
      if (ms === null) continue;
      const arr = ordersByAmb.get(wo.ambulanceId) || [];
      arr.push(ms);
      ordersByAmb.set(wo.ambulanceId, arr);
    }

    let repeatReturnCount = 0;
    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
    for (const dates of ordersByAmb.values()) {
      if (dates.length < 2) continue;
      dates.sort((a, b) => a - b);
      for (let i = 1; i < dates.length; i++) {
        if (dates[i] - dates[i - 1] <= ninetyDaysMs) {
          repeatReturnCount += 1;
        }
      }
    }

    return {
      workshop,
      totalOrders: orders.length,
      activeOrdersCount,
      closedOrdersCount: closedOrders.length,
      avgDowntimeDays,
      completionRate,
      repeatReturnCount,
    };
  });

  return stats.sort((a, b) => {
    if (a.totalOrders === 0 && b.totalOrders > 0) return 1;
    if (b.totalOrders === 0 && a.totalOrders > 0) return -1;
    return a.avgDowntimeDays - b.avgDowntimeDays;
  });
};
