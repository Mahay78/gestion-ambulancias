import { PartCategory } from '../types';
import { getSavedGeminiFreeKey } from './aiAssistant';
import { getDriveSecretToken, getDriveWebhookUrl } from './driveSync';

export const PART_CATEGORIES: PartCategory[] = [
  'Piezas de Coche / Mecánica General',
  'Filtros y Lubricantes',
  'Frenos',
  'Eléctrico y Prioritarios',
  'Motor y Transmisión',
  'Suspensión y Neumáticos',
  'Carrocería y Célula Sanitaria',
  'Dotación a Bordo Vehículo',
  'Otros / Varios',
];

export interface PartLookupResult {
  found: boolean;
  source:
    | 'apps-script-upc'
    | 'open-products-facts'
    | 'gemini-ai'
    | 'local-pattern'
    | 'none';
  sku?: string;
  name?: string;
  brand?: string;
  category?: PartCategory;
  compatibleModels?: string[];
  message: string;
}

export interface ExternalPartSearchLinks {
  google: string;
  autodoc: string;
  oscaro: string;
}

export const buildExternalPartSearchUrls = (
  codeOrQuery: string
): ExternalPartSearchLinks => {
  const clean = codeOrQuery.trim();
  const encoded = encodeURIComponent(clean);
  const googleQuery = encodeURIComponent(`"${clean}" recambio coche`);
  return {
    google: `https://www.google.com/search?q=${googleQuery}`,
    autodoc: `https://www.autodoc.es/search?keyword=${encoded}`,
    oscaro: `https://www.oscaro.es/es/search?q=${encoded}`,
  };
};

/**
 * Clasifica automáticamente un texto de producto en una de las categorías del almacén.
 */
export const inferPartCategoryFromText = (text: string): PartCategory => {
  const q = text.toLowerCase();

  if (
    /filtro|filter|aceite|oil|5w30|5w40|10w40|0w30|adblue|anticongelante|refrigerante|lubricant/.test(
      q
    )
  ) {
    return 'Filtros y Lubricantes';
  }
  if (/pastilla|disco de freno|freno|brake|zapata|pinza|latiguillo|dot4/.test(q)) {
    return 'Frenos';
  }
  if (
    /bater[ií]a|battery|agm|alternador|bombilla|l[aá]mpara|bulb|h7|h4|h1|w5w|led|fusible|sirena|prioritario|rel[eé]|sensor|buj[ií]a|calentador|escobilla|wiper/.test(
      q
    )
  ) {
    return 'Eléctrico y Prioritarios';
  }
  if (
    /correa|distribuci[oó]n|embrague|turbo|inyector|bomba de agua|tensor|polea|junta|termostato|egr|motor/.test(
      q
    )
  ) {
    return 'Motor y Transmisión';
  }
  if (
    /neum[aá]tico|rueda|amortiguador|suspensi[oó]n|r[oó]tula|brazo|silentblock|rodamiento|cojinete|palier|direcci[oó]n|v[aá]lvula/.test(
      q
    )
  ) {
    return 'Suspensión y Neumáticos';
  }
  if (
    /espejo|retrovisor|faro|piloto|paragolpes|puerta|cerradura|bisagra|pelda[ñn]o|camilla|carrocer[ií]a|luna|parabrisas/.test(
      q
    )
  ) {
    return 'Carrocería y Célula Sanitaria';
  }
  if (
    /chaleco|tri[aá]ngulo|baliza|v16|extintor|botiqu[ií]n|linterna|gato|llave de ruedas|cadenas/.test(
      q
    )
  ) {
    return 'Dotación a Bordo Vehículo';
  }
  return 'Piezas de Coche / Mecánica General';
};

/**
 * Reconoce prefijos conocidos de fabricantes y referencias OEM sin salir a internet.
 */
