import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { verifyManagerPin } from '../../utils/security';

interface ManagerPinModalProps {
  onSuccess: () => void;
  onClose: () => void;
}

export const ManagerPinModal: React.FC<ManagerPinModalProps> = ({
  onSuccess,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (lockUntil > now) {
      const secs = Math.ceil((lockUntil - now) / 1000);
      setPinError(`Demasiados intentos. Espera ${secs}s.`);
      return;
    }

    const valid = await verifyManagerPin(pinInput);
    if (valid) {
      setFailedAttempts(0);
      setLockUntil(0);
      setPinInput('');
      setPinError('');
      onSuccess();
    } else {
      const nextFails = failedAttempts + 1;
      setFailedAttempts(nextFails);
      if (nextFails >= 5) {
        setLockUntil(Date.now() + 30000);
        setFailedAttempts(0);
        setPinError('PIN bloqueado 30 segundos por seguridad.');
      } else {
        setPinError('PIN incorrecto. Debe tener 4 dígitos válidos.');
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xs w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600" />
            PIN de Encargado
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

        <p className="text-xs text-slate-600">
          Introduce el PIN de 4 dígitos para activar el rol{' '}
          <strong>Encargado</strong>.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
              if (pinError) setPinError('');
            }}
            placeholder="••••"
            className="w-full text-center tracking-[0.6em] text-lg font-extrabold px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50"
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
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
            >
              Desbloquear
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
