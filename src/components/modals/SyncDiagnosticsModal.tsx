import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  FleetCollectionKey,
  getFirebaseAuthDiagnostics,
} from '../../utils/firebaseSync';
import { StorageUsageStats, formatBytes } from '../../utils/storage';
import { clearErrorLogs, getErrorLogs } from '../../utils/errorLogger';

interface SyncDiagnosticsModalProps {
  isOnline: boolean;
  realtimeLive: boolean;
  pendingKeys: FleetCollectionKey[];
  lastSyncedAt?: string;
  firebaseProjectId: string;
  firebaseApiKey: string;
  statusMessage?: string;
  storageStats: StorageUsageStats;
  isSyncing: boolean;
  onRetrySyncNow: () => void;
  onOpenBackupModal: () => void;
  onClose: () => void;
}

const COLLECTION_LABELS: Record<FleetCollectionKey, string> = {
  ambulances: 'Ambulancias',
  workshops: 'Talleres externos',
  preventiveSchedules: 'Preventivos',
  checklists: 'Partes / Checklists',
  workOrders: 'Órdenes de taller',
  spareParts: 'Stock de repuestos',
  stockMovements: 'Movimientos de stock',
  auditLogs: 'Registro auditoría',
  sharedBoard: 'Tablón Común',
  dismissedAlerts: 'Alertas limpiadas',
};

export const SyncDiagnosticsModal: React.FC<SyncDiagnosticsModalProps> = ({
  isOnline,
  realtimeLive,
  pendingKeys,
  lastSyncedAt,
  firebaseProjectId,
  firebaseApiKey,
  statusMessage,
  storageStats,
  isSyncing,
  onRetrySyncNow,
  onOpenBackupModal,
  onClose,
}) => {
  const [errorLogs, setErrorLogs] = useState(() => getErrorLogs());
  const authDiag = getFirebaseAuthDiagnostics(firebaseProjectId, firebaseApiKey);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" />
            Diagnóstico de Sincronización y Cola Offline
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
            aria-label="Cerrar diagnóstico"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Estado de red y sesión */}
        <div className="grid grid-cols-2 gap-2.5">
          <div
            className={`p-3 rounded-xl border ${
              isOnline
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-1.5 font-extrabold">
              {isOnline ? (
                <Wifi className="w-4 h-4 text-emerald-600" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-600" />
              )}
              {isOnline ? (realtimeLive ? 'Sync En Vivo' : 'Online PWA') : 'Modo Offline'}
            </div>
            <p className="text-[11px] opacity-80 mt-1">
              {lastSyncedAt
                ? `Última sync: ${new Date(lastSyncedAt).toLocaleString('es-ES')}`
                : 'Sin sincronización reciente registrada'}
            </p>
          </div>

          <div
            className={`p-3 rounded-xl border ${
              authDiag.signedIn && !authDiag.isAnonymous
                ? 'bg-blue-50 border-blue-200 text-blue-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-1.5 font-extrabold">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              {authDiag.signedIn
                ? authDiag.isAnonymous
                  ? 'Sesión Anónima'
                  : 'Firebase Email Auth'
                : 'Sin sesión nube'}
            </div>
            <p className="text-[11px] opacity-80 mt-1 truncate">
              {authDiag.email || (authDiag.signedIn ? 'Acceso local / anónimo' : 'Inicia sesión con Email para reglas estrictas')}
            </p>
          </div>
        </div>

        {/* Cola offline pendiente */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-amber-500" />
              Cola de cambios pendientes ({pendingKeys.length})
            </span>
            <button
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onRetrySyncNow}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Sincronizar ahora
            </button>
          </div>

          {pendingKeys.length === 0 ? (
            <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Todas las colecciones están al día en la nube.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {pendingKeys.map((key) => (
                <span
                  key={key}
                  className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold"
                >
                  {COLLECTION_LABELS[key] || key}
                </span>
              ))}
            </div>
          )}

          {statusMessage && (
            <p className="text-[11px] text-slate-700 bg-white p-2 rounded-lg border border-slate-200">
              {statusMessage}
            </p>
          )}
        </div>

        {/* Almacenamiento */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
          <div className="flex items-center justify-between font-bold text-slate-800">
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-slate-600" />
              Almacenamiento Offline (IndexedDB)
            </span>
            <span>
              {formatBytes(storageStats.usedBytes)} / {formatBytes(storageStats.maxBytes)} ({storageStats.usagePercent}%)
            </span>
          </div>
          <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full ${
                storageStats.isCritical
                  ? 'bg-rose-600'
                  : storageStats.isWarning
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.max(3, storageStats.usagePercent)}%` }}
            />
          </div>
        </div>

        {/* Registro de errores recientes */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              Registro técnico de errores ({errorLogs.length})
            </span>
            {errorLogs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearErrorLogs();
                  setErrorLogs([]);
                }}
                className="text-[11px] text-rose-600 hover:underline font-bold flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Limpiar
              </button>
            )}
          </div>

          {errorLogs.length === 0 ? (
            <p className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              Sin errores registrados en esta sesión.
            </p>
          ) : (
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {errorLogs.slice(0, 15).map((entry) => (
                <div
                  key={entry.id}
                  className="p-2 rounded-lg bg-rose-50/70 border border-rose-200 text-[11px]"
                >
                  <div className="flex items-center justify-between font-bold text-rose-900">
                    <span>{entry.source}</span>
                    <span className="font-mono text-[10px] opacity-75">
                      {new Date(entry.timestamp).toLocaleTimeString('es-ES')}
                    </span>
                  </div>
                  <p className="text-rose-800 break-words mt-0.5">{entry.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-between items-center pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBackupModal();
            }}
            className="text-blue-600 hover:underline font-bold"
          >
            Abrir Backup y Configuración Cloud →
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
