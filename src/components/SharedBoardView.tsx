import React, { useEffect, useMemo, useState } from 'react';
import {
  Ambulance,
  SharedBoardCategory,
  SharedBoardNotice,
} from '../types';
import {
  SHARED_BOARD_CATEGORIES,
  partitionAndSortSharedBoard,
} from '../utils/sharedBoard';
import { compressImageFile } from '../utils/imageCompression';
import { DriveImage } from './DriveImage';
import { VoiceDictationButton } from './VoiceDictationButton';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';

interface SharedBoardViewProps {
  notices: SharedBoardNotice[];
  ambulances: Ambulance[];
  activeActorLabel: string;
  isOnline?: boolean;
  firebaseUserEmail?: string | null;
  realtimeLive?: boolean;
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  syncError?: string;
  initialSearchQuery?: string;
  onOpenCloudSync?: () => void;
  onAddNotice: (params: {
    text: string;
    category: SharedBoardCategory;
    urgent: boolean;
    pinned: boolean;
    ambulanceId?: string;
    photoUrl?: string;
  }) => void;
  onToggleDone: (noticeId: string, done: boolean, resolutionNote?: string) => void;
  onTogglePin: (noticeId: string) => void;
  onDeleteNotice: (noticeId: string) => void;
  onSendToPizarra?: (ambulanceId: string, notice: SharedBoardNotice) => void;
  onOpenAmbulance?: (ambulanceId: string) => void;
}

const CATEGORY_STYLES: Record<SharedBoardCategory, string> = {
  'Falta material / Compra':
    'bg-purple-50 text-purple-800 border-purple-200',
  'Aviso Flota': 'bg-blue-50 text-blue-800 border-blue-200',
  'Taller / Gestión': 'bg-amber-50 text-amber-800 border-amber-200',
  General: 'bg-slate-100 text-slate-700 border-slate-200',
};

const formatDateTimeEs = (iso?: string): string => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

