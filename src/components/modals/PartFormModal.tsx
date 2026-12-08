import React, { useEffect, useState } from 'react';
import { PartCategory, SparePart } from '../../types';
import {
  PART_CATEGORIES,
  PartLookupResult,
  buildExternalPartSearchUrls,
  identifyPartWithGemini,
  lookupPartOnlineByCode,
} from '../../utils/partLookup';
import { compressImageFile } from '../../utils/imageCompression';
import {
  Camera,
  ExternalLink,
  Globe,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';

interface PartFormModalProps {
  editingPart?: SparePart | null;
  initialScannedCode?: string;
  autoLookupOnOpen?: boolean;
  onSave: (partData: Omit<SparePart, 'id'>, existingId?: string) => void;
  onClose: () => void;
}

export const PartFormModal: React.FC<PartFormModalProps> = ({
  editingPart,
  initialScannedCode,
  autoLookupOnOpen = false,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState({
    sku: editingPart?.sku || initialScannedCode || '',
    name: editingPart?.name || '',
    category: (editingPart?.category ||
      'Piezas de Coche / Mecánica General') as PartCategory,
    compatibleModelsText: editingPart?.compatibleModels?.join(', ') || '',
    stockQuantity: editingPart?.stockQuantity ?? 1,
    minStockAlert: editingPart?.minStockAlert ?? 1,
    warehouseLocation: editingPart?.warehouseLocation || '',
    supplier: editingPart?.supplier || '',
    supplierContact: editingPart?.supplierContact || '',
    isVehicleOnboardStandard: editingPart?.isVehicleOnboardStandard ?? false,
  });

  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [lookupResult, setLookupResult] = useState<PartLookupResult | null>(null);

  const applyLookupToForm = (res: PartLookupResult) => {
    setLookupResult(res);
    if (!res.found) return;
    setForm((prev) => ({
      ...prev,
      sku: prev.sku.trim() || res.sku || '',
      name: res.name || prev.name,
      category: res.category || prev.category,
      supplier: prev.supplier.trim() || res.brand || '',
      compatibleModelsText:
        prev.compatibleModelsText.trim() ||
        (res.compatibleModels && res.compatibleModels.length > 0
          ? res.compatibleModels.join(', ')
          : ''),
    }));
  };

  const handleOnlineLookup = async (codeOverride?: string) => {
    const targetCode = (codeOverride ?? form.sku).trim();
    if (!targetCode) return;
    setIsLookingUp(true);
    setLookupResult(null);
    const res = await lookupPartOnlineByCode(targetCode);
    applyLookupToForm(res);
    setIsLookingUp(false);
  };

  const handleAiCodeLookup = async () => {
    const targetCode = form.sku.trim();
    if (!targetCode) return;
    setIsAnalyzingAi(true);
    const res = await identifyPartWithGemini({ code: targetCode });
    applyLookupToForm(res);
    setIsAnalyzingAi(false);
  };

  const handleLabelPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsAnalyzingAi(true);
    setLookupResult(null);
    try {
      const dataUrl = await compressImageFile(file, 900, 0.72);
      const res = await identifyPartWithGemini({
        code: form.sku.trim() || undefined,
        imageDataUrl: dataUrl,
      });
      applyLookupToForm(res);
    } catch {
      setLookupResult({
        found: false,
        source: 'none',
        message: 'No se pudo procesar la imagen de la etiqueta.',
      });
    } finally {
      setIsAnalyzingAi(false);
      e.target.value = '';
    }
  };

  useEffect(() => {
    if (autoLookupOnOpen && initialScannedCode && !editingPart) {
      void handleOnlineLookup(initialScannedCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLookupOnOpen, initialScannedCode, editingPart]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const autoSku =
      form.sku.trim().toUpperCase() || `REP-${Date.now().toString().slice(-5)}`;
    onSave(
      {
        sku: autoSku,
        name: form.name.trim(),
        category: form.category,
        compatibleModels: form.compatibleModelsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        stockQuantity: Math.max(0, Number(form.stockQuantity) || 0),
        minStockAlert: Math.max(0, Number(form.minStockAlert) || 0),
        warehouseLocation: form.warehouseLocation.trim() || 'Almacén Central',
        supplier: form.supplier.trim(),
        supplierContact: form.supplierContact.trim(),
        isVehicleOnboardStandard: form.isVehicleOnboardStandard,
      },
      editingPart?.id
    );
  };

  const searchQueryForLinks = form.sku.trim() || form.name.trim();
  const externalLinks = searchQueryForLinks
    ? buildExternalPartSearchUrls(searchQueryForLinks)
    : null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-extrabold text-slate-900">
            {editingPart
              ? `Editar Repuesto (${editingPart.sku})`
              : initialScannedCode
              ? 'Alta Rápida desde Código Escaneado'
              : 'Alta de Nueva Referencia en Almacén'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar formulario de repuesto"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Panel de identificación en 3 niveles (Internet + IA/Foto + Enlaces directos) */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-blue-600" />
              Identificación automática de pieza (Internet + IA)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!form.sku.trim() || isLookingUp || isAnalyzingAi}
                onClick={() => void handleOnlineLookup()}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1"
              >
                {isLookingUp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                Buscar código
              </button>
              <button
                type="button"
                disabled={!form.sku.trim() || isLookingUp || isAnalyzingAi}
                onClick={() => void handleAiCodeLookup()}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1"
                title="Consultar referencia OEM/EAN con Gemini gratis"
              >
                {isAnalyzingAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                IA por código
              </button>
              <label className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                Foto etiqueta
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleLabelPhotoChange}
                  disabled={isAnalyzingAi}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {lookupResult && (
            <div
              className={`p-2.5 rounded-lg border text-[11px] font-semibold ${
                lookupResult.found
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {lookupResult.message}
            </div>
          )}

          {externalLinks && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
              <span className="text-slate-500 font-semibold">
                Verificar en 1 clic:
              </span>
              <a
                href={externalLinks.autodoc}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:border-blue-500 text-slate-800 font-bold inline-flex items-center gap-1"
              >
                Autodoc <ExternalLink className="w-3 h-3 text-blue-600" />
              </a>
              <a
                href={externalLinks.oscaro}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:border-blue-500 text-slate-800 font-bold inline-flex items-center gap-1"
              >
                Oscaro <ExternalLink className="w-3 h-3 text-blue-600" />
              </a>
              <a
                href={externalLinks.google}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:border-blue-500 text-slate-800 font-bold inline-flex items-center gap-1"
              >
                Google <ExternalLink className="w-3 h-3 text-blue-600" />
              </a>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Código / EAN / Referencia OEM (opcional)
              </label>
              <input
                type="text"
                placeholder="Auto si vacío (ej. HU 7020 z / EAN)"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Categoría
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({
                    ...form,
                    category: e.target.value as PartCategory,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              >
                {PART_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">
              Nombre del Repuesto *
            </label>
            <input
              type="text"
              required
              placeholder="Ej. Filtro de aceite MANN HU 7020 z"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">
              Modelos Compatibles (separados por coma)
            </label>
            <input
              type="text"
              placeholder="Ej. Mercedes Sprinter, VW Crafter, Fiat Ducato"
              value={form.compatibleModelsText}
              onChange={(e) =>
                setForm({ ...form, compatibleModelsText: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Cantidad Actual
              </label>
              <input
                type="number"
                min={0}
                value={form.stockQuantity}
                onChange={(e) =>
                  setForm({ ...form, stockQuantity: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Stock Mínimo (Alerta)
              </label>
              <input
                type="number"
                min={0}
                value={form.minStockAlert}
                onChange={(e) =>
                  setForm({ ...form, minStockAlert: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">
              Ubicación en Almacén
            </label>
            <input
              type="text"
              value={form.warehouseLocation}
              onChange={(e) =>
                setForm({ ...form, warehouseLocation: e.target.value })
              }
              placeholder="Ej. Almacén Central - Estante B2"
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Proveedor / Marca
              </label>
              <input
                type="text"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                placeholder="Ej. Recambios Sur / Bosch"
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Contacto Proveedor
              </label>
              <input
                type="text"
                value={form.supplierContact}
                onChange={(e) =>
                  setForm({ ...form, supplierContact: e.target.value })
                }
                placeholder="Teléfono / Email"
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 text-slate-800 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={form.isVehicleOnboardStandard}
              onChange={(e) =>
                setForm({
                  ...form,
                  isVehicleOnboardStandard: e.target.checked,
                })
              }
              className="rounded text-blue-600"
            />
            Marcar como Dotación a Bordo obligatoria de las ambulancias
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700"
            >
              {editingPart ? 'Guardar Cambios' : 'Guardar Repuesto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
