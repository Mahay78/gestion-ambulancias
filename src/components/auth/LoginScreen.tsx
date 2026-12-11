import React from 'react';
import { UserRole } from '../../types';
import { Activity, AlertTriangle, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

interface LoginScreenProps {
  useFirebaseEmailLogin: boolean;
  onToggleFirebaseEmailLogin: (useEmail: boolean) => void;
  firebaseEmail: string;
  onFirebaseEmailChange: (val: string) => void;
  passwordInput: string;
  onPasswordInputChange: (val: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  loginPinInput: string;
  onLoginPinChange: (val: string) => void;
  rememberDevice: boolean;
  onRememberDeviceChange: (val: boolean) => void;
  authError: string;
  onSubmit: (e: React.FormEvent) => void;
  onOpenUnitReportMode: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  useFirebaseEmailLogin,
  onToggleFirebaseEmailLogin,
  firebaseEmail,
  onFirebaseEmailChange,
  passwordInput,
  onPasswordInputChange,
  showPassword,
  onToggleShowPassword,
  currentRole,
  onRoleChange,
  loginPinInput,
  onLoginPinChange,
  rememberDevice,
  onRememberDeviceChange,
  authError,
  onSubmit,
  onOpenUnitReportMode,
}) => {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="max-w-sm w-full bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-rose-600 flex items-center justify-center shadow-md">
            <Activity className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">
              Ambu-<span className="text-rose-600">lzflota</span>
            </h1>
            <p className="text-xs text-slate-500">
              Gestión de Flota de Ambulancias y Talleres Externos
            </p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 text-xs">
          <div className="flex rounded-xl bg-slate-100 p-1 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => onToggleFirebaseEmailLogin(true)}
              className={`flex-1 py-1.5 rounded-lg transition flex items-center justify-center gap-1 ${
                useFirebaseEmailLogin
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Cuenta Flota (Email)
            </button>
            <button
              type="button"
              onClick={() => onToggleFirebaseEmailLogin(false)}
              className={`flex-1 py-1.5 rounded-lg transition ${
                !useFirebaseEmailLogin
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Clave Local
            </button>
          </div>

          {useFirebaseEmailLogin ? (
            <div>
              <label className="font-bold text-slate-700 block mb-1.5">
                Correo Electrónico (Firebase Auth)
              </label>
              <input
                type="email"
                required
                autoFocus
                value={firebaseEmail}
                onChange={(e) => onFirebaseEmailChange(e.target.value)}
                placeholder="encargado@flota.es"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          ) : (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Modo de respaldo local. Para sincronizar con reglas endurecidas en la nube, usa <strong>Cuenta Flota (Email)</strong>.
            </p>
          )}

          <div>
            <label className="font-bold text-slate-700 block mb-1.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-blue-600" />
              Contraseña de Acceso
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus={!useFirebaseEmailLogin}
                value={passwordInput}
                onChange={(e) => onPasswordInputChange(e.target.value)}
                placeholder="Introduce la contraseña..."
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={onToggleShowPassword}
                className="absolute right-2.5 top-2.5 p-1 text-slate-400 hover:text-slate-700"
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            {authError && (
              <p className="text-rose-600 font-bold mt-1.5">{authError}</p>
            )}
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1.5">
              Entrar con el Rol
            </label>
            <select
              value={currentRole}
              onChange={(e) => onRoleChange(e.target.value as UserRole)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 font-bold text-slate-900"
            >
              <option value="Encargado">
                Encargado de Vehículos (Acceso Completo)
              </option>
              <option value="Operador">
                Operador (Flota, Incidencias, Stock y Checklists)
              </option>
            </select>
          </div>

          {currentRole === 'Encargado' && (
            <div>
              <label className="font-bold text-slate-700 block mb-1.5">
                PIN Personal de Encargado (4–6 dígitos)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={loginPinInput}
                onChange={(e) =>
                  onLoginPinChange(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="Tu PIN personal (4–6 dígitos)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-bold text-slate-900 tracking-widest"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Un mismo correo de empresa + tu PIN personal (Fran, Andrés, Tania o Marie).
              </p>
            </div>
          )}

          <label className="flex items-center gap-2 text-slate-600 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => onRememberDeviceChange(e.target.checked)}
              className="rounded text-blue-600"
            />
            Recordar acceso en este móvil / tablet
          </label>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition"
          >
            Entrar a Ambu-lzflota
          </button>
        </form>

        <div className="pt-3 border-t border-slate-200 text-center space-y-2">
          <p className="text-[11px] text-slate-500 font-semibold">
            ¿Estás en una ambulancia y quieres avisar de una avería?
          </p>
          <button
            type="button"
            onClick={onOpenUnitReportMode}
            className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <AlertTriangle className="w-4 h-4" />
            Parte Rápido Unidad (Por Matrícula)
          </button>
        </div>
      </div>
    </div>
  );
};
