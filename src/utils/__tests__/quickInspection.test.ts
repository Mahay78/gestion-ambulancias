import { describe, expect, it } from 'vitest';
import {
  buildQuickInspectionChecklist,
  createInitialQuickInspectionItems,
  getLastInspectionSummary,
} from '../../constants/quickInspectionTemplate';
import { FleetChecklist } from '../../types';

describe('quickInspectionTemplate', () => {
  it('builds an Archivada / OK checklist when all 10 items are OK', () => {
    const items = createInitialQuickInspectionItems();
    expect(items).toHaveLength(10);

    const chk = buildQuickInspectionChecklist({
      ambulanceId: 'amb-1',
      date: '2026-12-08',
      inspectorName: 'Encargado de Flota',
      mileageAtInspection: 145200,
      items,
      immobilizeUnit: false,
    });

    expect(chk.workshopStatus).toBe('Archivada / OK');
    expect(chk.overallUrgency).toBe('Normal');
    expect(chk.photos).toEqual([]);
    expect(chk.generalObservations).toContain('[REVISIÓN RÁPIDA CAMPA]');
  });

  it('routes faults to Pizarra with Pendiente de Asignar Taller, photos, and immobilization urgency', () => {
    const items = createInitialQuickInspectionItems();
    items[1].status = 'Avería';
    items[1].comment = 'Pedal blando';
    items[1].photoUrl = 'data:image/jpeg;base64,fake';
    items[5].status = 'Observación';
    items[5].comment = 'Escobilla derecha gastada';

    const chk = buildQuickInspectionChecklist({
      ambulanceId: 'amb-2',
      date: '2026-12-08',
      inspectorName: 'Operador de Flota',
      mileageAtInspection: 98000,
      items,
      immobilizeUnit: true,
      generalNote: 'Revisada en campa norte',
    });

    expect(chk.workshopStatus).toBe('Pendiente de Asignar Taller');
    expect(chk.overallUrgency).toBe('Inmovilización Inmediata');
    expect(chk.photos).toEqual(['data:image/jpeg;base64,fake']);
    expect(chk.generalObservations).toContain('2 punto(s) detectado(s)');
    expect(chk.generalObservations).toContain('Revisada en campa norte');
  });

  it('computes the latest inspection summary per ambulance', () => {
    const okItems = createInitialQuickInspectionItems();
    const older: FleetChecklist = {
      id: 'c1',
      ...buildQuickInspectionChecklist({
        ambulanceId: 'amb-1',
        date: '2026-12-01',
        inspectorName: 'Operador',
        mileageAtInspection: 100000,
        items: okItems,
        immobilizeUnit: false,
      }),
    };
    const newer: FleetChecklist = {
      id: 'c2',
      ...buildQuickInspectionChecklist({
        ambulanceId: 'amb-1',
        date: '2026-12-06',
        inspectorName: 'Encargado',
        mileageAtInspection: 101000,
        items: okItems,
        immobilizeUnit: false,
      }),
    };

    const summary = getLastInspectionSummary('amb-1', [older, newer], '2026-12-08');
    expect(summary).toEqual({
      date: '2026-12-06',
      daysAgo: 2,
      hadFaults: false,
      inspectorName: 'Encargado',
    });
    expect(getLastInspectionSummary('amb-99', [older, newer], '2026-12-08')).toBeNull();
  });
});
