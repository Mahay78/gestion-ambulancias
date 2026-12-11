import { describe, expect, it } from 'vitest';
import { computeWorkOrderDeletionEffects } from '../workOrderDeletion';
import { filterActiveItems, mergeCollectionById } from '../syncMerge';
import { Ambulance, FleetChecklist, WorkOrder } from '../../types';

const baseAmb: Ambulance = {
  id: 'amb-1',
  code: 'AMB-01',
  plate: '1111AAA',
  brand: 'Mercedes',
  model: 'Sprinter',
  year: 2023,
  vin: 'VIN1',
  type: 'SVB (Soporte Vital Básico)',
  status: 'En taller',
  mileage: 100000,
  baseLocation: 'Base Central',
  fuelType: 'Diésel + AdBlue',
  itvExpiry: '2027-01-01',
  sanitaryCertExpiry: '2027-01-01',
  insuranceExpiry: '2027-01-01',
  lastServiceDate: '2026-11-01',
  lastServiceMileage: 95000,
  notes: '',
  onboardParts: [],
};

const baseWo: WorkOrder = {
  id: 'wo-1',
  code: 'OT-2026-001',
  ambulanceId: 'amb-1',
  workshopId: 'ws-1',
  type: 'Incidencia / Checklist',
  priority: 'Alta',
  status: 'En taller',
  title: 'Frenos delanteros',
  description: 'Ruido al frenar',
  reportedBy: 'Encargado',
  createdAt: '2026-12-08',
  entryDate: '2026-12-08',
  mileageAtEntry: 100000,
  updatedAt: '2026-12-08T10:00:00.000Z',
  sourceChecklistId: 'chk-1',
  partsUsed: [
    {
      partId: 'sp-1',
      partName: 'Pastillas delanteras',
      sku: 'BRK-01',
      quantity: 2,
      deductedFromStock: true,
    },
    {
      partId: 'sp-2',
      partName: 'Pieza externa',
      sku: 'EXT-01',
      quantity: 1,
      deductedFromStock: false,
    },
  ],
  workshopReport: '',
  warranty: '',
};

const baseChk: FleetChecklist = {
  id: 'chk-1',
  ambulanceId: 'amb-1',
  date: '2026-12-08',
  inspectorName: 'Operador',
  mileageAtInspection: 100000,
  items: [],
  missingParts: [],
  generalObservations: 'Ruido frenos',
  overallUrgency: 'Prioritaria',
  workshopStatus: 'Orden Externa Creada',
  linkedWorkOrderId: 'wo-1',
  sentItemIds: ['chk-6'],
};

describe('workOrderDeletion', () => {
  it('marks tombstone deletedAt, prevents resurrection in syncMerge, restores stock, updates ambulance status, and reopens source checklist', () => {
    const effects = computeWorkOrderDeletionEffects({
      woId: 'wo-1',
      workOrders: [baseWo],
      ambulances: [baseAmb],
      checklists: [baseChk],
      options: { restorePartsToStock: true, reopenSourceChecklists: true },
      nowIso: '2026-12-10T12:00:00.000Z',
    });

    expect(effects).not.toBeNull();
    expect(filterActiveItems(effects!.nextWorkOrders)).toHaveLength(0);
    expect(effects!.nextWorkOrders[0].deletedAt).toBe('2026-12-10T12:00:00.000Z');

    // Simular otro dispositivo que aún tiene la versión antigua sin borrar
    const merged = mergeCollectionById(effects!.nextWorkOrders, [baseWo], true);
    expect(filterActiveItems(merged)).toHaveLength(0);

    // Solo devuelve al stock las piezas con deductedFromStock === true
    expect(effects!.stockRestorations).toEqual([
      { partId: 'sp-1', partName: 'Pastillas delanteras', quantity: 2 },
    ]);

    // La ambulancia vuelve a Disponible al no haber otra OT En taller
    expect(effects!.nextAmbulanceStatus).toBe('Disponible');

    // El parte origen queda marcado para reabrirse
    expect(effects!.reopenedChecklistIds).toEqual(['chk-1']);
  });

  it('keeps ambulance En taller when another active in-shop work order exists and respects opt-out flags', () => {
    const secondWo: WorkOrder = {
      ...baseWo,
      id: 'wo-2',
      code: 'OT-2026-002',
      title: 'Alternador',
    };

    const effects = computeWorkOrderDeletionEffects({
      woId: 'wo-1',
      workOrders: [baseWo, secondWo],
      ambulances: [baseAmb],
      checklists: [baseChk],
      options: { restorePartsToStock: false, reopenSourceChecklists: false },
      nowIso: '2026-12-10T12:00:00.000Z',
    });

    expect(effects).not.toBeNull();
    expect(filterActiveItems(effects!.nextWorkOrders).map((w) => w.id)).toEqual([
      'wo-2',
    ]);
    expect(effects!.stockRestorations).toEqual([]);
    expect(effects!.nextAmbulanceStatus).toBeUndefined();
    expect(effects!.reopenedChecklistIds).toEqual([]);
  });

  it('does not change Fuera de servicio ambulances to Disponible', () => {
    const outOfServiceAmb: Ambulance = { ...baseAmb, status: 'Fuera de servicio' };
    const effects = computeWorkOrderDeletionEffects({
      woId: 'wo-1',
      workOrders: [baseWo],
      ambulances: [outOfServiceAmb],
      checklists: [baseChk],
      options: { restorePartsToStock: true, reopenSourceChecklists: false },
      nowIso: '2026-12-10T12:00:00.000Z',
    });

    expect(effects?.nextAmbulanceStatus).toBeUndefined();
  });
});
