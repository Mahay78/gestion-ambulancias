import {
  Ambulance,
  AmbulanceStatus,
  DocumentType,
  ExternalWorkshop,
  SharedBoardCategory,
  SparePart,
  WorkOrder,
  WorkOrderPriority,
} from '../types';
import type { FleetContextData } from './aiAssistant';
import { getSavedGeminiFreeKey } from './aiAssistant';
import { collectAllDocumentAlerts } from './expiryAlerts';
import { getLocalDateString } from './dateUtils';
import {
  ActiveWarrantyMatch,
  detectActiveWarranties,
} from './warrantyDetector';
import { computeWorkshopStats } from './workshopStats';
import { getWorkOrderDaysOpen } from './pizarraWorkOrderHelpers';

export type AiProposedAction =
  | {
      type: 'add_pizarra_note';
      requiresManager: false;
      ambulanceId: string;
      ambulanceCode: string;
      text: string;
      summary: string;
    }
  | {
      type: 'update_mileage';
      requiresManager: false;
      ambulanceId: string;
      ambulanceCode: string;
      mileage: number;
      summary: string;
    }
  | {
      type: 'create_work_order';
      requiresManager: true;
      ambulanceId: string;
      ambulanceCode: string;
      workshopId: string;
      workshopName: string;
      title: string;
      priority: WorkOrderPriority;
      initialStatus: 'Asignada' | 'En taller';
      summary: string;
    }
  | {
      type: 'attach_part_to_wo';
      requiresManager: true;
      workOrderId: string;
      workOrderCode: string;
      partId: string;
      partName: string;
      quantity: number;
      summary: string;
    }
  | {
      type: 'close_work_order';
      requiresManager: true;
      workOrderId: string;
      workOrderCode: string;
      ambulanceCode: string;
      workshopReport: string;
      warranty: string;
      markAvailable: boolean;
      summary: string;
    }
  | {
      type: 'add_board_notice';
      requiresManager: false;
      text: string;
      category: SharedBoardCategory;
      urgent: boolean;
      ambulanceId?: string;
      ambulanceCode?: string;
      summary: string;
    }
  | {
      type: 'send_unit_to_board';
      requiresManager: false;
      ambulanceId: string;
      ambulanceCode: string;
      summary: string;
    }
  | {
      type: 'complete_board_notice';
      requiresManager: false;
      noticeId: string;
      noticeText: string;
      summary: string;
    }
  | {
      type: 'update_ambulance_status';
      requiresManager: true;
      ambulanceId: string;
      ambulanceCode: string;
      status: AmbulanceStatus;
      summary: string;
    }
  | {
      type: 'restock_vehicle_part';
      requiresManager: false;
      ambulanceId: string;
      ambulanceCode: string;
      partId: string;
      partName: string;
      quantity: number;
      summary: string;
    }
  | {
      type: 'send_whatsapp';
      requiresManager: false;
      recipientName: string;
      phone?: string;
      message: string;
      summary: string;
    }
  | {
      type: 'send_email';
      requiresManager: false;
      recipientName: string;
      to: string;
      subject: string;
      body: string;
      summary: string;
    };

export const normalizeSpanishPhone = (raw?: string): string => {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    return `34${digits}`;
  }
  return digits;
};

export const buildWhatsAppShareUrl = (message: string, phone?: string): string => {
  const cleanPhone = normalizeSpanishPhone(phone);
  const encoded = encodeURIComponent(message);
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
};

export const buildMailtoShareUrl = (
  to: string,
  subject: string,
  body: string
): string => {
  const params = new URLSearchParams();
  if (subject.trim()) params.set('subject', subject.trim());
  if (body.trim()) params.set('body', body.trim());
  return `mailto:${encodeURIComponent(to.trim())}?${params.toString()}`;
};

export const buildShoppingListSummary = (ctx: FleetContextData): string => {
  const lowStock = ctx.spareParts.filter(
    (p) => p.stockQuantity <= p.minStockAlert
  );
  const boardBuys = (ctx.sharedBoard || []).filter(
    (n) =>
      !n.done &&
      !n.deletedAt &&
      (n.category === 'Falta material / Compra' ||
        /falta|comprar|pedir|material|dotaci[oó]n/i.test(n.text))
  );
  const onboardMissing = ctx.ambulances.flatMap((a) =>
    (a.onboardParts || [])
      .filter((p) => p.currentQty < p.requiredQty || p.status === 'Falta')
      .map((p) => `${p.partName} (${a.code}: ${p.currentQty}/${p.requiredQty})`)
  );

  const lines: string[] = [
    `🛒 *LISTA DE COMPRA Y REPOSICIÓN — AMBU-LZFLOTA (${getLocalDateString()})*`,
  ];

  if (boardBuys.length > 0) {
    lines.push('', `📢 *Apuntado en Tablón Común (${boardBuys.length}):*`);
    boardBuys.slice(0, 15).forEach((n) => {
      const amb = n.ambulanceId
        ? ctx.ambulances.find((a) => a.id === n.ambulanceId)
        : undefined;
      lines.push(`• ${n.urgent ? '🚨 ' : ''}${amb ? `[${amb.code}] ` : ''}${n.text}`);
    });
  }

  if (lowStock.length > 0) {
    lines.push('', `📦 *Almacén bajo mínimo (${lowStock.length}):*`);
    lowStock.slice(0, 15).forEach((p) => {
      const needed = Math.max(1, p.minStockAlert * 2 - p.stockQuantity);
      lines.push(
        `• ${p.name} — Quedan ${p.stockQuantity} (mín. ${p.minStockAlert} · pedir aprox. ${needed} uds.)`
      );
    });
  }

  if (onboardMissing.length > 0) {
    lines.push('', `🚑 *Dotación faltante en unidades (${onboardMissing.length}):*`);
    onboardMissing.slice(0, 15).forEach((item) => lines.push(`• ${item}`));
  }

  if (boardBuys.length === 0 && lowStock.length === 0 && onboardMissing.length === 0) {
    lines.push('', '✅ No hay compras ni reposiciones pendientes ahora mismo.');
  }

  return lines.join('\n');
};

export const buildLocalShiftHandoverText = (ctx: FleetContextData): string => {
  const today = getLocalDateString();
  const avail = ctx.ambulances.filter((a) => a.status === 'Disponible').length;
  const inShop = ctx.ambulances.filter((a) => a.status === 'En taller');
  const out = ctx.ambulances.filter((a) => a.status === 'Fuera de servicio');
  const openOrders = ctx.workOrders.filter((w) => w.status !== 'Cerrada');
  const docAlerts = collectAllDocumentAlerts(ctx.ambulances).filter(
    (a) => a.daysRemaining <= 15
  );
  const pendingBoard = (ctx.sharedBoard || []).filter(
    (n) => !n.done && !n.deletedAt
  );
  const urgentBoard = pendingBoard.filter((n) => n.urgent);

  const lines: string[] = [
    `🚑 *PARTE DE RELEVO — AMBU-LZFLOTA (${today})*`,
    `• Operativas: *${avail}/${ctx.ambulances.length}* disponibles · ${inShop.length} en taller · ${out.length} fuera de servicio`,
  ];

  if (inShop.length > 0) {
    lines.push('', `🔧 *En taller (${inShop.length}):*`);
    inShop.forEach((a) => {
      const wo = openOrders.find((w) => w.ambulanceId === a.id);
      const ws = wo ? ctx.workshops.find((s) => s.id === wo.workshopId) : undefined;
      const days = wo ? getWorkOrderDaysOpen(wo, today) : 0;
      lines.push(
        `• *${a.code}* (${a.plate})${ws ? ` — ${ws.name}` : ''}${wo ? ` · ${wo.title} (${days}d)` : ''}`
      );
    });
  }

  if (pendingBoard.length > 0) {
    lines.push(
      '',
      `📢 *Tablón Común (${pendingBoard.length} pendientes${urgentBoard.length ? `, ${urgentBoard.length} urgentes` : ''}):*`
    );
    pendingBoard.slice(0, 8).forEach((n) => {
      const amb = n.ambulanceId
        ? ctx.ambulances.find((a) => a.id === n.ambulanceId)
        : undefined;
      lines.push(`• ${n.urgent ? '🚨 ' : ''}${amb ? `[${amb.code}] ` : ''}${n.text}`);
    });
  }

  if (docAlerts.length > 0) {
    lines.push('', `📄 *ITV / Documentación ≤15 días (${docAlerts.length}):*`);
    docAlerts.slice(0, 6).forEach((d) => {
      lines.push(
        `• *${d.ambulanceCode}* — ${d.document.type}: ${
          d.daysRemaining < 0
            ? `VENCIDO hace ${Math.abs(d.daysRemaining)}d`
            : `vence en ${d.daysRemaining}d (${d.document.expiryDate})`
        }`
      );
    });
  }

  return lines.join('\n');
};

