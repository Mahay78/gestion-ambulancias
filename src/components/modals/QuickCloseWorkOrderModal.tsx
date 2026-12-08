import React, { useState } from 'react';
import { Ambulance, ExternalWorkshop, WorkOrder } from '../../types';
import { VoiceDictationButton } from '../VoiceDictationButton';
import { CheckCircle2, ShieldCheck, X } from 'lucide-react';

interface QuickCloseWorkOrderModalProps {
  workOrder: WorkOrder;
  ambulance: Ambulance;
  workshop?: ExternalWorkshop;
  onClose: () => void;
  onConfirmClose: (params: {
    workshopReport: string;
    warranty: string;
    markAmbulanceAvailable: boolean;
  }) => void;
}

const WARRANTY_PRESETS = [
  '3 meses / 5.000 km',
  '6 meses / 10.000 km',
  '12 meses',
  'Sin garantía específica',
];

export const QuickCloseWorkOrderModal: React.FC<
  QuickCloseWorkOrderModalProps
> = ({ workOrder, ambulance, workshop, onClose, onConfirmClose }) => {
  const [workshopReport, setWorkshopReport] = useState(
    workOrder.workshopReport || ''
  );
  const [warranty, setWarranty] = useState(
    workOrder.warranty &&
      workOrder.warranty !== 'Pendiente de confirmar por taller'
      ? workOrder.warranty
      : '6 meses / 10.000 km'
  );
  const [markAvailable, setMarkAvailable] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmClose({
      workshopReport: workshopReport.trim(),
      warranty: warranty.trim() || 'Estándar taller',
      markAmbulanceAvailable: markAvailable,
    });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="px-5 py-4 bg-emerald-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-300" />
            <div>
              <h3 className="text-sm font-extrabold">
                Cerrar {workOrder.code} — {ambulance.code}
              </h3>
              <p className="text-[11px] text-emerald-200">
                {workshop?.name || 'Taller externo'} • {workOrder.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-emerald-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-extrabold text-slate-800 block">
              ¿Qué reparó el taller? (Informe rápido)
            </label>
            <div className="flex items-start gap-2">
              <textarea
                rows={3}
                autoFocus
                value={workshopReport}
                onChange={(e) => setWorkshopReport(e.target.value)}
                placeholder="Ej: Sustitución de pastillas delanteras, purgado de frenos y prueba en carretera OK."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <VoiceDictationButton
                onTranscript={(txt) =>
                  setWorkshopReport((prev) => (prev ? `${prev} ${txt}` : txt))
                }
                label="Dictar"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Garantía de la reparación
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WARRANTY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWarranty(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                    warranty === preset
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={warranty}
              onChange={(e) => setWarranty(e.target.value)}
              placeholder="Ej: 6 meses / 10.000 km"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
            />
          </div>

          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={markAvailable}
              onChange={(e) => setMarkAvailable(e.target.checked)}
              className="w-4 h-4 rounded border-emerald-400 text-emerald-600"
            />
            <span className="font-bold text-emerald-950">
              Dejar {ambulance.code} como «Disponible» en la flota
            </span>
          </label>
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
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Confirmar cierre
          </button>
        </div>
      </form>
    </div>
  );
};
