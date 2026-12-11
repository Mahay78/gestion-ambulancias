import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORK_ORDER_FILTERS,
  appendWorkOrderTimelineEvent,
  buildDisplayWorkOrderTimeline,
  buildReopenedWorkOrder,
  countActiveWorkOrderFilters,
  detectWorkOrderReincidence,
  filterWorkOrders,
  getWorkOrderSlaStatus,
} from '../workOrderEnhancements';
import { Ambulance, ExternalWorkshop, WorkOrder } from '../../types';

const ambulances: Ambulance[] = [
  {
    id: 'amb-1',
    code: 'AMB-01',
    plate: '1234-ABC',
    brand: 'Mercedes',
    model: 'Sprinter',
    year: 2022,
    vin: 'WDB9060001',
    type: 'SVA (UVI Móvil)',
    mileage: 120000,
    status: 'En taller',
    baseLocation: 'Base Norte',
    fuelType: 'Diésel + AdBlue',
    itvExpiry: '2026-12-01',
    insuranceExpiry: '2026-12-01',
    sanitaryCertExpiry: '2026-12-01',
    lastServiceDate: '2026-01-01',
    lastServiceMileage: 110000,
    notes: '',
    onboardParts: [],
  },
  {
    id: 'amb-2',
    code: 'AMB-02',
    plate: '5678-XYZ',
    brand: 'Volkswagen',
    model: 'Crafter',
    year: 2023,
    vin: 'WV1ZZZ2E02',
    type: 'SVB (Soporte Vital Básico)',
    mileage: 85000,
    status: 'Disponible',
    baseLocation: 'Base Sur',
    fuelType: 'Diésel',
    itvExpiry: '2026-12-01',
    insuranceExpiry: '2026-12-01',
    sanitaryCertExpiry: '2026-12-01',
    lastServiceDate: '2026-01-01',
    lastServiceMileage: 80000,
    notes: '',
    onboardParts: [],
  },
];

const workshops: ExternalWorkshop[] = [
  {
    id: 'ws-1',
    name: 'Talleres DieselSur',
    contactPerson: 'Juan',
    phone: '600111222',
    email: 'juan@dieselsur.test',
    specialty: 'Mecánica General',
    zone: 'Sur',
    notes: '',
  },
  {
    id: 'ws-2',
    name: 'ElectroFlota',
    contactPerson: 'Ana',
    phone: '600333444',
    email: 'ana@electro.test',
    specialty: 'Electricidad y Prioritarios',
    zone: 'Norte',
    notes: '',
  },
];

const makeWo = (overrides: Partial<WorkOrder>): WorkOrder => ({
  id: 'wo-1',
  code: 'OR-2026-001',
  ambulanceId: 'amb-1',
  workshopId: 'ws-1',
  type: 'Correctivo (Avería)',
  priority: 'Alta',
  status: 'En taller',
  title: 'Fallo alternador motor',
  description: 'No carga la batería de arranque',
  reportedBy: 'Encargado',
  createdAt: '2026-05-01',
  entryDate: '2026-05-01',
  mileageAtEntry: 120000,
  partsUsed: [],
  workshopReport: '',
  warranty: '6 meses',
  ...overrides,
});

