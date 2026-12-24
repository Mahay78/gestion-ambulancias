export type DesktopWindowId =
  | 'pizarra'
  | 'board'
  | 'workorders'
  | 'fleet'
  | 'parts'
  | 'dashboard'
  | 'checklist'
  | 'ai';

export type DesktopLayoutPreset = 'mosaic' | 'split' | 'cascade';

export interface DesktopWindowState {
  id: DesktopWindowId;
  open: boolean;
  minimized: boolean;
  maximized: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export const MIN_WINDOW_WIDTH = 320;
export const MIN_WINDOW_HEIGHT = 240;

export const clampWindowBounds = (
  win: DesktopWindowState,
  containerWidth: number,
  containerHeight: number
): DesktopWindowState => {
  const safeContainerW = Math.max(MIN_WINDOW_WIDTH + 16, containerWidth);
  const safeContainerH = Math.max(MIN_WINDOW_HEIGHT + 16, containerHeight);

  const width = Math.min(
    Math.max(MIN_WINDOW_WIDTH, Math.round(win.width)),
    safeContainerW - 12
  );
  const height = Math.min(
    Math.max(MIN_WINDOW_HEIGHT, Math.round(win.height)),
    safeContainerH - 12
  );
  const x = Math.min(
    Math.max(6, Math.round(win.x)),
    Math.max(6, safeContainerW - width - 6)
  );
  const y = Math.min(
    Math.max(6, Math.round(win.y)),
    Math.max(6, safeContainerH - height - 6)
  );

  return { ...win, x, y, width, height };
};

export const buildDesktopLayoutPreset = (
  preset: DesktopLayoutPreset,
  containerWidth: number,
  containerHeight: number,
  allowedIds: DesktopWindowId[]
): Record<DesktopWindowId, DesktopWindowState> => {
  const W = Math.max(680, Math.round(containerWidth));
  const H = Math.max(460, Math.round(containerHeight));
  const pad = 10;
  const isTabletWidth = W < 1060;

  const base = (
    id: DesktopWindowId,
    index: number
  ): DesktopWindowState => ({
    id,
    open: false,
    minimized: false,
    maximized: false,
    x: pad + index * 28,
    y: pad + index * 24,
    width: Math.min(620, W - pad * 2),
    height: Math.min(460, H - pad * 2),
    zIndex: 10 + index,
  });

  const map: Record<DesktopWindowId, DesktopWindowState> = {
    pizarra: base('pizarra', 0),
    board: base('board', 1),
    workorders: base('workorders', 2),
    fleet: base('fleet', 3),
    parts: base('parts', 4),
    dashboard: base('dashboard', 5),
    checklist: base('checklist', 6),
    ai: {
      ...base('ai', 7),
      width: Math.min(460, W - pad * 2),
      height: Math.min(560, H - pad * 2),
    },
  };

  const canWorkOrders = allowedIds.includes('workorders');
  const secondaryRightId: DesktopWindowId = canWorkOrders
    ? 'workorders'
    : allowedIds.includes('fleet')
    ? 'fleet'
    : 'board';

  if (preset === 'split' || (preset === 'mosaic' && isTabletWidth)) {
    const halfW = Math.max(MIN_WINDOW_WIDTH, Math.floor((W - pad * 3) / 2));
    const fullH = Math.max(MIN_WINDOW_HEIGHT, H - pad * 2);

    map.pizarra = {
      ...map.pizarra,
      open: true,
      minimized: false,
      maximized: false,
      x: pad,
      y: pad,
      width: halfW,
      height: fullH,
      zIndex: 22,
    };

    const rightId: DesktopWindowId =
      preset === 'split' ? secondaryRightId : 'board';
    map[rightId] = {
      ...map[rightId],
      open: true,
      minimized: false,
      maximized: false,
      x: pad * 2 + halfW,
      y: pad,
      width: Math.max(MIN_WINDOW_WIDTH, W - halfW - pad * 3),
      height: fullH,
      zIndex: 21,
    };
    return map;
  }

  if (preset === 'mosaic') {
    const leftW = Math.max(420, Math.floor(W * 0.56));
    const rightW = Math.max(MIN_WINDOW_WIDTH, W - leftW - pad * 3);
    const topH = Math.max(MIN_WINDOW_HEIGHT, Math.floor((H - pad * 3) * 0.5));
    const bottomH = Math.max(MIN_WINDOW_HEIGHT, H - topH - pad * 3);

    map.pizarra = {
      ...map.pizarra,
      open: true,
      minimized: false,
      maximized: false,
      x: pad,
      y: pad,
      width: leftW,
      height: H - pad * 2,
      zIndex: 23,
    };
    map.board = {
      ...map.board,
      open: true,
      minimized: false,
      maximized: false,
      x: leftW + pad * 2,
      y: pad,
      width: rightW,
      height: topH,
      zIndex: 22,
    };
    map[secondaryRightId] = {
      ...map[secondaryRightId],
      open: true,
      minimized: false,
      maximized: false,
      x: leftW + pad * 2,
      y: topH + pad * 2,
      width: rightW,
      height: bottomH,
      zIndex: 21,
    };
    return map;
  }

  // Cascade preset
  const w1 = Math.min(Math.round(W * 0.64), W - 80);
  const h1 = Math.min(Math.round(H * 0.78), H - 70);
  map.pizarra = {
    ...map.pizarra,
    open: true,
    x: 18,
    y: 14,
    width: Math.max(MIN_WINDOW_WIDTH, w1),
    height: Math.max(MIN_WINDOW_HEIGHT, h1),
    zIndex: 21,
  };
  map[secondaryRightId] = {
    ...map[secondaryRightId],
    open: true,
    x: Math.min(72, Math.max(18, W - 440)),
    y: 52,
    width: Math.max(MIN_WINDOW_WIDTH, Math.min(Math.round(W * 0.56), W - 110)),
    height: Math.max(MIN_WINDOW_HEIGHT, Math.min(Math.round(H * 0.72), H - 90)),
    zIndex: 22,
  };
  map.board = {
    ...map.board,
    open: true,
    x: Math.min(130, Math.max(24, W - 380)),
    y: 90,
    width: Math.max(MIN_WINDOW_WIDTH, Math.min(390, W - 60)),
    height: Math.max(MIN_WINDOW_HEIGHT, Math.min(Math.round(H * 0.7), H - 110)),
    zIndex: 23,
  };
  return map;
};

export const snapWindowToHalf = (
  win: DesktopWindowState,
  side: 'left' | 'right',
  containerWidth: number,
  containerHeight: number
): DesktopWindowState => {
  const pad = 10;
  const W = Math.max(MIN_WINDOW_WIDTH * 2 + pad * 3, Math.round(containerWidth));
  const H = Math.max(MIN_WINDOW_HEIGHT + pad * 2, Math.round(containerHeight));
  const halfW = Math.floor((W - pad * 3) / 2);

  return {
    ...win,
    open: true,
    minimized: false,
    maximized: false,
    x: side === 'left' ? pad : pad * 2 + halfW,
    y: pad,
    width: side === 'left' ? halfW : W - halfW - pad * 3,
    height: H - pad * 2,
  };
};
