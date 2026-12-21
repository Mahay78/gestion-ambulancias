import { describe, expect, it } from 'vitest';
import {
  collectAutoSharedBoardItems,
  createSharedBoardNotice,
  partitionAndSortSharedBoard,
  softDeleteSharedBoardNotice,
  toggleSharedBoardNoticeDone,
  toggleSharedBoardNoticePin,
} from '../sharedBoard';
import { mergeCollectionBidirectionalWithStats } from '../syncMerge';
import {
  Ambulance,
  FleetChecklist,
  PreventiveSchedule,
  SparePart,
  WorkOrder,
} from '../../types';

describe('sharedBoard notices (Tablón Común)', () => {
  it('orders pending notices with pinned first, then urgent, then newest, and hides soft-deleted items', () => {
    const normalOld = createSharedBoardNotice({
      text: 'Comprar cinta americana',
      category: 'Falta material / Compra',
      urgent: false,
      createdBy: 'Operador',
      nowIso: '2026-12-21T08:00:00.000Z',
    });
    const urgentItem = createSharedBoardNotice({
      text: 'Falta fusible 30A para AMB-04',
      category: 'Falta material / Compra',
      urgent: true,
      ambulanceId: 'amb-4',
      createdBy: 'Encargado (Fran)',
      nowIso: '2026-12-21T08:10:00.000Z',
    });
    const pinnedItem = createSharedBoardNotice({
      text: 'Taller DieselSur cierra a las 15:00 el viernes',
      category: 'Taller / Gestión',
      urgent: false,
      pinned: true,
      createdBy: 'Encargado (Tania)',
      nowIso: '2026-12-21T07:00:00.000Z',
    });
    const deletedItem = softDeleteSharedBoardNotice(
      createSharedBoardNotice({
        text: 'Nota borrada',
        category: 'General',
        urgent: true,
        createdBy: 'Operador',
        nowIso: '2026-12-21T09:00:00.000Z',
      }),
      '2026-12-21T09:05:00.000Z'
    );

    const { pending, resolved } = partitionAndSortSharedBoard([
      normalOld,
      urgentItem,
      pinnedItem,
      deletedItem,
    ]);

    expect(resolved).toHaveLength(0);
    expect(pending.map((n) => n.id)).toEqual([
      pinnedItem.id,
      urgentItem.id,
      normalOld.id,
    ]);
  });

  it('toggles done, reopens, pins, and preserves tombstones across bidirectional sync merges', () => {
    const n1 = createSharedBoardNotice({
      text: 'Faltan bombillas H7 en nave',
      category: 'Falta material / Compra',
      urgent: true,
      createdBy: 'Operador',
      nowIso: '2026-12-21T08:00:00.000Z',
    });

    const doneN1 = toggleSharedBoardNoticeDone(
      n1,
      true,
      'Encargado (Andrés)',
      'Compradas 10 uds.',
      '2026-12-21T09:00:00.000Z'
    );
    expect(doneN1.done).toBe(true);
    expect(doneN1.doneBy).toBe('Encargado (Andrés)');
    expect(doneN1.resolutionNote).toBe('Compradas 10 uds.');

    const pinned = toggleSharedBoardNoticePin(doneN1, '2026-12-21T09:05:00.000Z');
    expect(pinned.pinned).toBe(true);

    const reopened = toggleSharedBoardNoticeDone(
      pinned,
      false,
      'Encargado (Fran)',
      undefined,
      '2026-12-21T09:10:00.000Z'
    );
    expect(reopened.done).toBe(false);
    expect(reopened.doneBy).toBeUndefined();

    // Sync merge keeps newer remote deletion tombstone over older local version
    const deletedRemote = softDeleteSharedBoardNotice(
      reopened,
      '2026-12-21T09:20:00.000Z'
    );
    const mergeRes = mergeCollectionBidirectionalWithStats(
      [reopened],
      [deletedRemote]
    );
    const { pending } = partitionAndSortSharedBoard(mergeRes.merged);
    expect(pending).toHaveLength(0);
  });

  it('automatically collects missing warehouse stock, onboard dotación, open faults, expiring docs, overdue preventives, and open work orders', () => {
    const ambulances: Ambulance[] = [
      {
        id: 'amb-1',
        code: 'AMB-01',
        plate: '1234-ABC',
        brand: 'Mercedes',
        model: 'Sprinter',
        year: 2022,
        vin: 'WDB9076351P000001',
        fuelType: 'Diésel',
        notes: '',
        type: 'SVA (UVI Móvil)',
        status: 'Disponible',
        mileage: 150500,
        lastServiceDate: '2026-06-01',
        lastServiceMileage: 135000,
        itvExpiry: '2026-12-25', // vence en 4 días
        sanitaryCertExpiry: '2027-06-01',
        insuranceExpiry: '2027-06-01',
        baseLocation: 'Base Central',
        onboardParts: [
          {
            partId: 'p-1',
            partName: 'Bombilla H7',
            requiredQty: 2,
            currentQty: 0,
            status: 'Falta',
          },
        ],
      },
    ];

    const spareParts: SparePart[] = [
      {
        id: 'p-1',
        sku: 'H7-01',
        name: 'Bombilla H7 12V',
        category: 'Eléctrico y Prioritarios',
        compatibleModels: ['Sprinter'],
        stockQuantity: 0,
        minStockAlert: 4,
        warehouseLocation: 'Estantería A1',
        supplier: 'Recambios Isla',
        isVehicleOnboardStandard: true,
      },
      {
        id: 'p-2',
        sku: 'OIL-01',
        name: 'Aceite 5W30',
        category: 'Filtros y Lubricantes',
        compatibleModels: ['Sprinter'],
        stockQuantity: 10,
        minStockAlert: 2,
        warehouseLocation: 'Estantería B2',
        supplier: 'Recambios Isla',
        isVehicleOnboardStandard: false,
      },
    ];

    const checklists: FleetChecklist[] = [
      {
        id: 'chk-1',
        ambulanceId: 'amb-1',
        date: '2026-12-21',
        inspectorName: 'Operador',
        mileageAtInspection: 150500,
        overallUrgency: 'Prioritaria',
        generalObservations: 'Revisar puerta',
        workshopStatus: 'Pendiente de Asignar Taller',
        missingParts: [],
        items: [
          {
            id: 'i-1',
            section: 'Neumáticos y Carrocería',
            label: 'Cierre puerta lateral',
            status: 'Avería',
            comment: 'No encaja bien',
          },
        ],
      },
    ];

    const workOrders: WorkOrder[] = [
      {
        id: 'wo-1',
        code: 'OR-2026-050',
        ambulanceId: 'amb-1',
        workshopId: 'ws-1',
        type: 'Correctivo (Avería)',
        priority: 'Alta',
        status: 'En taller',
        title: 'Alternador',
        description: 'No carga batería',
        reportedBy: 'Fran',
        createdAt: '2026-12-18',
        entryDate: '2026-12-18',
        estimatedExitDate: '2026-12-20', // SLA vencido
        mileageAtEntry: 150000,
        partsUsed: [],
        workshopReport: '',
        warranty: '6 meses',
      },
    ];

    const preventiveSchedules: PreventiveSchedule[] = [
      {
        id: 'prev-1',
        ambulanceId: 'amb-1',
        title: 'Revisión 150.000 km',
        category: 'Aceite y Filtros',
        intervalKm: 15000,
        lastDoneDate: '2026-06-01',
        lastDoneKm: 135000,
        nextDueKm: 150000, // VENCIDO (km actual 150500)
        nextDueDate: '2027-01-15',
      },
    ];

    const autoItems = collectAutoSharedBoardItems({
      ambulances,
      spareParts,
      checklists,
      workOrders,
      preventiveSchedules,
      today: '2026-12-21',
    });

    const ids = autoItems.map((i) => i.id);
    expect(ids).toContain('auto-part-p-1');
    expect(ids).not.toContain('auto-part-p-2'); // stock suficiente
    expect(ids).toContain('auto-onboard-amb-1-p-1');
    expect(ids).toContain('auto-chk-chk-1-i-1');
    expect(ids).toContain('auto-wo-wo-1');
    expect(ids).toContain('auto-doc-amb-1-ITV');
    expect(ids).toContain('auto-prev-prev-1');

    // Los urgentes deben aparecer antes que los no urgentes
    const firstNonUrgentIdx = autoItems.findIndex((i) => !i.urgent);
    const lastUrgentIdx = autoItems.map((i) => i.urgent).lastIndexOf(true);
    if (firstNonUrgentIdx !== -1) {
      expect(lastUrgentIdx).toBeLessThan(firstNonUrgentIdx);
    }
  });
});
