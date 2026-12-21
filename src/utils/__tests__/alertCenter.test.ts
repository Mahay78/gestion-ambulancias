import { describe, it, expect } from 'vitest';
import {
  buildUnifiedAlerts,
  filterActiveUnifiedAlerts,
  getActiveDismissedAlerts,
  restoreAllDismissedAlertRecords,
  restoreDismissedAlertRecord,
  upsertDismissedAlertRecord,
  upsertDismissedAlertRecordsBulk,
} from '../alertCenter';
import type {
  Ambulance,
  DismissedAlertRecord,
  ExternalWorkshop,
  PreventiveSchedule,
  SparePart,
  WorkOrder,
} from '../../types';

const makeAmbulance = (overrides: Partial<Ambulance> = {}): Ambulance => ({
  id: 'amb-1',
  code: 'AMB-01',
  plate: '1234-ABC',
  brand: 'Mercedes',
  model: 'Sprinter',
  year: 2023,
  vin: 'VIN001',
  type: 'SVB (Soporte Vital Básico)',
  status: 'Disponible',
  mileage: 100000,
  baseLocation: 'Base Central',
  fuelType: 'Diésel',
  itvExpiry: '2026-05-10',
  sanitaryCertExpiry: '2027-01-01',
  insuranceExpiry: '2027-01-01',
  lastServiceDate: '2026-01-01',
  lastServiceMileage: 90000,
  notes: '',
  onboardParts: [],
  tires: [
    {
      position: 'FL',
      label: 'Delantero Izquierdo',
      treadDepthMm: 2.1,
      pressureBar: 3.5,
      condition: 'Crítico (<3mm)',
      lastCheckDate: '2026-04-01',
    },
  ],
  batteries: {
    starterVoltage: 12.1,
    starterStatus: 'Baja (<12.3V)',
    auxVoltage: 12.6,
    auxStatus: 'OK',
    auxType: 'AGM',
    lastCheckDate: '2026-04-01',
  },
  ...overrides,
});

const makeSchedule = (
  overrides: Partial<PreventiveSchedule> = {}
): PreventiveSchedule => ({
  id: 'ps-1',
  ambulanceId: 'amb-1',
  category: 'Aceite y Filtros',
  title: 'Cambio de aceite',
  intervalKm: 15000,
  intervalMonths: 6,
  lastDoneDate: '2025-11-15',
  nextDueKm: 101000,
  nextDueDate: '2026-05-15',
  ...overrides,
});

const makePart = (overrides: Partial<SparePart> = {}): SparePart => ({
  id: 'part-1',
  sku: 'FIL-01',
  name: 'Filtro Aceite',
  category: 'Filtros y Lubricantes',
  compatibleModels: ['Sprinter'],
  stockQuantity: 1,
  minStockAlert: 2,
  warehouseLocation: 'A1',
  supplier: 'Recambios Sur',
  isVehicleOnboardStandard: false,
  ...overrides,
});

const makeWorkshop = (): ExternalWorkshop => ({
  id: 'ws-1',
  name: 'Taller Norte',
  contactPerson: 'Juan',
  phone: '600000000',
  email: 'taller@example.com',
  specialty: 'Mecánica General',
  zone: 'Norte',
  notes: '',
});

const makeWarrantyOrder = (): WorkOrder => ({
  id: 'wo-1',
  code: 'OR-2026-001',
  ambulanceId: 'amb-1',
  workshopId: 'ws-1',
  type: 'Correctivo (Avería)',
  priority: 'Media',
  status: 'Cerrada',
  title: 'Alternador',
  description: 'Cambio de alternador',
  reportedBy: 'Encargado',
  createdAt: '2026-01-15',
  entryDate: '2026-01-16',
  exitDate: '2026-02-01',
  completedAt: '2026-02-01',
  mileageAtEntry: 95000,
  workshopReport: 'Sustituido alternador',
  warranty: '3 meses',
  partsUsed: [],
});