export const SharedBoardView: React.FC<SharedBoardViewProps> = ({
  notices,
  ambulances,
  activeActorLabel,
  isOnline = true,
  firebaseUserEmail,
  realtimeLive = false,
  syncStatus = 'idle',
  syncError = '',
  initialSearchQuery = '',
  onOpenCloudSync,
  onAddNotice,
  onToggleDone,
  onTogglePin,
  onDeleteNotice,
  onSendToPizarra,
  onOpenAmbulance,
}) => {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<SharedBoardCategory>(
    'Falta material / Compra'
  );
  const [urgent, setUrgent] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [ambulanceId, setAmbulanceId] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState('');

  const [viewMode, setViewMode] = useState<'pending' | 'resolved'>('pending');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | SharedBoardCategory>(
    'Todas'
  );
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string>('');

  useEffect(() => {
    if (initialSearchQuery) {
      setSearchQuery(initialSearchQuery);
      setViewMode('pending');
      setCategoryFilter('Todas');
    }
  }, [initialSearchQuery]);

  const { pending, resolved } = useMemo(
    () => partitionAndSortSharedBoard(notices),
    [notices]
  );

  const urgentPendingCount = useMemo(
    () => pending.filter((n) => n.urgent).length,
    [pending]
  );

  const ambulanceMap = useMemo(
    () => new Map(ambulances.map((a) => [a.id, a])),
    [ambulances]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const compressed = await compressImageFile(file, 960, 0.72);
      setPhotoUrl(compressed);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onAddNotice({
      text: clean,
      category,
      urgent,
      pinned,
      ambulanceId: ambulanceId || undefined,
      photoUrl,
    });
    setText('');
    setUrgent(false);
    setPinned(false);
    setAmbulanceId('');
    setPhotoUrl(undefined);
    setPhotoError('');
    setViewMode('pending');
    showToast('✅ Publicado en el Tablón Común para todo el equipo.');
  };

  const visibleList = useMemo(() => {
    const base = viewMode === 'pending' ? pending : resolved;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((n) => {
      if (categoryFilter !== 'Todas' && n.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const amb = n.ambulanceId ? ambulanceMap.get(n.ambulanceId) : undefined;
      const haystack = `${n.text} ${n.category} ${n.createdBy} ${n.doneBy || ''} ${
        amb ? `${amb.code} ${amb.plate}` : ''
      }`.toLowerCase();
      return haystack.includes(q);
    });
  }, [viewMode, pending, resolved, categoryFilter, searchQuery, ambulanceMap]);

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Tablón Común — Cosas que Faltan y Avisos
            </h2>
            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                Publicando como{' '}
                <strong className="text-slate-700">{activeActorLabel}</strong>
              </span>
              {syncStatus === 'syncing' ? (
                <span className="text-blue-600 font-bold">
                  · ⏳ Guardando en la nube...
                </span>
              ) : firebaseUserEmail && isOnline && realtimeLive ? (
                <span className="text-emerald-700 font-bold">
                  · 🟢 En vivo en todos los dispositivos
                </span>
              ) : !isOnline ? (
                <span className="text-amber-700 font-bold">
                  · 🟠 Sin conexión (se subirá al volver internet)
                </span>
              ) : (
                <span className="text-amber-700 font-bold">
                  · 🟠 Modo local (sin Cuenta Flota Email)
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200">
            {pending.length} pendiente{pending.length === 1 ? '' : 's'}
          </span>
          {urgentPendingCount > 0 && (
            <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              {urgentPendingCount} urgente{urgentPendingCount === 1 ? '' : 's'}
            </span>
          )}
          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200">
            {resolved.length} resuelta{resolved.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Aviso claro si está en Modo Local o si hubo error al subir a Firebase */}
      {(!firebaseUserEmail || syncStatus === 'error') && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            {syncStatus === 'error' && syncError
              ? `⚠️ No se pudo sincronizar el Tablón con Firebase: ${syncError}`
              : '⚠️ Estás en Modo Clave Local: lo que publiques aquí solo se verá en este dispositivo hasta que conectes tu Cuenta Flota (Email).'}
          </span>
          {onOpenCloudSync && (
            <button
              type="button"
              onClick={onOpenCloudSync}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold shrink-0"
            >
              Conectar y Sincronizar ahora
            </button>
          )}
        </div>
      )}

      {toastMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
          {toastMsg}
        </div>
      )}

      {/* Formulario rápido para publicar en 3 segundos */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="shared-board-input"
            className="text-xs font-extrabold text-slate-800 uppercase tracking-wide"
          >
            Apuntar algo que falta o un aviso para todos
          </label>
          <VoiceDictationButton
            label="Dictar nota"
            onTranscript={(spoken) =>
              setText((prev) => (prev ? `${prev} ${spoken}` : spoken))
            }
          />
        </div>

        <textarea
          id="shared-board-input"
          rows={2}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ej: Faltan bombillas H7 y cinta americana en nave · Recoger documentación de AMB-08 · Revisar stock de fusibles..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
        />

        {/* Categorías en 1 toque */}
        <div className="flex flex-wrap items-center gap-1.5">
          {SHARED_BOARD_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                category === cat
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Opciones rápidas + unidad + foto + publicar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setUrgent((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1 ${
              urgent
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white hover:bg-rose-50 text-slate-700 border-slate-300'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Urgente
          </button>

          <button
            type="button"
            onClick={() => setPinned((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1 ${
              pinned
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-300'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            Fijar arriba
          </button>

          <select
            value={ambulanceId}
            onChange={(e) => setAmbulanceId(e.target.value)}
            aria-label="Vincular ambulancia opcional"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="">Sin unidad específica</option>
            {ambulances.map((amb) => (
              <option key={amb.id} value={amb.id}>
                {amb.code} ({amb.plate})
              </option>
            ))}
          </select>

          <label className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer">
            <Camera className="w-3.5 h-3.5 text-indigo-600" />
            <span>{photoUrl ? 'Cambiar foto' : 'Foto'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoChange}
              className="hidden"
            />
          </label>

          <button
            type="submit"
            disabled={!text.trim()}
            className="ml-auto px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Publicar en el Tablón
          </button>
        </div>

        {photoError && (
          <p className="text-xs font-semibold text-rose-600">{photoError}</p>
        )}

        {photoUrl && (
          <div className="flex items-center gap-3 pt-1">
            <img
              src={photoUrl}
              alt="Vista previa adjunta"
              className="w-16 h-16 rounded-xl object-cover border border-slate-200"
            />
            <button
              type="button"
              onClick={() => setPhotoUrl(undefined)}
              className="text-xs font-bold text-rose-600 hover:underline flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Quitar foto
            </button>
          </div>
        )}
      </form>

      {/* Filtros y pestañas Pendientes / Resueltas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode('pending')}
              className={`px-3 py-1.5 rounded-lg transition ${
                viewMode === 'pending'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pendientes ({pending.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('resolved')}
              className={`px-3 py-1.5 rounded-lg transition ${
                viewMode === 'resolved'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resueltas ({resolved.length})
            </button>
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar en el tablón..."
              className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                title="Mostrar todo el tablón"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['Todas', ...SHARED_BOARD_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                categoryFilter === cat
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Listado de notas */}
      {visibleList.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            {viewMode === 'pending'
              ? '¡Tablón al día! No hay nada pendiente con estos filtros.'
              : 'Todavía no hay notas resueltas registradas.'}
          </p>
          <p className="text-xs text-slate-500">
            Usa el recuadro de arriba para apuntar material que falte, recados o avisos para todo el equipo.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleList.map((notice) => {
            const amb = notice.ambulanceId
              ? ambulanceMap.get(notice.ambulanceId)
              : undefined;
            return (
              <article
                key={notice.id}
                className={`bg-white rounded-2xl border shadow-xs p-4 transition ${
                  notice.done
                    ? 'border-slate-200 opacity-85'
                    : notice.urgent
                    ? 'border-rose-300 border-l-4 border-l-rose-600 bg-rose-50/20'
                    : notice.pinned
                    ? 'border-amber-300 border-l-4 border-l-amber-500 bg-amber-50/20'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Badges superiores */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                      {notice.pinned && !notice.done && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-0.5">
                          <Pin className="w-3 h-3" /> FIJADO
                        </span>
                      )}
                      {notice.urgent && !notice.done && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 inline-flex items-center gap-0.5">
                          <AlertTriangle className="w-3 h-3" /> URGENTE
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full border ${
                          CATEGORY_STYLES[notice.category]
                        }`}
                      >
                        {notice.category}
                      </span>
                      {amb && (
                        <button
                          type="button"
                          onClick={() => onOpenAmbulance?.(amb.id)}
                          className="px-2 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center gap-1"
                          title={`Abrir ${amb.code} en la Pizarra`}
                        >
                          <Truck className="w-3 h-3" />
                          {amb.code} ({amb.plate})
                        </button>
                      )}
                    </div>

                    {/* Texto principal */}
                    <p
                      className={`text-sm font-semibold whitespace-pre-wrap break-words ${
                        notice.done
                          ? 'line-through text-slate-500'
                          : 'text-slate-900'
                      }`}
                    >
                      {notice.text}
                    </p>

                    {/* Foto adjunta (con soporte Google Drive gdrive://) */}
                    {notice.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(notice.photoUrl || null)}
                        className="block rounded-xl overflow-hidden border border-slate-200 hover:ring-2 hover:ring-indigo-500 transition w-fit"
                        title="Ampliar foto"
                      >
                        <DriveImage
                          src={notice.photoUrl}
                          alt="Foto adjunta del tablón"
                          className="max-h-36 max-w-[220px] object-cover"
                        />
                      </button>
                    )}

                    {/* Pie de autoría y resolución */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        Apuntado por{' '}
                        <strong className="text-slate-700">
                          {notice.createdBy}
                        </strong>{' '}
                        · {formatDateTimeEs(notice.createdAt)}
                      </span>
                      {notice.done && notice.doneBy && (
                        <span className="text-emerald-700 font-semibold">
                          ✓ Resuelto por {notice.doneBy} ·{' '}
                          {formatDateTimeEs(notice.doneAt)}
                          {notice.resolutionNote
                            ? ` (${notice.resolutionNote})`
                            : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Acciones rápidas */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!notice.done ? (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleDone(notice.id, true);
                          showToast('✅ Marcado como hecho en el Tablón Común.');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1 shadow-xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Hecho
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleDone(notice.id, false);
                          showToast('↩️ Nota reabierta en Pendientes.');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reabrir
                      </button>
                    )}

                    {!notice.done && (
                      <button
                        type="button"
                        onClick={() => onTogglePin(notice.id)}
                        className={`p-1.5 rounded-lg border transition ${
                          notice.pinned
                            ? 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
                            : 'bg-white border-slate-200 text-slate-500 hover:text-amber-700 hover:border-amber-300'
                        }`}
                        title={
                          notice.pinned
                            ? 'Quitar fijado'
                            : 'Fijar arriba del tablón'
                        }
                        aria-label={
                          notice.pinned
                            ? 'Quitar fijado'
                            : 'Fijar arriba del tablón'
                        }
                      >
                        {notice.pinned ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    {!notice.done && amb && onSendToPizarra && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendToPizarra(amb.id, notice);
                          showToast(
                            `📋 Copiado como tarea en la Pizarra de ${amb.code}.`
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold flex items-center gap-1"
                        title={`Copiar esta nota a las tareas de ${amb.code} en La Pizarra`}
                      >
                        Pizarra <ArrowRight className="w-3 h-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            '¿Eliminar esta nota del Tablón Común para todo el equipo?'
                          )
                        ) {
                          onDeleteNotice(notice.id);
                        }
                      }}
                      className="p-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-slate-400 hover:text-rose-600 transition"
                      title="Eliminar nota"
                      aria-label="Eliminar nota"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox de foto ampliada */}
      {lightboxSrc && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full bg-white rounded-2xl p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center shadow-lg"
              aria-label="Cerrar imagen"
            >
              <X className="w-4 h-4" />
            </button>
            <DriveImage
              src={lightboxSrc}
              alt="Foto del tablón ampliada"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
