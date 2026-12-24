import React, { useMemo, useState } from 'react';
import {
  Ambulance,
  SharedBoardCategory,
  SharedBoardNotice,
} from '../../types';
import { partitionAndSortSharedBoard } from '../../utils/sharedBoard';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Megaphone,
  PictureInPicture2,
  Pin,
  Plus,
  Truck,
  X,
} from 'lucide-react';

interface DockedBoardPanelProps {
  notices: SharedBoardNotice[];
  ambulances: Ambulance[];
  onAddQuickNotice: (params: {
    text: string;
    category: SharedBoardCategory;
    urgent: boolean;
    pinned: boolean;
    ambulanceId?: string;
  }) => void;
  onToggleDone: (noticeId: string, done: boolean) => void;
  onSelectAmbulance: (ambulanceId: string) => void;
  onOpenFullBoard: () => void;
  onClose?: () => void;
  onTogglePip?: () => void;
  isPipOpen?: boolean;
  mode?: 'docked' | 'drawer';
}

const CATEGORY_PILL_STYLES: Record<SharedBoardCategory, string> = {
  'Falta material / Compra':
    'bg-purple-50 text-purple-800 border-purple-200',
  'Aviso Flota': 'bg-blue-50 text-blue-800 border-blue-200',
  'Taller / Gestión': 'bg-amber-50 text-amber-800 border-amber-200',
  General: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const DockedBoardPanel: React.FC<DockedBoardPanelProps> = ({
  notices,
  ambulances,
  onAddQuickNotice,
  onToggleDone,
  onSelectAmbulance,
  onOpenFullBoard,
  onClose,
  onTogglePip,
  isPipOpen = false,
  mode = 'docked',
}) => {
  const [quickText, setQuickText] = useState('');

  const { pending } = useMemo(
    () => partitionAndSortSharedBoard(notices),
    [notices]
  );

  const ambulanceMap = useMemo(
    () => new Map(ambulances.map((a) => [a.id, a])),
    [ambulances]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickText.trim();
    if (!clean) return;
    onAddQuickNotice({
      text: clean,
      category: 'Falta material / Compra',
      urgent: false,
      pinned: false,
    });
    setQuickText('');
  };

  return (
    <div
      className={`flex flex-col overflow-hidden ${
        mode === 'drawer'
          ? 'h-full bg-white border-l border-slate-200 shadow-2xl'
          : 'bg-slate-50/80 sticky top-[52px] h-[calc(100vh-84px)]'
      }`}
    >
      {/* Cabecera */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-white/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Megaphone className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-slate-900 truncate">
              Tablón Común
            </h3>
            <p className="text-[10px] font-semibold text-slate-500">
              {pending.length} pendiente{pending.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onTogglePip && (
            <button
              type="button"
              onClick={onTogglePip}
              className={`p-1.5 rounded-lg border transition ${
                isPipOpen
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white hover:bg-indigo-50 text-indigo-700 border-slate-200 hover:border-indigo-300'
              }`}
              title="Sacar Tablón en ventana flotante siempre encima (PiP)"
              aria-label="Abrir Tablón en ventana flotante"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFullBoard}
            className="px-2 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-[11px] font-bold text-indigo-700 flex items-center gap-0.5 transition"
            title="Abrir vista completa del Tablón"
          >
            Abrir
            <ArrowUpRight className="w-3 h-3" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition"
              title={mode === 'drawer' ? 'Cerrar panel' : 'Ocultar Tablón lateral'}
              aria-label="Cerrar Tablón lateral"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Entrada rápida */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-b border-slate-200 bg-white flex items-center gap-1.5 shrink-0"
      >
        <input
          type="text"
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
          placeholder="Apuntar falta rápida..."
          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
        />
        <button
          type="submit"
          disabled={!quickText.trim()}
          className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold flex items-center justify-center shrink-0"
          title="Añadir al Tablón Común"
          aria-label="Añadir al Tablón Común"
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>

      {/* Lista de pendientes */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {pending.length === 0 ? (
          <div className="py-8 px-3 text-center space-y-1.5">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <p className="text-xs font-bold text-slate-800">¡Tablón al día!</p>
            <p className="text-[11px] text-slate-500">
              Pulsa <strong>Pasar al Tablón</strong> en cualquier coche o apunta algo arriba.
            </p>
          </div>
        ) : (
          pending.map((notice) => {
            const amb = notice.ambulanceId
              ? ambulanceMap.get(notice.ambulanceId)
              : undefined;
            return (
              <article
                key={notice.id}
                className={`p-2.5 rounded-xl border space-y-2 transition ${
                  notice.urgent
                    ? 'border-rose-300 border-l-4 border-l-rose-600 bg-rose-50/40'
                    : notice.pinned
                    ? 'border-amber-300 border-l-4 border-l-amber-500 bg-amber-50/40'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1 text-[10px] font-extrabold">
                  {notice.pinned && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-0.5">
                      <Pin className="w-2.5 h-2.5" />
                    </span>
                  )}
                  {notice.urgent && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 inline-flex items-center gap-0.5">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      URG
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded-full border truncate max-w-[140px] ${
                      CATEGORY_PILL_STYLES[notice.category]
                    }`}
                  >
                    {notice.category}
                  </span>
                  {amb && (
                    <button
                      type="button"
                      onClick={() => onSelectAmbulance(amb.id)}
                      className="px-1.5 py-0.5 rounded-full bg-slate-900 hover:bg-blue-700 text-white inline-flex items-center gap-1 transition"
                      title={`Seleccionar ${amb.code} en la Pizarra`}
                    >
                      <Truck className="w-2.5 h-2.5" />
                      {amb.code}
                    </button>
                  )}
                </div>

                <p className="text-xs font-semibold text-slate-900 whitespace-pre-wrap break-words leading-snug">
                  {notice.text}
                </p>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] text-slate-500 truncate">
                    {notice.createdBy}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleDone(notice.id, true)}
                    className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                  >
                    <Check className="w-3 h-3" />
                    Hecho
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
