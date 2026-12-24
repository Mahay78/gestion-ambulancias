import React, { useEffect, useMemo, useState } from 'react';
import { compressImageFile } from '../utils/imageCompression';
import { getLocalDateString } from '../utils/dateUtils';
import { getDriveSecretToken, uploadDataUrlToUnitFolder } from '../utils/driveSync';
import {
  DEFAULT_FIREBASE_CONFIG,
  PublicPlateEntry,
  UnitBreakdownReport,
  fetchPublicPlates,
  fetchLastUnitReportByPlate,
  isFirebaseStaffAuthenticated,
  submitUnitBreakdownReport,
} from '../utils/firebaseSync';
import { VoiceDictationButton } from './VoiceDictationButton';
import {
  Activity,
  Camera,
  CheckCircle2,
  Send,
  Trash2,
  AlertTriangle,
  ArrowLeft,
  Car,
  Wrench,
  Package,
  User,
  Gauge,
  X,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Clock,
  Check,
} from 'lucide-react';

interface UnitReportViewProps {
  projectId?: string;
  apiKey?: string;
  onExitToLogin: () => void;
  onLocalFallbackSubmit?: (report: UnitBreakdownReport) => void;
}

const REPORTER_NAME_STORAGE_KEY = 'ambulz_unit_reporter_name';

const QUICK_FAULT_CHIPS = [
  'Testigo avería',
  'Luz / prioritario',
  'Frenos / ruido',
  'Batería / arranque',
  'Neumático / pinchazo',
  'Clima / célula',
  'Puerta / camilla',
  'Roce / golpe',
];

const QUICK_EQUIPMENT_CHIPS = [
  'Falta botiquín',
  'Falta oxígeno',
  'Bombillas / fusibles',
  'Chaleco / triángulos',
  'Falta documentación',
  'Collarín / camilla',
];

const normalizePlate = (s: string): string =>
  s.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

