import { describe, expect, it } from 'vitest';
import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  buildDesktopLayoutPreset,
  clampWindowBounds,
  snapWindowToHalf,
} from '../desktopWindows';

describe('desktopWindows layout utilities', () => {
  it('builds a 3-window mosaic on PC desktop widths for Encargado', () => {
    const layout = buildDesktopLayoutPreset('mosaic', 1280, 760, [
      'pizarra',
      'board',
      'workorders',
      'fleet',
      'parts',
      'dashboard',
    ]);

    expect(layout.pizarra.open).toBe(true);
    expect(layout.board.open).toBe(true);
    expect(layout.workorders.open).toBe(true);
    expect(layout.pizarra.x).toBe(10);
    expect(layout.board.x).toBeGreaterThan(layout.pizarra.width);
    expect(layout.workorders.y).toBeGreaterThan(layout.board.height);
  });

  it('adapts mosaic automatically to clean 2-column layout on tablet widths', () => {
    const layout = buildDesktopLayoutPreset('mosaic', 900, 620, [
      'pizarra',
      'board',
      'workorders',
      'fleet',
    ]);

    expect(layout.pizarra.open).toBe(true);
    expect(layout.board.open).toBe(true);
    expect(layout.workorders.open).toBe(false);
    expect(layout.pizarra.width).toBeGreaterThanOrEqual(MIN_WINDOW_WIDTH);
    expect(layout.board.x).toBeGreaterThan(layout.pizarra.width);
  });

  it('respects Operador role permissions when building split layout', () => {
    const layout = buildDesktopLayoutPreset('split', 1200, 700, [
      'pizarra',
      'board',
      'fleet',
      'parts',
      'checklist',
    ]);

    expect(layout.pizarra.open).toBe(true);
    expect(layout.fleet.open).toBe(true);
    expect(layout.workorders.open).toBe(false);
  });

  it('clamps out-of-bounds windows safely inside the visible workspace', () => {
    const clamped = clampWindowBounds(
      {
        id: 'board',
        open: true,
        minimized: false,
        maximized: false,
        x: 2000,
        y: -50,
        width: 100,
        height: 900,
        zIndex: 25,
      },
      800,
      500
    );

    expect(clamped.width).toBe(MIN_WINDOW_WIDTH);
    expect(clamped.height).toBeLessThanOrEqual(488);
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(794);
    expect(clamped.y).toBeGreaterThanOrEqual(6);
  });

  it('snaps windows cleanly to left and right halves', () => {
    const base = {
      id: 'pizarra' as const,
      open: true,
      minimized: true,
      maximized: true,
      x: 50,
      y: 50,
      width: 400,
      height: 300,
      zIndex: 20,
    };

    const left = snapWindowToHalf(base, 'left', 1000, 600);
    const right = snapWindowToHalf(base, 'right', 1000, 600);

    expect(left.minimized).toBe(false);
    expect(left.maximized).toBe(false);
    expect(left.x).toBe(10);
    expect(right.x).toBe(left.width + 20);
    expect(left.height).toBeGreaterThanOrEqual(MIN_WINDOW_HEIGHT);
  });
});
