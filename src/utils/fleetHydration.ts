import {
  Ambulance,
  AmbulanceStatus,
  SparePart,
  WorkOrder,
  WorkOrderStatus,
} from '../types';
import { ensureAmbulanceDocuments } from './expiryAlerts';

export const normalizeAmbulanceStatus = (st: string): AmbulanceStatus => {
  if (st === 'Disponible' || st === 'Activa') return 'Disponible';
  if (st === 'En taller' || st === 'En Taller') return 'En taller';
  return 'Fuera de servicio';
};

export const normalizeWorkOrderStatus = (st: string): WorkOrderStatus => {
  if (st === 'Reportada' || st === 'Pendiente') return 'Reportada';
  if (
    st === 'Asignada' ||
    st === 'En Diagnóstico' ||
    st === 'Esperando Repuestos'
  ) {
    return 'Asignada';
  }
  if (st === 'En taller' || st === 'En Reparación') return 'En taller';
  if (st === 'Reparada') return 'Reparada';
  return 'Cerrada';
};

export const hydrateAmbulancesWithFullFleet = (saved: Ambulance[]): Ambulance[] =>
  saved.map((a) => ({
    ...a,
    status: normalizeAmbulanceStatus(a.status),
    documents: ensureAmbulanceDocuments(a),
  }));

export const mergePreservingLocalDocFiles = (
  remoteAmbs: Ambulance[],
  localAmbs: Ambulance[]
): Ambulance[] => {
  const localById = new Map(localAmbs.map((a) => [a.id, a]));
  return remoteAmbs.map((rem) => {
    const loc = localById.get(rem.id);
    if (!loc || !rem.documents) return rem;
    return {
      ...rem,
      documents: rem.documents.map((rd) => {
        const ld = loc.documents?.find((d) => d.type === rd.type);
        if (
          !rd.fileDataUrl &&
          ld?.fileDataUrl &&
          (!rd.fileName || rd.fileName === ld.fileName)
        ) {
          return {
            ...rd,
            fileDataUrl: ld.fileDataUrl,
            fileUrl: rd.fileUrl || ld.fileUrl,
            driveFileId: rd.driveFileId || ld.driveFileId,
          };
        }
        return rd;
      }),
    };
  });
};

export const hydrateWorkOrders = (saved: WorkOrder[]): WorkOrder[] =>
  saved.map((wo) => ({
    ...wo,
    code: String(wo.code || '').replace(/^OT-/, 'OR-'),
    workshopId: wo.workshopId || 'ws-1',
    status: normalizeWorkOrderStatus(wo.status),
    entryDate: wo.entryDate || wo.createdAt,
    workshopReport: wo.workshopReport || '',
    warranty: wo.warranty || '6 meses en reparación',
    partsUsed: (wo.partsUsed || []).map((p) => ({
      partId: p.partId,
      partName: p.partName,
      sku: p.sku,
      quantity: p.quantity,
      deductedFromStock: p.deductedFromStock,
    })),
  }));

export const hydrateSpareParts = (saved: SparePart[]): SparePart[] =>
  saved.map((sp) => ({
    id: sp.id,
    sku: sp.sku,
    name: sp.name,
    category: sp.category,
    compatibleModels: sp.compatibleModels,
    stockQuantity: sp.stockQuantity,
    minStockAlert: sp.minStockAlert,
    warehouseLocation: sp.warehouseLocation || 'Almacén Central',
    supplier: sp.supplier,
    supplierContact: sp.supplierContact || 'Contacto proveedor',
    isVehicleOnboardStandard: sp.isVehicleOnboardStandard,
    updatedAt: sp.updatedAt,
    deletedAt: sp.deletedAt,
  }));

export const getNextWorkOrderCode = (
  existingOrders: WorkOrder[],
  year = new Date().getFullYear()
): string => {
  const yearPrefix = `OR-${year}-`;
  const maxNum = existingOrders.reduce((max, wo) => {
    if (!wo.code.startsWith(yearPrefix)) return max;
    const match = wo.code.match(/(\d+)$/);
    const num = match ? parseInt(match[1], 10) : 0;
    return num > max ? num : max;
  }, 0);
  return `${yearPrefix}${String(maxNum + 1).padStart(3, '0')}`;
};
