import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildFullFleetAiContext,
  buildMailtoShareUrl,
  buildWhatsAppShareUrl,
  draftWorkshopMessageWithAi,
  generateShiftSummaryForWhatsApp,
  parseAiCopilotResponse,
  parseLocalActionIntent,
} from '../aiCopilot';
import type { FleetContextData } from '../aiAssistant';

const createMemoryStorage = () => {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
};

const sampleCtx: FleetContextData = {
  ambulances: [
    {
      id: 'amb-4',
      code: 'AMB-04',
      plate: '1234ABC',
      brand: 'Mercedes',
      model: 'Sprinter',
      year: 2023,
      vin: 'VIN04',
      type: 'SVB (Soporte Vital Básico)',
      status: 'Disponible',
      mileage: 140000,
      baseLocation: 'Base Central',
      fuelType: 'Diésel + AdBlue',
      itvExpiry: '2026-12-15',
      sanitaryCertExpiry: '2027-06-01',
      insuranceExpiry: '2027-06-01',
      lastServiceDate: '2026-10-01',
      lastServiceMileage: 130000,
      notes: '',
      onboardParts: [],
      boardTasks: [
        {
          id: 'bt-1',
          text: 'Revisar peldaño lateral',
          done: false,
          createdAt: '2026-12-07',
        },
      ],
    },
  ],
  workshops: [
    {
      id: 'ws-1',
      name: 'Talleres Gómez',
      contactPerson: 'Juan',
      phone: '600123456',
      email: 'juan@gomez.es',
      specialty: 'Mecánica General',
      zone: 'Norte',
      notes: '',
    },
  ],
  workOrders: [
    {
      id: 'wo-15',
      code: 'OT-2026-015',
      ambulanceId: 'amb-4',
      workshopId: 'ws-1',
      type: 'Correctivo (Avería)',
      priority: 'Alta',
      status: 'En taller',
      title: 'Ruido frenos delanteros',
      description: 'Pastillas desgastadas',
      reportedBy: 'Encargado',
      createdAt: '2026-12-04',
      entryDate: '2026-12-04',
      mileageAtEntry: 140000,
      partsUsed: [],
      workshopReport: '',
      warranty: 'Pendiente de confirmar por taller',
    },
  ],
  checklists: [],
  preventiveSchedules: [
    {
      id: 'ps-1',
      ambulanceId: 'amb-4',
      category: 'Aceite y Filtros',
      title: 'Cambio de aceite 15.000 km',
      intervalKm: 15000,
      lastDoneKm: 126000,
      nextDueKm: 141000,
      lastDoneDate: '2026-08-01',
      nextDueDate: '2026-12-20',
    },
  ],
  spareParts: [
    {
      id: 'sp-oil',
      name: 'Filtro de Aceite Sprinter',
      sku: 'FO-SPR-01',
      category: 'Filtros y Lubricantes',
      stockQuantity: 4,
      minStockAlert: 5,
      warehouseLocation: 'Estantería A1',
      compatibleModels: ['Sprinter'],
      supplier: 'Recambios Norte',
      isVehicleOnboardStandard: false,
    },
  ],
};

