import React, { useState } from 'react';
import { SparePart } from '../../types';
import { ClipboardCheck, Minus, Plus, X } from 'lucide-react';

interface PhysicalCountModalProps {
  part: SparePart;
  onConfirmCount: (partId: string, realCount: number, notes?: string) => void;
  onClose: () => void;
}

export const PhysicalCountModal: React.FC<PhysicalCountModalProps> = ({
  part,
  onConfirmCount,
  onClose,
}) => {
  const [realCount, setRealCount] = useState<number>(part.stockQuantity);
  const [notes, setNotes] = useState('');

  const delta = realCount - part.stockQuantity;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmCount(part.id, Math.max(0, realCount), notes);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-blue-600" />
            Recuento Físico de Inventario
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar recuento"
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="font-bold text-slate-900 text-sm">{part.name}</div>
          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
            {part.sku} • {part.warehouseLocation}
          </div>
          <div className="mt-2 flex items-center justify-between text-slate-700">
            <span>Stock actual en app:</span>
            <strong className="text-slate-900">{part.stockQuantity} uds.</strong>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="font-bold text-slate-700 block mb-1.5">
              Unidades reales contadas en estantería
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRealCount((v) => Math.max(0, v - 1))}
                className="p-2.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200"
                aria-label="Restar 1"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={0}
                required
                autoFocus
                value={realCount}
                onChange={(e) =>
                  setRealCount(Math.max(0, parseInt(e.target.value, 10) || 0))
                }
                className="flex-1 text-center text-lg font-extrabold py-2 rounded-xl border border-slate-300 bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setRealCount((v) => v + 1)}
                className="p-2.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200"
                aria-label="Sumar 1"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={`p-2.5 rounded-xl border text-center font-bold ${
              delta === 0
                ? 'bg-slate-50 border-slate-200 text-slate-600'
                : delta > 0
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {delta === 0
              ? 'El stock físico coincide con la app (sin ajuste).'
              : `Se registrará un movimiento de Ajuste de ${delta > 0 ? `+${delta}` : delta} uds.`}
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">
              Nota del recuento (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Recuento mensual estante B2"
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={delta === 0}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold"
            >
              Aplicar Ajuste
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
