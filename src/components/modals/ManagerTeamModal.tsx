import React, { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  KeyRound,
  Plus,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { ManagerProfile } from '../../types';
import {
  identifyManagerByPin,
  setManagerProfilePin,
} from '../../utils/managerProfiles';

interface ManagerTeamModalProps {
  managerProfiles: ManagerProfile[];
  activeManager: ManagerProfile | null;
  cloudSyncEnabled: boolean;
  onSaveProfiles: (
    nextProfiles: ManagerProfile[],
    auditDetail: string
  ) => Promise<{ syncedToCloud: boolean; error?: string }>;
  onSwitchManager: () => void;
  onClose: () => void;
}

export const ManagerTeamModal: React.FC<ManagerTeamModalProps> = ({
  managerProfiles,
  activeManager,
  cloudSyncEnabled,
  onSaveProfiles,
  onSwitchManager,
  onClose,
}) => {
  const isOwner = Boolean(activeManager?.isOwner);

  // Estado para asignar/cambiar PIN de un encargado (vista Fran / Dueño)
  const [editingPinForId, setEditingPinForId] = useState<string | null>(null);
  const [newPinDraft, setNewPinDraft] = useState('');
  const [confirmPinDraft, setConfirmPinDraft] = useState('');

  // Estado para cambiar el PIN propio (vista Andrés / Tania / Marie)
  const [currentPinSelf, setCurrentPinSelf] = useState('');
  const [newPinSelf, setNewPinSelf] = useState('');
  const [confirmPinSelf, setConfirmPinSelf] = useState('');

  // Estado para añadir un nuevo encargado (solo Fran / Dueño)
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMemberPin, setNewMemberPin] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const missingPinCount = managerProfiles.filter(
    (m) => m.active && !m.pinHash
  ).length;

  const handleOwnerSetPin = async (e: React.FormEvent, target: ManagerProfile) => {
    e.preventDefault();
    setFeedback(null);
    if (newPinDraft !== confirmPinDraft) {
      setFeedback({ type: 'err', text: 'Los dos PINs no coinciden.' });
      return;
    }
    setSaving(true);
    try {
      const res = await setManagerProfilePin(
        managerProfiles,
        target.id,
        newPinDraft
      );
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error || 'PIN no válido.' });
        return;
      }
      const sync = await onSaveProfiles(
        res.profiles,
        `PIN actualizado para ${target.name}`
      );
      setEditingPinForId(null);
      setNewPinDraft('');
      setConfirmPinDraft('');
      setFeedback({
        type: 'ok',
        text: sync.syncedToCloud
          ? `PIN de ${target.name} guardado y sincronizado en Firebase.`
          : `PIN de ${target.name} guardado en este dispositivo.${
              sync.error ? ` (${sync.error})` : ''
            }`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (target: ManagerProfile) => {
    if (target.isOwner) return;
    setSaving(true);
    setFeedback(null);
    try {
      const next = managerProfiles.map((m) =>
        m.id === target.id
          ? { ...m, active: !m.active, updatedAt: new Date().toISOString() }
          : m
      );
      const sync = await onSaveProfiles(
        next,
        `${target.name} ${target.active ? 'desactivado' : 'reactivado'}`
      );
      setFeedback({
        type: 'ok',
        text: `${target.name} ${
          target.active ? 'desactivado' : 'reactivado'
        }${sync.syncedToCloud ? ' y sincronizado en Firebase' : ''}.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddManager = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanName = newName.trim();
    if (!cleanName) {
      setFeedback({ type: 'err', text: 'Escribe el nombre del encargado.' });
      return;
    }
    if (
      managerProfiles.some(
        (m) => m.name.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setFeedback({
        type: 'err',
        text: `Ya existe un encargado llamado ${cleanName}.`,
      });
      return;
    }

    setSaving(true);
    try {
      const newProfile: ManagerProfile = {
        id: `mgr-${Date.now()}`,
        name: cleanName,
        isOwner: false,
        active: true,
        updatedAt: new Date().toISOString(),
      };
      const withNew = [...managerProfiles, newProfile];
      let finalProfiles = withNew;
      if (newMemberPin.trim()) {
        const pinRes = await setManagerProfilePin(
          withNew,
          newProfile.id,
          newMemberPin
        );
        if (!pinRes.ok) {
          setFeedback({ type: 'err', text: pinRes.error || 'PIN no válido.' });
          return;
        }
        finalProfiles = pinRes.profiles;
      }

      const sync = await onSaveProfiles(
        finalProfiles,
        `Nuevo encargado añadido: ${cleanName}`
      );
      setNewName('');
      setNewMemberPin('');
      setShowAddForm(false);
      setFeedback({
        type: 'ok',
        text: `${cleanName} añadido al equipo${
          sync.syncedToCloud ? ' y sincronizado en Firebase' : ''
        }.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelfChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeManager) return;
    setFeedback(null);
    if (newPinSelf !== confirmPinSelf) {
      setFeedback({ type: 'err', text: 'Los dos PINs nuevos no coinciden.' });
      return;
    }
    setSaving(true);
    try {
      const verified = await identifyManagerByPin(
        currentPinSelf,
        managerProfiles,
        activeManager.id
      );
      if (!verified) {
        setFeedback({ type: 'err', text: 'Tu PIN actual es incorrecto.' });
        return;
      }
      const res = await setManagerProfilePin(
        managerProfiles,
        activeManager.id,
        newPinSelf
      );
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error || 'PIN no válido.' });
        return;
      }
      const sync = await onSaveProfiles(
        res.profiles,
        `${activeManager.name} cambió su PIN personal`
      );
      setCurrentPinSelf('');
      setNewPinSelf('');
      setConfirmPinSelf('');
      setFeedback({
        type: 'ok',
        text: sync.syncedToCloud
          ? 'Tu PIN personal se ha actualizado y sincronizado en Firebase.'
          : 'Tu PIN personal se ha actualizado en este dispositivo.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto animate-panel-in"
      >
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2 sticky top-0 z-10">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-400 shrink-0" />
            <div>
              <h3 className="text-sm font-extrabold">
                Equipo de Encargados y PINs Personales
              </h3>
              <p className="text-[11px] text-slate-300">
                Sesión actual:{' '}
                <strong className="text-white">
                  {activeManager?.name || 'Encargado'}
                  {activeManager?.isOwner ? ' (Dueño)' : ''}
                </strong>
                {cloudSyncEnabled ? ' • Sincronizado con Firebase' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {isOwner && missingPinCount > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 leading-relaxed">
              <strong>
                Faltan {missingPinCount} encargado(s) por configurar su PIN personal.
              </strong>{' '}
              Pulsa <strong>«Asignar PIN»</strong> junto a cada nombre para darles un
              PIN único de 4 a 6 dígitos. Así podrán entrar con el correo de empresa +
              su propio PIN y firmar todo con su nombre.
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.type === 'ok' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Listado del equipo */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Encargados ({managerProfiles.filter((m) => m.active).length} activos)
              </span>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm((v) => !v);
                    setFeedback(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-[11px] flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Añadir Encargado
                </button>
              )}
            </div>

            {isOwner && showAddForm && (
              <form
                onSubmit={handleAddManager}
                className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5"
              >
                <div className="font-extrabold text-blue-950">
                  Nuevo Encargado
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nombre (ej. Carlos)"
                    className="px-3 py-2 rounded-lg border border-blue-300 bg-white font-semibold"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newMemberPin}
                    onChange={(e) =>
                      setNewMemberPin(
                        e.target.value.replace(/\D/g, '').slice(0, 6)
                      )
                    }
                    placeholder="PIN inicial (4–6 dígitos)"
                    className="px-3 py-2 rounded-lg border border-blue-300 bg-white font-bold tracking-widest"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-3 py-1.5 rounded-lg bg-white text-slate-600 border border-slate-200 font-bold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold"
                  >
                    Guardar Encargado
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {managerProfiles.map((mgr) => {
                const isSelf = activeManager?.id === mgr.id;
                const isEditing = editingPinForId === mgr.id;
                return (
                  <div
                    key={mgr.id}
                    className={`p-3 space-y-2.5 ${
                      !mgr.active ? 'bg-slate-50 opacity-65' : 'bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-xs ${
                            mgr.isOwner
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-blue-50 text-blue-800 border border-blue-200'
                          }`}
                        >
                          {mgr.isOwner ? (
                            <Crown className="w-4 h-4 text-amber-600" />
                          ) : (
                            mgr.name.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                            <span>{mgr.name}</span>
                            {mgr.isOwner && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold">
                                Dueño
                              </span>
                            )}
                            {isSelf && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold">
                                Tú
                              </span>
                            )}
                            {!mgr.active && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold">
                                Desactivado
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1">
                            {mgr.pinHash ? (
                              <>
                                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700 font-semibold">
                                  PIN personal configurado (PBKDF2)
                                </span>
                              </>
                            ) : mgr.isOwner ? (
                              <span className="text-amber-700 font-semibold">
                                Usando PIN general actual — asigna uno personal
                              </span>
                            ) : (
                              <span className="text-rose-600 font-semibold">
                                Sin PIN asignado todavía
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isOwner && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPinForId(isEditing ? null : mgr.id);
                              setNewPinDraft('');
                              setConfirmPinDraft('');
                              setFeedback(null);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 font-bold text-[11px] flex items-center gap-1 transition"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            {mgr.pinHash ? 'Cambiar PIN' : 'Asignar PIN'}
                          </button>
                          {!mgr.isOwner && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleToggleActive(mgr)}
                              title={
                                mgr.active
                                  ? 'Desactivar acceso de este encargado'
                                  : 'Reactivar acceso de este encargado'
                              }
                              className={`p-1.5 rounded-lg border transition ${
                                mgr.active
                                  ? 'bg-white border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200'
                                  : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {mgr.active ? (
                                <UserX className="w-3.5 h-3.5" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isOwner && isEditing && (
                      <form
                        onSubmit={(e) => handleOwnerSetPin(e, mgr)}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            autoFocus
                            value={newPinDraft}
                            onChange={(e) =>
                              setNewPinDraft(
                                e.target.value.replace(/\D/g, '').slice(0, 6)
                              )
                            }
                            placeholder="Nuevo PIN (4–6 dígitos)"
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold tracking-widest"
                          />
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={confirmPinDraft}
                            onChange={(e) =>
                              setConfirmPinDraft(
                                e.target.value.replace(/\D/g, '').slice(0, 6)
                              )
                            }
                            placeholder="Repetir PIN"
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold tracking-widest"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPinForId(null)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-bold"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            disabled={saving || newPinDraft.length < 4}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold"
                          >
                            Guardar PIN de {mgr.name}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Si no es Fran (Dueño), formulario para cambiar su propio PIN */}
          {!isOwner && activeManager && (
            <form
              onSubmit={handleSelfChangePin}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
            >
              <div className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-blue-600" />
                Cambiar mi PIN personal ({activeManager.name})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={currentPinSelf}
                  onChange={(e) =>
                    setCurrentPinSelf(
                      e.target.value.replace(/\D/g, '').slice(0, 6)
                    )
                  }
                  placeholder="PIN actual"
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold tracking-widest"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={newPinSelf}
                  onChange={(e) =>
                    setNewPinSelf(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Nuevo PIN (4–6)"
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold tracking-widest"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={confirmPinSelf}
                  onChange={(e) =>
                    setConfirmPinSelf(
                      e.target.value.replace(/\D/g, '').slice(0, 6)
                    )
                  }
                  placeholder="Repetir nuevo"
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold tracking-widest"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving || newPinSelf.length < 4}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold"
                >
                  Actualizar mi PIN
                </button>
              </div>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchManager();
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold"
            >
              Cambiar de Encargado (PIN)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
