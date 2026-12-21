import React, { useState } from 'react';
import {
  Ambulance,
  ExternalWorkshop,
  FleetChecklist,
  PreventiveSchedule,
  SparePart,
  StockMovement,
  UserRole,
  WorkOrder,
} from '../../types';
import {
  CloudSyncConfig,
  StorageUsageStats,
  formatBytes,
  loadAutoBackupSnapshot,
} from '../../utils/storage';
import { DEFAULT_FIREBASE_CONFIG } from '../../utils/firebaseSync';
import { hasCustomManagerPin, updateManagerPin } from '../../utils/security';
import {
  backupFleetJsonToGoogleDrive,
  generateDriveSecretToken,
  openGoogleDriveFolder,
  saveDriveSecretToken,
  saveDriveWebhookUrl,
} from '../../utils/driveSync';
import driveScriptSource from '../../../GOOGLE_DRIVE_SCRIPT.gs?raw';
import { exportFleetAndStockToCSV } from '../../utils/shareAndPrint';
import { getLocalDateString } from '../../utils/dateUtils';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';

interface BackupAndSyncModalProps {
  currentRole: UserRole;
  storageStats: StorageUsageStats;
  cloudConfig: CloudSyncConfig;
  firebaseStatusMsg: string;
  isSyncingFirebase: boolean;
  firebaseUserEmail?: string | null;
  pendingSyncCount?: number;
  driveWebhookUrl: string;
  onDriveWebhookUrlChange: (url: string) => void;
  driveSecretToken: string;
  onDriveSecretTokenChange: (token: string) => void;
  ambulances: Ambulance[];
  workshops: ExternalWorkshop[];
  preventiveSchedules: PreventiveSchedule[];
  checklists: FleetChecklist[];
  workOrders: WorkOrder[];
  spareParts: SparePart[];
  stockMovements: StockMovement[];
  onDownloadJsonBackup: () => void;
  onImportJsonBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRestoreAutoBackup: () => void;
  onMergeLocalAndCloud?: () => Promise<{
    ok: boolean;
    message?: string;
    error?: string;
  }>;
  onConnectFirebaseAndMerge?: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onPushToFirebase: () => void;
  onPullFromFirebase: () => void;
  onSaveSharedDriveConfig?: (
    webhookUrl: string,
    secretToken: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onResetAllData: () => Promise<void>;
  onClose: () => void;
}

const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback textarea
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

export const BackupAndSyncModal: React.FC<BackupAndSyncModalProps> = ({
  currentRole,
  storageStats,
  cloudConfig,
  firebaseStatusMsg,
  isSyncingFirebase,
  firebaseUserEmail,
  pendingSyncCount = 0,
  driveWebhookUrl,
  onDriveWebhookUrlChange,
  driveSecretToken,
  onDriveSecretTokenChange,
  ambulances,
  workshops,
  preventiveSchedules,
  checklists,
  workOrders,
  spareParts,
  stockMovements,
  onDownloadJsonBackup,
  onImportJsonBackup,
  onRestoreAutoBackup,
  onMergeLocalAndCloud,
  onConnectFirebaseAndMerge,
  onPushToFirebase,
  onPullFromFirebase,
  onSaveSharedDriveConfig,
  onResetAllData,
  onClose,
}) => {
  const [newPinInput, setNewPinInput] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState('');
  const [driveStatusMsg, setDriveStatusMsg] = useState('');
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [isSyncingDriveCfg, setIsSyncingDriveCfg] = useState(false);
  const [showDriveToken, setShowDriveToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [connectEmail, setConnectEmail] = useState('');
  const [connectPassword, setConnectPassword] = useState('');
  const [isConnectingCloud, setIsConnectingCloud] = useState(false);

  const autoSnap = loadAutoBackupSnapshot();
  const customPinSet = hasCustomManagerPin();

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-blue-600" />
            Backup Automático, Almacenamiento y Sincronización
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
            aria-label="Cerrar modal backup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Medidor de almacenamiento local */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="flex items-center justify-between font-bold text-slate-800">
            <span>Uso de Memoria Local (Offline Cache)</span>
            <span>
              {formatBytes(storageStats.usedBytes)} /{' '}
              {formatBytes(storageStats.maxBytes)} ({storageStats.usagePercent}%)
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                storageStats.isCritical
                  ? 'bg-rose-600'
                  : storageStats.isWarning
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.max(3, storageStats.usagePercent)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Las fotos adjuntas se comprimen automáticamente, se almacenan en IndexedDB de alta capacidad y pueden respaldarse gratis en Google Drive.
          </p>
        </div>

        {/* Snapshot de Backup Automático Local */}
        <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold text-blue-950 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-blue-600" />
              Punto de Restauración Automático Local
            </span>
            <span className="text-[11px] text-blue-700 block mt-0.5">
              {autoSnap
                ? `Última copia automática: ${new Date(autoSnap.timestamp).toLocaleString('es-ES')}`
                : 'Se genera automáticamente tras cambios de datos.'}
            </span>
          </div>
          {autoSnap && (
            <button
              type="button"
              onClick={onRestoreAutoBackup}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
            >
              Restaurar Punto
            </button>
          )}
        </div>

        {/* Exportar / Importar Archivo JSON y CSV */}
        <div className="space-y-2.5 text-xs">
          <button
            type="button"
            onClick={onDownloadJsonBackup}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            Descargar Copia de Seguridad Completa (.JSON)
          </button>

          <label className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4 text-blue-600" />
            <span>Cargar / Restaurar Copia desde Archivo (.JSON)</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={onImportJsonBackup}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => exportFleetAndStockToCSV(ambulances, spareParts)}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Exportar Flota ({ambulances.length}) y Stock a Excel (.CSV)
          </button>

          {currentRole === 'Encargado' && (
            <button
              type="button"
              onClick={onResetAllData}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Dejar todo a cero (Vaciar Flota, Órdenes y Nube)
            </button>
          )}
        </div>

        {/* Sincronización Nube en Firebase */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-amber-500" />
              Sincronización en la Nube con Firebase (2 Usuarios)
            </span>
            <a
              href={DEFAULT_FIREBASE_CONFIG.hostingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold text-blue-600 hover:underline"
            >
              Abrir App en Firebase Hosting ↗
            </a>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="font-semibold text-slate-700">
                Proyecto Firebase:{' '}
                <strong className="font-mono text-slate-900">
                  {cloudConfig.firebaseProjectId}
                </strong>
              </span>
              {cloudConfig.lastSyncedAt && (
                <span className="text-emerald-700 font-bold">
                  Última sync:{' '}
                  {new Date(cloudConfig.lastSyncedAt).toLocaleTimeString('es-ES')}
                </span>
              )}
            </div>

            {/* Estado de sesión Local vs Online */}
            <div className="flex flex-wrap items-center gap-1.5">
              {firebaseUserEmail ? (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  🟢 Sesión Online activa ({firebaseUserEmail})
                </span>
              ) : (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                  🟠 Modo Clave Local (cambios guardados solo en este dispositivo)
                </span>
              )}
              {pendingSyncCount > 0 && (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                  ⏳ {pendingSyncCount} colección(es) pendientes de subir
                </span>
              )}
            </div>

            {/* Si está en modo Clave Local, permitir conectar Cuenta Flota y fusionar aquí mismo sin perder nada */}
            {!firebaseUserEmail && onConnectFirebaseAndMerge && (
              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 space-y-2">
                <p className="text-[11px] text-blue-950 font-semibold leading-snug">
                  Conecta tu <strong>Cuenta Flota (Email)</strong> aquí para subir y fusionar tus cambios locales con la nube sin perder ningún dato:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <input
                    type="email"
                    value={connectEmail}
                    onChange={(e) => setConnectEmail(e.target.value)}
                    placeholder="Correo Cuenta Flota"
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-[11px]"
                  />
                  <input
                    type="password"
                    value={connectPassword}
                    onChange={(e) => setConnectPassword(e.target.value)}
                    placeholder="Contraseña Firebase"
                    className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white text-[11px]"
                  />
                </div>
                <button
                  type="button"
                  disabled={
                    isSyncingFirebase ||
                    isConnectingCloud ||
                    !connectEmail.trim() ||
                    !connectPassword
                  }
                  onClick={async () => {
                    setIsConnectingCloud(true);
                    const res = await onConnectFirebaseAndMerge(
                      connectEmail.trim(),
                      connectPassword
                    );
                    setIsConnectingCloud(false);
                    if (res.ok) {
                      setConnectPassword('');
                    }
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      isConnectingCloud || isSyncingFirebase ? 'animate-spin' : ''
                    }`}
                  />
                  {isConnectingCloud
                    ? 'Conectando y fusionando...'
                    : 'Conectar Cuenta Flota y Fusionar (Local ↔ Nube)'}
                </button>
              </div>
            )}

            {/* Botón recomendado: Fusión bidireccional sin pérdida */}
            {firebaseUserEmail && onMergeLocalAndCloud && (
              <div className="space-y-1">
                <button
                  type="button"
                  disabled={isSyncingFirebase}
                  onClick={() => void onMergeLocalAndCloud()}
                  className="w-full py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncingFirebase ? 'animate-spin' : ''}`}
                  />
                  Sincronizar y Fusionar (Local ↔ Nube sin perder nada)
                </button>
                <p className="text-[10px] text-slate-500">
                  Combina tus cambios locales con los de Firebase quedándose con lo más reciente de cada lado y actualiza ambos automáticamente.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSyncingFirebase}
                onClick={onPushToFirebase}
                className="py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Forzar Subida (Local → Nube)
              </button>
              <button
                type="button"
                disabled={isSyncingFirebase}
                onClick={onPullFromFirebase}
                className="py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar desde Firebase
              </button>
            </div>

            {firebaseStatusMsg && (
              <p className="text-[11px] font-medium text-slate-700 bg-white/90 p-2 rounded-lg border border-amber-200">
                {firebaseStatusMsg}
              </p>
            )}
          </div>
        </div>

        {/* Configuración del PIN rápido de 4 dígitos para el rol Encargado */}
        {currentRole === 'Encargado' && (
          <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-blue-600" />
                PIN de Seguridad Rol Encargado (4 dígitos)
              </span>
              {!customPinSet && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  Recomendado cambiar PIN inicial
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                maxLength={4}
                inputMode="numeric"
                value={newPinInput}
                onChange={(e) => {
                  setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setPinSavedMsg('');
                }}
                placeholder="Nuevo PIN (4 dígitos)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 font-mono font-bold"
              />
              <button
                type="button"
                onClick={async () => {
                  const ok = await updateManagerPin(newPinInput);
                  if (ok) {
                    setNewPinInput('');
                    setPinSavedMsg('✅ PIN de Encargado actualizado con cifrado PBKDF2.');
                  } else {
                    setPinSavedMsg('⚠️ Introduce exactamente 4 dígitos numéricos.');
                  }
                }}
                className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold"
              >
                Guardar PIN
              </button>
            </div>
            {pinSavedMsg && (
              <p className="text-[11px] font-semibold text-slate-700">
                {pinSavedMsg}
              </p>
            )}
          </div>
        )}

        {/* Copia y archivo en Google Drive (Disco duro 15 GB gratis) */}
        <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-emerald-600" />
              Google Drive — Disco Duro de Fotos y Backups (15 GB Gratis)
            </span>
            <button
              type="button"
              onClick={() => openGoogleDriveFolder()}
              className="text-[11px] font-bold text-emerald-700 hover:underline flex items-center gap-1"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Abrir Carpeta Drive ↗
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Con el Token Secreto activo (<code className="font-mono">AMBUFLEET_SECRET_TOKEN</code> en Apps Script), todas las fotos, firmas y documentos se guardan en Drive (referencia ligera <code className="font-mono">gdrive://</code> en Firestore) con caché instantánea en tu dispositivo.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                driveWebhookUrl.trim() && driveSecretToken.trim()
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {driveWebhookUrl.trim() && driveSecretToken.trim()
                ? '✅ Disco Duro Drive Activo (fotos fuera de Firestore)'
                : '⚠️ Falta configurar el Token Secreto (solo 1 vez)'}
            </span>
          </div>

          {/* Botonera rápida de configuración en 1 clic (solo se hace 1 vez) */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isSyncingDriveCfg}
              onClick={async () => {
                if (
                  driveSecretToken.trim() &&
                  !window.confirm(
                    'Ya hay un token configurado. ¿Generar uno nuevo? (Tendrás que actualizar AMBUFLEET_SECRET_TOKEN en Apps Script.)'
                  )
                ) {
                  return;
                }
                const fresh = generateDriveSecretToken(32);
                onDriveSecretTokenChange(fresh);
                saveDriveSecretToken(fresh);
                setShowDriveToken(true);
                const copied = await copyToClipboard(fresh);
                if (copied) {
                  setCopiedToken(true);
                  setTimeout(() => setCopiedToken(false), 2500);
                }
                if (cloudConfig.enabled && onSaveSharedDriveConfig) {
                  setIsSyncingDriveCfg(true);
                  const res = await onSaveSharedDriveConfig(driveWebhookUrl, fresh);
                  setIsSyncingDriveCfg(false);
                  if (res.ok) {
                    setDriveStatusMsg(
                      `✅ Clave generada, guardada para todo el equipo${copied ? ' y copiada al portapapeles' : ''}. Pégala en Apps Script → AMBUFLEET_SECRET_TOKEN.`
                    );
                    return;
                  }
                }
                setDriveStatusMsg(
                  `✅ Clave generada${copied ? ' y copiada al portapapeles' : ''}. Pégala en Apps Script → AMBUFLEET_SECRET_TOKEN.`
                );
              }}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Generar clave automática
            </button>
            <button
              type="button"
              disabled={!driveSecretToken.trim()}
              onClick={async () => {
                const ok = await copyToClipboard(driveSecretToken.trim());
                if (ok) {
                  setCopiedToken(true);
                  setDriveStatusMsg('✅ Clave copiada al portapapeles.');
                  setTimeout(() => setCopiedToken(false), 2000);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-[11px] font-bold flex items-center gap-1"
            >
              {copiedToken ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedToken ? 'Clave copiada' : 'Copiar clave'}
            </button>
            <button
              type="button"
              onClick={async () => {
                const ok = await copyToClipboard(driveScriptSource);
                if (ok) {
                  setCopiedScript(true);
                  setDriveStatusMsg(
                    '✅ Código de GOOGLE_DRIVE_SCRIPT.gs copiado. Pégalo en script.google.com y publica una Nueva versión.'
                  );
                  setTimeout(() => setCopiedScript(false), 2500);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center gap-1"
            >
              {copiedScript ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedScript ? 'Código copiado' : 'Copiar código Drive'}
            </button>
            <a
              href="https://script.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Apps Script
            </a>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1 flex items-center">
              <input
                type={showDriveToken ? 'text' : 'password'}
                value={driveSecretToken}
                onChange={(e) => {
                  onDriveSecretTokenChange(e.target.value);
                  saveDriveSecretToken(e.target.value);
                  setDriveStatusMsg('');
                }}
                placeholder="Token Secreto Drive/Email"
                className="w-full pl-3 pr-8 py-2 rounded-lg border border-slate-300 bg-slate-50 text-[11px] font-mono"
              />
              <button
                type="button"
                onClick={() => setShowDriveToken((v) => !v)}
                className="absolute right-2 text-slate-400 hover:text-slate-700"
                title={showDriveToken ? 'Ocultar clave' : 'Mostrar clave'}
                aria-label={showDriveToken ? 'Ocultar clave' : 'Mostrar clave'}
              >
                {showDriveToken ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            {cloudConfig.enabled && onSaveSharedDriveConfig && (
              <button
                type="button"
                disabled={isSyncingDriveCfg}
                onClick={async () => {
                  setIsSyncingDriveCfg(true);
                  const res = await onSaveSharedDriveConfig(
                    driveWebhookUrl,
                    driveSecretToken
                  );
                  setIsSyncingDriveCfg(false);
                  if (res.ok) {
                    setDriveStatusMsg(
                      '✅ Configuración de Drive sincronizada en Firebase para todo el equipo autenticado.'
                    );
                  } else {
                    setDriveStatusMsg(
                      `✅ Guardada en este dispositivo (Firebase: ${res.error || 'sin conexión'})`
                    );
                  }
                }}
                className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold shrink-0"
                title="Compartir URL y Token de Drive con todos los dispositivos del equipo autenticado"
              >
                {isSyncingDriveCfg ? 'Sincronizando...' : 'Guardar en Equipo'}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <input
              type="url"
              value={driveWebhookUrl}
              onChange={(e) => {
                onDriveWebhookUrlChange(e.target.value);
                saveDriveWebhookUrl(e.target.value);
                setDriveStatusMsg('');
              }}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-[11px]"
            />
            <button
              type="button"
              disabled={isUploadingDrive}
              onClick={async () => {
                setIsUploadingDrive(true);
                setDriveStatusMsg('Subiendo copia JSON a Google Drive...');
                const res = await backupFleetJsonToGoogleDrive(
                  {
                    exportedAt: new Date().toISOString(),
                    ambulances,
                    workshops,
                    preventiveSchedules,
                    checklists,
                    workOrders,
                    spareParts,
                    stockMovements,
                  },
                  getLocalDateString()
                );
                setIsUploadingDrive(false);
                if (res.ok) {
                  setDriveStatusMsg(
                    `✅ Backup subido a Google Drive (${res.fileUrl || 'Carpeta Ambu-lzflota/Backups'})`
                  );
                } else {
                  setDriveStatusMsg(`⚠️ ${res.error}`);
                }
              }}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
            >
              Subir a Drive
            </button>
          </div>
          <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <summary className="cursor-pointer font-bold text-slate-700 select-none">
              ¿Primera vez? Guía rápida de activación (60 s, solo 1 vez)
            </summary>
            <ol className="mt-1.5 list-decimal pl-4 space-y-1">
              <li>
                Pulsa <strong>Generar clave automática</strong> (se guarda para todo el equipo y se copia sola).
              </li>
              <li>
                Pulsa <strong>Copiar código Drive</strong> y abre <strong>Apps Script</strong> con <code className="font-mono">flotaambulz@gmail.com</code>: pega el código, añade <code className="font-mono">AMBUFLEET_SECRET_TOKEN</code> en <em>Configuración del proyecto → Propiedades de secuencia de comandos</em> con la clave copiada, y pulsa <strong>Implementar → Gestionar implementaciones → Editar → Nueva versión</strong>.
              </li>
              <li>
                Pulsa <strong>Subir a Drive</strong> arriba para verificar que responde en verde. ¡Listo para siempre!
              </li>
            </ol>
          </details>
          {driveStatusMsg && (
            <p className="text-[11px] font-semibold text-slate-700 break-all">
              {driveStatusMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
