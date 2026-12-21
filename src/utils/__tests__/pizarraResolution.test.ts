import { describe, expect, it } from 'vitest';
import { FleetChecklist } from '../../types';
import { resolveChecklistItemsInPlace } from '../pizarraResolution';

const buildChecklist = (overrides: Partial<FleetChecklist> = {}): FleetChecklist => ({
  id: 'chk-test-1',
  ambulanceId: 'amb-1',
  date: '2026-12-21',
  inspectorName: 'Andrés',
  mileageAtInspection: 120000,
  overallUrgency: 'Prioritaria',
  generalObservations: 'Dos incidencias detectadas',
  workshopStatus: 'Pendiente de Asignar Taller',
  missingParts: [],
  items: [
    {
      id: 'item-luz',
      section: 'Electricidad, Baterías y Prioritarios',
      label: 'Luz de cruce derecha',
      status: 'Avería',
      comment: 'Fundida',
    },
    {
      id: 'item-freno',
      section: 'Frenos, Dirección y Suspensión',
      label: 'Pastillas de freno',
      status: 'Avería',
      comment: 'Ruido al frenar',
    },
  ],
  ...overrides,
});

describe('resolveChecklistItemsInPlace (independent resolution without workshop)', () => {
  it('resolves a single fault item independently while keeping sibling faults open', () => {
    const chk = buildChecklist();
    const res = resolveChecklistItemsInPlace(
      chk,
      ['item-luz'],
      'Bombilla cambiada en campa',
      'Encargado (Fran)',
      '2026-12-21',
      '2026-12-21T11:15:00.000Z'
    );

    expect(res.resolvedCount).toBe(1);
    expect(res.autoClosed).toBe(false);
    expect(res.updatedChecklist.workshopStatus).toBe('Pendiente de Asignar Taller');

    const luz = res.updatedChecklist.items.find((i) => i.id === 'item-luz');
    const freno = res.updatedChecklist.items.find((i) => i.id === 'item-freno');
    expect(luz?.status).toBe('OK');
    expect(luz?.comment).toContain('Bombilla cambiada en campa');
    expect(freno?.status).toBe('Avería');
  });

  it('auto-closes the checklist when the last remaining fault is resolved without workshop', () => {
    const chk = buildChecklist({
      items: [
        {
          id: 'item-luz',
          section: 'Electricidad, Baterías y Prioritarios',
          label: 'Luz de cruce derecha',
          status: 'Avería',
          comment: 'Fundida',
        },
      ],
    });

    const res = resolveChecklistItemsInPlace(
      chk,
      ['item-luz'],
      'Sustituida en el momento',
      'Encargado (Fran)',
      '2026-12-21',
      '2026-12-21T11:20:00.000Z'
    );

    expect(res.resolvedCount).toBe(1);
    expect(res.autoClosed).toBe(true);
    expect(res.updatedChecklist.workshopStatus).toBe('Cerrada / Resuelta');
    expect(res.updatedChecklist.closedAt).toBe('2026-12-21');
    expect(res.updatedChecklist.closedBy).toBe('Encargado (Fran)');
    expect(res.updatedChecklist.closingResolution).toBe('Sustituida en el momento');
  });

  it('transitions to Orden Externa Creada if other items of the same checklist are already in workshop', () => {
    const chk = buildChecklist({
      sentItemIds: ['item-freno'],
    });

    const res = resolveChecklistItemsInPlace(
      chk,
      ['item-luz'],
      'Bombilla cambiada sin taller',
      'Operador',
      '2026-12-21',
      '2026-12-21T11:25:00.000Z'
    );

    expect(res.resolvedCount).toBe(1);
    expect(res.autoClosed).toBe(false);
    expect(res.updatedChecklist.workshopStatus).toBe('Orden Externa Creada');
  });
});
