import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ambulance,
  SharedBoardCategory,
  SharedBoardNotice,
} from '../../types';
import { DockedBoardPanel } from './DockedBoardPanel';
import { PictureInPicture2, X } from 'lucide-react';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export const isDocumentPipSupported = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.documentPictureInPicture?.requestWindow === 'function';

interface FloatingBoardPipProps {
  isOpen: boolean;
  onClose: () => void;
  notices: SharedBoardNotice[];
  ambulances: Ambulance[];
  onAddQuickNotice: (params: {
    text: string;
    category: SharedBoardCategory;
    urgent: boolean;
    pinned: boolean;
    ambulanceId?: string;
  }) => void;
  onToggleDone: (noticeId: string, done: boolean) => void;
  onSelectAmbulance: (ambulanceId: string) => void;
  onOpenFullBoard: () => void;
}

const copyStylesToWindow = (sourceDoc: Document, targetDoc: Document) => {
  targetDoc.head.innerHTML = '';
  const metaCharset = targetDoc.createElement('meta');
  metaCharset.setAttribute('charset', 'UTF-8');
  targetDoc.head.appendChild(metaCharset);

  const titleEl = targetDoc.createElement('title');
  titleEl.textContent = 'Tablón Común · Ambu-lzflota';
  targetDoc.head.appendChild(titleEl);

  Array.from(sourceDoc.styleSheets).forEach((sheet) => {
    try {
      if (sheet.href) {
        const link = targetDoc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      } else if (sheet.cssRules) {
        const style = targetDoc.createElement('style');
        style.textContent = Array.from(sheet.cssRules)
          .map((rule) => rule.cssText)
          .join('\n');
        targetDoc.head.appendChild(style);
      }
    } catch {
      if (sheet.href) {
        const link = targetDoc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  });
};

export const FloatingBoardPip: React.FC<FloatingBoardPipProps> = ({
  isOpen,
  onClose,
  notices,
  ambulances,
  onAddQuickNotice,
  onToggleDone,
  onSelectAmbulance,
  onOpenFullBoard,
}) => {
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const [useFallbackOverlay, setUseFallbackOverlay] = useState<boolean>(false);
  const pipWindowRef = useRef<Window | null>(null);

  // Posición del modo flotante integrado (tablet / navegadores sin Document PiP)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 356) : 24,
    y: typeof window !== 'undefined' ? Math.max(64, window.innerHeight - 500) : 80,
  }));

  const closeNativePip = useCallback(() => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
    }
    pipWindowRef.current = null;
    setPipContainer(null);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      closeNativePip();
      setUseFallbackOverlay(false);
      return;
    }

    let cancelled = false;

    const openPip = async () => {
      if (!isDocumentPipSupported()) {
        setUseFallbackOverlay(true);
        return;
      }

      try {
        const pipWin = await window.documentPictureInPicture!.requestWindow({
          width: 360,
          height: 540,
        });

        if (cancelled) {
          pipWin.close();
          return;
        }

        pipWindowRef.current = pipWin;
        copyStylesToWindow(document, pipWin.document);
        pipWin.document.documentElement.className = document.documentElement.className;
        pipWin.document.body.className = 'm-0 p-0 overflow-hidden h-screen bg-slate-50';

        const rootDiv = pipWin.document.createElement('div');
        rootDiv.className = 'h-screen w-screen flex flex-col overflow-hidden';
        pipWin.document.body.innerHTML = '';
        pipWin.document.body.appendChild(rootDiv);

        // Sincronizar cambios de tema (Pastel / OLED / Nocturno) en tiempo real hacia la ventana PiP
        const observer = new MutationObserver(() => {
          if (pipWin && !pipWin.closed) {
            pipWin.document.documentElement.className =
              document.documentElement.className;
          }
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class'],
        });

        pipWin.addEventListener('pagehide', () => {
          observer.disconnect();
          pipWindowRef.current = null;
          setPipContainer(null);
          onClose();
        });

        setUseFallbackOverlay(false);
        setPipContainer(rootDiv);
      } catch {
        // Si el navegador bloquea Document PiP o falla, usar ventana flotante integrada
        if (!cancelled) {
          setUseFallbackOverlay(true);
        }
      }
    };

    void openPip();

    return () => {
      cancelled = true;
      closeNativePip();
    };
  }, [isOpen, closeNativePip, onClose]);

  const handleStartDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = pos.x;
    const origY = pos.y;

    const onMove = (ev: PointerEvent) => {
      const nextX = Math.max(
        8,
        Math.min(window.innerWidth - 310, origX + (ev.clientX - startX))
      );
      const nextY = Math.max(
        56,
        Math.min(window.innerHeight - 90, origY + (ev.clientY - startY))
      );
      setPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!isOpen) return null;

  // 1. Ventana real Document Picture-in-Picture (siempre encima de otros programas en PC)
  if (pipContainer) {
    return createPortal(
      <div className="h-screen w-screen flex flex-col overflow-hidden bg-white">
        <div className="px-3 py-1.5 bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 truncate">
            <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
            Ventana siempre encima · En vivo
          </span>
          <button
            type="button"
            onClick={() => {
              closeNativePip();
              onClose();
            }}
            className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold"
          >
            Cerrar
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <DockedBoardPanel
            mode="drawer"
            notices={notices}
            ambulances={ambulances}
            onAddQuickNotice={onAddQuickNotice}
            onToggleDone={onToggleDone}
            onSelectAmbulance={(ambId) => {
              onSelectAmbulance(ambId);
              window.focus();
            }}
            onOpenFullBoard={() => {
              onOpenFullBoard();
              window.focus();
            }}
          />
        </div>
      </div>,
      pipContainer
    );
  }

  // 2. Fallback integrado para Tablet / navegadores sin Document PiP: mini-ventana flotante arrastrable
  if (!useFallbackOverlay) return null;

  return (
    <div
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
      }}
      className="fixed z-50 w-[336px] max-w-[92vw] h-[460px] max-h-[75vh] rounded-2xl border-2 border-indigo-500/70 bg-white shadow-2xl flex flex-col overflow-hidden print:hidden"
    >
      <div
        onPointerDown={handleStartDrag}
        className="px-3 py-2 bg-indigo-600 text-white flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold truncate">
          <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
          Tablón Flotante · Arrastrable
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white"
          aria-label="Cerrar Tablón flotante"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 min-h-0">
        <DockedBoardPanel
          mode="drawer"
          notices={notices}
          ambulances={ambulances}
          onAddQuickNotice={onAddQuickNotice}
          onToggleDone={onToggleDone}
          onSelectAmbulance={onSelectAmbulance}
          onOpenFullBoard={() => {
            onOpenFullBoard();
            onClose();
          }}
        />
      </div>
    </div>
  );
};