export interface DocumentOcrResult {
  ok: boolean;
  number?: string;
  issueDate?: string;
  expiryDate?: string;
  mileage?: number;
  summary?: string;
  error?: string;
}

export interface DashboardWarningDetected {
  name: string;
  severity: 'Avería' | 'Observación';
  quickItemId:
    | 'qi-niveles'
    | 'qi-frenos'
    | 'qi-neumaticos'
    | 'qi-luces'
    | 'qi-baterias'
    | 'qi-clima';
  note: string;
}

export interface DashboardClusterOcrResult {
  ok: boolean;
  mileage?: number;
  warnings: DashboardWarningDetected[];
  summary?: string;
  error?: string;
}

export type WorkshopMessageMode = 'estado' | 'garantia' | 'retraso';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

const callGemini = async (
  parts: Record<string, unknown>[],
  apiKey: string
): Promise<string> => {
  const res = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({ contents: [{ parts }] }),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const json = await res.json();
  const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!reply || typeof reply !== 'string') {
    throw new Error('Respuesta vacía de Gemini');
  }
  return reply;
};

const toInlineImagePart = (
  imageBase64DataUrl?: string
): Record<string, unknown> | null => {
  if (!imageBase64DataUrl || !imageBase64DataUrl.startsWith('data:image/')) {
    return null;
  }
  const [meta, data] = imageBase64DataUrl.split(',');
  const mimeMatch = meta.match(/data:(image\/[^;]+);/);
  if (!data || !mimeMatch) return null;
  return {
    inline_data: {
      mime_type: mimeMatch[1],
      data,
    },
  };
};