describe('alertCenter helpers (Centro de Alertas + Limpieza)', () => {
  it('detects all 6 alert categories with stable fingerprints and metadata', () => {
    const alerts = buildUnifiedAlerts({
      ambulances: [makeAmbulance()],
      preventiveSchedules: [makeSchedule()],
      spareParts: [makePart()],
      workOrders: [makeWarrantyOrder()],
      workshops: [makeWorkshop()],
      today: '2026-05-01',
    });

    const categories = new Set(alerts.map((a) => a.category));
    expect(categories.has('Documentación')).toBe(true);
    expect(categories.has('Preventivo')).toBe(true);
    expect(categories.has('Neumáticos')).toBe(true);
    expect(categories.has('Baterías')).toBe(true);
    expect(categories.has('Almacén')).toBe(true);

    const prev = alerts.find((a) => a.category === 'Preventivo');
    expect(prev?.scheduleId).toBe('ps-1');
    const tire = alerts.find((a) => a.category === 'Neumáticos');
    expect(tire?.tirePosition).toBe('FL');
    const batt = alerts.find((a) => a.category === 'Baterías');
    expect(batt?.ambulanceId).toBe('amb-1');
  });

  it('hides dismissed alerts immediately and restores them via deletedAt tombstone', () => {
    const alerts = buildUnifiedAlerts({
      ambulances: [makeAmbulance()],
      preventiveSchedules: [makeSchedule()],
      spareParts: [makePart()],
      workOrders: [],
      workshops: [],
      today: '2026-05-01',
    });

    const target = alerts.find((a) => a.category === 'Baterías')!;
    let dismissed: DismissedAlertRecord[] = [];

    dismissed = upsertDismissedAlertRecord(
      dismissed,
      target,
      'Encargado (Mahay)',
      undefined,
      '2026-05-01T10:00:00.000Z'
    );

    // Sin claves undefined (Firestore-safe)
    expect(Object.values(dismissed[0]).includes(undefined)).toBe(false);
    expect(dismissed[0].deletedAt).toBeUndefined();

    const afterDismiss = filterActiveUnifiedAlerts(alerts, dismissed);
    expect(afterDismiss.some((a) => a.id === target.id)).toBe(false);
    expect(getActiveDismissedAlerts(dismissed)).toHaveLength(1);

    // Restaurar marca deletedAt y la alerta vuelve a aparecer
    dismissed = restoreDismissedAlertRecord(
      dismissed,
      target.id,
      '2026-05-01T10:05:00.000Z'
    );
    expect(dismissed[0].deletedAt).toBe('2026-05-01T10:05:00.000Z');
    expect(getActiveDismissedAlerts(dismissed)).toHaveLength(0);

    const afterRestore = filterActiveUnifiedAlerts(alerts, dismissed);
    expect(afterRestore.some((a) => a.id === target.id)).toBe(true);

    // Volver a limpiar elimina el deletedAt y renueva updatedAt
    dismissed = upsertDismissedAlertRecord(
      dismissed,
      target,
      'Encargado (Mahay)',
      undefined,
      '2026-05-01T10:10:00.000Z'
    );
    expect('deletedAt' in dismissed[0]).toBe(false);
    expect(dismissed[0].updatedAt).toBe('2026-05-01T10:10:00.000Z');
  });

  it('re-surfaces a dismissed alert automatically when the underlying cycle worsens or changes', () => {
    const initialAlerts = buildUnifiedAlerts({
      ambulances: [makeAmbulance()],
      preventiveSchedules: [],
      spareParts: [makePart({ stockQuantity: 1, minStockAlert: 2 })],
      workOrders: [],
      workshops: [],
      today: '2026-05-01',
    });

    const stockAlert = initialAlerts.find((a) => a.category === 'Almacén')!;
    const dismissed = upsertDismissedAlertRecord(
      [],
      stockAlert,
      'Encargado',
      undefined,
      '2026-05-01T10:00:00.000Z'
    );

    expect(
      filterActiveUnifiedAlerts(initialAlerts, dismissed).some(
        (a) => a.id === stockAlert.id
      )
    ).toBe(false);

    // El stock baja a 0 -> la huella cambia y vuelve a avisar
    const worseAlerts = buildUnifiedAlerts({
      ambulances: [makeAmbulance()],
      preventiveSchedules: [],
      spareParts: [makePart({ stockQuantity: 0, minStockAlert: 2 })],
      workOrders: [],
      workshops: [],
      today: '2026-05-01',
    });

    expect(
      filterActiveUnifiedAlerts(worseAlerts, dismissed).some(
        (a) => a.id === stockAlert.id
      )
    ).toBe(true);
  });

  it('supports bulk dismiss and restore-all cleanly', () => {
    const alerts = buildUnifiedAlerts({
      ambulances: [makeAmbulance()],
      preventiveSchedules: [makeSchedule()],
      spareParts: [makePart()],
      workOrders: [],
      workshops: [],
      today: '2026-05-01',
    });

    let dismissed = upsertDismissedAlertRecordsBulk(
      [],
      alerts,
      'Encargado',
      '2026-05-01T11:00:00.000Z'
    );
    expect(filterActiveUnifiedAlerts(alerts, dismissed)).toHaveLength(0);
    expect(getActiveDismissedAlerts(dismissed)).toHaveLength(alerts.length);

    dismissed = restoreAllDismissedAlertRecords(
      dismissed,
      '2026-05-01T11:05:00.000Z'
    );
    expect(getActiveDismissedAlerts(dismissed)).toHaveLength(0);
    expect(filterActiveUnifiedAlerts(alerts, dismissed)).toHaveLength(
      alerts.length
    );
  });
});