describe('workOrderEnhancements', () => {
  it('evaluates SLA status for open and completed orders', () => {
    const overdue = getWorkOrderSlaStatus(
      makeWo({ status: 'En taller', estimatedExitDate: '2026-05-05' }),
      '2026-05-08'
    );
    expect(overdue.state).toBe('overdue');
    expect(overdue.daysDiff).toBe(3);

    const dueToday = getWorkOrderSlaStatus(
      makeWo({ status: 'Asignada', estimatedExitDate: '2026-05-08' }),
      '2026-05-08'
    );
    expect(dueToday.state).toBe('due_today');

    const onTrack = getWorkOrderSlaStatus(
      makeWo({ status: 'En taller', estimatedExitDate: '2026-05-12' }),
      '2026-05-08'
    );
    expect(onTrack.state).toBe('on_track');
    expect(onTrack.daysDiff).toBe(4);

    const completedLate = getWorkOrderSlaStatus(
      makeWo({
        status: 'Cerrada',
        estimatedExitDate: '2026-05-05',
        exitDate: '2026-05-07',
      }),
      '2026-05-08'
    );
    expect(completedLate.state).toBe('completed_late');
    expect(completedLate.daysDiff).toBe(2);
  });

  it('applies combined filters across status, workshop, unit, priority, date range, SLA, and query', () => {
    const list: WorkOrder[] = [
      makeWo({
        id: 'wo-1',
        code: 'OR-2026-001',
        ambulanceId: 'amb-1',
        workshopId: 'ws-1',
        priority: 'Crítica (Urgente)',
        status: 'En taller',
        entryDate: '2026-05-02',
        estimatedExitDate: '2026-05-05',
        partsUsed: [{ partId: 'p-1', partName: 'Alternador 180A', sku: 'ALT-180', quantity: 1 }],
      }),
      makeWo({
        id: 'wo-2',
        code: 'OR-2026-002',
        ambulanceId: 'amb-2',
        workshopId: 'ws-2',
        priority: 'Media',
        status: 'Cerrada',
        entryDate: '2026-05-10',
        title: 'Sirena sin sonido',
      }),
    ];

    expect(
      filterWorkOrders(
        list,
        { ...DEFAULT_WORK_ORDER_FILTERS, status: 'Con retraso (SLA)' },
        ambulances,
        workshops,
        '2026-05-08'
      ).map((w) => w.id)
    ).toEqual(['wo-1']);

    const combined = {
      ...DEFAULT_WORK_ORDER_FILTERS,
      workshopId: 'ws-1',
      ambulanceId: 'amb-1',
      priority: 'Crítica (Urgente)' as const,
      dateFrom: '2026-05-01',
      dateTo: '2026-05-05',
      query: 'ALT-180',
    };
    expect(countActiveWorkOrderFilters(combined)).toBe(6);
    expect(
      filterWorkOrders(list, combined, ambulances, workshops, '2026-05-08').map((w) => w.id)
    ).toEqual(['wo-1']);

    expect(
      filterWorkOrders(
        list,
        { ...DEFAULT_WORK_ORDER_FILTERS, query: '5678-XYZ' },
        ambulances,
        workshops,
        '2026-05-08'
      ).map((w) => w.id)
    ).toEqual(['wo-2']);
  });

  it('detects reincidence on the same ambulance within 90 days and ignores deleted or older orders', () => {
    const current = makeWo({
      id: 'wo-cur',
      code: 'OR-2026-010',
      ambulanceId: 'amb-1',
      workshopId: 'ws-1',
      entryDate: '2026-05-20',
      title: 'Fallo carga alternador',
      description: 'Batería descargada de nuevo',
    });

    const recentSimilar = makeWo({
      id: 'wo-prev',
      code: 'OR-2026-004',
      ambulanceId: 'amb-1',
      workshopId: 'ws-1',
      status: 'Cerrada',
      entryDate: '2026-04-20',
      exitDate: '2026-04-25',
      title: 'Sustitución alternador motor',
      description: 'Reparación carga batería',
    });

    const deletedPrev = makeWo({
      id: 'wo-del',
      ambulanceId: 'amb-1',
      entryDate: '2026-05-01',
      deletedAt: '2026-05-02T10:00:00Z',
    });

    const tooOld = makeWo({
      id: 'wo-old',
      ambulanceId: 'amb-1',
      entryDate: '2025-11-01',
      exitDate: '2025-11-05',
      title: 'Alternador',
    });

    const matches = detectWorkOrderReincidence(
      current,
      [current, recentSimilar, deletedPrev, tooOld],
      workshops,
      '2026-05-20'
    );

    expect(matches).toHaveLength(1);
    expect(matches[0].previousWo.id).toBe('wo-prev');
    expect(matches[0].sameWorkshop).toBe(true);
    expect(matches[0].daysAgo).toBe(25);
    expect(matches[0].sharedKeywords).toContain('alternador');
  });

  it('reopens a closed work order cleanly with timeline entry and builds legacy fallback timeline', () => {
    const closed = makeWo({
      id: 'wo-closed',
      status: 'Cerrada',
      exitDate: '2026-05-05',
      completedAt: '2026-05-05',
      workshopReport: 'Se cambió correa',
    });

    const legacyTimeline = buildDisplayWorkOrderTimeline(closed);
    expect(legacyTimeline.length).toBe(2);
    expect(legacyTimeline[1].action).toBe('Orden cerrada');

    const reopened = buildReopenedWorkOrder(
      closed,
      'En taller',
      'Vuelve a chirriar la correa en garantía',
      'Encargado de Flota',
      '2026-05-12T09:30:00.000Z'
    );

    expect(reopened.status).toBe('En taller');
    expect(reopened.exitDate).toBeUndefined();
    expect(reopened.completedAt).toBeUndefined();
    expect(reopened.reopenedAt).toBe('2026-05-12');
    expect(reopened.reopenReason).toBe('Vuelve a chirriar la correa en garantía');
    expect(reopened.updatedAt).toBe('2026-05-12T09:30:00.000Z');
    expect(reopened.timeline?.[reopened.timeline.length - 1]?.action).toBe(
      'Orden reabierta'
    );

    const appended = appendWorkOrderTimelineEvent(reopened.timeline, {
      by: 'Encargado de Flota',
      action: 'Datos editados',
      detail: 'Prioridad cambiada a Crítica',
      at: '2026-05-12T10:00:00.000Z',
    });
    expect(appended).toHaveLength(2);
    expect(buildDisplayWorkOrderTimeline({ ...reopened, timeline: appended })).toHaveLength(2);
  });
});