const loadSavedReporterName = (): string => {
  try {
    return localStorage.getItem(REPORTER_NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
};

export const UnitReportView: React.FC<UnitReportViewProps> = ({
  projectId = DEFAULT_FIREBASE_CONFIG.projectId,
  apiKey = DEFAULT_FIREBASE_CONFIG.apiKey,
  onExitToLogin,
  onLocalFallbackSubmit,
}) => {
  const [platesList, setPlatesList] = useState<PublicPlateEntry[]>([]);
  const [showAllUnitsPicker, setShowAllUnitsPicker] = useState(false);

  const [plateInput, setPlateInput] = useState('');
  const [selectedPlateEntry, setSelectedPlateEntry] =
    useState<PublicPlateEntry | null>(null);
  const [reporterName, setReporterName] = useState<string>(loadSavedReporterName);
  const [mileage, setMileage] = useState<string>('');
  const [reportType, setReportType] = useState<'averia' | 'dotacion'>('averia');
  const [urgency, setUrgency] =
    useState<UnitBreakdownReport['urgency']>('Prioritaria');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedReport, setSubmittedReport] =
    useState<UnitBreakdownReport | null>(null);
  const [lastReport, setLastReport] = useState<UnitBreakdownReport | null>(null);

  useEffect(() => {
    if (!isFirebaseStaffAuthenticated(projectId, apiKey)) {
      setLastReport(null);
      return;
    }
    const key = selectedPlateEntry?.plate || plateInput;
    const normLen = normalizePlate(key).length;
    if (!key || (!selectedPlateEntry && normLen < 5)) {
      setLastReport(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchLastUnitReportByPlate(key, projectId, apiKey).then((res) => {
        if (!cancelled) setLastReport(res);
      });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedPlateEntry, plateInput, projectId, apiKey]);

  useEffect(() => {
    fetchPublicPlates(projectId, apiKey).then((remotePlates) => {
      if (remotePlates && remotePlates.length > 0) {
        setPlatesList(remotePlates);
      }
    });
  }, [projectId, apiKey]);

  const matchingPlates = useMemo(() => {
    const q = normalizePlate(plateInput);
    if (!q) return [];
    return platesList
      .filter(
        (p) =>
          normalizePlate(p.plate).includes(q) ||
          normalizePlate(p.code).includes(q)
      )
      .slice(0, 6);
  }, [plateInput, platesList]);

  const handlePlateInputChange = (val: string) => {
    setPlateInput(val.toUpperCase());
    const norm = normalizePlate(val);
    const exact = platesList.find(
      (p) =>
        normalizePlate(p.plate) === norm || normalizePlate(p.code) === norm
    );
    if (exact) {
      setSelectedPlateEntry(exact);
      if (!mileage) setMileage(String(exact.mileage));
    } else {
      setSelectedPlateEntry(null);
    }
  };

  const handleSelectSuggestion = (entry: PublicPlateEntry) => {
    setSelectedPlateEntry(entry);
    setPlateInput(entry.plate);
    setMileage(String(entry.mileage));
    setShowAllUnitsPicker(false);
  };

  const handleClearPlate = () => {
    setPlateInput('');
    setSelectedPlateEntry(null);
    setLastReport(null);
  };

  const handleAppendQuickChip = (chip: string) => {
    setDescription((prev) => {
      const cleanPrev = prev.trim();
      if (!cleanPrev) return chip;
      if (cleanPrev.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${cleanPrev}. ${chip}`;
    });
  };

  const handlePhotoCapture = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg('');
    try {
      const nextPhotos: string[] = [];
      for (let i = 0; i < Math.min(files.length, 4 - photos.length); i++) {
        const compressed = await compressImageFile(files[i], 680, 0.6);
        nextPhotos.push(compressed);
      }
      setPhotos((prev) => [...prev, ...nextPhotos].slice(0, 4));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la foto seleccionada.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanPlate = plateInput.trim().toUpperCase();
    if (!cleanPlate) {
      setErrorMsg('Introduce la matrícula del vehículo.');
      return;
    }
    if (!reporterName.trim()) {
      setErrorMsg('Indica tu nombre para saber quién reporta.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg(
        reportType === 'dotacion'
          ? 'Indica qué falta o qué problema hay en la dotación.'
          : 'Describe brevemente la avería detectada.'
      );
      return;
    }

    try {
      localStorage.setItem(REPORTER_NAME_STORAGE_KEY, reporterName.trim());
    } catch {
      // ignorar si storage está bloqueado
    }

    const normInput = normalizePlate(cleanPlate);
    const matchedEntry =
      selectedPlateEntry ||
      platesList.find((p) => normalizePlate(p.plate) === normInput) ||
      null;

    const parsedKm = parseInt(mileage, 10);
    const finalKm =
      !isNaN(parsedKm) && parsedKm >= 0
        ? parsedKm
        : matchedEntry?.mileage || 0;

    const report: UnitBreakdownReport = {
      id: `unit-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...(matchedEntry?.id ? { ambulanceId: matchedEntry.id } : {}),
      ...(matchedEntry?.code ? { ambulanceCode: matchedEntry.code } : {}),
      plate: matchedEntry?.plate || cleanPlate,
      reporterName: reporterName.trim(),
      mileage: finalKm,
      reportType,
      urgency,
      description: description.trim(),
      photos,
      date: getLocalDateString(),
      createdAtIso: new Date().toISOString(),
      status: 'pending',
    };

    setIsSending(true);
    let res: { ok: boolean; error?: string };
    try {
      res = await submitUnitBreakdownReport(report, projectId, apiKey);
    } catch (err) {
      res = {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Error inesperado al enviar el parte.',
      };
    } finally {
      setIsSending(false);
    }

    if (res.ok) {
      if (photos.length > 0 && getDriveSecretToken()) {
        const unitFolder = matchedEntry
          ? `${matchedEntry.code} (${matchedEntry.plate})`
          : cleanPlate;
        photos.forEach((p, idx) => {
          uploadDataUrlToUnitFolder(
            unitFolder,
            `ParteUnidad_${report.date}_foto_${idx + 1}.jpg`,
            p
          );
        });
      }
      if (onLocalFallbackSubmit) onLocalFallbackSubmit(report);
      setSubmittedReport(report);
    } else {
      setErrorMsg(
        res.error ||
          'Error de conexión al enviar. Verifica cobertura de datos.'
      );
    }
  };

  const handleResetForm = () => {
    setSubmittedReport(null);
    setPlateInput('');
    setSelectedPlateEntry(null);
    setMileage('');
    setReportType('averia');
    setUrgency('Prioritaria');
    setDescription('');
    setPhotos([]);
    setErrorMsg('');
    setLastReport(null);
  };

  const quickChips =
    reportType === 'dotacion' ? QUICK_EQUIPMENT_CHIPS : QUICK_FAULT_CHIPS;

  return (
    <div className="min-h-screen relative overflow-hidden bg-slate-950 flex flex-col justify-between p-4 sm:p-6 safe-top safe-bottom">
      {/* Fondo ambiental acorde con la entrada de Ambu-lzflota */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-28 -left-24 w-96 h-96 rounded-full bg-rose-600/20 blur-3xl" />
        <div className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-blue-600/20 blur-3xl" />
      </div>

      <div className="relative z-10 max-w-lg lg:max-w-2xl w-full mx-auto space-y-4">
        {/* Cabecera superior */}
        <div className="flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 flex items-center justify-center shadow-lg shadow-rose-950/50 ring-1 ring-white/20 shrink-0">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight leading-none truncate">
                  Ambu-<span className="text-rose-400">lzflota</span>
                </h1>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-200 text-[10px] font-bold">
                  Parte Rápido
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                Aviso directo de unidad al Encargado de Flota
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToLogin}
            className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5 border border-slate-700 shrink-0 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Acceso Flota</span>
          </button>
        </div>

        {submittedReport ? (
          /* Pantalla de confirmación limpia */
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-panel-in">
            <div className="h-2 w-full bg-gradient-to-r from-emerald-500 to-teal-500" />
            <div className="p-6 sm:p-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-slate-900">
                  {submittedReport.reportType === 'dotacion'
                    ? '¡Parte de dotación enviado!'
                    : '¡Parte de avería enviado!'}
                </h2>
                <p className="text-xs text-slate-500">
                  Ya aparece en la bandeja y la Pizarra del Encargado de Flota.
                </p>
              </div>

              <div className="text-left p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <span className="font-extrabold text-slate-900 text-sm tabular-nums">
                    🚑{' '}
                    {submittedReport.ambulanceCode
                      ? `${submittedReport.ambulanceCode} — ${submittedReport.plate}`
                      : submittedReport.plate}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      submittedReport.urgency === 'Inmovilización Inmediata'
                        ? 'bg-rose-600 text-white'
                        : submittedReport.urgency === 'Prioritaria'
                        ? 'bg-amber-500 text-white'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    {submittedReport.urgency}
                  </span>
                </div>
                <p className="text-slate-800 font-semibold whitespace-pre-wrap">
                  {submittedReport.description}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-1">
                  <span>
                    Reporta: <strong className="text-slate-700">{submittedReport.reporterName}</strong>
                  </span>
                  {submittedReport.mileage > 0 && (
                    <span>
                      Km: <strong className="text-slate-700">{submittedReport.mileage.toLocaleString('es-ES')}</strong>
                    </span>
                  )}
                  <span>
                    Fotos: <strong className="text-slate-700">{submittedReport.photos.length}</strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition"
                >
                  Enviar otro parte
                </button>
                <button
                  type="button"
                  onClick={onExitToLogin}
                  className="w-full py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition"
                >
                  Volver a inicio
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Formulario optimizado para 1 mano en móvil y cómodo en tablet/PC */
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-panel-in"
          >
            {/* Franja superior dinámica según gravedad */}
            <div
              className={`h-1.5 w-full transition-colors ${
                urgency === 'Inmovilización Inmediata'
                  ? 'bg-rose-600'
                  : urgency === 'Prioritaria'
                  ? 'bg-amber-500'
                  : 'bg-blue-600'
              }`}
            />

            <div className="p-5 sm:p-6 space-y-5 text-xs">
              {/* Paso 1: Vehículo / Matrícula */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="unit-plate-input"
                    className="font-extrabold text-slate-900 flex items-center gap-1.5 text-xs"
                  >
                    <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-black inline-flex items-center justify-center">
                      1
                    </span>
                    <Car className="w-4 h-4 text-rose-600" />
                    Matrícula o nº de ambulancia
                  </label>
                  {platesList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllUnitsPicker((v) => !v)}
                      className="text-[11px] font-bold text-blue-700 hover:text-blue-900 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                    >
                      {showAllUnitsPicker ? 'Ocultar lista' : `Lista (${platesList.length})`}
                      {showAllUnitsPicker ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="relative">
                  <input
                    id="unit-plate-input"
                    type="text"
                    required
                    autoFocus
                    value={plateInput}
                    onChange={(e) => handlePlateInputChange(e.target.value)}
                    placeholder="Ej. 4821 o AMB-04"
                    className="w-full pl-3.5 pr-10 py-3 rounded-xl border-2 border-slate-300 bg-slate-50 text-base font-extrabold tracking-wider text-slate-900 uppercase focus:border-blue-600 focus:bg-white focus:outline-none transition"
                  />
                  {plateInput && (
                    <button
                      type="button"
                      onClick={handleClearPlate}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                      title="Limpiar matrícula"
                      aria-label="Limpiar matrícula"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Selector rápido de todas las unidades */}
                {showAllUnitsPicker && platesList.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto">
                    {platesList.map((entry) => {
                      const active = selectedPlateEntry?.id === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => handleSelectSuggestion(entry)}
                          className={`px-2.5 py-2 rounded-lg border text-left transition ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white hover:bg-blue-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold tabular-nums">
                            {entry.code}
                          </div>
                          <div
                            className={`text-[10px] font-semibold tabular-nums ${
                              active ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {entry.plate}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedPlateEntry ? (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      {selectedPlateEntry.code} — {selectedPlateEntry.plate}
                    </span>
                    <span className="text-[11px] text-emerald-700 font-semibold">
                      {selectedPlateEntry.brand} {selectedPlateEntry.model}
                    </span>
                  </div>
                ) : (
                  matchingPlates.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {matchingPlates.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectSuggestion(m)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold text-[11px] transition"
                        >
                          {m.code} · {m.plate}
                        </button>
                      ))}
                    </div>
                  )
                )}

                {lastReport && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-slate-700 block truncate">
                        Último parte ({lastReport.date}): {lastReport.description}
                      </span>
                      <span className="text-slate-500">
                        Por {lastReport.reporterName} • {lastReport.urgency}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-extrabold shrink-0 ${
                        lastReport.status === 'imported'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {lastReport.status === 'imported'
                        ? 'Recibido en flota'
                        : 'Pendiente'}
                    </span>
                  </div>
                )}
              </div>

              {/* Paso 2: Tipo de aviso y Gravedad */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="font-extrabold text-slate-900 flex items-center gap-1.5 mb-2">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-black inline-flex items-center justify-center">
                      2
                    </span>
                    Tipo de aviso
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReportType('averia')}
                      className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                        reportType === 'averia'
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Wrench
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          reportType === 'averia' ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold leading-tight">
                          Avería
                        </div>
                        <div
                          className={`text-[10px] leading-tight mt-0.5 ${
                            reportType === 'averia' ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          Vehículo / fallo
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setReportType('dotacion')}
                      className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                        reportType === 'dotacion'
                          ? 'bg-orange-600 text-white border-orange-700 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Package
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          reportType === 'dotacion' ? 'text-orange-100' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold leading-tight">
                          Dotación
                        </div>
                        <div
                          className={`text-[10px] leading-tight mt-0.5 ${
                            reportType === 'dotacion' ? 'text-orange-100' : 'text-slate-500'
                          }`}
                        >
                          Falta material
                        </div>
                      </div>
                    </button>
                  </div>
                </div>

                <div>
                  <span className="font-extrabold text-slate-900 flex items-center gap-1.5 mb-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    ¿Puede seguir circulando?
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {
                          id: 'Normal',
                          label: 'Leve',
                          sub: 'Sigue',
                        },
                        {
                          id: 'Prioritaria',
                          label: 'Urgente',
                          sub: 'Revisar',
                        },
                        {
                          id: 'Inmovilización Inmediata',
                          label: 'Parada',
                          sub: 'No circula',
                        },
                      ] as const
                    ).map((opt) => {
                      const active = urgency === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setUrgency(opt.id)}
                          className={`py-2 px-1.5 rounded-xl border text-center transition ${
                            active
                              ? opt.id === 'Inmovilización Inmediata'
                                ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                : opt.id === 'Prioritaria'
                                ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                                : 'bg-blue-600 text-white border-blue-700 shadow-xs'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold leading-tight">
                            {opt.label}
                          </div>
                          <div
                            className={`text-[10px] leading-tight mt-0.5 ${
                              active ? 'text-white/85' : 'text-slate-500'
                            }`}
                          >
                            {opt.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Paso 3: Qué ha pasado + chips rápidos en 1 toque + dictado por voz */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="unit-description"
                    className="font-extrabold text-slate-900 flex items-center gap-1.5"
                  >
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-black inline-flex items-center justify-center">
                      3
                    </span>
                    {reportType === 'dotacion'
                      ? '¿Qué falta o qué problema hay?'
                      : '¿Qué avería ha salido?'}
                  </label>
                  <VoiceDictationButton
                    label="Dictar"
                    onTranscript={(txt) =>
                      setDescription((prev) => (prev ? `${prev} ${txt}` : txt))
                    }
                  />
                </div>

                {/* Chips rápidos en 1 toque */}
                <div className="flex flex-wrap gap-1.5">
                  {quickChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleAppendQuickChip(chip)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-blue-50 hover:text-blue-800 hover:border-blue-300 border border-slate-200 text-[11px] font-semibold text-slate-700 transition"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <textarea
                  id="unit-description"
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    reportType === 'dotacion'
                      ? 'Ej. Falta botella de oxígeno de repuesto y 2 chalecos...'
                      : 'Describe el fallo, ruido o testigo encendido...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                />
              </div>

              {/* Quién reporta + Kilómetros */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="unit-reporter-name"
                    className="font-bold text-slate-700 block mb-1"
                  >
                    Tu nombre
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="unit-reporter-name"
                      type="text"
                      required
                      value={reporterName}
                      onChange={(e) => setReporterName(e.target.value)}
                      placeholder="Ej. Juan Pérez"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="unit-mileage"
                    className="font-bold text-slate-700 block mb-1"
                  >
                    Kilómetros actuales
                  </label>
                  <div className="relative">
                    <Gauge className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="unit-mileage"
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={mileage}
                      onChange={(e) => setMileage(e.target.value)}
                      placeholder="Ej. 142500"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                    />
                  </div>
                </div>
              </div>

              {/* Fotos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Fotos (opcional, máx. 4)
                  </span>
                  {photos.length > 0 && (
                    <span className="text-[11px] font-bold text-blue-700">
                      {photos.length}/4 adjunta{photos.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
                <label
                  className={`w-full py-3 px-4 rounded-xl border-2 border-dashed flex items-center justify-center gap-2 font-bold transition ${
                    photos.length >= 4
                      ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                      : 'border-blue-300 bg-blue-50/70 hover:bg-blue-100 text-blue-800 cursor-pointer'
                  }`}
                >
                  <Camera className="w-5 h-5" />
                  <span>
                    {photos.length >= 4
                      ? 'Límite de 4 fotos alcanzado'
                      : 'Sacar foto con cámara o galería'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    disabled={photos.length >= 4}
                    onChange={handlePhotoCapture}
                    className="hidden"
                  />
                </label>

                {photos.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {photos.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative rounded-xl overflow-hidden border border-slate-200 aspect-square"
                      >
                        <img
                          src={src}
                          alt={`Foto ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPhotos((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-1 right-1 p-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow"
                          aria-label={`Eliminar foto ${idx + 1}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSending}
                className={`w-full py-3.5 px-4 rounded-xl text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg transition ${
                  reportType === 'dotacion'
                    ? 'bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 shadow-orange-600/20'
                    : 'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 shadow-rose-600/20'
                }`}
              >
                {isSending ? (
                  <>
                    <Clock className="w-4 h-4 animate-spin" />
                    <span>Enviando a Flota...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>
                      {reportType === 'dotacion'
                        ? 'Enviar Parte de Dotación'
                        : 'Enviar Parte de Avería'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      <footer className="relative z-10 max-w-lg lg:max-w-2xl w-full mx-auto pt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Comunicación directa de unidad con Encargado de Flota</span>
        <span>
          © 2026 Ambu-lzflota · Creado por{' '}
          <strong className="text-slate-200">Fran Callero</strong>
        </span>
      </footer>
    </div>
  );
};
