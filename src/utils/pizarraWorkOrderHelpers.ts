import { ExternalWorkshop, WorkOrder, WorkOrderPriority } from '../types';
import { suggestLocalBreakdownTriage } from './aiAssistant';
import {
  ActiveWarrantyMatch,
  detectActiveWarranties,
} from './warrantyDetector';

export interface PizarraPartDraft {
  partId: string;
  quantity: number;
}

export interface PizarraWorkshopSuggestion {
  workshopId: string;
  workshopName?: string;
  priority: WorkOrderPriority;
  specialty: string;
  reason: string;
  matchingWarranty?: ActiveWarrantyMatch;
}

export type PizarraTodoCategory =
  | 'Documento'
  | 'Preventivo'
  | 'Orden Taller'
  | 'Checklist / Parte'
  | 'Dotación'
  | 'Carrocería'
  | 'Neumáticos / Batería';

/**
 * Determina si una categoría debe incluirse al pulsar "Seleccionar averías"
 * para mandar a taller (excluye documentos legales, dotación y órdenes ya creadas).
 */
export const isWorkshopBulkSelectable = (
  category: PizarraTodoCategory
): boolean => {
  return (
    category === 'Checklist / Parte' ||
    category === 'Preventivo' ||
    category === 'Carrocería' ||
    category === 'Neumáticos / Batería'
  );
};

/**
 * Calcula los días transcurridos desde la entrada/creación de una orden de taller abierta.
 */
export const getWorkOrderDaysOpen = (
  wo: Pick<WorkOrder, 'entryDate' | 'createdAt' | 'exitDate' | 'status'>,
  todayStr: string
): number => {
  const startStr = wo.entryDate || wo.createdAt;
  if (!startStr) return 0;
  const start = new Date(`${startStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 0;
  const endStr =
    wo.status === 'Cerrada' || wo.status === 'Reparada'
      ? wo.exitDate || todayStr
      : todayStr;
  const end = new Date(`${endStr}T00:00:00`);
  if (Number.isNaN(end.getTime())) return 0;
  const diffDays = Math.floor((end.getTime() - start.getTime()) / (1000 * 3600 * 24));
  return Math.max(0, diffDays);
};

/**
 * Añade nuevas averías numeradas a la descripción existente de una Orden de Taller abierta.
 */
export const appendItemsToWorkOrderDescription = (
  existingDescription: string,
  items: Array<{ title: string; detail?: string }>,
  addedDate?: string
): string => {
  const cleanExisting = existingDescription.trim();
  const existingLines = cleanExisting
    ? cleanExisting.split('\n').filter((l) => l.trim().length > 0)
    : [];
  const startIndex = existingLines.length + 1;
  const appendedLines = items.map(
    (item, idx) =>
      `${startIndex + idx}. ${item.title}${item.detail ? ` (${item.detail})` : ''}`
  );
  if (!cleanExisting) {
    return appendedLines.join('\n');
  }
  const header = addedDate
    ? `\n--- Añadido desde Pizarra (${addedDate}) ---\n`
    : '\n';
  return `${cleanExisting}${header}${appendedLines.join('\n')}`;
};

/**
 * Combina el triaje local (prioridad + taller por especialidad) con la detección de garantías vigentes.
 */
export const computeWorkshopSuggestionForItems = (
  texts: string[],
  workshops: ExternalWorkshop[],
  ambulanceId: string,
  ambulanceMileage: number,
  workOrders: WorkOrder[]
): PizarraWorkshopSuggestion => {
  const combined = texts.filter(Boolean).join(' • ');
  const triage = suggestLocalBreakdownTriage(combined, workshops);

  const activeWarranties = detectActiveWarranties(
    ambulanceId,
    ambulanceMileage,
    workOrders,
    workshops
  );

  // Buscar si alguna garantía vigente coincide con palabras clave de las averías o con el taller sugerido
  const lowerCombined = combined.toLowerCase();
  const matchingWarranty = activeWarranties.find((w) => {
    if (
      triage.recommendedWorkshopId &&
      w.workOrder.workshopId === triage.recommendedWorkshopId
    ) {
      return true;
    }
    const prevWords = `${w.workOrder.title} ${w.workOrder.description}`
      .toLowerCase()
      .split(/[^a-záéíóúñ0-9]+/i)
      .filter((word) => word.length >= 4);
    return prevWords.some((word) => lowerCombined.includes(word));
  });

  const preferredWorkshopId =
    matchingWarranty?.workOrder.workshopId ||
    triage.recommendedWorkshopId ||
    workshops[0]?.id ||
    '';

  const preferredWorkshop = workshops.find((w) => w.id === preferredWorkshopId);

  return {
    workshopId: preferredWorkshopId,
    workshopName: preferredWorkshop?.name,
    priority: triage.priority,
    specialty: triage.specialty,
    reason: matchingWarranty
      ? `Posible garantía vigente con ${matchingWarranty.workshop?.name || 'taller previo'} (${matchingWarranty.workOrder.code})`
      : triage.reason,
    matchingWarranty,
  };
};
