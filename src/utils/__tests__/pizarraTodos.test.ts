import { describe, expect, it } from 'vitest';
import { collectUnitTodos } from '../../components/PizarraView';
import { INITIAL_AMBULANCES } from '../../initialData';
import { FleetChecklist, PreventiveSchedule, WorkOrder } from '../../types';

describe('PizarraView collectUnitTodos', () => {
  it('collects expired documents, open work orders, unsent checklist faults, and sorts critical first', () => {
    const amb = {
      ...INITIAL_AMBULANCES[0],
      itvExpiry: '2026-11-01',
      documents: undefined,
      mileage: 120000,
      onboardParts: [
        {
          partId: 'p-1',
          partName: 'Chaleco reflectante',
          requiredQty: 2,
          currentQty: 1,
          status: 'Falta' as const,
        },
      ],
    };

    const workOrders: WorkOrder[] = [
      {
        id: 'wo-open',
        code: 'OR-2026-010',
        ambulanceId: amb.id,
        workshopId: 'ws-1',
        type: 'Correctivo (Avería)',
        priority: 'Crítica (Urgente)',
        status: 'En taller',
        title: 'Fallo frenos',
        description: '',
        reportedBy: 'Operador',
        createdAt: '2026-12-01',
        entryDate: '2026-12-01',
        mileageAtEntry: 120000,
        partsUsed: [],
        workshopReport: '',
        warranty: '6 meses',
      },
      {
        id: 'wo-closed',
        code: 'OR-2026-009',
        ambulanceId: amb.id,
        workshopId: 'ws-1',
        type: 'Preventivo',
        priority: 'Baja',
        status: 'Cerrada',
        title: 'Revisión cerrada',
        description: '',
        reportedBy: 'Encargado',
        createdAt: '2026-10-01',
        entryDate: '2026-10-01',
        exitDate: '2026-10-02',
        mileageAtEntry: 115000,
        partsUsed: [],
        workshopReport: 'OK',
        warranty: '6 meses',
      },
    ];

    const checklists: FleetChecklist[] = [
      {
        id: 'chk-1',
        ambulanceId: amb.id,
        date: '2026-12-05',
        inspectorName: 'Operador 1',
        mileageAtInspection: 120000,
        overallUrgency: 'Prioritaria',
        items: [
          {
            id: 'i-sent',
            section: 'Motor y Niveles',
            label: 'Fuga aceite',
            status: 'Avería',
            comment: 'Ya enviada',
          },
          {
            id: 'i-pending',
            section: 'Electricidad, Baterías y Prioritarios',
            label: 'Puente LED',
            status: 'Avería',
            comment: 'No enciende',
          },
        ],
        sentItemIds: ['i-sent'],
        missingParts: [],
        generalObservations: '',
        workshopStatus: 'Pendiente de Asignar Taller',
      },
    ];

    const schedules: PreventiveSchedule[] = [
      {
        id: 'prev-1',
        ambulanceId: amb.id,
        category: 'Aceite y Filtros',
        title: 'Cambio de aceite',
        lastDoneDate: '2026-06-01',
        nextDueKm: 121000,
      },
    ];

    const todos = collectUnitTodos(
      amb,
      workOrders,
      checklists,
      schedules,
      '2026-12-08'
    );

    expect(todos.some((t) => t.category === 'Documento' && t.urgency === 'critical')).toBe(true);
    expect(todos.some((t) => t.id === 'wo-wo-open')).toBe(true);
    expect(todos.some((t) => t.id === 'wo-wo-closed')).toBe(false);
    expect(todos.some((t) => t.checklistItemId === 'i-pending')).toBe(true);
    expect(todos.some((t) => t.checklistItemId === 'i-sent')).toBe(false);
    expect(todos.some((t) => t.category === 'Preventivo')).toBe(true);
    expect(todos.some((t) => t.category === 'Dotación')).toBe(true);

    // Critical items must appear before warning/info items
    const urgencies = todos.map((t) => t.urgency);
    const firstNonCritical = urgencies.findIndex((u) => u !== 'critical');
    if (firstNonCritical !== -1) {
      expect(urgencies.slice(firstNonCritical).includes('critical')).toBe(false);
    }
  });
});
