import React, { useEffect, useState } from 'react';
import {
  FleetContextData,
  GEMINI_KEY_UPDATED_EVENT,
  askFleetAiAssistant,
  getSavedGeminiFreeKey,
  saveGeminiFreeKey,
} from '../utils/aiAssistant';
import { AiProposedAction } from '../utils/aiCopilot';
import { UserRole } from '../types';
import { compressImageFile } from '../utils/imageCompression';
import { VoiceDictationButton } from './VoiceDictationButton';
import {
  Sparkles,
  X,
  Send,
  Camera,
  KeyRound,
  Bot,
  Trash2,
  Copy,
  Check,
  CheckCircle2,
  Lock,
  Zap,
} from 'lucide-react';

interface AiAssistantModalProps {
  fleetContext: FleetContextData;
  currentRole?: UserRole;
  onClose: () => void;
  cloudSyncEnabled?: boolean;
  onSaveSharedGeminiKey?: (
    key: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onExecuteAiAction?: (
    action: AiProposedAction
  ) => { ok: boolean; message: string };
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  provider?: 'gemini-free' | 'local-free';
  image?: string;
  proposedAction?: AiProposedAction;
  actionStatus?: 'pending' | 'executed' | 'canceled';
  actionFeedback?: string;
}

const QUICK_PROMPTS = [
  'Resumen de la flota hoy',
  '¿Qué ambulancias tienen más averías repetidas?',
  '¿Qué taller tiene más reincidencias?',
  '¿Qué documentos vencen pronto?',
  'Plan de preventivos e ITV esta semana',
  'Garantías vigentes',
  '¿Qué repuestos están bajo mínimos?',
];

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  fleetContext,
  currentRole = 'Encargado',
  onClose,
  cloudSyncEnabled = false,
  onSaveSharedGeminiKey,
  onExecuteAiAction,
}) => {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      provider: 'local-free',
      text: '¡Hola! Soy el **Copiloto IA de Ambu-lzflota**. Puedo analizar toda la flota (preventivos, garantías, talleres, Pizarra) y también **ejecutar acciones con tu confirmación** (ej. *"Apunta en Pizarra de AMB-04 que pierde agua"* o *"Pon AMB-07 en 184.500 km"*).',
    },
  ]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [geminiKey, setGeminiKey] = useState(() => getSavedGeminiFreeKey());
  const [savingKey, setSavingKey] = useState(false);
  const [keySavedMsg, setKeySavedMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string>('');

  useEffect(() => {
    const syncLocalKey = () => {
      setGeminiKey(getSavedGeminiFreeKey());
    };
    window.addEventListener(GEMINI_KEY_UPDATED_EVENT, syncLocalKey);
    return () => window.removeEventListener(GEMINI_KEY_UPDATED_EVENT, syncLocalKey);
  }, []);

  const handleSaveKey = async () => {
    const cleanKey = geminiKey.trim();
    saveGeminiFreeKey(cleanKey);
    if (cloudSyncEnabled && onSaveSharedGeminiKey) {
      setSavingKey(true);
      setKeySavedMsg('');
      const res = await onSaveSharedGeminiKey(cleanKey);
      setSavingKey(false);
      if (res.ok) {
        setKeySavedMsg(
          cleanKey
            ? '✅ Guardada en Firebase (activa en todos los dispositivos)'
            : '✅ Eliminada de Firebase y de este dispositivo'
        );
      } else {
        setKeySavedMsg(
          `✅ Guardada en este dispositivo (Firebase: ${res.error || 'sin conexión'})`
        );
      }
      return;
    }
    setKeySavedMsg(cleanKey ? '✅ Guardada en este dispositivo' : '✅ Clave eliminada');
  };

  const handleConfirmAction = (msgId: string, action: AiProposedAction) => {
    if (!onExecuteAiAction) return;
    if (action.requiresManager && currentRole !== 'Encargado') return;
    const result = onExecuteAiAction(action);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              actionStatus: result.ok ? 'executed' : 'pending',
              actionFeedback: result.message,
            }
          : m
      )
    );
  };

  const handleCancelAction = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              actionStatus: 'canceled',
              actionFeedback: 'Acción cancelada.',
            }
          : m
      )
    );
  };

  const handleSend = async (promptText?: string) => {
    const q = (promptText ?? input).trim();
    if (!q && !attachedImage) return;

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q || 'Analizar esta imagen',
      image: attachedImage || undefined,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!promptText) setInput('');
    const imgToSend = attachedImage;
    setAttachedImage('');
    setLoading(true);

    const res = await askFleetAiAssistant(
      userMsg.text,
      fleetContext,
      imgToSend || undefined,
      messages.map((m) => ({ role: m.role, text: m.text }))
    );

    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.text,
        provider: res.provider,
        proposedAction: res.proposedAction,
        actionStatus: res.proposedAction ? 'pending' : undefined,
      },
    ]);
    setLoading(false);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 0.72);
      setAttachedImage(compressed);
    } catch {
      // ignorar
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full h-[85vh] sm:h-[600px] flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center shadow">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold">Asistente IA Ambu-lzflota</h3>
              <p className="text-[11px] text-slate-300">
                {geminiKey
                  ? 'Conectado a Gemini (Gratis) + Motor Local'
                  : 'Motor Inteligente Local (100% Gratis • Offline)'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowKeyConfig(!showKeyConfig)}
              title="Configurar clave gratuita de Google Gemini (opcional)"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <KeyRound className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Configuración opcional de API Key gratuita de Gemini */}
        {showKeyConfig && (
          <div className="p-3 bg-indigo-50 border-b border-indigo-200 text-xs space-y-2">
            <p className="text-indigo-900 font-semibold">
              Opcional: añade una API Key gratuita de{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-bold"
              >
                Google AI Studio
              </a>{' '}
              para activar Gemini 2.5 Flash y análisis de fotos (sin tarjeta).
              <span className="block mt-0.5 text-[10px] text-indigo-700">
                Aviso: al usar Gemini, el resumen de la flota y tu consulta se envían a los servidores de Google. Si lo dejas vacío, todo se procesa 100 % en tu dispositivo.
              </span>
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => {
                  setGeminiKey(e.target.value);
                  setKeySavedMsg('');
                }}
                placeholder="AIza..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-indigo-300 bg-white font-mono"
              />
              <button
                type="button"
                disabled={savingKey}
                onClick={handleSaveKey}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold"
              >
                {savingKey ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
            {cloudSyncEnabled && (
              <p className="text-[10px] text-indigo-700">
                Sincronizada con Firebase Firestore (<span className="font-mono">ambufleet_sync/ai_config</span>) para todo el equipo autenticado.
              </p>
            )}
            {keySavedMsg && (
              <p className="text-emerald-700 font-bold">{keySavedMsg}</p>
            )}
          </div>
        )}

        {/* Sugerencias rápidas */}
        <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-slate-50">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => handleSend(qp)}
              className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-blue-300 text-[11px] font-bold text-slate-700 shrink-0"
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Mensajes */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50 text-xs">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${
                m.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 space-y-1.5 shadow-xs ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-800'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-indigo-600">
                    <span className="flex items-center gap-1">
                      <Bot className="w-3 h-3" />
                      {m.provider === 'gemini-free'
                        ? 'Gemini Gratis'
                        : 'IA Local Gratis'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(m.text);
                        setCopiedId(m.id);
                        setTimeout(() => setCopiedId(''), 1800);
                      }}
                      title="Copiar respuesta"
                      className="text-slate-400 hover:text-slate-700 flex items-center gap-0.5"
                    >
                      {copiedId === m.id ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                )}
                {m.image && (
                  <img
                    src={m.image}
                    alt="Adjunto"
                    className="w-32 h-24 object-cover rounded-lg border border-white/30"
                  />
                )}
                <div className="whitespace-pre-wrap leading-relaxed">
                  {m.text}
                </div>
                {m.proposedAction && onExecuteAiAction && (
                  <div className="mt-2 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/80 space-y-2">
                    <div className="flex items-start gap-1.5 text-[11px] font-bold text-indigo-950">
                      <Zap className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                      <span>{m.proposedAction.summary}</span>
                    </div>

                    {m.actionStatus === 'executed' ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{m.actionFeedback || 'Acción ejecutada'}</span>
                      </div>
                    ) : m.actionStatus === 'canceled' ? (
                      <p className="text-[11px] text-slate-500 font-semibold">
                        Acción cancelada.
                      </p>
                    ) : m.proposedAction.requiresManager &&
                      currentRole !== 'Encargado' ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Requiere rol Encargado para confirmar esta acción.
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleConfirmAction(m.id, m.proposedAction!)
                          }
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-[11px] flex items-center gap-1 shadow-xs"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirmar y ejecutar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelAction(m.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px]"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                    {m.actionStatus === 'pending' && m.actionFeedback && (
                      <p className="text-[11px] font-bold text-rose-700">
                        {m.actionFeedback}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-[11px] text-slate-500 font-semibold animate-pulse">
              Analizando datos de la flota...
            </div>
          )}
        </div>

        {/* Entrada de texto + voz + foto */}
        <div className="p-3 bg-white border-t border-slate-200 space-y-2">
          {attachedImage && (
            <div className="flex items-center gap-2 text-xs bg-slate-100 p-1.5 rounded-lg">
              <img
                src={attachedImage}
                alt="Vista previa"
                className="w-10 h-10 object-cover rounded"
              />
              <span className="flex-1 text-slate-600 font-semibold">
                Foto lista para analizar
              </span>
              <button
                type="button"
                onClick={() => setAttachedImage('')}
                className="p-1 text-rose-600"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-1.5"
          >
            <label
              title="Adjuntar foto (requiere API Key gratuita de Gemini para Visión)"
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
            >
              <Camera className="w-4 h-4" />
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImagePick}
                className="hidden"
              />
            </label>
            <VoiceDictationButton
              onTranscript={(txt) =>
                setInput((prev) => (prev ? `${prev} ${txt}` : txt))
              }
            />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregunta sobre AMB-04, ITV, stock, talleres..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && !attachedImage)}
              className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
