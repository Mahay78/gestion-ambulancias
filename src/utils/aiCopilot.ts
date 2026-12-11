import {
  Ambulance,
  DocumentType,
  ExternalWorkshop,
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
      `${s.workshop.name}(${s.workshop.specialty}): ${s.totalOrders} OT, ${s.activeOrdersCount} abiertas, media ${s.avgDowntimeDays}d, ${s.repeatReturnCount} reincidencias <=90d`
  );

  const lowStock = ctx.spareParts
    .filter((p) => p.stockQuantity <= p.minStockAlert)
    .map((p) => `${p.name}(${p.sku || p.id}): ${p.stockQuantity}/${p.minStockAlert}`);

  const catalogSample = ctx.spareParts
    .slice(0, 30)
    .map((p) => `${p.name}[${p.sku || p.id}]:${p.stockQuantity}uds`);

  return `Eres el Copiloto IA de Ambu-lzflota (flota de ${ctx.ambulances.length} ambulancias, CERO campos económicos). Fecha hoy: ${today}. Responde en español, claro, práctico y breve.

DATOS ACTUALES DE LA FLOTA:
- Unidades (${ctx.ambulances.length}): ${ctx.ambulances
    .map((a) => `${a.code}(${a.plate},${a.status},${a.mileage}km,${a.baseLocation})`)
    .join('; ')}
- Alertas documentos (<=30d/vencidos): ${docAlerts.join('; ') || 'Ninguna'}
- Órdenes de taller abiertas (${openOrders.length}): ${openOrders.join('; ') || 'Ninguna'}
- Partes/Checklists pendientes de taller: ${pendingChecklists.join('; ') || 'Ninguno'}
- Preventivos vencidos/próximos: ${overduePreventives.join('; ') || 'Ninguno'}
- Garantías vigentes: ${activeWarranties.slice(0, 12).join('; ') || 'Ninguna'}
- Notas pendientes en Pizarra: ${boardNotes.join('; ') || 'Ninguna'}
- Neumáticos/Baterías críticos: ${tiresAndBatteries.join('; ') || 'Ninguno'}
- Ranking de Talleres Externos: ${workshopStats.join('; ') || 'Ninguno'}
- Repuestos bajo mínimos: ${lowStock.join('; ') || 'Ninguno'}
- Catálogo almacén disponible: ${catalogSample.join('; ') || 'Vacío'}

ACCIONES OPERATIVAS (OPCIONAL):
Si el usuario te pide ejecutar una acción concreta (apuntar una nota en Pizarra, actualizar kilómetros, mandar una unidad a taller, descontar un repuesto para una orden o cerrar una orden), responde primero brevemente explicando la propuesta y añade AL FINAL exactamente un bloque \`\`\`action con JSON válido de uno de estos formatos:
1) {"type":"add_pizarra_note","ambulance":"AMB-04","text":"Texto de la nota"}
2) {"type":"update_mileage","ambulance":"AMB-07","mileage":184500}
3) {"type":"create_work_order","ambulance":"AMB-04","workshop":"Nombre taller","title":"Motivo breve","priority":"Baja|Media|Alta|Crítica (Urgente)","initialStatus":"Asignada|En taller"}
4) {"type":"attach_part_to_wo","workOrder":"OT-2026-015","part":"Nombre o SKU","quantity":2}
5) {"type":"close_work_order","workOrder":"OT-2026-012","workshopReport":"Qué reparó el taller","warranty":"6 meses / 10.000 km","markAvailable":true}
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

  return { text: cleanText || rawText.trim() };
};

/**
 * Fallback local offline para detectar comandos básicos cuando no hay API Key o cobertura.
 */
export const parseLocalActionIntent = (
  question: string,
  ctx: FleetContextData
): AiProposedAction | undefined => {
  const q = question.trim();
  const matchedAmb = ctx.ambulances.find(
    (a) =>
      q.toLowerCase().includes(a.code.toLowerCase()) ||
      q.toLowerCase().includes(a.plate.toLowerCase())
  );
  if (!matchedAmb) return undefined;

  // Ej: "apunta en pizarra de AMB-04 que pierde agua"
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

  // Ej: "actualiza AMB-07 a 184.500 km"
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
