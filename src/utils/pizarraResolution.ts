import { FleetChecklist } from '../types';
import { stampEntityUpdate } from './syncMerge';

export interface ResolveChecklistItemsResult {
  updatedChecklist: FleetChecklist;
  resolvedCount: number;
  autoClosed: boolean;
}

/**
 * Resuelve en el momento (sin taller) uno o varios ítems concretos de un checklist
 * de forma independiente, sin tocar las demás averías pendientes del mismo parte.
 *
 * - Si ya no queda ninguna avería/observación pendiente sin enviar a taller:
 *   - Si ningún ítem del parte fue enviado a taller externo, cierra el parte como
 *     'Cerrada / Resuelta' (autoClosed = true).
 *   - Si otros ítems sí estaban en taller externo, deja el estado en 'Orden Externa Creada'.
 */
export const resolveChecklistItemsInPlace = (
  checklist: FleetChecklist,
  itemIds: string[],
  resolutionNote: string,
  actorLabel: string,
  today: string,
  nowIso: string
): ResolveChecklistItemsResult => {
  const targetSet = new Set(itemIds);
  const cleanNote =
    resolutionNote.trim() || 'Solucionado en el momento sin ir a taller.';
  const resolutionTag = `[Solucionado en el momento (${today} · ${actorLabel}): ${cleanNote}]`;

  let resolvedCount = 0;
  const nextItems = checklist.items.map((item) => {
    if (!targetSet.has(item.id)) return item;
    if (item.status === 'OK') return item;
    resolvedCount += 1;
    const prevComment = (item.comment || '').trim();
    return {
      ...item,
      status: 'OK' as const,
      comment: prevComment ? `${prevComment} ${resolutionTag}` : resolutionTag,
    };
  });

  if (resolvedCount === 0) {
    return {
      updatedChecklist: checklist,
      resolvedCount: 0,
      autoClosed: false,
    };
  }

  const sentSet = new Set(checklist.sentItemIds || []);
  const remainingUnassignedFaults = nextItems.filter(
    (item) =>
      (item.status === 'Avería' || item.status === 'Observación') &&
      !sentSet.has(item.id)
  );

  if (remainingUnassignedFaults.length === 0) {
    if (sentSet.size === 0) {
      return {
        updatedChecklist: stampEntityUpdate(
          {
            ...checklist,
            items: nextItems,
            workshopStatus: 'Cerrada / Resuelta',
            closedAt: today,
            closedBy: actorLabel,
            closingResolution: cleanNote,
          },
          nowIso
        ),
        resolvedCount,
        autoClosed: true,
      };
    }

    return {
      updatedChecklist: stampEntityUpdate(
        {
          ...checklist,
          items: nextItems,
          workshopStatus: 'Orden Externa Creada',
        },
        nowIso
      ),
      resolvedCount,
      autoClosed: false,
    };
  }

  return {
    updatedChecklist: stampEntityUpdate(
      {
        ...checklist,
        items: nextItems,
      },
      nowIso
    ),
    resolvedCount,
    autoClosed: false,
  };
};
