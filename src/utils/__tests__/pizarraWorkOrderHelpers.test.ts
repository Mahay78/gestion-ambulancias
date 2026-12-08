import { describe, expect, it } from 'vitest';
import {
  appendItemsToWorkOrderDescription,
  computeWorkshopSuggestionForItems,
  getWorkOrderDaysOpen,
  isWorkshopBulkSelectable,
} from '../pizarraWorkOrderHelpers';
import { ExternalWorkshop, WorkOrder } from '../../types';

const sampleWorkshops: ExternalWorkshop[] = [
  {
    id: 'ws-gen',
    name: 'Taller General',
    specialty: 'Mecánica General',
    phone: '600111222',
    email: 'general@taller.es',
    zone: 'Polígono 1',
    contactPerson: 'Carlos',
    notes: '',
  },
  {
    id: 'ws-elec',
    name: 'AutoElectricidad Norte',
    specialty: 'Electricidad y Prioritarios',
    phone: '600333444',
    email: 'elec@taller.es',
    zone: 'Polígono 2',
    contactPerson: 'Ana',
    notes: '',
  },
  {
    id: 'ws-body',
    name: 'Carrocerías Sur',
    specialty: 'Chapa y Pintura',
    phone: '600555666',
    email: 'chapa@taller.es',
    zone: 'Polígono 3',
    contactPerson: 'Luis',
    notes: '',
  },
];

describe('pizarraWorkOrderHelpers', () => {
  it('excludes legal docs, onboard dotación, and existing orders from bulk workshop selection', () => {
    expect(isWorkshopBulkSelectable('Checklist / Parte')).toBe(true);
    expect(isWorkshopBulkSelectable('Preventivo')).toBe(true);
    expect(isWorkshopBulkSelectable('Carrocería')).toBe(true);
    expect(isWorkshopBulkSelectable('Neumáticos / Batería')).toBe(true);
    expect(isWorkshopBulkSelectable('Documento')).toBe(false);
    expect(isWorkshopBulkSelectable('Dotación')).toBe(false);
    expect(isWorkshopBulkSelectable('Orden Taller')).toBe(false);
  });

  it('calculates work order open days accurately', () => {
    expect(
      getWorkOrderDaysOpen(
        { entryDate: '2026-12-08', createdAt: '2026-12-08', status: 'En taller' },
        '2026-12-08'
      )
    ).toBe(0);
    expect(
      getWorkOrderDaysOpen(
        { entryDate: '2026-12-04', createdAt: '2026-12-04', status: 'En taller' },
        '2026-12-08'
      )
    ).toBe(4);
    expect(
      getWorkOrderDaysOpen(
        {
          entryDate: '2026-12-01',
          exitDate: '2026-12-03',
          createdAt: '2026-12-01',
          status: 'Cerrada',
        },
        '2026-12-08'
      )
    ).toBe(2);
  });

  it('appends new breakdowns to an existing work order description with continuous numbering', () => {
    const updated = appendItemsToWorkOrderDescription(
      '1. Frenos delanteros (Chirría al frenar)',
      [{ title: 'Batería auxiliar baja', detail: '11.8V' }],
      '2026-12-08'
    );
    expect(updated).toContain('1. Frenos delanteros (Chirría al frenar)');
    expect(updated).toContain('--- Añadido desde Pizarra (2026-12-08) ---');
    expect(updated).toContain('2. Batería auxiliar baja (11.8V)');
  });

  it('auto-suggests priority, workshop specialty, and highlights matching active warranty', () => {
    const triageOnly = computeWorkshopSuggestionForItems(
      ['Fallo alternador y batería auxiliar baja'],
      sampleWorkshops,
      'amb-1',
      120000,
      []
    );
    expect(triageOnly.priority).toBe('Alta');
    expect(triageOnly.workshopId).toBe('ws-elec');
    expect(triageOnly.matchingWarranty).toBeUndefined();

    const today = new Date().toISOString().split('T')[0];
    const recentWarrantyWo: WorkOrder = {
      id: 'wo-prev',
      code: 'OT-2026-009',
      ambulanceId: 'amb-1',
      workshopId: 'ws-gen',
      type: 'Incidencia / Checklist',
      priority: 'Alta',
      status: 'Cerrada',
      title: 'Sustitución frenos delanteros',
      description: 'Pastillas y discos delanteros',
      reportedBy: 'Encargado',
      createdAt: today,
      entryDate: today,
      exitDate: today,
      completedAt: today,
      mileageAtEntry: 118000,
      partsUsed: [],
      workshopReport: 'Pastillas sustituidas',
      warranty: '6 meses / 10.000 km',
    };

    const withWarranty = computeWorkshopSuggestionForItems(
      ['Ruido en frenos delanteros al frenar'],
      sampleWorkshops,
      'amb-1',
      120000,
      [recentWarrantyWo]
    );
    expect(withWarranty.priority).toBe('Crítica (Urgente)');
    expect(withWarranty.matchingWarranty?.workOrder.code).toBe('OT-2026-009');
    expect(withWarranty.workshopId).toBe('ws-gen');
  });
});
