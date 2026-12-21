import React, { useState } from 'react';
import { Crown, Lock, UserCheck, X } from 'lucide-react';
import { ManagerProfile } from '../../types';
import { identifyManagerByPin } from '../../utils/managerProfiles';

interface ManagerPinModalProps {
  managerProfiles: ManagerProfile[];
  currentManagerId?: string | null;
  onSuccess: (manager: ManagerProfile) => void;
  onClose: () => void;
}

export const ManagerPinModal: React.FC<ManagerPinModalProps> = ({
  managerProfiles,
  currentManagerId,
  onSuccess,
  onClose,
}) => {
  const activeManagers = managerProfiles.filter((m) => m.active);
  const [selectedManagerId, setSelectedManagerId] = useState<string>(''); // '' = autodetectar por PIN
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [checking, setChecking] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);

  const selectedProfile = activeManagers.find((m) => m.id === selectedManagerId);
  const ownerWithoutPersonalPin = activeManagers.some(
    (m) => m.isOwner && !m.pinHash
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (lockUntil > now) {
      const secs = Math.ceil((lockUntil - now) / 1000);
      setPinError(`Demasiados intentos. Espera ${secs}s.`);
      return;
    }

    if (selectedProfile && !selectedProfile.isOwner && !selectedProfile.pinHash) {
      setPinError(
        `${selectedProfile.name} aún no tiene PIN asignado. Fran (Dueño) debe asignarlo en «Equipo y PINs».`
      );
      return;
    }

    setChecking(true);
    try {
      const matched = await identifyManagerByPin(
        pinInput,
        activeManagers,
        selectedManagerId || undefined
      );
      if (matched) {
        setFailedAttempts(0);
        setLockUntil(0);
        setPinInput('');
        setPinError('');
        onSuccess(matched);
      } else {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setLockUntil(Date.now() + 30000);
          setFailedAttempts(0);
          setPinError('PIN bloqueado 30 segundos por seguridad.');
        } else {
          setPinError(
            selectedProfile
              ? `PIN incorrecto para ${selectedProfile.name}.`
              : 'PIN incorrecto. Introduce tu PIN personal (4 a 6 dígitos).'
          );
        }
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4 animate-panel-in"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600" />
            Acceso de Encargado (PIN)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label="Cerrar modal PIN"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Introduce tu <strong>PIN personal (4–6 dígitos)</strong>. La app te
          identificará automáticamente para firmar tus acciones con tu nombre.
        </p>

        {/* Tarjetas rápidas del equipo de Encargados */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold uppercase tracking-wider text-slate-400">
              Equipo de Encargados
            </span>
            {selectedManagerId && (
              <button
                type="button"
                onClick={() => {
                  setSelectedManagerId('');
                  setPinError('');
                }}
                className="text-blue-600 font-bold hover:underline"
              >
                Auto-detectar por PIN
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {activeManagers.map((mgr) => {
              const isSelected = selectedManagerId === mgr.id;
              const isCurrent = currentManagerId === mgr.id;
              const hasPin = Boolean(mgr.pinHash || mgr.isOwner);
              return (
                <button
                  key={mgr.id}
                  type="button"
                  onClick={() => {
                    setSelectedManagerId(isSelected ? '' : mgr.id);
                    setPinError('');
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-left text-xs transition flex items-center justify-between gap-1.5 ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-bold truncate">
                    {mgr.isOwner ? (
                      <Crown
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-amber-300' : 'text-amber-500'
                        }`}
                      />
                    ) : (
                      <UserCheck
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-blue-200' : 'text-blue-500'
                        }`}
                      />
                    )}
                    <span className="truncate">{mgr.name}</span>
                  </span>
                  <span
                    className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : isCurrent
                        ? 'bg-emerald-100 text-emerald-800'
                        : !hasPin
                        ? 'bg-amber-100 text-amber-800'
                        : mgr.isOwner
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {isCurrent
                      ? 'Activo'
                      : !hasPin
                      ? 'Sin PIN'
                      : mgr.isOwner
                      ? 'Dueño'
                      : 'PIN OK'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {ownerWithoutPersonalPin && (
          <p className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2">
            <strong>Primer acceso de Fran (Dueño):</strong> entra con el PIN actual
            de Encargado y asigna los PINs individuales desde{' '}
            <strong>Equipo y PINs</strong>.
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
              if (pinError) setPinError('');
            }}
            placeholder={
              selectedProfile
                ? `PIN de ${selectedProfile.name}`
                : 'PIN (4–6 dígitos)'
            }
            className="w-full text-center tracking-[0.45em] text-lg font-extrabold px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {pinError && (
            <p className="text-rose-600 font-bold text-center">{pinError}</p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={checking || pinInput.length < 4}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold"
            >
              {checking ? 'Verificando...' : 'Desbloquear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