const extractJsonObject = (text: string): Record<string, unknown> | null => {
  const fenced = text.match(/```(?:json|action)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text.trim();
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

const normalizeToken = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const findAmbulanceRef = (
  ref: string | undefined,
  ambulances: Ambulance[]
): Ambulance | undefined => {
  if (!ref) return undefined;
  const norm = normalizeToken(ref);
  if (!norm) return undefined;
  return ambulances.find(
    (a) =>
      normalizeToken(a.id) === norm ||
      normalizeToken(a.code) === norm ||
      normalizeToken(a.plate) === norm ||
      normalizeToken(a.code).endsWith(norm)
  );
};

const findWorkshopRef = (
  ref: string | undefined,
  workshops: ExternalWorkshop[]
): ExternalWorkshop | undefined => {
  if (!ref) return workshops[0];
  const norm = normalizeToken(ref);
  return (
    workshops.find(
      (w) =>
        normalizeToken(w.id) === norm ||
        normalizeToken(w.name).includes(norm) ||
        norm.includes(normalizeToken(w.name))
    ) || workshops[0]
  );
};

const findWorkOrderRef = (
  ref: string | undefined,
  workOrders: WorkOrder[]
): WorkOrder | undefined => {
  if (!ref) return undefined;
  const norm = normalizeToken(ref);
  if (!norm) return undefined;
  return workOrders.find(
    (w) =>
      normalizeToken(w.id) === norm ||
      normalizeToken(w.code) === norm ||
      normalizeToken(w.code).endsWith(norm)
  );
};

const findSparePartRef = (
  ref: string | undefined,
  spareParts: SparePart[]
): SparePart | undefined => {
  if (!ref) return undefined;
  const norm = normalizeToken(ref);
  if (!norm) return undefined;
  return spareParts.find(
    (p) =>
      normalizeToken(p.id) === norm ||
      (p.sku && normalizeToken(p.sku) === norm) ||
      normalizeToken(p.name).includes(norm) ||
      norm.includes(normalizeToken(p.name))
  );
};

/**
 * Construye contexto operativo completo de la flota para que Gemini vea
 * preventivos, garantías, talleres con reincidencias, partes pendientes, notas de Pizarra y stock.
 */
export const buildFullFleetAiContext = (
  ctx: FleetContextData,
  today = getLocalDateString()
): string => {
  const docAlerts = collectAllDocumentAlerts(ctx.ambulances, today)
    .slice(0, 20)
    .map(
      (a) =>
        `${a.ambulanceCode}(${a.ambulancePlate}): ${a.document.type} ${
          a.daysRemaining < 0
            ? `VENCIDO ${Math.abs(a.daysRemaining)}d`
            : `en ${a.daysRemaining}d`
        }`
    );

  const openOrders = ctx.workOrders
    .filter((w) => w.status !== 'Cerrada')
    .slice(0, 20)
    .map((w) => {
      const amb = ctx.ambulances.find((a) => a.id === w.ambulanceId);
      const ws = ctx.workshops.find((s) => s.id === w.workshopId);
      const days = getWorkOrderDaysOpen(w, today);
      return `${w.code} ${amb?.code || ''} [${w.status}, ${w.priority}, ${days}d, ${ws?.name || 'Sin taller'}]: ${w.title}`;
    });

  const activeWarranties: string[] = [];
  ctx.ambulances.forEach((amb) => {
    const matches = detectActiveWarranties(
      amb.id,
      amb.mileage,
      ctx.workOrders,
      ctx.workshops
    );
    matches.slice(0, 2).forEach((m) => {
      activeWarranties.push(
        `${amb.code} ${m.workOrder.code} (${m.workshop?.name || 'Taller'}): ${m.workOrder.title} [${m.warrantyText}]`
      );
    });
  });

  const pendingChecklists = ctx.checklists
    .filter((c) => c.workshopStatus === 'Pendiente de Asignar Taller')
    .slice(0, 15)
    .map((c) => {
      const amb = ctx.ambulances.find((a) => a.id === c.ambulanceId);
      const faults = c.items
        .filter((i) => i.status !== 'OK')
        .map((i) => `${i.label}(${i.status})`)
        .slice(0, 4)
        .join(', ');
      return `${amb?.code || '?'} (${c.date}): ${faults || c.generalObservations}`;
    });

  const overduePreventives = ctx.preventiveSchedules
    .filter((ps) => {
      const amb = ctx.ambulances.find((a) => a.id === ps.ambulanceId);
      const remKm = ps.nextDueKm && amb ? ps.nextDueKm - amb.mileage : null;
      const diffDays = ps.nextDueDate
        ? Math.ceil(
            (new Date(`${ps.nextDueDate}T00:00:00`).getTime() -
              new Date(`${today}T00:00:00`).getTime()) /
              (1000 * 3600 * 24)
          )
        : null;
      return (
        (remKm !== null && remKm <= 2500) ||
        (diffDays !== null && diffDays <= 25)
      );
    })
    .slice(0, 20)
    .map((ps) => {
      const amb = ctx.ambulances.find((a) => a.id === ps.ambulanceId);
      return `${amb?.code || '?'}: ${ps.title} (km:${ps.nextDueKm || '-'}, fecha:${ps.nextDueDate || '-'})`;
    });

  const boardNotes = ctx.ambulances
    .flatMap((a) =>
      (a.boardTasks || [])
        .filter((t) => !t.done)
        .map((t) => `${a.code}: ${t.text}`)
    )
    .slice(0, 20);

  const tiresAndBatteries = ctx.ambulances
    .flatMap((a) => {
      const alerts: string[] = [];
      (a.tires || [])
        .filter((t) => t.treadDepthMm < 3)
        .forEach((t) => alerts.push(`${a.code} neumático ${t.label} ${t.treadDepthMm}mm`));
      if (a.batteries?.starterStatus && a.batteries.starterStatus !== 'OK') {
        alerts.push(`${a.code} bat. arranque ${a.batteries.starterStatus}`);
      }
      if (a.batteries?.auxStatus && a.batteries.auxStatus !== 'OK') {
        alerts.push(`${a.code} bat. aux ${a.batteries.auxStatus}`);
      }
      return alerts;
    })
    .slice(0, 15);

  const workshopStats = computeWorkshopStats(ctx.workshops, ctx.workOrders).map(
    (s) =>
      `${s.workshop.name}(${s.workshop.specialty}, tel:${s.workshop.phone || '-'}, email:${s.workshop.email || '-'}): ${s.totalOrders} OT, ${s.activeOrdersCount} abiertas, media ${s.avgDowntimeDays}d, ${s.repeatReturnCount} reincidencias <=90d`
  );

  const lowStock = ctx.spareParts
    .filter((p) => p.stockQuantity <= p.minStockAlert)
    .map((p) => `${p.name}(${p.sku || p.id}): ${p.stockQuantity}/${p.minStockAlert}`);

  const catalogSample = ctx.spareParts
    .slice(0, 30)
    .map((p) => `${p.name}[${p.sku || p.id}]:${p.stockQuantity}uds`);

  const pendingSharedBoard = (ctx.sharedBoard || [])
    .filter((n) => !n.done && !n.deletedAt)
    .slice(0, 20)
    .map((n) => {
      const amb = n.ambulanceId
        ? ctx.ambulances.find((a) => a.id === n.ambulanceId)
        : undefined;
      return `[${n.id}]${n.urgent ? '(URG)' : ''}${amb ? ` ${amb.code}` : ''}(${n.category}): ${n.text}`;
    });

  return `Eres el Agente IA Operativo de Ambu-lzflota (flota de ${ctx.ambulances.length} ambulancias, CERO campos económicos). Fecha hoy: ${today}. Correo asignado de la app: ${ctx.defaultEmail || 'no asignado'}. Responde en español, claro, práctico y breve.

DATOS ACTUALES DE LA FLOTA:
- Unidades (${ctx.ambulances.length}): ${ctx.ambulances
    .map((a) => `${a.code}(${a.plate},${a.status},${a.mileage}km,${a.baseLocation})`)
    .join('; ')}
- Alertas documentos (<=30d/vencidos): ${docAlerts.join('; ') || 'Ninguna'}
- Órdenes de taller abiertas (${openOrders.length}): ${openOrders.join('; ') || 'Ninguna'}
- Partes/Checklists pendientes de taller: ${pendingChecklists.join('; ') || 'Ninguno'}
- Preventivos vencidos/próximos: ${overduePreventives.join('; ') || 'Ninguno'}
- Garantías vigentes: ${activeWarranties.slice(0, 12).join('; ') || 'Ninguna'}
- Tablón Común pendiente (${pendingSharedBoard.length}): ${pendingSharedBoard.join('; ') || 'Vacío'}
- Notas pendientes en Pizarra: ${boardNotes.join('; ') || 'Ninguna'}
- Neumáticos/Baterías críticos: ${tiresAndBatteries.join('; ') || 'Ninguno'}
- Talleres Externos y contactos: ${workshopStats.join('; ') || 'Ninguno'}
- Repuestos bajo mínimos: ${lowStock.join('; ') || 'Ninguno'}
- Catálogo almacén disponible: ${catalogSample.join('; ') || 'Vacío'}

ACCIONES OPERATIVAS Y DE COMUNICACIÓN (OPCIONAL):
Si el usuario te pide ejecutar una acción concreta o enviar un correo/WhatsApp, responde primero brevemente explicando la propuesta y añade AL FINAL exactamente un bloque \`\`\`action con JSON válido de uno de estos formatos:
1) {"type":"add_pizarra_note","ambulance":"AMB-04","text":"Texto de la nota"}
2) {"type":"update_mileage","ambulance":"AMB-07","mileage":184500}
3) {"type":"create_work_order","ambulance":"AMB-04","workshop":"Nombre taller","title":"Motivo breve","priority":"Baja|Media|Alta|Crítica (Urgente)","initialStatus":"Asignada|En taller"}
4) {"type":"attach_part_to_wo","workOrder":"OT-2026-015","part":"Nombre o SKU","quantity":2}
5) {"type":"close_work_order","workOrder":"OT-2026-012","workshopReport":"Qué reparó el taller","warranty":"6 meses / 10.000 km","markAvailable":true}
6) {"type":"add_board_notice","text":"Falta material o aviso","category":"Falta material / Compra|Aviso Flota|Taller / Gestión|General","urgent":false,"ambulance":"AMB-04 (opcional)"}
7) {"type":"send_unit_to_board","ambulance":"AMB-04"}
8) {"type":"complete_board_notice","noticeId":"ID o texto clave del aviso"}
9) {"type":"update_ambulance_status","ambulance":"AMB-07","status":"Disponible|En taller|Fuera de servicio"}
10) {"type":"restock_vehicle_part","ambulance":"AMB-04","part":"Nombre o SKU","quantity":1}
11) {"type":"send_whatsapp","recipientName":"Nombre taller o equipo","phone":"teléfono si existe o vacío","message":"Texto completo listo para WhatsApp"}
12) {"type":"send_email","recipientName":"Nombre destinatario","to":"correo@destino.es","subject":"Asunto claro","body":"Cuerpo completo del correo"}
Si el usuario solo hace una pregunta de consulta o análisis, NO incluyas bloque \`\`\`action.`;
};

/**
 * Extrae y valida una posible acción propuesta por Gemini contra los datos reales de la flota.
 */
export const parseAiCopilotResponse = (
  rawText: string,
  ctx: FleetContextData
): { text: string; proposedAction?: AiProposedAction } => {
  const actionBlockMatch = rawText.match(/```action\s*([\s\S]*?)```/i);
  if (!actionBlockMatch) {
    return { text: rawText.trim() };
  }

  const cleanText = rawText.replace(actionBlockMatch[0], '').trim();
  const parsed = extractJsonObject(actionBlockMatch[0]);
  if (!parsed || typeof parsed.type !== 'string') {
    return { text: cleanText || rawText.trim() };
  }

  const validPriorities: WorkOrderPriority[] = [
    'Baja',
    'Media',
    'Alta',
    'Crítica (Urgente)',
  ];
  const validBoardCategories: SharedBoardCategory[] = [
    'Falta material / Compra',
    'Aviso Flota',
    'Taller / Gestión',
    'General',
  ];
  const validStatuses: AmbulanceStatus[] = [
    'Disponible',
    'En taller',
    'Fuera de servicio',
  ];

  if (parsed.type === 'add_pizarra_note') {
    const amb = findAmbulanceRef(String(parsed.ambulance || ''), ctx.ambulances);
    const note = String(parsed.text || '').trim();
    if (amb && note) {
      return {
        text: cleanText || `Propongo añadir esta nota en la Pizarra de **${amb.code}**:`,
        proposedAction: {
          type: 'add_pizarra_note',
          requiresManager: false,
          ambulanceId: amb.id,
          ambulanceCode: amb.code,
          text: note,
          summary: `Añadir nota en Pizarra de ${amb.code} (${amb.plate}): «${note}»`,
        },
      };
    }
  }

  if (parsed.type === 'update_mileage') {
    const amb = findAmbulanceRef(String(parsed.ambulance || ''), ctx.ambulances);
    const km = Math.round(Number(parsed.mileage));
    if (amb && !Number.isNaN(km) && km > 0) {
      return {
        text: cleanText || `Propongo actualizar el kilometraje de **${amb.code}**:`,
        proposedAction: {
          type: 'update_mileage',
          requiresManager: false,
          ambulanceId: amb.id,
          ambulanceCode: amb.code,
          mileage: km,
          summary: `Actualizar ${amb.code} (${amb.plate}) de ${amb.mileage.toLocaleString()} km → ${km.toLocaleString()} km`,
        },
      };
    }
  }

  if (parsed.type === 'create_work_order') {
    const amb = findAmbulanceRef(String(parsed.ambulance || ''), ctx.ambulances);
    const ws = findWorkshopRef(String(parsed.workshop || ''), ctx.workshops);
    const title = String(parsed.title || '').trim();
    const rawPrio = String(parsed.priority || 'Alta') as WorkOrderPriority;
    const priority = validPriorities.includes(rawPrio) ? rawPrio : 'Alta';
    const initialStatus =
      parsed.initialStatus === 'En taller' ? 'En taller' : 'Asignada';
    if (amb && ws && title) {
      return {
        text: cleanText || `Propongo crear una Orden Externa para **${amb.code}**:`,
        proposedAction: {
          type: 'create_work_order',
          requiresManager: true,
          ambulanceId: amb.id,
          ambulanceCode: amb.code,
          workshopId: ws.id,
          workshopName: ws.name,
          title,
          priority,
          initialStatus,
          summary: `Crear Orden Externa para ${amb.code} en ${ws.name} (${priority} • ${initialStatus}): «${title}»`,
        },
      };
    }
  }

  if (parsed.type === 'attach_part_to_wo') {
    const wo = findWorkOrderRef(String(parsed.workOrder || ''), ctx.workOrders);
    const part = findSparePartRef(String(parsed.part || ''), ctx.spareParts);
    const qty = Math.max(1, Math.round(Number(parsed.quantity) || 1));
    if (wo && part) {
      return {
        text:
          cleanText ||
          `Propongo descontar del almacén y vincular a **${wo.code}**:`,
        proposedAction: {
          type: 'attach_part_to_wo',
          requiresManager: true,
          workOrderId: wo.id,
          workOrderCode: wo.code,
          partId: part.id,
          partName: part.name,
          quantity: qty,
          summary: `Entregar ${qty}× ${part.name} desde almacén a la orden ${wo.code}`,
        },
      };
    }
  }

  if (parsed.type === 'close_work_order') {
    const wo = findWorkOrderRef(String(parsed.workOrder || ''), ctx.workOrders);
    if (wo && wo.status !== 'Cerrada') {
      const amb = ctx.ambulances.find((a) => a.id === wo.ambulanceId);
      const report = String(parsed.workshopReport || '').trim();
      const warranty =
        String(parsed.warranty || '').trim() || '6 meses / 10.000 km';
      const markAvailable = parsed.markAvailable !== false;
      return {
        text: cleanText || `Propongo cerrar la orden **${wo.code}**:`,
        proposedAction: {
          type: 'close_work_order',
          requiresManager: true,
          workOrderId: wo.id,
          workOrderCode: wo.code,
          ambulanceCode: amb?.code || '?',
          workshopReport: report || 'Reparación completada',
          warranty,
          markAvailable,
          summary: `Cerrar ${wo.code} (${amb?.code || '?'}) • Garantía: ${warranty}${
            markAvailable ? ' • Dejar Disponible' : ''
          }`,
        },
      };
    }
  }

  if (parsed.type === 'add_board_notice') {
    const text = String(parsed.text || '').trim();
    if (text) {
      const rawCat = String(parsed.category || 'Falta material / Compra') as SharedBoardCategory;
      const category = validBoardCategories.includes(rawCat)
        ? rawCat
        : 'Falta material / Compra';
      const urgent = Boolean(parsed.urgent);
      const amb = parsed.ambulance
        ? findAmbulanceRef(String(parsed.ambulance), ctx.ambulances)
        : undefined;
      return {
        text: cleanText || 'Propongo publicar este aviso en el **Tablón Común**:',
        proposedAction: {
          type: 'add_board_notice',
          requiresManager: false,
          text,
          category,
          urgent,
          ambulanceId: amb?.id,
          ambulanceCode: amb?.code,
          summary: `Publicar en Tablón Común${urgent ? ' (URGENTE)' : ''}${
            amb ? ` [${amb.code}]` : ''
          }: «${text}»`,
        },
      };
    }
  }

  if (parsed.type === 'send_unit_to_board') {
    const amb = findAmbulanceRef(String(parsed.ambulance || ''), ctx.ambulances);
    if (amb) {
      return {
        text:
          cleanText ||
          `Propongo pasar **${amb.code}** (${amb.plate}) al **Tablón Común** con su resumen de faltas:`,
        proposedAction: {
          type: 'send_unit_to_board',
          requiresManager: false,
          ambulanceId: amb.id,
          ambulanceCode: amb.code,
          summary: `Pasar ${amb.code} (${amb.plate}) al Tablón Común con sus pendientes`,
        },
      };
    }
  }

  if (parsed.type === 'complete_board_notice') {
    const needle = String(parsed.noticeId || parsed.text || '').trim().toLowerCase();
    const pending = (ctx.sharedBoard || []).filter((n) => !n.done && !n.deletedAt);
    const match = pending.find(
      (n) =>
        n.id.toLowerCase() === needle ||
        (needle.length >= 3 && n.text.toLowerCase().includes(needle))
    );
    if (match) {
      return {
        text: cleanText || 'Propongo marcar como **Hecho** este aviso del Tablón Común:',
        proposedAction: {
          type: 'complete_board_notice',
          requiresManager: false,
          noticeId: match.id,
          noticeText: match.text,
          summary: `Marcar como Hecho en Tablón: «${match.text.slice(0, 70)}»`,
        },
      };
    }
  }

  if (parsed.type === 'update_ambulance_status') {
    const amb = findAmbulanceRef(String(parsed.ambulance || ''), ctx.ambulances);
    const rawStatus = String(parsed.status || '') as AmbulanceStatus;
    if (amb && validStatuses.includes(rawStatus)) {
      return {
        text: cleanText || `Propongo cambiar el estado de **${amb.code}**:`,
        proposedAction: {
          type: 'update_ambulance_status',
          requiresManager: true,
          ambulanceId: amb.id,
          ambulanceCode: amb.code,
          status: rawStatus,
          summary: `Cambiar estado de ${amb.code} (${amb.plate}): ${amb.status} → ${rawStatus}`,
        },
      };
    }
  }

  if (parsed.type === 'restock_vehicle_part') {
    const amb = findAmbulanceRef(String(parsed.ambulance || ''), ctx.ambulances);
    const part = findSparePartRef(String(parsed.part || ''), ctx.spareParts);
    const qty = Math.max(1, Math.round(Number(parsed.quantity) || 1));
    if (amb && part) {
      return {
        text: cleanText || `Propongo reponer dotación a bordo de **${amb.code}**:`,
        proposedAction: {
          type: 'restock_vehicle_part',
          requiresManager: false,
          ambulanceId: amb.id,
          ambulanceCode: amb.code,
          partId: part.id,
          partName: part.name,
          quantity: qty,
          summary: `Reponer ${qty}× ${part.name} en ${amb.code} desde almacén`,
        },
      };
    }
  }

  if (parsed.type === 'send_whatsapp') {
    const message = String(parsed.message || '').trim();
    if (message) {
      const recipientName = String(parsed.recipientName || 'WhatsApp').trim();
      const ws = findWorkshopRef(recipientName, ctx.workshops);
      const phone = String(parsed.phone || ws?.phone || '').trim() || undefined;
      return {
        text: cleanText || `He redactado este mensaje de **WhatsApp** para **${recipientName}**:`,
        proposedAction: {
          type: 'send_whatsapp',
          requiresManager: false,
          recipientName,
          phone,
          message,
          summary: `Enviar WhatsApp a ${recipientName}${phone ? ` (${phone})` : ''}`,
        },
      };
    }
  }

  if (parsed.type === 'send_email') {
    const subject = String(parsed.subject || 'Ambu-lzflota').trim();
    const body = String(parsed.body || '').trim();
    const recipientName = String(parsed.recipientName || 'Destinatario').trim();
    const ws = findWorkshopRef(recipientName, ctx.workshops);
    const to = String(parsed.to || ws?.email || ctx.defaultEmail || '').trim();
    if (body) {
      return {
        text: cleanText || `He redactado este **correo electrónico** para **${recipientName}**:`,
        proposedAction: {
          type: 'send_email',
          requiresManager: false,
          recipientName,
          to,
          subject,
          body,
          summary: `Enviar correo a ${to || recipientName} · Asunto: «${subject}»`,
        },
      };
    }
  }

  return { text: cleanText || rawText.trim() };
};

/**
 * Fallback local offline para detectar comandos operativos y de comunicación sin API Key o sin cobertura.
 */
export const parseLocalActionIntent = (
  question: string,
  ctx: FleetContextData
): AiProposedAction | undefined => {
  const q = question.trim();
  const qLow = q.toLowerCase();
  const matchedAmb = ctx.ambulances.find(
    (a) =>
      qLow.includes(a.code.toLowerCase()) ||
      qLow.includes(a.plate.toLowerCase()) ||
      qLow.includes(a.plate.replace(/[^a-z0-9]/gi, '').toLowerCase())
  );
  const matchedWs = ctx.workshops.find((w) =>
    qLow.includes(w.name.toLowerCase())
  );

  // 1. Enviar por Correo (relevo, lista de compra, taller o dirección concreta)
  if (/(?:env[ií]a|manda|redacta|prepara|escribe)[\s\S]*?(?:correo|email|e-mail|mail)/i.test(q) || /(?:correo|email|mail)\s+(?:a|de|del|con)/i.test(q)) {
    const emailMatch = q.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
    const isHandover = /relevo|turno|resumen/i.test(q);
    const isShopping = /compra|pedido|stock|repuestos/i.test(q);

    if (isHandover) {
      const body = buildLocalShiftHandoverText(ctx);
      const to = emailMatch?.[0] || ctx.defaultEmail || '';
      return {
        type: 'send_email',
        requiresManager: false,
        recipientName: to || 'Equipo de Flota',
        to,
        subject: `Parte de Relevo Ambu-lzflota (${getLocalDateString()})`,
        body,
        summary: `Enviar Parte de Relevo por correo${to ? ` a ${to}` : ''}`,
      };
    }

    if (isShopping) {
      const body = buildShoppingListSummary(ctx);
      const to = emailMatch?.[0] || ctx.defaultEmail || '';
      return {
        type: 'send_email',
        requiresManager: false,
        recipientName: to || 'Compras / Almacén',
        to,
        subject: `Lista de Compra y Reposición Ambu-lzflota (${getLocalDateString()})`,
        body,
        summary: `Enviar Lista de Compra por correo${to ? ` a ${to}` : ''}`,
      };
    }

    if (matchedWs || emailMatch || matchedAmb) {
      const openWo = matchedAmb
        ? ctx.workOrders.find(
            (w) => w.ambulanceId === matchedAmb.id && w.status !== 'Cerrada'
          )
        : undefined;
      const ws =
        matchedWs ||
        (openWo ? ctx.workshops.find((w) => w.id === openWo.workshopId) : undefined);
      const to = emailMatch?.[0] || ws?.email || ctx.defaultEmail || '';
      const recipientName = ws?.name || to || 'Destinatario';
      const customMsgMatch = q.match(/(?:diciendo|con\s+texto|sobre|asunto|que)\s*:?\s*(.+)$/i);
      const subject = matchedAmb
        ? `Consulta unidad ${matchedAmb.code} (${matchedAmb.plate}) — Ambu-lzflota`
        : `Comunicación de Flota — Ambu-lzflota (${getLocalDateString()})`;
      const body = matchedAmb
        ? `Hola ${ws ? ws.name : ''},\n\nTe escribimos desde Ambu-lzflota respecto a la unidad ${matchedAmb.code} (${matchedAmb.plate}${
            openWo ? `, orden ${openWo.code}: ${openWo.title}` : ''
          }).\n\n${
            customMsgMatch?.[1]
              ? customMsgMatch[1].trim()
              : '¿Nos podrías confirmar estado actual y fecha estimada de entrega?'
          }\n\nUn saludo,\nGestión de Flota Ambu-lzflota`
        : customMsgMatch?.[1]?.trim() || buildLocalShiftHandoverText(ctx);

      return {
        type: 'send_email',
        requiresManager: false,
        recipientName,
        to,
        subject,
        body,
        summary: `Enviar correo a ${to || recipientName} · «${subject}»`,
      };
    }
  }

  // 2. Enviar por WhatsApp (relevo, lista de compra, taller o consulta de coche)
  if (/whatsapp|wasap|wsp/i.test(q)) {
    const isHandover = /relevo|turno|resumen/i.test(q);
    const isShopping = /compra|pedido|stock|repuestos/i.test(q);

    if (isHandover) {
      const message = buildLocalShiftHandoverText(ctx);
      return {
        type: 'send_whatsapp',
        requiresManager: false,
        recipientName: 'Equipo de Flota / Encargados',
        message,
        summary: 'Enviar Parte de Relevo por WhatsApp',
      };
    }

    if (isShopping) {
      const message = buildShoppingListSummary(ctx);
      return {
        type: 'send_whatsapp',
        requiresManager: false,
        recipientName: 'Compras / Proveedor',
        message,
        summary: 'Enviar Lista de Compra por WhatsApp',
      };
    }

    const openWo = matchedAmb
      ? ctx.workOrders.find(
          (w) => w.ambulanceId === matchedAmb.id && w.status !== 'Cerrada'
        )
      : undefined;
    const ws =
      matchedWs ||
      (openWo ? ctx.workshops.find((w) => w.id === openWo.workshopId) : undefined);
    const phone = ws?.phone || undefined;
    const recipientName = ws?.name || (matchedAmb ? `Seguimiento ${matchedAmb.code}` : 'WhatsApp');
    const message = matchedAmb
      ? `Hola${ws ? ` ${ws.name}` : ''}, desde Ambu-lzflota consultamos por la ambulancia *${matchedAmb.code}* (matrícula *${matchedAmb.plate}*)${
          openWo ? ` — Orden ${openWo.code}: ${openWo.title}` : ''
        }. ¿Cómo va y cuándo estimáis que podría estar lista? ¡Gracias!`
      : buildLocalShiftHandoverText(ctx);

    return {
      type: 'send_whatsapp',
      requiresManager: false,
      recipientName,
      phone,
      message,
      summary: `Enviar WhatsApp a ${recipientName}${phone ? ` (${phone})` : ''}`,
    };
  }

  // 3. Pasar coche al Tablón Común ("pasa AMB-04 al tablón", "manda la 4821 al tablón")
  if (matchedAmb && /(?:pasa|manda|env[ií]a|lleva|sube)[\s\S]*?tabl[oó]n/i.test(q)) {
    return {
      type: 'send_unit_to_board',
      requiresManager: false,
      ambulanceId: matchedAmb.id,
      ambulanceCode: matchedAmb.code,
      summary: `Pasar ${matchedAmb.code} (${matchedAmb.plate}) al Tablón Común con sus pendientes`,
    };
  }

  // 4. Marcar como Hecho / Cerrar aviso en Tablón Común
  if (/(?:marca|cierra|completa|hecho|quita)[\s\S]*?tabl[oó]n/i.test(q)) {
    const pending = (ctx.sharedBoard || []).filter((n) => !n.done && !n.deletedAt);
    const match = matchedAmb
      ? pending.find((n) => n.ambulanceId === matchedAmb.id || n.text.toLowerCase().includes(matchedAmb.code.toLowerCase()))
      : pending.find((n) => {
          const words = qLow
            .replace(/marca|cierra|completa|hecho|quita|como|en|el|la|de|del|tabl[oó]n|aviso/gi, '')
            .trim()
            .split(/\s+/)
            .filter((w) => w.length >= 4);
          return words.some((w) => n.text.toLowerCase().includes(w));
        });
    if (match) {
      return {
        type: 'complete_board_notice',
        requiresManager: false,
        noticeId: match.id,
        noticeText: match.text,
        summary: `Marcar como Hecho en Tablón: «${match.text.slice(0, 70)}»`,
      };
    }
  }

  // 5. Apuntar aviso nuevo en Tablón Común ("apunta en el tablón urgente: faltan electrodos")
  if (/(?:apunta|anota|pon|a[ñn]ade|publica)[\s\S]*?tabl[oó]n/i.test(q)) {
    const afterColon = q.match(/tabl[oó]n(?:\s+com[uú]n)?(?:\s+urgente)?(?:\s+(?:de|para)\s+[a-z0-9-]+)?(?:\s*(?:que|:|-)\s*)(.+)$/i);
    const fallbackText = q
      .replace(/^(?:apunta|anota|pon|a[ñn]ade|publica)\s+(?:en\s+)?(?:el\s+)?tabl[oó]n(?:\s+com[uú]n)?/i, '')
      .replace(/\burgente\b/i, '')
      .replace(/^[:\-\s]+/, '')
      .trim();
    const noticeText = (afterColon?.[1] || fallbackText).trim();
    if (noticeText.length >= 3) {
      const urgent = /urgente|cr[ií]tic|ya|hoy/i.test(q);
      const category: SharedBoardCategory = /falta|comprar|pedir|material|dotaci[oó]n|repuesto|guante|electrodo|ox[ií]geno/i.test(q)
        ? 'Falta material / Compra'
        : /taller|cita|itv|reparaci[oó]n/i.test(q)
        ? 'Taller / Gestión'
        : matchedAmb
        ? 'Aviso Flota'
        : 'General';
      return {
        type: 'add_board_notice',
        requiresManager: false,
        text: noticeText,
        category,
        urgent,
        ambulanceId: matchedAmb?.id,
        ambulanceCode: matchedAmb?.code,
        summary: `Publicar en Tablón Común${urgent ? ' (URGENTE)' : ''}${
          matchedAmb ? ` [${matchedAmb.code}]` : ''
        }: «${noticeText}»`,
      };
    }
  }

  if (!matchedAmb) return undefined;

  // 6. Cambiar estado de ambulancia ("pon AMB-07 disponible", "marca AMB-04 en taller")
  if (/(?:pon|marca|deja|cambia|pasa)/i.test(q)) {
    const statusMatch: AmbulanceStatus | null = /disponible|operativa/i.test(q)
      ? 'Disponible'
      : /en\s+taller/i.test(q)
      ? 'En taller'
      : /fuera\s+de\s+servicio|inmovilizada|baja/i.test(q)
      ? 'Fuera de servicio'
      : null;
    if (statusMatch && statusMatch !== matchedAmb.status) {
      return {
        type: 'update_ambulance_status',
        requiresManager: true,
        ambulanceId: matchedAmb.id,
        ambulanceCode: matchedAmb.code,
        status: statusMatch,
        summary: `Cambiar estado de ${matchedAmb.code} (${matchedAmb.plate}): ${matchedAmb.status} → ${statusMatch}`,
      };
    }
  }

  // 7. Reponer dotación a bordo desde almacén ("repón 2 electrodos en AMB-04")
  if (/(?:rep[oó]n|reponer|sube|carga|entrega)/i.test(q)) {
    const matchedPart = ctx.spareParts.find(
      (p) =>
        qLow.includes(p.name.toLowerCase()) ||
        (p.sku && qLow.includes(p.sku.toLowerCase()))
    );
    if (matchedPart) {
      const qtyMatch = q.match(/\b(\d{1,2})\b/);
      const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 1;
      return {
        type: 'restock_vehicle_part',
        requiresManager: false,
        ambulanceId: matchedAmb.id,
        ambulanceCode: matchedAmb.code,
        partId: matchedPart.id,
        partName: matchedPart.name,
        quantity: qty,
        summary: `Reponer ${qty}× ${matchedPart.name} en ${matchedAmb.code} desde almacén`,
      };
    }
  }

  // 8. Ej: "apunta en pizarra de AMB-04 que pierde agua"
  const noteMatch = q.match(
    /(?:apunta|anota|a[ñn]ade\s+nota|pon\s+en\s+pizarra)[\s\S]*?(?:que\s+|:\s*)(.+)$/i
  );
  if (noteMatch && noteMatch[1].trim().length >= 3) {
    const noteText = noteMatch[1].trim();
    return {
      type: 'add_pizarra_note',
      requiresManager: false,
      ambulanceId: matchedAmb.id,
      ambulanceCode: matchedAmb.code,
      text: noteText,
      summary: `Añadir nota en Pizarra de ${matchedAmb.code} (${matchedAmb.plate}): «${noteText}»`,
    };
  }

  // 9. Ej: "actualiza AMB-07 a 184.500 km"
  if (/(?:km|kil[oó]metros?)/i.test(q) && /(?:pon|actualiza|sube|marca)/i.test(q)) {
    const kmMatch = q.match(/(\d{2,3}(?:[.,]\d{3})+|\d{4,7})\s*km/i);
    if (kmMatch) {
      const km = parseInt(kmMatch[1].replace(/[.,]/g, ''), 10);
      if (!Number.isNaN(km) && km > 0) {
        return {
          type: 'update_mileage',
          requiresManager: false,
          ambulanceId: matchedAmb.id,
          ambulanceCode: matchedAmb.code,
          mileage: km,
          summary: `Actualizar ${matchedAmb.code} (${matchedAmb.plate}) a ${km.toLocaleString()} km`,
        };
      }
    }
  }

  return undefined;
};

/**
 * OCR con Gemini Vision para extraer número y fechas de ITV, Seguro, CTS o Ficha Técnica.
 */
export const readVehicleDocumentWithAi = async (
  imageDataUrl: string,
  docType: DocumentType
): Promise<DocumentOcrResult> => {
  const apiKey = getSavedGeminiFreeKey();
  if (!apiKey) {
    return {
      ok: false,
      error:
        'Configura tu API Key de Gemini (en Asistente IA o Firebase) para leer documentos con cámara.',
    };
  }
  const imgPart = toInlineImagePart(imageDataUrl);
  if (!imgPart) {
    return {
      ok: false,
      error: 'Sube una imagen (JPG/PNG) del documento para leerla con IA.',
    };
  }

  try {
    const prompt = `Analiza esta imagen de un documento de vehículo tipo "${docType}" (España).
Extrae SOLO los datos claramente visibles y responde ÚNICAMENTE con un objeto JSON válido con esta estructura:
{
  "number": "número de póliza, certificado, informe o bastidor si aparece, o cadena vacía",
  "issueDate": "YYYY-MM-DD fecha de expedición/inspección si aparece, o cadena vacía",
  "expiryDate": "YYYY-MM-DD fecha de validez/caducidad/próxima ITV si aparece, o cadena vacía",
  "mileage": número entero de kilómetros si aparece (ej. 142500) o null,
  "summary": "resumen muy breve de 1 línea de lo detectado"
}`;

    const reply = await callGemini([{ text: prompt }, imgPart], apiKey);
    const parsed = extractJsonObject(reply);
    if (!parsed) {
      return { ok: false, error: 'No se pudieron interpretar fechas claras en la imagen.' };
    }
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    const issueDate =
      typeof parsed.issueDate === 'string' && isoRe.test(parsed.issueDate.trim())
        ? parsed.issueDate.trim()
        : undefined;
    const expiryDate =
      typeof parsed.expiryDate === 'string' && isoRe.test(parsed.expiryDate.trim())
        ? parsed.expiryDate.trim()
        : undefined;
    const number =
      typeof parsed.number === 'string' && parsed.number.trim()
        ? parsed.number.trim()
        : undefined;
    const mileage =
      typeof parsed.mileage === 'number' && parsed.mileage > 0
        ? Math.round(parsed.mileage)
        : undefined;

    return {
      ok: true,
      number,
      issueDate,
      expiryDate,
      mileage,
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary.trim()
          : 'Datos leídos del documento',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `No se pudo leer con Gemini (${err.message}).`
          : 'Error al consultar Gemini Vision.',
    };
  }
};

/**
 * Lectura con Gemini Vision de cuadro de instrumentos: kilometraje y testigos encendidos.
 */
export const readDashboardClusterWithAi = async (
  imageDataUrl: string
): Promise<DashboardClusterOcrResult> => {
  const apiKey = getSavedGeminiFreeKey();
  if (!apiKey) {
    return {
      ok: false,
      warnings: [],
      error:
        'Configura tu API Key de Gemini (en Asistente IA o Firebase) para leer el cuadro con cámara.',
    };
  }
  const imgPart = toInlineImagePart(imageDataUrl);
  if (!imgPart) {
    return {
      ok: false,
      warnings: [],
      error: 'Imagen no válida. Haz una foto clara al salpicadero.',
    };
  }

  try {
    const prompt = `Analiza esta foto del cuadro de instrumentos / salpicadero de una ambulancia.
1) Lee el cuentakilómetros total (odómetro principal en km, número entero).
2) Detecta cualquier testigo de avería o aviso encendido (motor/check engine, AdBlue, FAP/DPF, aceite, refrigerante, ABS, frenos, presión neumáticos TPMS, batería, luces fundidas, airbag). Ignora testigos verdes/azules informativos normales (luces de cruce, intermitente normal).
Responde ÚNICAMENTE con un objeto JSON válido:
{
  "mileage": número entero o null,
  "warnings": [
    {
      "name": "nombre del testigo",
      "severity": "Avería" o "Observación",
      "quickItemId": uno de "qi-niveles" | "qi-frenos" | "qi-neumaticos" | "qi-luces" | "qi-baterias" | "qi-clima",
      "note": "descripción corta para el checklist"
    }
  ],
  "summary": "resumen de 1 línea"
}`;

    const reply = await callGemini([{ text: prompt }, imgPart], apiKey);
    const parsed = extractJsonObject(reply);
    if (!parsed) {
      return {
        ok: false,
        warnings: [],
        error: 'No se pudo leer el cuadro en la foto. Prueba con menos reflejos.',
      };
    }

    const allowedIds = new Set([
      'qi-niveles',
      'qi-frenos',
      'qi-neumaticos',
      'qi-luces',
      'qi-baterias',
      'qi-clima',
    ]);
    const rawWarnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
    const warnings: DashboardWarningDetected[] = rawWarnings
      .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
      .map((w) => {
        const rawId = String(w.quickItemId || 'qi-niveles');
        const quickItemId = (
          allowedIds.has(rawId) ? rawId : 'qi-niveles'
        ) as DashboardWarningDetected['quickItemId'];
        const severity: 'Avería' | 'Observación' =
          w.severity === 'Observación' ? 'Observación' : 'Avería';
        return {
          name: String(w.name || 'Testigo en cuadro'),
          severity,
          quickItemId,
          note: String(w.note || w.name || 'Testigo encendido en salpicadero'),
        };
      });

    const mileage =
      typeof parsed.mileage === 'number' && parsed.mileage > 0
        ? Math.round(parsed.mileage)
        : undefined;

    return {
      ok: true,
      mileage,
      warnings,
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary.trim()
          : mileage
          ? `Lectura: ${mileage.toLocaleString()} km`
          : 'Cuadro analizado',
    };
  } catch (err) {
    return {
      ok: false,
      warnings: [],
      error:
        err instanceof Error
          ? `Error al analizar el cuadro (${err.message}).`
          : 'Error al consultar Gemini Vision.',
    };
  }
};

/**
 * Construye el resumen de cambio de turno listo para WhatsApp (usa Gemini si hay clave, con fallback local instantáneo).
 */
export const generateShiftSummaryForWhatsApp = async (
  ctx: FleetContextData,
  today = getLocalDateString()
): Promise<{ text: string; provider: 'gemini-free' | 'local-free' }> => {
  const avail = ctx.ambulances.filter((a) => a.status === 'Disponible');
  const inShop = ctx.ambulances.filter((a) => a.status === 'En taller');
  const out = ctx.ambulances.filter((a) => a.status === 'Fuera de servicio');
  const docCritical = collectAllDocumentAlerts(ctx.ambulances, today).filter(
    (a) => a.level === 'expired' || a.level === 'days7' || a.level === 'days15'
  );
  const openWos = ctx.workOrders.filter((w) => w.status !== 'Cerrada');

  const localDraft = [
    `🚑 *PARTE DE TURNO FLOTA — ${today}*`,
    `✅ *Disponibles:* ${avail.length}/${ctx.ambulances.length}`,
    `🛠️ *En taller:* ${inShop.length} | ⛔ *Fuera de servicio:* ${out.length}`,
    ``,
    out.length > 0
      ? `🚨 *Inmovilizadas:*\n${out.map((a) => `• ${a.code} (${a.plate})`).join('\n')}`
      : null,
    openWos.length > 0
      ? `🔧 *Órdenes en taller (${openWos.length}):*\n${openWos
          .slice(0, 8)
          .map((w) => {
            const amb = ctx.ambulances.find((a) => a.id === w.ambulanceId);
            const ws = ctx.workshops.find((s) => s.id === w.workshopId);
            const days = getWorkOrderDaysOpen(w, today);
            return `• ${amb?.code || '?'} (${w.code}) — ${ws?.name || 'Taller'} [${w.status} • ${days}d]: ${w.title}`;
          })
          .join('\n')}`
      : `🔧 *Órdenes en taller:* Ninguna abierta`,
    docCritical.length > 0
      ? `📄 *Documentación urgente (≤15d / vencida):*\n${docCritical
          .slice(0, 6)
          .map(
            (a) =>
              `• ${a.ambulanceCode}: ${a.document.type} (${
                a.daysRemaining < 0
                  ? `VENCIDA ${Math.abs(a.daysRemaining)}d`
                  : `${a.daysRemaining}d`
              })`
          )
          .join('\n')}`
      : null,
  ]
    .filter(Boolean)
    .join('\n\n');

  const apiKey = getSavedGeminiFreeKey();
  if (!apiKey) {
    return { text: localDraft, provider: 'local-free' };
  }

  try {
    const prompt = `Redacta un parte de cambio de turno profesional, muy claro y conciso para enviar por WhatsApp al equipo de flota de ambulancias (usa formato WhatsApp con *negritas* y emojis discretos, SIN inventar datos ni mencionar costes). Destaca las 2-3 prioridades clave del turno al final.

Borrador con datos reales:
${localDraft}

Contexto adicional:
${buildFullFleetAiContext(ctx, today)}`;

    const reply = await callGemini([{ text: prompt }], apiKey);
    return { text: reply.trim(), provider: 'gemini-free' };
  } catch {
    return { text: localDraft, provider: 'local-free' };
  }
};

/**
 * Redacta un mensaje WhatsApp al taller externo según intención (estado, garantía o retraso).
 */
export const draftWorkshopMessageWithAi = async (params: {
  wo: WorkOrder;
  amb?: Ambulance;
  ws?: ExternalWorkshop;
  mode: WorkshopMessageMode;
  activeWarranties?: ActiveWarrantyMatch[];
  today?: string;
}): Promise<{ text: string; provider: 'gemini-free' | 'local-free' }> => {
  const { wo, amb, ws, mode, activeWarranties = [] } = params;
  const today = params.today || getLocalDateString();
  const days = getWorkOrderDaysOpen(wo, today);
  const greeting = ws?.contactPerson
    ? `Hola ${ws.contactPerson},`
    : `Hola equipo de ${ws?.name || 'taller'},`;
  const unitLabel = amb ? `${amb.code} (${amb.plate} - ${amb.brand} ${amb.model})` : 'nuestra ambulancia';
  const topWarranty = activeWarranties[0];

  const localFallback =
    mode === 'garantia'
      ? `${greeting}\n\nOs escribimos por la unidad *${unitLabel}* (orden actual *${wo.code}*: ${wo.title}).\n${
          topWarranty
            ? `Según nuestro historial, esta reparación entra dentro de la garantía vigente de la orden anterior *${topWarranty.workOrder.code}* («${topWarranty.workOrder.title}», garantía: ${topWarranty.warrantyText}).\n`
            : `Solicitamos revisar si esta incidencia está cubierta por garantía de la reparación anterior.\n`
        }¿Podéis confirmarnos la revisión en garantía y plazo estimado de entrega?\n\n¡Muchas gracias!`
      : mode === 'retraso'
      ? `${greeting}\n\nQueríamos hacer seguimiento de la ambulancia *${unitLabel}* (*${wo.code}* — ${wo.title}), que lleva ya *${days} días* en vuestras instalaciones (entrada: ${wo.entryDate || wo.createdAt}).\nNecesitamos planificar la cobertura de servicio de la flota: ¿nos podéis confirmar fecha prevista de entrega o si falta algún repuesto de nuestro almacén?\n\n¡Gracias!`
      : `${greeting}\n\n¿Qué tal va la ambulancia *${unitLabel}* de la orden *${wo.code}* (${wo.title})?\n¿Nos podéis indicar estado actual y previsión de recogida?\n\n¡Un saludo!`;

  const apiKey = getSavedGeminiFreeKey();
  if (!apiKey) {
    return { text: localFallback, provider: 'local-free' };
  }

  try {
    const modePrompt =
      mode === 'garantia'
        ? 'reclamar/consultar cobertura de garantía de forma educada pero firme, citando la orden anterior si existe'
        : mode === 'retraso'
        ? `hacer seguimiento por retraso (lleva ${days} días en taller) pidiendo fecha estimada de entrega para planificar turnos`
        : 'pedir una actualización rápida del estado de la reparación y fecha estimada de recogida';

    const prompt = `Redacta un mensaje breve, cordial y profesional para enviar por WhatsApp a un taller mecánico externo en español (sin inventar datos ni mencionar dinero/precios).
Objetivo: ${modePrompt}.
Datos reales:
- Contacto taller: ${ws?.contactPerson || ws?.name || 'Taller'}
- Ambulancia: ${unitLabel}
- Orden actual: ${wo.code} (${wo.status}, prioridad ${wo.priority}, entrada ${wo.entryDate || wo.createdAt}, ${days} días)
- Motivo: ${wo.title}
- Detalle: ${wo.description}
- Repuestos propios entregados: ${
      wo.partsUsed.length > 0
        ? wo.partsUsed.map((p) => `${p.partName} x${p.quantity}`).join(', ')
        : 'Ninguno'
    }
${
  topWarranty
    ? `- Garantía vigente previa: ${topWarranty.workOrder.code} («${topWarranty.workOrder.title}», ${topWarranty.warrantyText})`
    : ''
}
Devuelve solo el texto listo para pegar en WhatsApp.`;

    const reply = await callGemini([{ text: prompt }], apiKey);
    return { text: reply.trim(), provider: 'gemini-free' };
  } catch {
    return { text: localFallback, provider: 'local-free' };
  }
};

export interface PlateOcrResult {
  ok: boolean;
  plate?: string;
  error?: string;
}

/**
 * OCR real de matrícula mediante Gemini Vision (plan gratuito si hay API Key).
 */
export const readLicensePlateWithAi = async (
  imageDataUrl: string
): Promise<PlateOcrResult> => {
  const apiKey = getSavedGeminiFreeKey();
  if (!apiKey) {
    return {
      ok: false,
      error:
        'Sin API Key gratuita de Gemini configurada. Escribe los números de la matrícula en el buscador inferior.',
    };
  }
  const imgPart = toInlineImagePart(imageDataUrl);
  if (!imgPart) {
    return { ok: false, error: 'Imagen no válida para lectura de matrícula.' };
  }
  try {
    const prompt = `Lee la matrícula española o europea visible en esta fotografía de un vehículo/ambulancia.
Responde ÚNICAMENTE con un objeto JSON válido:
{"plate": "MATRICULA_EN_MAYUSCULAS sin espacios ni guiones, ej. 4821LMN, o cadena vacía si no es legible"}`;
    const reply = await callGemini([{ text: prompt }, imgPart], apiKey);
    const parsed = extractJsonObject(reply);
    const rawPlate = typeof parsed?.plate === 'string' ? parsed.plate : '';
    const clean = rawPlate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (clean.length < 4 || clean.length > 10) {
      return {
        ok: false,
        error: 'No se pudo distinguir una matrícula clara en la imagen. Escribe sus dígitos abajo.',
      };
    }
    return { ok: true, plate: clean };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `No se pudo leer la matrícula con IA (${err.message}). Escribe los dígitos abajo.`
          : 'Error al consultar Gemini Vision.',
    };
  }
};
