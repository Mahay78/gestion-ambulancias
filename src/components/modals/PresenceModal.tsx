import React from 'react';
import {
  Users,
  X,
  Smartphone,
  Tablet,
  Monitor,
  WifiOff,
  Clock,
  Cloud,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  PresenceDeviceType,
  PresenceSessionView,
  formatRelativePresence,
} from '../../utils/presence';

interface PresenceModalProps {
  onlineSessions: PresenceSessionView[];
  recentSessions: PresenceSessionView[];
  isOnline: boolean;
  cloudEnabled: boolean;
  firebaseUserEmail: string | null;
  nowMs: number;
  onRefreshPulse: () => void;
  onOpenBackupModal: () => void;
  onClose: () => void;
}

const DeviceIcon: React.FC<{ type: PresenceDeviceType; className?: string }> = ({
  type,
  className = 'w-4 h-4',
}) => {
  if (type === 'Móvil') return <Smartphone className={className} />;
  if (type === 'Tablet') return <Tablet className={className} />;
  return <Monitor className={className} />;
};

export const PresenceModal: React.FC<PresenceModalProps> = ({
  onlineSessions,
  recentSessions,
  isOnline,
  cloudEnabled,
  firebaseUserEmail,
  nowMs,
  onRefreshPulse,
  onOpenBackupModal,
  onClose,
}) => {
  const canUseCloudPresence = Boolean(isOnline && cloudEnabled && firebaseUserEmail);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Users className="w-5 h-5 text-emerald-400" />
              {canUseCloudPresence && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-slate-900" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-extrabold">
                Quién está conectado ({canUseCloudPresence ? onlineSessions.length : 0})
              </h3>
              <p className="text-[11px] text-slate-300">
                Sesiones activas en tiempo real de la flota
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {canUseCloudPresence && (
              <button
                type="button"
                onClick={onRefreshPulse}
                title="Actualizar presencia ahora"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar usuarios conectados"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Contenido */}
        <div className="p-4 overflow-y-auto space-y-4 text-xs flex-1">
          {!isOnline && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Sin conexión a internet</p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Cuando recuperes conexión volverás a ver qué compañeros están dentro de la app.
                </p>
              </div>
            </div>
          )}

          {isOnline && !firebaseUserEmail && (
            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Estás en modo Clave Local</p>
                  <p className="text-[11px] text-indigo-800 mt-0.5">
                    Para ver quién está conectado y aparecer tú en la lista del equipo, inicia sesión con tu <strong>Cuenta Flota (Email y contraseña)</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBackupModal();
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] inline-flex items-center gap-1.5"
              >
                <Cloud className="w-3.5 h-3.5" />
                Conectar Cuenta Flota
              </button>
            </div>
          )}

          {canUseCloudPresence && (
            <>
              {/* En línea ahora */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    En línea ahora ({onlineSessions.length})
                  </h4>
                </div>

                {onlineSessions.length === 0 ? (
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-center text-slate-500 font-semibold">
                    Registrando tu sesión en la nube...
                  </div>
                ) : (
                  <div className="space-y-2">
                    {onlineSessions.map((session) => (
                      <div
                        key={session.clientId}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                          session.isSelf
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center shrink-0 relative">
                            <DeviceIcon type={session.deviceType} className="w-4 h-4" />
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-slate-900 truncate">
                                {session.actorLabel}
                              </span>
                              {session.isSelf && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black">
                                  Tú
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                                {session.deviceType}
                              </span>
                            </div>
                            {session.email && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {session.email}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-700 font-semibold mt-0.5">
                              Viendo: <span className="text-indigo-700">{session.activeTab}</span>
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-1 rounded-lg shrink-0">
                          {formatRelativePresence(session.lastSeenAt, nowMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recientes (últimos 15 min) */}
              {recentSessions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Conectados hace poco ({recentSessions.length})
                  </h4>
                  <div className="space-y-1.5">
                    {recentSessions.map((session) => (
                      <div
                        key={session.clientId}
                        className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <DeviceIcon
                            type={session.deviceType}
                            className="w-3.5 h-3.5 text-slate-400 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-700 truncate">
                              {session.actorLabel}{' '}
                              <span className="font-normal text-slate-500">
                                ({session.deviceType})
                              </span>
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              Última vista: {session.activeTab}
                              {session.email ? ` · ${session.email}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                          {formatRelativePresence(session.lastSeenAt, nowMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pie */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500 flex items-center justify-between gap-2">
          <span>Latido automático cada 60 s con la pestaña abierta · Coste €0</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px]"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
