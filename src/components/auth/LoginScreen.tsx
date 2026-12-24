import React from 'react';
import { UserRole } from '../../types';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  PackageCheck,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';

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
    <div className="min-h-screen relative overflow-hidden bg-slate-950 flex items-center justify-center p-4 sm:p-6">
      {/* Fondo ambiental sutil estilo aplicación moderna de escritorio */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-blue-600/20 blur-3xl" />
        <div className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-rose-600/20 blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[680px] h-[680px] rounded-full bg-indigo-500/10 blur-3xl" />
      </div>

      {/* Contenedor principal: 2 paneles en PC, tarjeta limpia centrada en Tablet y Móvil */}
      <div className="relative z-10 w-full max-w-md lg:max-w-4xl rounded-3xl shadow-2xl shadow-black/50 border border-slate-800/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12 animate-panel-in">
        {/* Panel izquierdo de presentación (PC lg+) */}
        <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-8 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white border-r border-slate-800/90 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-16 w-56 h-56 rounded-full bg-rose-600/15 blur-2xl"
          />

          <div className="space-y-6 relative">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 flex items-center justify-center shadow-lg shadow-rose-950/50 ring-1 ring-white/20">
                <Activity className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight leading-none">
                  Ambu-<span className="text-rose-400">lzflota</span>
                </h1>
                <p className="text-[11px] font-semibold text-slate-400 mt-1">
                  Gestión Integral de Flota Sanitaria
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Sincronización en vivo · PC, Tablet y Móvil
              </span>
              <h2 className="text-2xl font-extrabold tracking-tight leading-snug text-white pt-1">
                Tu flota controlada en un solo vistazo
              </h2>
              <p className="text-xs text-slate-300/90 leading-relaxed">
                Supervisa disponibilidad, averías, dotación a bordo y talleres externos desde la oficina o la campa.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">
                    Pizarra + Tablón Común
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    Detecta qué le falta a cada coche y compártelo con el equipo en 1 clic.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                  <Wrench className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">
                    Talleres, Garantías e ITV
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    Seguimiento de órdenes externas, preventivos y alertas 30/15/7 días.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">
                    Stock Propio y Dotación
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    Control de repuestos en nave y partes rápidos por matrícula.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative pt-6 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold">
              Creado por <strong className="text-slate-200">Fran Callero</strong>
            </span>
            <span className="font-mono text-slate-500">PWA · Cloud</span>
          </div>
        </div>

        {/* Panel derecho: Formulario de acceso */}
        <div className="lg:col-span-7 bg-white p-6 sm:p-8 flex flex-col justify-between space-y-5">
          <div className="space-y-5">
            {/* Marca compacta en Móvil / Tablet */}
            <div className="flex items-center gap-3 lg:hidden">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 flex items-center justify-center shadow-md shrink-0">
                <Activity className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold text-slate-900 leading-tight">
                  Ambu-<span className="text-rose-600">lzflota</span>
                </h1>
                <p className="text-[11px] text-slate-500 truncate">
                  Gestión de Flota de Ambulancias
                </p>
              </div>
            </div>

            {/* Título de acceso en PC */}
            <div className="hidden lg:block">
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Iniciar sesión
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Identifícate para acceder a la pizarra y sincronizar con tu equipo.
              </p>
            </div>

            <form onSubmit={onSubmit} className="space-y-4 text-xs">
              {/* Selector de método de acceso */}
              <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-[11px] font-bold border border-slate-200">
                <button
                  type="button"
                  onClick={() => onToggleFirebaseEmailLogin(true)}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 ${
                    useFirebaseEmailLogin
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">Cuenta Flota</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFirebaseEmailLogin(false)}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 ${
                    !useFirebaseEmailLogin
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">Clave Local</span>
                </button>
              </div>

              {/* Correo o aviso modo local */}
              {useFirebaseEmailLogin ? (
                <div>
                  <label
                    htmlFor="login-email"
                    className="font-bold text-slate-700 block mb-1.5"
                  >
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoFocus
                      autoComplete="email"
                      value={firebaseEmail}
                      onChange={(e) => onFirebaseEmailChange(e.target.value)}
                      placeholder="encargado@flota.es"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                    />
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 leading-snug">
                  Modo de respaldo local. Para sincronizar en vivo entre PC y móviles usa{' '}
                  <strong>Cuenta Flota</strong>.
                </div>
              )}

              {/* Contraseña */}
              <div>
                <label
                  htmlFor="login-password"
                  className="font-bold text-slate-700 block mb-1.5"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoFocus={!useFirebaseEmailLogin}
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => onPasswordInputChange(e.target.value)}
                    placeholder="Introduce la contraseña..."
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  />
                  <button
                    type="button"
                    onClick={onToggleShowPassword}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                    title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {authError && (
                  <div className="mt-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}
              </div>

              {/* Selector táctil de Rol */}
              <div>
                <span className="font-bold text-slate-700 block mb-1.5">
                  Entrar como
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onRoleChange('Encargado')}
                    className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                      currentRole === 'Encargado'
                        ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500/30 text-slate-900'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <ShieldCheck
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        currentRole === 'Encargado'
                          ? 'text-blue-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold leading-tight">
                        Encargado
                      </div>
                      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                        Acceso completo
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRoleChange('Operador')}
                    className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                      currentRole === 'Operador'
                        ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500/30 text-slate-900'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <UserCheck
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        currentRole === 'Operador'
                          ? 'text-blue-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold leading-tight">
                        Operador
                      </div>
                      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                        Flota, Tablón y Stock
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* PIN personal cuando el rol es Encargado */}
              {currentRole === 'Encargado' && (
                <div>
                  <label
                    htmlFor="login-pin"
                    className="font-bold text-slate-700 block mb-1.5"
                  >
                    PIN personal de Encargado (4–6 dígitos)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={loginPinInput}
                      onChange={(e) =>
                        onLoginPinChange(
                          e.target.value.replace(/\D/g, '').slice(0, 6)
                        )
                      }
                      placeholder="••••"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm font-bold text-slate-900 tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Mismo correo de empresa + tu PIN personal (Fran, Andrés, Tania o Marie).
                  </p>
                </div>
              )}

              <label className="flex items-center gap-2 text-slate-600 font-semibold cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => onRememberDeviceChange(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Recordar sesión en este equipo / móvil
              </label>

              <button
                type="submit"
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-extrabold text-sm shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 transition"
              >
                <span>Entrar a Ambu-lzflota</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Acceso directo de Parte Rápido de Ambulancia */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <p className="text-[11px] text-slate-500 font-semibold">
                ¿Avisar de una avería sin iniciar sesión?
              </p>
              <button
                type="button"
                onClick={onOpenUnitReportMode}
                className="py-2 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-extrabold text-xs flex items-center justify-center gap-1.5 shrink-0 transition"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Parte Rápido Unidad
              </button>
            </div>
            <p className="text-right text-[10px] text-slate-400 font-medium lg:hidden">
              Creado por <span className="font-semibold text-slate-500">Fran Callero</span> · © 2026
            </p>
          </div>
        </div>
      </div>

      {/* Firma discreta en la esquina inferior derecha (PC / pantallas amplias) */}
      <div className="hidden sm:block fixed bottom-3 right-4 z-10 text-[11px] text-slate-400/80 font-medium select-none">
        © 2026 Ambu-lzflota · Creado por <span className="text-slate-200 font-semibold">Fran Callero</span>
      </div>
    </div>
  );
};
