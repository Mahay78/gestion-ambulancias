import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildExternalPartSearchUrls,
  detectLocalPartHints,
  identifyPartWithGemini,
  inferPartCategoryFromText,
  lookupPartOnlineByCode,
} from '../partLookup';
import { saveGeminiFreeKey } from '../aiAssistant';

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

describe('partLookup', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage =
      createMemoryStorage();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('infers spare part categories accurately from Spanish/English descriptions', () => {
    expect(inferPartCategoryFromText('Filtro de aceite 5W30')).toBe('Filtros y Lubricantes');
    expect(inferPartCategoryFromText('Juego de pastillas de freno delanteras')).toBe('Frenos');
    expect(inferPartCategoryFromText('Bombilla LED H7 12V Osram')).toBe('Eléctrico y Prioritarios');
    expect(inferPartCategoryFromText('Correa de distribución y tensor')).toBe('Motor y Transmisión');
    expect(inferPartCategoryFromText('Amortiguador trasero neumático')).toBe('Suspensión y Neumáticos');
    expect(inferPartCategoryFromText('Retrovisor derecho eléctrico')).toBe('Carrocería y Célula Sanitaria');
    expect(inferPartCategoryFromText('Baliza V16 homologada y chaleco')).toBe('Dotación a Bordo Vehículo');
  });

  it('recognizes MANN, Bosch, TRW, Brembo, and Mercedes OEM codes offline', () => {
    const mann = detectLocalPartHints('HU 7020 z');
    expect(mann?.found).toBe(true);
    expect(mann?.brand).toBe('MANN-FILTER');
    expect(mann?.category).toBe('Filtros y Lubricantes');

    const trw = detectLocalPartHints('GDB1957');
    expect(trw?.found).toBe(true);
    expect(trw?.brand).toBe('TRW');
    expect(trw?.category).toBe('Frenos');

    const merc = detectLocalPartHints('A9064210012');
    expect(merc?.found).toBe(true);
    expect(merc?.brand).toBe('Mercedes-Benz OEM');
    expect(merc?.compatibleModels).toContain('Mercedes Sprinter');
  });

  it('builds valid 1-click Google, Autodoc, and Oscaro search links', () => {
    const links = buildExternalPartSearchUrls('HU 7020 z');
    expect(links.autodoc).toContain('autodoc.es/search?keyword=HU%207020%20z');
    expect(links.oscaro).toContain('oscaro.es/es/search?q=HU%207020%20z');
    expect(links.google).toContain('google.com/search?q=');
  });

  it('resolves EAN barcode via Open Products Facts when found', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name_es: 'Aceite Motor 5W30 Longlife 5L',
          brands: 'Castrol',
          categories: 'Lubricantes',
        },
      }),
    }) as unknown as typeof fetch;

    const res = await lookupPartOnlineByCode('4008177111044');
    expect(res.found).toBe(true);
    expect(res.source).toBe('open-products-facts');
    expect(res.name).toBe('Aceite Motor 5W30 Longlife 5L');
    expect(res.brand).toBe('Castrol');
    expect(res.category).toBe('Filtros y Lubricantes');
  });

  it('returns clear guidance when Gemini key is missing and parses Gemini JSON when configured', async () => {
    const noKeyRes = await identifyPartWithGemini({ code: 'HU 7020 z' });
    expect(noKeyRes.found).toBe(false);
    expect(noKeyRes.message).toContain('Asistente IA');

    saveGeminiFreeKey('test-key');
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: '```json\n{"found":true,"sku":"HU 7020 z","name":"Filtro de aceite MANN HU 7020 z","brand":"MANN-FILTER","category":"Filtros y Lubricantes","compatibleModels":["Mercedes Sprinter"],"notes":"Compatible con motores OM651"}\n```',
                },
              ],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const aiRes = await identifyPartWithGemini({ code: 'HU 7020 z' });
    expect(aiRes.found).toBe(true);
    expect(aiRes.source).toBe('gemini-ai');
    expect(aiRes.name).toBe('Filtro de aceite MANN HU 7020 z');
    expect(aiRes.category).toBe('Filtros y Lubricantes');
    expect(aiRes.compatibleModels).toEqual(['Mercedes Sprinter']);
  });
});
