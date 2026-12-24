import React, { useEffect, useState } from 'react';
import {
  FleetContextData,
  GEMINI_KEY_UPDATED_EVENT,
  askFleetAiAssistant,
  getSavedGeminiFreeKey,
  saveGeminiFreeKey,
} from '../utils/aiAssistant';
import {
  AiProposedAction,
  buildMailtoShareUrl,
  buildWhatsAppShareUrl,
} from '../utils/aiCopilot';
import {
  APPS_SCRIPT_EMAIL_SNIPPET,
  sendEmailViaDriveWebhook,
} from '../utils/driveSync';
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
  Mail,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';

interface AiAssistantModalProps {
  fleetContext: FleetContextData;
  currentRole?: UserRole;
  onClose: () => void;
  embedded?: boolean;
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
  showScriptSnippet?: boolean;
}

const QUICK_PROMPTS = [
  'Parte de relevo por WhatsApp',
  'Enviar relevo por correo',
  'Lista de compra por WhatsApp',
  '¿Qué hay en el Tablón?',
  '¿Qué documentos vencen pronto?',
  'Resumen de la flota hoy',
  'Garantías vigentes',
];

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  fleetContext,
  currentRole = 'Encargado',
  onClose,
  embedded = false,
  cloudSyncEnabled = false,
  onSaveSharedGeminiKey,
  onExecuteAiAction,
}) => {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      provider: 'local-free',
      text: '¡Hola! Soy tu **Agente IA de Ambu-lzflota**. Puedo consultar toda la flota y **ejecutar 12 acciones con tu confirmación**:\n• **Tablón Común:** *"Pasa AMB-04 al tablón"* · *"Apunta en el tablón urgente: faltan electrodos"*\n• **WhatsApp y Correo:** *"Parte de relevo por WhatsApp"* · *"Envía un correo a DieselSur por AMB-07"*\n• **Flota, Pizarra y Taller:** notas, km, cambiar estado, reponer dotación, abrir o cerrar órdenes.',
    },
  ]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [sendingEmailMsgId, setSendingEmailMsgId] = useState<string>('');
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

  const updateProposedActionDraft = (
    msgId: string,
    updater: (prev: AiProposedAction) => AiProposedAction
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.proposedAction
          ? { ...m, proposedAction: updater(m.proposedAction) }
          : m
      )
    );
  };

  const handleConfirmAction = (msgId: string, action: AiProposedAction) => {
    if (action.type === 'send_whatsapp') {
      const url = buildWhatsAppShareUrl(action.message, action.phone);
      window.open(url, '_blank', 'noopener,noreferrer');
      const auditResult = onExecuteAiAction?.(action);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionStatus: 'executed',
                actionFeedback:
                  auditResult?.message || 'WhatsApp abierto con el mensaje listo.',
              }
            : m
        )
      );
      return;
    }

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

  const handleSendDirectEmail = async (
    msgId: string,
    action: Extract<AiProposedAction, { type: 'send_email' }>
  ) => {
    if (!action.to.trim()) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, actionFeedback: 'Introduce un correo electrónico de destino.' }
            : m
        )
      );
      return;
    }
    setSendingEmailMsgId(msgId);
    const res = await sendEmailViaDriveWebhook({
      to: action.to,
      subject: action.subject,
      body: action.body,
    });
    setSendingEmailMsgId('');

    if (res.ok) {
      onExecuteAiAction?.(action);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionStatus: 'executed',
                actionFeedback: `Correo enviado automáticamente a ${action.to}.`,
                showScriptSnippet: false,
              }
            : m
        )
      );
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionStatus: 'pending',
                actionFeedback: res.error,
                showScriptSnippet: true,
              }
            : m
        )
      );
    }
  };

  const handleOpenMailto = (
    msgId: string,
    action: Extract<AiProposedAction, { type: 'send_email' }>
  ) => {
    const mailtoUrl = buildMailtoShareUrl(action.to, action.subject, action.body);
    window.location.href = mailtoUrl;
    onExecuteAiAction?.(action);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              actionStatus: 'executed',
              actionFeedback: `Correo abierto en tu app de correo para ${action.to || 'elegir destinatario'}.`,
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

  const panelContent = (
    <div
      className={
        embedded
          ? 'bg-white rounded-xl border border-slate-200 w-full h-full flex flex-col overflow-hidden'
          : 'bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full h-[88vh] sm:h-[650px] flex flex-col overflow-hidden'
      }
    >
      {/* Cabecera */}
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center shadow shrink-0">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold truncate">
              Agente IA Ambu-lzflota
            </h3>
            <p className="text-[11px] text-slate-300 truncate">
              {geminiKey
                ? 'Gemini Gratis + Motor Local · 12 acciones activas'
                : 'Agente Local 100% Gratis · 12 acciones + WhatsApp/Correo'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowKeyConfig(!showKeyConfig)}
            title="Configurar clave gratuita de Google Gemini (opcional)"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <KeyRound className="w-4 h-4" />
          </button>
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Configuración opcional de API Key gratuita de Gemini */}
      {showKeyConfig && (
        <div className="p-3 bg-indigo-50 border-b border-indigo-200 text-xs space-y-2 shrink-0">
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
      <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-slate-50 shrink-0">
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
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 space-y-1.5 shadow-xs ${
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
                      : 'Agente Local Gratis'}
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

              {m.proposedAction && (
                <div className="mt-2 p-3 rounded-xl border border-indigo-200 bg-indigo-50/80 space-y-2.5">
                  <div className="flex items-start gap-1.5 text-[11px] font-bold text-indigo-950">
                    {m.proposedAction.type === 'send_whatsapp' ? (
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : m.proposedAction.type === 'send_email' ? (
                      <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                    ) : (
                      <Zap className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                    )}
                    <span>{m.proposedAction.summary}</span>
                  </div>

                  {/* Borrador editable de WhatsApp */}
                  {m.proposedAction.type === 'send_whatsapp' &&
                    m.actionStatus === 'pending' && (
                      <div className="space-y-2">
                        <input
                          type="tel"
                          value={m.proposedAction.phone || ''}
                          onChange={(e) =>
                            updateProposedActionDraft(m.id, (prev) =>
                              prev.type === 'send_whatsapp'
                                ? { ...prev, phone: e.target.value }
                                : prev
                            )
                          }
                          placeholder="Teléfono (opcional; vacío = elegir grupo/contacto en WhatsApp)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-900"
                        />
                        <textarea
                          rows={5}
                          value={m.proposedAction.message}
                          onChange={(e) =>
                            updateProposedActionDraft(m.id, (prev) =>
                              prev.type === 'send_whatsapp'
                                ? { ...prev, message: e.target.value }
                                : prev
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-900 leading-snug"
                        />
                      </div>
                    )}

                  {/* Borrador editable de Correo */}
                  {m.proposedAction.type === 'send_email' &&
                    m.actionStatus === 'pending' && (
                      <div className="space-y-1.5">
                        <input
                          type="email"
                          value={m.proposedAction.to}
                          onChange={(e) =>
                            updateProposedActionDraft(m.id, (prev) =>
                              prev.type === 'send_email'
                                ? { ...prev, to: e.target.value }
                                : prev
                            )
                          }
                          placeholder="Correo destinatario (ej. flotas@taller.es)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-900"
                        />
                        <input
                          type="text"
                          value={m.proposedAction.subject}
                          onChange={(e) =>
                            updateProposedActionDraft(m.id, (prev) =>
                              prev.type === 'send_email'
                                ? { ...prev, subject: e.target.value }
                                : prev
                            )
                          }
                          placeholder="Asunto del correo"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-900"
                        />
                        <textarea
                          rows={5}
                          value={m.proposedAction.body}
                          onChange={(e) =>
                            updateProposedActionDraft(m.id, (prev) =>
                              prev.type === 'send_email'
                                ? { ...prev, body: e.target.value }
                                : prev
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-900 leading-snug"
                        />
                      </div>
                    )}

                  {m.actionStatus === 'executed' ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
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
                  ) : m.proposedAction.type === 'send_whatsapp' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleConfirmAction(m.id, m.proposedAction!)
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex items-center gap-1.5 shadow-xs"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Abrir y enviar WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (m.proposedAction?.type === 'send_whatsapp') {
                            navigator.clipboard?.writeText(m.proposedAction.message);
                            setCopiedId(`wa-${m.id}`);
                            setTimeout(() => setCopiedId(''), 1800);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px] flex items-center gap-1"
                      >
                        {copiedId === `wa-${m.id}` ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        Copiar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelAction(m.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px]"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : m.proposedAction.type === 'send_email' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={sendingEmailMsgId === m.id}
                        onClick={() =>
                          m.proposedAction?.type === 'send_email' &&
                          void handleSendDirectEmail(m.id, m.proposedAction)
                        }
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-[11px] flex items-center gap-1.5 shadow-xs"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        {sendingEmailMsgId === m.id
                          ? 'Enviando...'
                          : 'Enviar directo (Gmail)'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          m.proposedAction?.type === 'send_email' &&
                          handleOpenMailto(m.id, m.proposedAction)
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-[11px] flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Abrir en mi correo
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelAction(m.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px]"
                      >
                        Cancelar
                      </button>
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
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-rose-700">
                        {m.actionFeedback}
                      </p>
                      {m.showScriptSnippet && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              APPS_SCRIPT_EMAIL_SNIPPET
                            );
                            setCopiedId(`gas-${m.id}`);
                            setTimeout(() => setCopiedId(''), 2000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-indigo-200 text-[10px] font-bold text-indigo-700 inline-flex items-center gap-1"
                        >
                          {copiedId === `gas-${m.id}` ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedId === `gas-${m.id}`
                            ? 'Bloque send_email copiado'
                            : 'Copiar bloque send_email para Google Apps Script'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="text-[11px] text-slate-500 font-semibold animate-pulse">
            Analizando flota y preparando acción...
          </div>
        )}
      </div>

      {/* Entrada de texto + voz + foto */}
      <div className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0">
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
            placeholder="Ej. Pasa AMB-04 al tablón, envía correo, WhatsApp..."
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
  );

  if (embedded) {
    return panelContent;
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      {panelContent}
    </div>
  );
};