export const detectLocalPartHints = (
  rawCode: string
): PartLookupResult | null => {
  const clean = rawCode.trim().toUpperCase();
  const compact = clean.replace(/[\s-]+/g, '');
  if (!compact) return null;

  // Mann-Filter: HU, W, WK, C, CUK, FP
  if (/^(HU|WK|CUK|FP)\d{3,5}[A-Z0-9]*$/.test(compact)) {
    const typeHint = compact.startsWith('HU')
      ? 'Filtro de aceite'
      : compact.startsWith('WK')
      ? 'Filtro de combustible'
      : 'Filtro de habitáculo';
    return {
      found: true,
      source: 'local-pattern',
      sku: clean,
      name: `${typeHint} MANN-FILTER ${clean}`,
      brand: 'MANN-FILTER',
      category: 'Filtros y Lubricantes',
      message: `Patrón MANN-FILTER reconocido (${typeHint}). Verifica compatibilidad en Autodoc/Oscaro.`,
    };
  }

  // Bosch 10-digit automotive part numbers (0 986 ..., 0 451 ..., 1 987 ..., 3 397 ...)
  if (/^(0986|0451|1987|3397|0250|0281)\d{6}$/.test(compact)) {
    const isWiper = compact.startsWith('3397');
    const isFilter = compact.startsWith('0451') || compact.startsWith('1987');
    return {
      found: true,
      source: 'local-pattern',
      sku: clean,
      name: isWiper
        ? `Escobilla limpiaparabrisas Bosch ${clean}`
        : isFilter
        ? `Filtro / Consumible Bosch ${clean}`
        : `Recambio Bosch ${clean}`,
      brand: 'Bosch',
      category: isWiper
        ? 'Carrocería y Célula Sanitaria'
        : isFilter
        ? 'Filtros y Lubricantes'
        : 'Piezas de Coche / Mecánica General',
      message: 'Referencia Bosch detectada por formato. Puedes confirmar el modelo exacto en Autodoc/Oscaro.',
    };
  }

  // TRW brake pads (GDB...) / discs (DF...)
  if (/^GDB\d{3,5}$/.test(compact) || /^DF\d{4,5}[A-Z]?$/.test(compact)) {
    const isPad = compact.startsWith('GDB');
    return {
      found: true,
      source: 'local-pattern',
      sku: clean,
      name: isPad
        ? `Juego pastillas de freno TRW ${clean}`
        : `Disco de freno TRW ${clean}`,
      brand: 'TRW',
      category: 'Frenos',
      message: 'Referencia de frenado TRW reconocida automáticamente.',
    };
  }

  // Brembo brake pads (P xx xxx) / discs (09.xxxx.xx)
  if (/^P\d{5}$/.test(compact) || /^09\.\w{4}\.\d{2}$/.test(clean)) {
    return {
      found: true,
      source: 'local-pattern',
      sku: clean,
      name: `Componente de freno Brembo ${clean}`,
      brand: 'Brembo',
      category: 'Frenos',
      message: 'Referencia de frenado Brembo reconocida automáticamente.',
    };
  }

  // Mercedes-Benz OEM (A 651 ... / A 906 ... / A 907 ...)
  if (/^A(651|654|906|907|910|447)\d{7}$/.test(compact)) {
    const models =
      compact.startsWith('A906') ||
      compact.startsWith('A907') ||
      compact.startsWith('A910')
        ? ['Mercedes Sprinter']
        : compact.startsWith('A447')
        ? ['Mercedes Vito']
        : ['Mercedes Sprinter'];
    return {
      found: true,
      source: 'local-pattern',
      sku: clean,
      name: `Recambio OEM Mercedes-Benz ${clean}`,
      brand: 'Mercedes-Benz OEM',
      category: 'Piezas de Coche / Mecánica General',
      compatibleModels: models,
      message: 'Referencia OEM Mercedes-Benz detectada (Sprinter/Vito).',
    };
  }

  return null;
};

