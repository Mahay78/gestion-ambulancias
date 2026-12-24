import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
  X,
} from 'lucide-react';
import {
  DesktopLayoutPreset,
  DesktopWindowId,
  DesktopWindowState,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  buildDesktopLayoutPreset,
  clampWindowBounds,
  snapWindowToHalf,
} from '../../utils/desktopWindows';
import { STORAGE_KEY, safeLoadFromStorage, safeSaveToStorage } from '../../utils/storage';

export interface DesktopWindowDefinition {
  id: DesktopWindowId;
  title: string;
  shortTitle: string;
  icon: React.ReactNode;
  badge?: number;
  badgeTone?: 'rose' | 'indigo' | 'amber';
  render: () => React.ReactNode;
}

interface DesktopWorkspaceProps {
  windowsCatalog: DesktopWindowDefinition[];
  focusRequest?: { id: DesktopWindowId; seq: number } | null;
  isPipOpen: boolean;
  onTogglePip: () => void;
  onExitWindowsMode: () => void;
}

const LAYOUT_STORAGE_KEY = `${STORAGE_KEY}_desktop_windows_v1`;

export const DesktopWorkspace: React.FC<DesktopWorkspaceProps> = ({
  windowsCatalog,
  focusRequest,
  isPipOpen,
  onTogglePip,
  onExitWindowsMode,
}) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? Math.max(720, window.innerWidth - 240) : 1120,
    h: typeof window !== 'undefined' ? Math.max(480, window.innerHeight - 170) : 640,
  });

  const allowedIds = useMemo(
    () => windowsCatalog.map((w) => w.id),
    [windowsCatalog]
  );

  const [windowsState, setWindowsState] = useState<
    Record<DesktopWindowId, DesktopWindowState>
  >(() => {
    const defaults = buildDesktopLayoutPreset(
      'mosaic',
      typeof window !== 'undefined' ? Math.max(720, window.innerWidth - 240) : 1120,
      typeof window !== 'undefined' ? Math.max(480, window.innerHeight - 170) : 640,
      allowedIds
    );
    const saved = safeLoadFromStorage<Partial<
      Record<DesktopWindowId, DesktopWindowState>
    > | null>(LAYOUT_STORAGE_KEY, null);
    if (saved && saved.pizarra && saved.board) {
      return { ...defaults, ...saved };
    }
    return defaults;
  });

  const [activeWindowId, setActiveWindowId] = useState<DesktopWindowId>('pizarra');

  // Observar tamaño real del lienzo del escritorio (PC / Tablet / cambio de orientación)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setCanvasSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };

    updateSize();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateSize)
        : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Recolocar suavemente las ventanas si cambia el tamaño de la pantalla para que nunca salgan fuera
  useEffect(() => {
    setWindowsState((prev) => {
      const next = { ...prev };
      let changed = false;
      (Object.keys(next) as DesktopWindowId[]).forEach((id) => {
        const clamped = clampWindowBounds(next[id], canvasSize.w, canvasSize.h);
        if (
          clamped.x !== next[id].x ||
          clamped.y !== next[id].y ||
          clamped.width !== next[id].width ||
          clamped.height !== next[id].height
        ) {
          next[id] = clamped;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [canvasSize.w, canvasSize.h]);

  // Guardar distribución de ventanas en este dispositivo
  useEffect(() => {
    safeSaveToStorage(LAYOUT_STORAGE_KEY, windowsState);
  }, [windowsState]);

  const getNextZ = useCallback(
    (state: Record<DesktopWindowId, DesktopWindowState>) =>
      Math.max(
        20,
        ...(Object.values(state) as DesktopWindowState[]).map((w) => w.zIndex)
      ) + 1,
    []
  );

  const focusWindow = useCallback(
    (id: DesktopWindowId) => {
      if (!allowedIds.includes(id)) return;
      setActiveWindowId(id);
      setWindowsState((prev) => {
        const current = prev[id];
        if (!current) return prev;
        const zIndex = getNextZ(prev);
        return {
          ...prev,
          [id]: clampWindowBounds(
            { ...current, open: true, minimized: false, zIndex },
            canvasSize.w,
            canvasSize.h
          ),
        };
      });
    },
    [allowedIds, canvasSize.h, canvasSize.w, getNextZ]
  );

  // Abrir / enfocar ventana cuando se pulsa una sección desde la barra lateral o una alerta
  useEffect(() => {
    if (focusRequest && allowedIds.includes(focusRequest.id)) {
      focusWindow(focusRequest.id);
    }
  }, [focusRequest, allowedIds, focusWindow]);

  const applyPreset = (preset: DesktopLayoutPreset) => {
    const next = buildDesktopLayoutPreset(
      preset,
      canvasSize.w,
      canvasSize.h,
      allowedIds
    );
    setWindowsState(next);
    setActiveWindowId('pizarra');
  };

  const minimizeWindow = (id: DesktopWindowId) => {
    setWindowsState((prev) => ({
      ...prev,
      [id]: { ...prev[id], minimized: true },
    }));
  };

  const closeWindow = (id: DesktopWindowId) => {
    setWindowsState((prev) => ({
      ...prev,
      [id]: { ...prev[id], open: false, minimized: false, maximized: false },
    }));
  };

  const toggleMaximize = (id: DesktopWindowId) => {
    setActiveWindowId(id);
    setWindowsState((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        open: true,
        minimized: false,
        maximized: !prev[id].maximized,
        zIndex: getNextZ(prev),
      },
    }));
  };

  const handleSnap = (id: DesktopWindowId, side: 'left' | 'right') => {
    setActiveWindowId(id);
    setWindowsState((prev) => ({
      ...prev,
      [id]: {
        ...snapWindowToHalf(prev[id], side, canvasSize.w, canvasSize.h),
        zIndex: getNextZ(prev),
      },
    }));
  };

  const handleTaskbarClick = (id: DesktopWindowId) => {
    const win = windowsState[id];
    if (!win || !win.open || win.minimized) {
      focusWindow(id);
      return;
    }
    if (activeWindowId === id) {
      minimizeWindow(id);
    } else {
      focusWindow(id);
    }
  };

  const handleStartDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    id: DesktopWindowId
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const win = windowsState[id];
    if (!win) return;
    focusWindow(id);

    const startX = e.clientX;
    const startY = e.clientY;
    const baseWin = win.maximized
      ? {
          ...win,
          maximized: false,
          x: Math.max(12, Math.round(canvasSize.w * 0.12)),
          y: 12,
        }
      : win;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setWindowsState((prev) => {
        const cur = prev[id];
        if (!cur) return prev;
        const maxX = Math.max(8, canvasSize.w - 110);
        const maxY = Math.max(8, canvasSize.h - 48);
        const nextX = Math.min(maxX, Math.max(-cur.width + 110, baseWin.x + dx));
        const nextY = Math.min(maxY, Math.max(4, baseWin.y + dy));
        return {
          ...prev,
          [id]: {
            ...cur,
            maximized: false,
            x: Math.round(nextX),
            y: Math.round(nextY),
          },
        };
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStartResize = (
    e: React.PointerEvent<HTMLDivElement>,
    id: DesktopWindowId
  ) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const win = windowsState[id];
    if (!win) return;
    focusWindow(id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = win.width;
    const origH = win.height;

    const onMove = (ev: PointerEvent) => {
      const nextW = Math.min(
        canvasSize.w - 12,
        Math.max(MIN_WINDOW_WIDTH, origW + (ev.clientX - startX))
      );
      const nextH = Math.min(
        canvasSize.h - 12,
        Math.max(MIN_WINDOW_HEIGHT, origH + (ev.clientY - startY))
      );
      setWindowsState((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          maximized: false,
          width: Math.round(nextW),
          height: Math.round(nextH),
        },
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const visibleWindows = windowsCatalog.filter((def) => {
    const st = windowsState[def.id];
    return st && st.open && !st.minimized;
  });

  return (
    <div className="flex flex-col h-[calc(100vh-52px)] lg:h-[calc(100vh-84px)] w-full overflow-hidden bg-slate-100">
      {/* Barra de controles rápidos del Modo Escritorio / Ventanas (PC y Tablet) */}
      <div className="h-10 px-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-extrabold text-slate-800 mr-1 hidden xl:inline">
            Escritorio Multi-Ventana
          </span>
          <button
            type="button"
            onClick={() => applyPreset('mosaic')}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
            title="Organizar en mosaico automático"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
            <span>Mosaico</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('split')}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
            title="Dividir 2 ventanas 50/50 (ideal en Tablet y PC)"
          >
            <Columns2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>Doble 50/50</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('cascade')}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
            title="Ventanas flotantes en cascada"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            <span>Cascada</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePip}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1.5 border transition ${
              isPipOpen
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
            }`}
            title="Sacar Tablón Común en ventana flotante siempre encima (PiP)"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>{isPipOpen ? 'Tablón PiP activo' : 'Tablón PiP flotante'}</span>
          </button>
          <button
            type="button"
            onClick={onExitWindowsMode}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition"
            title="Volver a la vista clásica sin ventanas flotantes"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Vista clásica</span>
          </button>
        </div>
      </div>

      {/* Lienzo interactivo donde flotan las ventanas reales */}
      <div
        ref={canvasRef}
        className="relative flex-1 min-h-0 overflow-hidden bg-slate-100"
        style={{
          backgroundImage:
            'radial-gradient(rgba(100, 116, 139, 0.18) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        {visibleWindows.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm text-center bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
              <p className="text-sm font-extrabold text-slate-900">
                Escritorio despejado
              </p>
              <p className="text-xs text-slate-500">
                Abre cualquier ventana desde la barra inferior o pulsa un diseño rápido arriba.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => applyPreset('mosaic')}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  Abrir Mosaico
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('split')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold"
                >
                  Doble 50/50
                </button>
              </div>
            </div>
          </div>
        )}

        {visibleWindows.map((def) => {
          const st = windowsState[def.id];
          const isActive = activeWindowId === def.id;

          const style: React.CSSProperties = st.maximized
            ? {
                left: 6,
                top: 6,
                width: Math.max(MIN_WINDOW_WIDTH, canvasSize.w - 12),
                height: Math.max(MIN_WINDOW_HEIGHT, canvasSize.h - 12),
                zIndex: st.zIndex,
              }
            : {
                left: st.x,
                top: st.y,
                width: st.width,
                height: st.height,
                zIndex: st.zIndex,
              };

          return (
            <section
              key={def.id}
              onPointerDown={() => {
                if (activeWindowId !== def.id) focusWindow(def.id);
              }}
              style={style}
              className={`absolute flex flex-col rounded-2xl bg-white border overflow-hidden transition-shadow ${
                isActive
                  ? 'border-blue-600/60 shadow-2xl ring-2 ring-blue-500/20'
                  : 'border-slate-200 shadow-lg'
              }`}
            >
              {/* Barra de título arrastrable (ratón y dedo) */}
              <div
                onPointerDown={(e) => handleStartDrag(e, def.id)}
                onDoubleClick={() => toggleMaximize(def.id)}
                className={`h-9 px-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 cursor-grab active:cursor-grabbing select-none touch-none ${
                  isActive ? 'bg-slate-50' : 'bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-blue-600 shrink-0">{def.icon}</span>
                  <span className="text-xs font-extrabold text-slate-900 truncate">
                    {def.title}
                  </span>
                  {def.badge !== undefined && def.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black text-white leading-none ${
                        def.badgeTone === 'rose'
                          ? 'bg-rose-600'
                          : def.badgeTone === 'amber'
                          ? 'bg-amber-500'
                          : 'bg-indigo-600'
                      }`}
                    >
                      {def.badge}
                    </span>
                  )}
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {def.id === 'board' && (
                    <button
                      type="button"
                      onClick={onTogglePip}
                      title="Sacar Tablón en ventana flotante siempre encima (PiP)"
                      className={`p-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 transition ${
                        isPipOpen
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white hover:bg-indigo-50 text-indigo-700 border-slate-200'
                      }`}
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSnap(def.id, 'left')}
                    title="Acoplar a la mitad izquierda"
                    className="p-1 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-200"
                    aria-label="Acoplar a la izquierda"
                  >
                    <PanelLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSnap(def.id, 'right')}
                    title="Acoplar a la mitad derecha"
                    className="p-1 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-200"
                    aria-label="Acoplar a la derecha"
                  >
                    <PanelRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => minimizeWindow(def.id)}
                    title="Minimizar a la barra inferior"
                    className="p-1 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-200"
                    aria-label="Minimizar ventana"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMaximize(def.id)}
                    title={st.maximized ? 'Restaurar tamaño' : 'Maximizar ventana'}
                    className="p-1 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-200"
                    aria-label={st.maximized ? 'Restaurar' : 'Maximizar'}
                  >
                    {st.maximized ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => closeWindow(def.id)}
                    title="Cerrar ventana"
                    className="p-1 rounded-lg bg-white hover:bg-rose-100 text-slate-600 hover:text-rose-700 border border-slate-200"
                    aria-label="Cerrar ventana"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Contenido real en vivo de la vista */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 bg-slate-50/70">
                {def.render()}
              </div>

              {/* Tirador de redimensionamiento esquina inferior derecha */}
              {!st.maximized && (
                <div
                  onPointerDown={(e) => handleStartResize(e, def.id)}
                  title="Arrastra para redimensionar"
                  className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-1 text-[10px] text-slate-400 hover:text-blue-600 select-none"
                >
                  ◢
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Barra de tareas inferior de ventanas (PC y Tablet) */}
      <div className="h-11 px-3 bg-slate-50 border-t border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {windowsCatalog.map((def) => {
          const st = windowsState[def.id];
          const isOpen = Boolean(st?.open);
          const isVisible = isOpen && !st?.minimized;
          const isActive = isVisible && activeWindowId === def.id;

          return (
            <button
              key={def.id}
              type="button"
              onClick={() => handleTaskbarClick(def.id)}
              className={`h-8 px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border shrink-0 transition ${
                isActive
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : isOpen
                  ? 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                  : 'bg-slate-100/70 hover:bg-slate-200 text-slate-500 border-slate-200'
              }`}
            >
              <span className="shrink-0">{def.icon}</span>
              <span>{def.shortTitle}</span>
              {def.badge !== undefined && def.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none ${
                    isActive
                      ? 'bg-white/25 text-white'
                      : def.badgeTone === 'rose'
                      ? 'bg-rose-600 text-white'
                      : def.badgeTone === 'amber'
                      ? 'bg-amber-500 text-white'
                      : 'bg-indigo-600 text-white'
                  }`}
                >
                  {def.badge}
                </span>
              )}
              {isOpen && !isActive && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isVisible ? 'bg-blue-500' : 'bg-amber-400'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