describe('aiCopilot', () => {
  beforeEach(() => {
    (
      globalThis as unknown as {
        localStorage: ReturnType<typeof createMemoryStorage>;
      }
    ).localStorage = createMemoryStorage();
  });

  it('builds full fleet context including preventives, board notes, workshop ranking, and stock', () => {
    const context = buildFullFleetAiContext(sampleCtx, '2026-12-08');
    expect(context).toContain('AMB-04(1234ABC');
    expect(context).toContain('OT-2026-015');
    expect(context).toContain('Cambio de aceite 15.000 km');
    expect(context).toContain('Revisar peldaño lateral');
    expect(context).toContain('Talleres Gómez');
    expect(context).toContain('Filtro de Aceite Sprinter');
  });

  it('parses and validates proposed actions from Gemini responses and strips action code fence', () => {
    const raw = `He preparado la orden para Talleres Gómez.
\`\`\`action
{"type":"create_work_order","ambulance":"AMB-04","workshop":"Gómez","title":"Pérdida de refrigerante","priority":"Crítica (Urgente)","initialStatus":"En taller"}
\`\`\``;
    const parsed = parseAiCopilotResponse(raw, sampleCtx);
    expect(parsed.text).toBe('He preparado la orden para Talleres Gómez.');
    expect(parsed.proposedAction?.type).toBe('create_work_order');
    if (parsed.proposedAction?.type === 'create_work_order') {
      expect(parsed.proposedAction.ambulanceId).toBe('amb-4');
      expect(parsed.proposedAction.workshopId).toBe('ws-1');
      expect(parsed.proposedAction.requiresManager).toBe(true);
      expect(parsed.proposedAction.initialStatus).toBe('En taller');
    }

    const attachRaw = `Listo para descontar del almacén.
\`\`\`action
{"type":"attach_part_to_wo","workOrder":"OT-2026-015","part":"FO-SPR-01","quantity":2}
\`\`\``;
    const parsedAttach = parseAiCopilotResponse(attachRaw, sampleCtx);
    expect(parsedAttach.proposedAction?.type).toBe('attach_part_to_wo');
    if (parsedAttach.proposedAction?.type === 'attach_part_to_wo') {
      expect(parsedAttach.proposedAction.partId).toBe('sp-oil');
      expect(parsedAttach.proposedAction.quantity).toBe(2);
    }
  });

  it('detects offline local action intents for Pizarra notes and mileage updates', () => {
    const noteAction = parseLocalActionIntent(
      'Apunta en Pizarra de AMB-04 que pierde agua por el radiador',
      sampleCtx
    );
    expect(noteAction?.type).toBe('add_pizarra_note');
    if (noteAction?.type === 'add_pizarra_note') {
      expect(noteAction.ambulanceId).toBe('amb-4');
      expect(noteAction.text).toBe('pierde agua por el radiador');
    }

    const kmAction = parseLocalActionIntent(
      'Actualiza AMB-04 a 145.200 km',
      sampleCtx
    );
    expect(kmAction?.type).toBe('update_mileage');
    if (kmAction?.type === 'update_mileage') {
      expect(kmAction.mileage).toBe(145200);
    }
  });

  it('generates offline fallback shift summary and workshop messages cleanly', async () => {
    const shift = await generateShiftSummaryForWhatsApp(sampleCtx, '2026-12-08');
    expect(shift.provider).toBe('local-free');
    expect(shift.text).toContain('PARTE DE TURNO FLOTA');
    expect(shift.text).toContain('OT-2026-015');

    const msg = await draftWorkshopMessageWithAi({
      wo: sampleCtx.workOrders[0],
      amb: sampleCtx.ambulances[0],
      ws: sampleCtx.workshops[0],
      mode: 'retraso',
      today: '2026-12-08',
    });
    expect(msg.provider).toBe('local-free');
    expect(msg.text).toContain('4 días');
    expect(msg.text).toContain('OT-2026-015');
  });

  it('detects Tablón Común actions offline (pass unit, add notice, complete notice)', () => {
    const ctxWithBoard: FleetContextData = {
      ...sampleCtx,
      sharedBoard: [
        {
          id: 'bn-1',
          text: 'Faltan electrodos adulto en almacén',
          category: 'Falta material / Compra',
          urgent: true,
          pinned: false,
          done: false,
          createdAt: '2026-12-08',
          createdBy: 'Fran',
        },
      ],
    };

    const sendUnit = parseLocalActionIntent('Pasa AMB-04 al tablón', ctxWithBoard);
    expect(sendUnit?.type).toBe('send_unit_to_board');

    const addNotice = parseLocalActionIntent(
      'Apunta en el tablón urgente: comprar guantes nitrilo M',
      ctxWithBoard
    );
    expect(addNotice?.type).toBe('add_board_notice');
    if (addNotice?.type === 'add_board_notice') {
      expect(addNotice.urgent).toBe(true);
      expect(addNotice.category).toBe('Falta material / Compra');
    }

    const doneNotice = parseLocalActionIntent(
      'Marca hecho en el tablón lo de electrodos',
      ctxWithBoard
    );
    expect(doneNotice?.type).toBe('complete_board_notice');
    if (doneNotice?.type === 'complete_board_notice') {
      expect(doneNotice.noticeId).toBe('bn-1');
    }
  });

  it('detects WhatsApp, Email, and status change intents offline and builds valid share URLs', () => {
    const ctxWithEmail: FleetContextData = {
      ...sampleCtx,
      defaultEmail: 'flota@ambulancias.es',
    };

    const waWorkshop = parseLocalActionIntent(
      'Manda un WhatsApp a Talleres Gómez por AMB-04',
      ctxWithEmail
    );
    expect(waWorkshop?.type).toBe('send_whatsapp');
    if (waWorkshop?.type === 'send_whatsapp') {
      expect(waWorkshop.phone).toBe('600123456');
      expect(waWorkshop.message).toContain('AMB-04');
      expect(buildWhatsAppShareUrl(waWorkshop.message, waWorkshop.phone)).toContain(
        'https://wa.me/34600123456?text='
      );
    }

    const emailHandover = parseLocalActionIntent(
      'Envía el parte de relevo por correo',
      ctxWithEmail
    );
    expect(emailHandover?.type).toBe('send_email');
    if (emailHandover?.type === 'send_email') {
      expect(emailHandover.to).toBe('flota@ambulancias.es');
      expect(buildMailtoShareUrl(emailHandover.to, emailHandover.subject, emailHandover.body)).toContain(
        'mailto:flota%40ambulancias.es?'
      );
    }

    const statusChange = parseLocalActionIntent(
      'Pon AMB-04 en taller',
      ctxWithEmail
    );
    expect(statusChange?.type).toBe('update_ambulance_status');
    if (statusChange?.type === 'update_ambulance_status') {
      expect(statusChange.status).toBe('En taller');
      expect(statusChange.requiresManager).toBe(true);
    }
  });

  it('parses Gemini JSON proposals for Tablón, Email, and WhatsApp actions', () => {
    const rawEmail = `Listo para enviar el correo al taller.
\`\`\`action
{"type":"send_email","recipientName":"Talleres Gómez","subject":"Consulta AMB-04","body":"¿Cuándo estará lista la AMB-04?"}
\`\`\``;
    const parsedEmail = parseAiCopilotResponse(rawEmail, sampleCtx);
    expect(parsedEmail.proposedAction?.type).toBe('send_email');
    if (parsedEmail.proposedAction?.type === 'send_email') {
      expect(parsedEmail.proposedAction.to).toBe('juan@gomez.es');
      expect(parsedEmail.proposedAction.subject).toBe('Consulta AMB-04');
    }

    const rawBoard = `Lo añado al tablón.
\`\`\`action
{"type":"add_board_notice","text":"Revisar camilla","category":"Aviso Flota","urgent":true,"ambulance":"AMB-04"}
\`\`\``;
    const parsedBoard = parseAiCopilotResponse(rawBoard, sampleCtx);
    expect(parsedBoard.proposedAction?.type).toBe('add_board_notice');
    if (parsedBoard.proposedAction?.type === 'add_board_notice') {
      expect(parsedBoard.proposedAction.ambulanceId).toBe('amb-4');
      expect(parsedBoard.proposedAction.urgent).toBe(true);
    }
  });
});