const fetchWithTimeout = async (
  url: string,
  init?: RequestInit,
  timeoutMs = 5500
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Nivel 1: Busca el código de barras en internet usando:
 * 1) Proxy gratuito de Google Apps Script (UPCitemdb sin CORS) si está configurado.
 * 2) API pública Open Products Facts (CORS-friendly para EAN/UPC).
 * 3) Detección local de patrones OEM/marcas si las APIs no devuelven ficha.
 */
export const lookupPartOnlineByCode = async (
  rawCode: string
): Promise<PartLookupResult> => {
  const clean = rawCode.trim();
  const digitsOnly = clean.replace(/\D/g, '');
  const isBarcodeEan = /^\d{8,14}$/.test(digitsOnly) && digitsOnly === clean.replace(/\s+/g, '');

  // 1A. Si el usuario configuró Apps Script + Token, intentar lookup_barcode (UPCitemdb sin CORS)
  if (isBarcodeEan) {
    const webhookUrl = getDriveWebhookUrl();
    const token = getDriveSecretToken();
    if (webhookUrl && token) {
      try {
        const res = await fetchWithTimeout(
          webhookUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              token,
              action: 'lookup_barcode',
              code: digitsOnly,
            }),
          },
          6000
        );
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            found?: boolean;
            title?: string;
            brand?: string;
            category?: string;
          };
          if (data.ok && data.found && data.title) {
            const combined = `${data.title} ${data.brand || ''} ${data.category || ''}`;
            return {
              found: true,
              source: 'apps-script-upc',
              sku: clean,
              name: data.title.trim(),
              brand: data.brand?.trim() || undefined,
              category: inferPartCategoryFromText(combined),
              message: `Encontrado en catálogo EAN (${data.brand || 'UPCitemdb'}). Revisa y guarda.`,
            };
          }
        }
      } catch {
        // Continuar al siguiente proveedor gratuito
      }
    }

    // 1B. Open Products Facts (público, gratuito y con CORS abierto en navegador)
    try {
      const res = await fetchWithTimeout(
        `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(
          digitsOnly
        )}.json`,
        undefined,
        5500
      );
      if (res.ok) {
        const json = (await res.json()) as {
          status?: number;
          product?: {
            product_name?: string;
            product_name_es?: string;
            brands?: string;
            categories?: string;
          };
        };
        const prod = json?.product;
        const name = (prod?.product_name_es || prod?.product_name || '').trim();
        if (json?.status === 1 && name) {
          const brand = (prod?.brands || '').split(',')[0]?.trim() || undefined;
          const combined = `${name} ${brand || ''} ${prod?.categories || ''}`;
          return {
            found: true,
            source: 'open-products-facts',
            sku: clean,
            name,
            brand,
            category: inferPartCategoryFromText(combined),
            message: 'Producto encontrado automáticamente por código EAN.',
          };
        }
      }
    } catch {
      // Continuar al análisis local
    }
  }

  // 1C. Detección local de patrones OEM/marcas conocidas
  const localHint = detectLocalPartHints(clean);
  if (localHint) {
    return localHint;
  }

  return {
    found: false,
    source: 'none',
    sku: clean,
    message:
      'No aparece en bases EAN gratuitas. Usa "Identificar con IA", haz foto a la etiqueta o ábrelo en Autodoc/Google.',
  };
};

