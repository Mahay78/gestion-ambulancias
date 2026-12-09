import React, { useMemo, useState } from 'react';
import {
  Ambulance,
  ChecklistItemStatus,
  FleetChecklist,
} from '../../types';
import {
  QuickInspectionItemDraft,
  buildQuickInspectionChecklist,
  createInitialQuickInspectionItems,
} from '../../constants/quickInspectionTemplate';
import { VoiceDictationButton } from '../VoiceDictationButton';
import { compressImageFile } from '../../utils/imageCompression';
import { getLocalDateString } from '../../utils/dateUtils';
import { readDashboardClusterWithAi } from '../../utils/aiCopilot';
import {
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Camera,
  Trash2,
  X,
  Gauge,
  OctagonAlert,
  Sparkles,
} from 'lucide-react';

interface QuickInspectionModalProps {
  ambulance: Ambulance;
  inspectorLabel: string;
  onClose: () => void;
  onSave: (
    checklist: Omit<FleetChecklist, 'id'>,
    faultCount: number
  ) => void;
}

export const QuickInspectionModal: React.FC<QuickInspectionModalProps> = ({
  ambulance,
  inspectorLabel,
  onClose,
  onSave,
}) => {
  const [items, setItems] = useState<QuickInspectionItemDraft[]>(() =>
    createInitialQuickInspectionItems()
  );
  const [mileageText, setMileageText] = useState<string>(
    String(ambulance.mileage || '')
  );
  const [generalNote, setGeneralNote] = useState<string>('');
  const [immobilizeUnit, setImmobilizeUnit] = useState<boolean>(false);
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);
  const [clusterBusy, setClusterBusy] = useState<boolean>(false);
  const [clusterMsg, setClusterMsg] = useState<string>('');

  const stats = useMemo(() => {
    let ok = 0;
    let warn = 0;
    let fault = 0;
    for (const item of items) {
      if (item.status === 'OK') ok += 1;
      else if (item.status === 'Observación') warn += 1;
      else fault += 1;
    }
    return { ok, warn, fault, totalIssues: warn + fault };
  }, [items]);

  const setItemStatus = (id: string, status: ChecklistItemStatus) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? {
              ...it,
              status,
              comment: status === 'OK' ? '' : it.comment,
              photoUrl: status === 'OK' ? undefined : it.photoUrl,
            }
          : it
      )
    );
  };

  const setItemComment = (id: string, comment: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, comment } : it))
    );
  };

  const handlePhotoUpload = async (id: string, file?: File) => {
    if (!file) return;
    setPhotoBusyId(id);
    try {
      const dataUrl = await compressImageFile(file, 720, 0.65);
      setItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, photoUrl: dataUrl } : it))
      );
    } catch {
      // ignorar si falla la compresión
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleDashboardClusterScan = async (file?: File) => {
    if (!file) return;
    setClusterBusy(true);
    setClusterMsg('');
    try {
      const dataUrl = await compressImageFile(file, 960, 0.72);
      const res = await readDashboardClusterWithAi(dataUrl);
      if (!res.ok) {
        setClusterMsg(`⚠️ ${res.error || 'No se pudo leer el cuadro.'}`);
        return;
      }
      const updates: string[] = [];
      if (res.mileage && res.mileage > 0) {
        setMileageText(String(res.mileage));
        updates.push(`${res.mileage.toLocaleString()} km`);
      }
      if (res.warnings.length > 0) {
        setItems((prev) =>
          prev.map((it) => {
            const matched = res.warnings.filter((w) => w.quickItemId === it.id);
            if (matched.length === 0) return it;
            const hasFault = matched.some((w) => w.severity === 'Avería');
            const noteText = matched
              .map((w) => `${w.name}: ${w.note}`)
              .join(' • ');
            return {
              ...it,
              status: hasFault ? 'Avería' : 'Observación',
              comment: it.comment ? `${it.comment} • ${noteText}` : noteText,
              photoUrl: it.photoUrl || dataUrl,
            };
          })
        );
        updates.push(`${res.warnings.length} testigo(s) marcado(s)`);
      } else {
        updates.push('sin testigos de avería');
      }
      setClusterMsg(`✨ IA cuadro: ${updates.join(' • ')}`);
    } catch {
      setClusterMsg('⚠️ No se pudo procesar la foto del salpicadero.');
    } finally {
      setClusterBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedKm = parseInt(mileageText.replace(/[^0-9]/g, ''), 10);
    const finalMileage =
      !Number.isNaN(parsedKm) && parsedKm > 0
        ? Math.max(ambulance.mileage, parsedKm)
        : ambulance.mileage;

    const checklist = buildQuickInspectionChecklist({
      ambulanceId: ambulance.id,
      date: getLocalDateString(),
      inspectorName: inspectorLabel,
      mileageAtInspection: finalMileage,
      items,
      immobilizeUnit: immobilizeUnit && stats.totalIssues > 0,
      generalNote,
    });

    onSave(checklist, stats.totalIssues);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-3xl sm:rounded-2xl shadow-2xl border-0 sm:border sm:border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Cabecera fija móvil y tablet */}
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 bg-slate-900 text-white shrink-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold truncate">
                  Revisión Rápida — {ambulance.code} ({ambulance.plate})
                </h3>
                <p className="text-[11px] text-slate-300 truncate">
                  Todo empieza en OK • Toca solo lo que veas mal y va directo a Pizarra
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label="Cerrar revisión rápida"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Barra compacta de km, lector IA de salpicadero y contadores en vivo */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-1.5 text-xs">
                <Gauge className="w-4 h-4 text-blue-300 shrink-0" />
                <span className="text-slate-300 font-bold">Km:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={mileageText}
                  onChange={(e) =>
                    setMileageText(e.target.value.replace(/[^0-9]/g, ''))
                  }
                  className="w-24 bg-transparent text-white font-extrabold focus:outline-none text-sm tabular-nums"
                  aria-label="Kilometraje actual"
                />
              </label>

              <label
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold cursor-pointer transition ${
                  clusterBusy ? 'opacity-60 pointer-events-none' : ''
                }`}
                title="Hacer foto al cuadro de instrumentos para leer km y testigos con Gemini IA"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{clusterBusy ? 'Leyendo...' : 'Foto cuadro IA'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    handleDashboardClusterScan(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-extrabold tabular-nums">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                ✓ {stats.ok} OK
              </span>
              {stats.warn > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  ⚠ {stats.warn} Aviso
                </span>
              )}
              {stats.fault > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/50">
                  ✕ {stats.fault} Avería
                </span>
              )}
            </div>
          </div>

          {clusterMsg && (
            <div className="px-3 py-1.5 rounded-xl bg-indigo-950/80 border border-indigo-500/40 text-indigo-100 text-[11px] font-bold">
              {clusterMsg}
            </div>
          )}
        </div>

        {/* Cuerpo scrollable: 1 columna en móvil, 2 columnas en tablet/escritorio */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 bg-slate-50 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {items.map((item) => {
              const isOk = item.status === 'OK';
              const isWarn = item.status === 'Observación';
              const isFault = item.status === 'Avería';

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border transition space-y-2.5 ${
                    isFault
                      ? 'bg-rose-50/90 border-rose-300 ring-1 ring-rose-200'
                      : isWarn
                      ? 'bg-amber-50/90 border-amber-300 ring-1 ring-amber-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                      {item.section}
                    </span>
                    <p className="text-sm font-extrabold text-slate-900">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-slate-500">{item.hint}</p>
                  </div>

                  {/* Botones grandes táctiles (mínimo 44px para pulgar en móvil/tablet) */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setItemStatus(item.id, 'OK')}
                      className={`min-h-[44px] rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 border transition ${
                        isOk
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemStatus(item.id, 'Observación')}
                      className={`min-h-[44px] rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 border transition ${
                        isWarn
                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-amber-50'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Aviso
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemStatus(item.id, 'Avería')}
                      className={`min-h-[44px] rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 border transition ${
                        isFault
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50'
                      }`}
                    >
                      <XCircle className="w-4 h-4 shrink-0" />
                      Avería
                    </button>
                  </div>

                  {/* Detalle rápido desplegable solo si se marcó Aviso o Avería */}
                  {!isOk && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={item.comment}
                          onChange={(e) =>
                            setItemComment(item.id, e.target.value)
                          }
                          placeholder={`Describe brevemente (${item.label.toLowerCase()})...`}
                          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <VoiceDictationButton
                          onTranscript={(txt) =>
                            setItemComment(
                              item.id,
                              item.comment ? `${item.comment} ${txt}` : txt
                            )
                          }
                          label="Voz"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer min-h-[40px]">
                          <Camera className="w-4 h-4 text-blue-600" />
                          {photoBusyId === item.id
                            ? 'Procesando...'
                            : item.photoUrl
                            ? 'Cambiar foto'
                            : 'Hacer foto'}
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              handlePhotoUpload(item.id, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        {item.photoUrl && (
                          <div className="flex items-center gap-2">
                            <img
                              src={item.photoUrl}
                              alt={`Foto ${item.label}`}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-300"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) =>
                                  prev.map((it) =>
                                    it.id === item.id
                                      ? { ...it, photoUrl: undefined }
                                      : it
                                  )
                                )
                              }
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              aria-label="Eliminar foto"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Alerta de inmovilización si hay fallos */}
          {stats.totalIssues > 0 && (
            <label
              className={`flex items-center gap-3 p-3.5 rounded-2xl border cursor-pointer transition ${
                immobilizeUnit
                  ? 'bg-rose-50 border-rose-400 text-rose-950'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <input
                type="checkbox"
                checked={immobilizeUnit}
                onChange={(e) => setImmobilizeUnit(e.target.checked)}
                className="w-5 h-5 rounded border-rose-400 text-rose-600 shrink-0"
              />
              <OctagonAlert
                className={`w-5 h-5 shrink-0 ${
                  immobilizeUnit ? 'text-rose-600' : 'text-slate-400'
                }`}
              />
              <div className="text-xs">
                <p className="font-extrabold">
                  Inmovilizar ambulancia (pasar a «Fuera de servicio»)
                </p>
                <p className="text-[11px] opacity-80">
                  Márcalo solo si no puede salir a servicio hasta pasar por taller
                </p>
              </div>
            </label>
          )}

          {/* Nota general opcional */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
            <label className="text-xs font-extrabold text-slate-700 block">
              Nota adicional de revisión (opcional)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={generalNote}
                onChange={(e) => setGeneralNote(e.target.value)}
                placeholder="Ej: Revisada en base central antes del turno de tarde..."
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <VoiceDictationButton
                onTranscript={(txt) =>
                  setGeneralNote((prev) => (prev ? `${prev} ${txt}` : txt))
                }
                label="Voz"
              />
            </div>
          </div>
        </div>

        {/* Pie fijo al alcance del pulgar */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-white border-t border-slate-200 shrink-0 flex flex-wrap items-center justify-between gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="text-xs font-bold text-slate-600">
            {stats.totalIssues === 0 ? (
              <span className="text-emerald-700">
                ✓ Sin fallos — quedará revisada hoy
              </span>
            ) : (
              <span className="text-rose-700">
                {stats.totalIssues} incidencia(s) irán directo a Pizarra
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`flex-1 sm:flex-none px-5 min-h-[44px] rounded-xl text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition ${
                stats.totalIssues === 0
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : immobilizeUnit
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              {stats.totalIssues === 0
                ? 'Guardar OK en Pizarra'
                : `Guardar en Pizarra (${stats.totalIssues})`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
