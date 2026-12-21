import { describe, expect, it } from 'vitest';
import {
  DualBufferCompositor,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_LIGHT_BUFFER_ALPHA,
  MAX_LIGHT_CHANNEL_VALUE,
  PORTRAIT_CROP_HEIGHT,
  PORTRAIT_CROP_WIDTH,
  clampLightAlpha,
  computeViewportLayout,
  hexToAbgr,
  snapPx,
  unpackRgba,
} from '../src/presentation/render/compositor.ts';

describe('DualBufferCompositor & snapPx()', () => {
  it('snaps half-way floats symmetrically via Math.floor(v + 0.5)', () => {
    expect(snapPx(0)).toBe(0);
    expect(snapPx(10.49)).toBe(10);
    expect(snapPx(10.5)).toBe(11);
    expect(snapPx(-10.5)).toBe(-10);
    expect(snapPx(-10.51)).toBe(-11);
  });

  it('clamps lightBuf composite alpha strictly to <= 0.72', () => {
    expect(clampLightAlpha(-0.4)).toBe(0);
    expect(clampLightAlpha(Number.NaN)).toBe(0);
    expect(clampLightAlpha(0.45)).toBe(0.45);
    expect(clampLightAlpha(0.72)).toBe(MAX_LIGHT_BUFFER_ALPHA);
    expect(clampLightAlpha(1.0)).toBe(MAX_LIGHT_BUFFER_ALPHA);
    expect(clampLightAlpha(9.9)).toBe(MAX_LIGHT_BUFFER_ALPHA);

    const compositor = new DualBufferCompositor({ lightAlpha: 1.5, createCanvas: null });
    expect(compositor.getLightAlpha()).toBe(MAX_LIGHT_BUFFER_ALPHA);
    compositor.setLightAlpha(0.95);
    expect(compositor.getLightAlpha()).toBe(MAX_LIGHT_BUFFER_ALPHA);
  });

  it('renders quantized 2-band and 3-band pixel glow rings without neon white-out', () => {
    const compositor = new DualBufferCompositor({ createCanvas: null });
    compositor.clear('#0b0a10');

    compositor.drawQuantizedGlow(240, 135, 18, '#ff9b42', 1.0, 3);
    expect(compositor.countLitPixels()).toBeGreaterThan(0);

    const distinctRedValues = new Set<number>();
    for (let dx = 0; dx <= 18; dx += 1) {
      const abgr = compositor.lightPixels[135 * LOGICAL_WIDTH + (240 + dx)] ?? 0;
      const [r, g, b] = unpackRgba(abgr);
      if (r > 0) distinctRedValues.add(r);
      expect(r).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
      expect(g).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
      expect(b).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
    }
    expect(distinctRedValues.size).toBe(3);

    for (let k = 0; k < 12; k += 1) {
      compositor.drawQuantizedGlow(240, 135, 18, '#ffffff', 1.0, 2);
    }
    const centerLight = compositor.lightPixels[135 * LOGICAL_WIDTH + 240] ?? 0;
    const [lr, lg, lb] = unpackRgba(centerLight);
    expect(lr).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
    expect(lg).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);
    expect(lb).toBeLessThanOrEqual(MAX_LIGHT_CHANNEL_VALUE);

    const [cr, cg, cb] = compositor.sampleCompositedRgba(240, 135);
    expect(cr).toBeLessThan(200);
    expect(cg).toBeLessThan(200);
    expect(cb).toBeLessThan(200);
  });

  it('computes integer cover-fill on non-16:9 desktops (zero sidebars) and 320x210 Portrait crop', () => {
    const desktop16x10 = computeViewportLayout(1440, 900, 'desktop-cover');
    expect(Number.isInteger(desktop16x10.scale)).toBe(true);
    expect(desktop16x10.sourceWidth).toBe(LOGICAL_WIDTH);
    expect(desktop16x10.sourceHeight).toBe(LOGICAL_HEIGHT);
    expect(desktop16x10.displayWidthPx).toBeGreaterThanOrEqual(1440);
    expect(desktop16x10.displayHeightPx).toBeGreaterThanOrEqual(900);
    expect(desktop16x10.offsetLeftPx).toBeLessThanOrEqual(0);
    expect(desktop16x10.offsetLeftPx + desktop16x10.displayWidthPx).toBeGreaterThanOrEqual(1440);
    expect(desktop16x10.offsetTopPx).toBeLessThanOrEqual(0);
    expect(desktop16x10.offsetTopPx + desktop16x10.displayHeightPx).toBeGreaterThanOrEqual(900);

    const ultrawide = computeViewportLayout(2560, 1080, 'desktop-cover');
    expect(Number.isInteger(ultrawide.scale)).toBe(true);
    expect(ultrawide.displayWidthPx).toBeGreaterThanOrEqual(2560);
    expect(ultrawide.displayHeightPx).toBeGreaterThanOrEqual(1080);

    const portrait = computeViewportLayout(390, 844, 'portrait-crop');
    expect(Number.isInteger(portrait.scale)).toBe(true);
    expect(portrait.sourceWidth).toBe(PORTRAIT_CROP_WIDTH);
    expect(portrait.sourceHeight).toBe(PORTRAIT_CROP_HEIGHT);
    expect(portrait.sourceX).toBe(80);
    expect(portrait.sourceY).toBeLessThanOrEqual(216);
    expect(portrait.sourceY + portrait.sourceHeight).toBeGreaterThan(216);
  });

  it('snaps float coordinates strictly at draw calls', () => {
    const compositor = new DualBufferCompositor({ createCanvas: null });
    compositor.clear('#0b0a10');
    const gold = hexToAbgr('#e2b144');
    compositor.putPixel(12.6, 44.4, gold);
    expect(compositor.colorPixels[44 * LOGICAL_WIDTH + 13]).toBe(gold);
  });
});
