import React, { useEffect, useMemo, useState } from 'react';
import {
  Ambulance,
  ExternalWorkshop,
  SparePart,
  WorkOrder,
  WorkOrderPriority,
} from '../../types';
import {
  PizarraPartDraft,
  computeWorkshopSuggestionForItems,
} from '../../utils/pizarraWorkOrderHelpers';
import { VoiceDictationButton } from '../VoiceDictationButton';
import {
  Wrench,
  X,
  Sparkles,
  ShieldAlert,
  PackagePlus,
  Trash2,
} from 'lucide-react';

interface QuickSendToWorkshopModalProps {
  ambulance: Ambulance;
  workshops: ExternalWorkshop[];
  workOrders: WorkOrder[];
  openWorkOrders: WorkOrder[];
  spareParts: SparePart[];
  onClose: () => void;
  onSubmit: (params: {
    title: string;
    workshopId: string;
    priority: WorkOrderPriority;
    initialStatus: 'Asignada' | 'En taller';
    existingWorkOrderId?: string;
    partsToAttach: PizarraPartDraft[];
  }) => void;
}

export const QuickSendToWorkshopModal: React.FC<
  QuickSendToWorkshopModalProps
> = ({
  ambulance,
  workshops,
  workOrders,
  openWorkOrders,
  spareParts,
  onClose,
  onSubmit,
}) => {
  const [reasonText, setReasonText] = useState('');
  const [targetMode, setTargetMode] = useState<'new' | string>('new');
  const [workshopId, setWorkshopId] = useState(workshops[0]?.id || '');
  const [priority, setPriority] = useState<WorkOrderPriority>('Alta');
  const [manualOverrideWs, setManualOverrideWs] = useState(false);
  const [manualOverridePrio, setManualOverridePrio] = useState(false);
  const [enterWorkshopNow, setEnterWorkshopNow] = useState(true);
  const [partsDraft, setPartsDraft] = useState<PizarraPartDraft[]>([]);
  const [selectedPartId, setSelectedPartId] = useState('');
  const [selectedPartQty, setSelectedPartQty] = useState(1);

  const availableParts = useMemo(
    () => spareParts.filter((p) => p.stockQuantity > 0),
    [spareParts]
  );

  const suggestion = useMemo(() => {
    if (!reasonText.trim()) return null;
    return computeWorkshopSuggestionForItems(
      [reasonText],
      workshops,
      ambulance.id,
      ambulance.mileage,
      workOrders
    );
  }, [reasonText, workshops, ambulance.id, ambulance.mileage, workOrders]);

  useEffect(() => {
    if (!suggestion) return;
    if (!manualOverrideWs && suggestion.workshopId) {
      setWorkshopId(suggestion.workshopId);
    }
    if (!manualOverridePrio) {
      setPriority(suggestion.priority);
    }
  }, [suggestion, manualOverrideWs, manualOverridePrio]);

  const handleAddPart = () => {
    const pid = selectedPartId || availableParts[0]?.id;
    if (!pid || selectedPartQty <= 0) return;
    const part = availableParts.find((p) => p.id === pid);
    if (!part) return;
    setPartsDraft((prev) => {
      const existing = prev.find((d) => d.partId === pid);
      if (existing) {
        return prev.map((d) =>
          d.partId === pid
            ? {
                ...d,
                quantity: Math.min(part.stockQuantity, d.quantity + selectedPartQty),
              }
            : d
        );
      }
      return [
        ...prev,
        { partId: pid, quantity: Math.min(part.stockQuantity, selectedPartQty) },
      ];
    });
    setSelectedPartQty(1);
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonText.trim()) return;
    onSubmit({
      title: reasonText.trim(),
      workshopId: workshopId || workshops[0]?.id || '',
      priority,
      initialStatus: enterWorkshopNow ? 'En taller' : 'Asignada',
      existingWorkOrderId: targetMode === 'new' ? undefined : targetMode,
      partsToAttach: partsDraft,
    });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-sm font-extrabold">
                Mandar a Taller — {ambulance.code} ({ambulance.plate})
              </h3>
              <p className="text-[11px] text-slate-300">
                Crea una orden o añádela a una abierta en 1 paso
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Motivo + dictado */}
          <div className="space-y-1.5">
            <label className="font-extrabold text-slate-800 block">
              Motivo / Avería *
            </label>
            <div className="flex items-start gap-2">
              <textarea
                rows={2}
                required
                autoFocus
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Ej: Ruido en pastillas de freno delanteras, testigo batería, revisión 30.000 km..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <VoiceDictationButton
                onTranscript={(txt) =>
                  setReasonText((prev) => (prev ? `${prev} ${txt}` : txt))
                }
                label="Dictar"
              />
            </div>

            {suggestion && (
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] flex items-start gap-2 ${
                  suggestion.matchingWarranty
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                }`}
              >
                {suggestion.matchingWarranty ? (
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                )}
                <span>
                  <strong>Triaje sugerido:</strong> {suggestion.reason}
                  {suggestion.workshopName ? ` → ${suggestion.workshopName}` : ''}{' '}
                  ({suggestion.priority})
                </span>
              </div>
            )}
          </div>

          {/* ¿Crear nueva o añadir a abierta? */}
          {openWorkOrders.length > 0 && (
            <div className="space-y-1.5">
              <label className="font-extrabold text-slate-800 block">
                Destino de la incidencia
              </label>
              <select
                value={targetMode}
                onChange={(e) => setTargetMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-blue-300 bg-blue-50/60 font-bold text-slate-800"
              >
                <option value="new">✨ Crear Orden Externa nueva</option>
                {openWorkOrders.map((wo) => {
                  const wsName =
                    workshops.find((w) => w.id === wo.workshopId)?.name ||
                    'Taller externo';
                  return (
                    <option key={wo.id} value={wo.id}>
                      ➕ Añadir a orden abierta {wo.code} ({wsName} • {wo.status})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Taller y prioridad (solo si es orden nueva) */}
          {targetMode === 'new' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">
                  Taller Externo
                </label>
                <select
                  value={workshopId}
                  onChange={(e) => {
                    setWorkshopId(e.target.value);
                    setManualOverrideWs(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-slate-800"
                >
                  {workshops.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} ({ws.specialty})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">
                  Prioridad
                </label>
                <select
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value as WorkOrderPriority);
                    setManualOverridePrio(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-slate-800"
                >
                  <option value="Baja">Baja</option>
                  <option value="Media">Media</option>
                  <option value="Alta">Alta</option>
                  <option value="Crítica (Urgente)">Crítica (Urgente)</option>
                </select>
              </div>
            </div>
          )}

          {/* Toggle Ya en taller */}
          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={enterWorkshopNow}
              onChange={(e) => setEnterWorkshopNow(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-600"
            />
            <span className="font-bold text-slate-800">
              Marcar unidad ya «En taller» ahora mismo
            </span>
          </label>

          {/* Repuestos del almacén opcionales */}
          {availableParts.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center gap-1.5 font-extrabold text-slate-700 text-[11px]">
                <PackagePlus className="w-3.5 h-3.5 text-emerald-600" />
                Lleva repuestos del almacén propio (opcional)
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={selectedPartId || availableParts[0]?.id || ''}
                  onChange={(e) => setSelectedPartId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {availableParts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stockQuantity} disp.)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={selectedPartQty}
                  onChange={(e) =>
                    setSelectedPartQty(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-bold"
                />
                <button
                  type="button"
                  onClick={handleAddPart}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
                >
                  + Añadir
                </button>
              </div>
              {partsDraft.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {partsDraft.map((d) => {
                    const part = spareParts.find((p) => p.id === d.partId);
                    return (
                      <span
                        key={d.partId}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]"
                      >
                        {part?.name || d.partId} ×{d.quantity}
                        <button
                          type="button"
                          onClick={() =>
                            setPartsDraft((prev) =>
                              prev.filter((x) => x.partId !== d.partId)
                            )
                          }
                          className="text-emerald-700 hover:text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!reasonText.trim()}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
          >
            <Wrench className="w-3.5 h-3.5" />
            {targetMode === 'new' ? 'Crear Orden y Enviar' : 'Añadir a Orden Abierta'}
          </button>
        </div>
      </form>
    </div>
  );
};