const extractJsonObject = (rawText: string): Record<string, unknown> | null => {
  try {
    const cleaned = rawText
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
};

/**
 * Nivel 2: Identificación con Google Gemini (clave gratuita guardada en Asistente IA),
 * por código OEM/EAN y/o fotografía de la etiqueta de la caja del recambio.
 */
export const identifyPartWithGemini = async (params: {
  code?: string;
  imageDataUrl?: string;
}): Promise<PartLookupResult> => {
  const apiKey = getSavedGeminiFreeKey();
  if (!apiKey) {
    return {
      found: false,
      source: 'none',
      sku: params.code?.trim(),
      message:
        'Configura primero tu clave gratuita de Gemini en el botón "Asistente IA" para identificar piezas o etiquetas automáticamente.',
    };
  }

  const prompt = `Eres un experto en recambios de automoción para flotas de ambulancias (Mercedes Sprinter, VW Crafter, Fiat Ducato, Ford Transit, Iveco Daily).
${params.code ? `Código escaneado o escrito: "${params.code.trim()}"` : 'Identifica el recambio a partir de la fotografía de la caja/etiqueta.'}
Devuelve ÚNICAMENTE un objeto JSON válido con estas claves exactas (sin texto adicional):
{
  "found": true o false,
  "sku": "referencia o código de barras más claro",
  "name": "nombre claro en español de la pieza (ej. Filtro de aceite MANN HU 7020 z)",
  "brand": "marca del fabricante o vacío",
  "category": "una de: ${PART_CATEGORIES.join(' | ')}",
  "compatibleModels": ["lista corta de furgones/modelos compatibles si se conocen, o []"],
  "notes": "breve nota técnica en español"
}
Si no estás seguro del código exacto, pon "found": false y explica brevemente en "notes" sin inventar datos.`;

  const parts: Record<string, unknown>[] = [{ text: prompt }];
  if (params.imageDataUrl && params.imageDataUrl.startsWith('data:image/')) {
    const [meta, data] = params.imageDataUrl.split(',');
    const mimeMatch = meta.match(/data:(image\/[^;]+);/);
    if (data && mimeMatch) {
      parts.push({
        inline_data: {
          mime_type: mimeMatch[1],
          data,
        },
      });
    }
  }

  try {
    const res = await fetchWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({ contents: [{ parts }] }),
      },
      12000
    );

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = await res.json();
    const replyText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof replyText !== 'string') {
      throw new Error('Respuesta vacía de Gemini');
    }

    const parsed = extractJsonObject(replyText);
    if (!parsed) {
      throw new Error('No se pudo leer la respuesta JSON de IA');
    }

    const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
    const found = Boolean(parsed.found) && Boolean(name);
    const rawCat = typeof parsed.category === 'string' ? parsed.category : '';
    const validCat = (PART_CATEGORIES as string[]).includes(rawCat)
      ? (rawCat as PartCategory)
      : inferPartCategoryFromText(`${name} ${String(parsed.brand || '')}`);

    const compatibleModels = Array.isArray(parsed.compatibleModels)
      ? parsed.compatibleModels.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      : [];

    if (!found) {
      return {
        found: false,
        source: 'gemini-ai',
        sku: typeof parsed.sku === 'string' && parsed.sku.trim() ? parsed.sku.trim() : params.code?.trim(),
        message:
          typeof parsed.notes === 'string' && parsed.notes.trim()
            ? parsed.notes.trim()
            : 'La IA no pudo identificar con certeza esta referencia. Prueba los enlaces directos a Autodoc/Google.',
      };
    }

    return {
      found: true,
      source: 'gemini-ai',
      sku:
        typeof parsed.sku === 'string' && parsed.sku.trim()
          ? parsed.sku.trim().toUpperCase()
          : params.code?.trim().toUpperCase(),
      name,
      brand: typeof parsed.brand === 'string' && parsed.brand.trim() ? parsed.brand.trim() : undefined,
      category: validCat,
      compatibleModels,
      message:
        typeof parsed.notes === 'string' && parsed.notes.trim()
          ? `IA: ${parsed.notes.trim()}`
          : 'Pieza identificada con IA. Revisa los datos antes de guardar.',
    };
  } catch (err) {
    return {
      found: false,
      source: 'none',
      sku: params.code?.trim(),
      message:
        err instanceof Error
          ? `No se pudo consultar Gemini (${err.message}). Usa los botones de Autodoc/Google.`
          : 'Error al consultar la IA.',
    };
  }
};
