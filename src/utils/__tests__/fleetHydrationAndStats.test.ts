import { describe, expect, it } from 'vitest';
import {
  getNextWorkOrderCode,
  mergePreservingLocalDocFiles,
  normalizeAmbulanceStatus,
  normalizeWorkOrderStatus,
} from '../fleetHydration';
import { computeWorkshopStats } from '../workshopStats';
import { Ambulance, ExternalWorkshop, WorkOrder } from '../../types';
import { INITIAL_AMBULANCES } from '../../initialData';

describe('fleetHydration', () => {
  it('normalizes legacy ambulance and work order statuses', () => {
    expect(normalizeAmbulanceStatus('Activa')).toBe('Disponible');
    expect(normalizeAmbulanceStatus('En Taller')).toBe('En taller');
    expect(normalizeAmbulanceStatus('Baja')).toBe('Fuera de servicio');

    expect(normalizeWorkOrderStatus('Pendiente')).toBe('Reportada');
    expect(normalizeWorkOrderStatus('Esperando Repuestos')).toBe('Asignada');
    expect(normalizeWorkOrderStatus('En Reparación')).toBe('En taller');
    expect(normalizeWorkOrderStatus('Reparada')).toBe('Reparada');
    expect(normalizeWorkOrderStatus('Cerrada')).toBe('Cerrada');
  });

  it('generates sequential OR-YYYY-NNN codes per year', () => {
    const existing = [
      { code: 'OR-2026-004' },
      { code: 'OR-2026-012' },
      { code: 'OR-2025-099' },
    ] as WorkOrder[];

    expect(getNextWorkOrderCode(existing, 2026)).toBe('OR-2026-013');
    expect(getNextWorkOrderCode(existing, 2027)).toBe('OR-2027-001');
  });

  it('preserves local base64 document files when remote strips fileDataUrl', () => {
    const baseAmb: Ambulance = {
      ...INITIAL_AMBULANCES[0],
      documents: [
        {
          id: 'doc-itv',
          type: 'ITV',
          number: '123',
          issueDate: '2026-01-01',
          expiryDate: '2027-01-01',
          fileName: 'itv.pdf',
          fileDataUrl: 'data:application/pdf;base64,AAAA',
        },
      ],
    };
    const remoteAmb: Ambulance = {
      ...baseAmb,
      documents: [
        {
          id: 'doc-itv',
          type: 'ITV',
          number: '123',
          issueDate: '2026-01-01',
          expiryDate: '2027-01-01',
          fileName: 'itv.pdf',
          hasStoredFile: true,
        },
      ],
    };

    const merged = mergePreservingLocalDocFiles([remoteAmb], [baseAmb]);
    expect(merged[0].documents?.[0].fileDataUrl).toBe('data:application/pdf;base64,AAAA');
  });
});

describe('computeWorkshopStats', () => {
  const workshops: ExternalWorkshop[] = [
    {
      id: 'ws-slow',
      name: 'Taller Lento',
      contactPerson: 'A',
      phone: '1',
      email: 'a@b.es',
      specialty: 'Mecánica General',
      zone: 'Norte',
      notes: '',
    },
    {
      id: 'ws-fast',
      name: 'Taller Rápido',
      contactPerson: 'B',
      phone: '2',
      email: 'b@b.es',
      specialty: 'Electricidad y Prioritarios',
      zone: 'Sur',
      notes: '',
    },
  ];

  const orders: WorkOrder[] = [
    {
      id: 'wo-1',
      code: 'OR-2026-001',
      ambulanceId: 'amb-1',
      workshopId: 'ws-slow',
      type: 'Correctivo (Avería)',
      priority: 'Alta',
      status: 'Cerrada',
      title: 'Alternador',
      description: '',
      reportedBy: 'Encargado',
      createdAt: '2026-10-01',
      entryDate: '2026-10-01',
      exitDate: '2026-10-11',
      mileageAtEntry: 100000,
      partsUsed: [],
      workshopReport: 'OK',
      warranty: '6 meses',
    },
    {
      id: 'wo-2',
      code: 'OR-2026-002',
      ambulanceId: 'amb-1',
      workshopId: 'ws-slow',
      type: 'Correctivo (Avería)',
      priority: 'Alta',
      status: 'En taller',
      title: 'Reincidencia alternador',
      description: '',
      reportedBy: 'Encargado',
      createdAt: '2026-11-01',
      entryDate: '2026-11-01',
      exitDate: '2026-11-07',
      mileageAtEntry: 102000,
      partsUsed: [],
      workshopReport: '',
      warranty: '6 meses',
    },
    {
      id: 'wo-3',
      code: 'OR-2026-003',
      ambulanceId: 'amb-2',
      workshopId: 'ws-fast',
      type: 'Correctivo (Avería)',
      priority: 'Media',
      status: 'Cerrada',
      title: 'Sirena',
      description: '',
      reportedBy: 'Encargado',
      createdAt: '2026-11-10',
      entryDate: '2026-11-10',
      exitDate: '2026-11-12',
      mileageAtEntry: 80000,
      partsUsed: [],
      workshopReport: 'OK',
      warranty: '6 meses',
    },
  ];

  it('ranks fastest workshop first and detects <= 90 day repeat returns', () => {
    const nowMs = Date.parse('2026-12-08T12:00:00.000Z');
    const stats = computeWorkshopStats(workshops, orders, nowMs);

    expect(stats[0].workshop.id).toBe('ws-fast');
    expect(stats[0].avgDowntimeDays).toBe(2);
    expect(stats[0].completionRate).toBe(100);
    expect(stats[0].repeatReturnCount).toBe(0);

    expect(stats[1].workshop.id).toBe('ws-slow');
    expect(stats[1].avgDowntimeDays).toBe(8);
    expect(stats[1].activeOrdersCount).toBe(1);
    expect(stats[1].completionRate).toBe(50);
    expect(stats[1].repeatReturnCount).toBe(1);
  });
});
