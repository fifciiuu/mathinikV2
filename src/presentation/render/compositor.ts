import {
  ARENA_FLOOR_Y,
  LOGICAL_ARENA_HEIGHT,
  LOGICAL_ARENA_WIDTH,
} from '../../data/biomes.ts';
import { rasterizeMiniGlyphs } from './pixel_font.ts';

export const LOGICAL_WIDTH = LOGICAL_ARENA_WIDTH;
export const LOGICAL_HEIGHT = LOGICAL_ARENA_HEIGHT;
export const FLOOR_Y = ARENA_FLOOR_Y;

export const PORTRAIT_CROP_WIDTH = 320;
export const PORTRAIT_CROP_HEIGHT = 210;
export const PORTRAIT_DEFAULT_CROP_Y = 36;
export const DESKTOP_COVER_FOCUS_Y = 148;

export const MAX_LIGHT_BUFFER_ALPHA = 0.72;
export const MAX_LIGHT_CHANNEL_VALUE = 236;

export const INK_CONTOUR_HEX = '#08070d';
export const OBSIDIAN_VOID_HEX = '#0b0a10';

export type ViewportScaleMode = 'desktop-cover' | 'portrait-crop' | 'integer-fit';
export type BufferDebugView = 'composited' | 'color-only' | 'light-only';

export interface ViewportCropOverride {
  readonly width: number;
  readonly height: number;
  readonly y?: number | undefined;
}

export interface ViewportLayout {
  readonly mode: ViewportScaleMode;
  readonly scale: number;
  readonly sourceX: number;
  readonly sourceY: number;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly displayWidthPx: number;
  readonly displayHeightPx: number;
  readonly offsetLeftPx: number;
  readonly offsetTopPx: number;
}

export interface PixelTextOptions {
  readonly align?: 'left' | 'center' | 'right' | undefined;
  readonly outlineHex?: string | undefined;
  readonly scale?: number | undefined;
}

export interface CompositorOptions {
  readonly lightAlpha?: number | undefined;
  readonly createCanvas?: ((width: number, height: number) => HTMLCanvasElement) | null | undefined;
}

const BAYER_4X4: readonly number[] = [
  0.03125, 0.53125, 0.15625, 0.65625,
  0.78125, 0.28125, 0.90625, 0.40625,
  0.21875, 0.71875, 0.09375, 0.59375,
  0.96875, 0.46875, 0.84375, 0.34375,
];

const HEX_ABGR_CACHE = new Map<string, number>();

// Half-up draw snap keeping float trajectories symmetric across positive and negative axes
export function snapPx(v: number): number {
  return Math.floor(v + 0.5);
}

export function clampLightAlpha(alpha: number): number {
  if (!Number.isFinite(alpha) || alpha <= 0) return 0;
  return alpha > MAX_LIGHT_BUFFER_ALPHA ? MAX_LIGHT_BUFFER_ALPHA : alpha;
}

export function packAbgr(r: number, g: number, b: number, a = 255): number {
  return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}

export function unpackRgba(abgr: number): readonly [number, number, number, number] {
  return [abgr & 255, (abgr >>> 8) & 255, (abgr >>> 16) & 255, (abgr >>> 24) & 255];
}

export function hexToAbgr(hex: string): number {
  const cached = HEX_ABGR_CACHE.get(hex);
  if (cached !== undefined) return cached;

  let clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 3) {
    const c0 = clean[0] ?? '0';
    const c1 = clean[1] ?? '0';
    const c2 = clean[2] ?? '0';
    clean = c0 + c0 + c1 + c1 + c2 + c2;
  }
  const num = Number.parseInt(clean.slice(0, 6), 16);
  const safe = Number.isFinite(num) ? num : 0;
  const packed = packAbgr((safe >> 16) & 255, (safe >> 8) & 255, safe & 255, 255);
  if (HEX_ABGR_CACHE.size > 2048) HEX_ABGR_CACHE.clear();
  HEX_ABGR_CACHE.set(hex, packed);
  return packed;
}

export function mixAbgr(a: number, b: number, t: number): number {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  const inv = 1 - k;
  const r = snapPx((a & 255) * inv + (b & 255) * k);
  const g = snapPx(((a >>> 8) & 255) * inv + ((b >>> 8) & 255) * k);
  const bl = snapPx(((a >>> 16) & 255) * inv + ((b >>> 16) & 255) * k);
  return packAbgr(r, g, bl, 255);
}

function clampInt(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function computeViewportLayout(
  containerWidth: number,
  containerHeight: number,
  mode: ViewportScaleMode,
  cameraCenterX: number = LOGICAL_WIDTH * 0.5,
  cropOverride?: ViewportCropOverride,
): ViewportLayout {
  const cw = Math.max(1, snapPx(containerWidth));
  const ch = Math.max(1, snapPx(containerHeight));
  const focusX = Number.isFinite(cameraCenterX) ? cameraCenterX : LOGICAL_WIDTH * 0.5;

  if (mode === 'portrait-crop') {
    const sourceWidth = PORTRAIT_CROP_WIDTH;
    const sourceHeight = PORTRAIT_CROP_HEIGHT;
    const sourceX = clampInt(snapPx(focusX - sourceWidth * 0.5), 0, LOGICAL_WIDTH - sourceWidth);
    const sourceY = clampInt(
      cropOverride?.y !== undefined ? snapPx(cropOverride.y) : PORTRAIT_DEFAULT_CROP_Y,
      0,
      LOGICAL_HEIGHT - sourceHeight,
    );
    const scale = Math.max(1, Math.floor(Math.min(cw / sourceWidth, ch / sourceHeight)));
    const displayWidthPx = sourceWidth * scale;
    const displayHeightPx = sourceHeight * scale;
    return {
      mode,
      scale,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      displayWidthPx,
      displayHeightPx,
      offsetLeftPx: snapPx((cw - displayWidthPx) * 0.5),
      offsetTopPx: snapPx((ch - displayHeightPx) * 0.5),
    };
  }

  if (mode === 'desktop-cover') {
    const sourceWidth = LOGICAL_WIDTH;
    const sourceHeight = LOGICAL_HEIGHT;
    const scale = Math.max(1, Math.ceil(Math.max(cw / sourceWidth, ch / sourceHeight)));
    const displayWidthPx = sourceWidth * scale;
    const displayHeightPx = sourceHeight * scale;
    return {
      mode,
      scale,
      sourceX: 0,
      sourceY: 0,
      sourceWidth,
      sourceHeight,
      displayWidthPx,
      displayHeightPx,
      offsetLeftPx: clampInt(snapPx(cw * 0.5 - focusX * scale), cw - displayWidthPx, 0),
      offsetTopPx: clampInt(snapPx(ch * 0.5 - DESKTOP_COVER_FOCUS_Y * scale), ch - displayHeightPx, 0),
    };
  }

  const sourceWidth = clampInt(cropOverride ? snapPx(cropOverride.width) : LOGICAL_WIDTH, 1, LOGICAL_WIDTH);
  const sourceHeight = clampInt(cropOverride ? snapPx(cropOverride.height) : LOGICAL_HEIGHT, 1, LOGICAL_HEIGHT);
  const sourceX = clampInt(snapPx(focusX - sourceWidth * 0.5), 0, LOGICAL_WIDTH - sourceWidth);
  const sourceY = clampInt(
    cropOverride?.y !== undefined
      ? snapPx(cropOverride.y)
      : sourceHeight < LOGICAL_HEIGHT
        ? PORTRAIT_DEFAULT_CROP_Y
        : 0,
    0,
    LOGICAL_HEIGHT - sourceHeight,
  );
  const scale = Math.max(1, Math.floor(Math.min(cw / sourceWidth, ch / sourceHeight)));
  const displayWidthPx = sourceWidth * scale;
  const displayHeightPx = sourceHeight * scale;
  return {
    mode: 'integer-fit',
    scale,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    displayWidthPx,
    displayHeightPx,
    offsetLeftPx: snapPx((cw - displayWidthPx) * 0.5),
    offsetTopPx: snapPx((ch - displayHeightPx) * 0.5),
  };
}

function defaultCanvasFactory(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.imageRendering = 'pixelated';
  return canvas;
}

export class DualBufferCompositor {
  readonly width = LOGICAL_WIDTH;
  readonly height = LOGICAL_HEIGHT;
  readonly colorPixels: Uint32Array;
  readonly lightPixels: Uint32Array;
  readonly colorBuf: HTMLCanvasElement | null;
  readonly lightBuf: HTMLCanvasElement | null;

  private readonly colorBytes: Uint8ClampedArray<ArrayBuffer>;
  private readonly lightBytes: Uint8ClampedArray<ArrayBuffer>;
  private readonly colorCtx: CanvasRenderingContext2D | null;
  private readonly lightCtx: CanvasRenderingContext2D | null;
  private readonly colorImageData: ImageData | null;
  private readonly lightImageData: ImageData | null;

  private lightAlpha: number;
  private debugView: BufferDebugView = 'composited';
  private lastLayout: ViewportLayout;

  constructor(options?: CompositorOptions) {
    const pixelCount = this.width * this.height;
    const colorBuffer = new ArrayBuffer(pixelCount * 4);
    const lightBuffer = new ArrayBuffer(pixelCount * 4);
    this.colorPixels = new Uint32Array(colorBuffer);
    this.lightPixels = new Uint32Array(lightBuffer);
    this.colorBytes = new Uint8ClampedArray(colorBuffer);
    this.lightBytes = new Uint8ClampedArray(lightBuffer);
    this.lightAlpha = clampLightAlpha(options?.lightAlpha ?? MAX_LIGHT_BUFFER_ALPHA);

    const factory = options?.createCanvas === null ? null : (options?.createCanvas ?? defaultCanvasFactory);
    this.colorBuf = factory ? factory(this.width, this.height) : null;
    this.lightBuf = factory ? factory(this.width, this.height) : null;

    this.colorCtx = this.colorBuf ? this.colorBuf.getContext('2d') : null;
    this.lightCtx = this.lightBuf ? this.lightBuf.getContext('2d') : null;
    if (this.colorCtx) this.colorCtx.imageSmoothingEnabled = false;
    if (this.lightCtx) this.lightCtx.imageSmoothingEnabled = false;

    this.colorImageData = typeof ImageData !== 'undefined' ? new ImageData(this.colorBytes, this.width, this.height) : null;
    this.lightImageData = typeof ImageData !== 'undefined' ? new ImageData(this.lightBytes, this.width, this.height) : null;
    this.lastLayout = computeViewportLayout(this.width, this.height, 'integer-fit');
  }

  getLightAlpha(): number { return this.lightAlpha; }
  setLightAlpha(alpha: number): void { this.lightAlpha = clampLightAlpha(alpha); }
  getDebugView(): BufferDebugView { return this.debugView; }
  setDebugView(view: BufferDebugView): void { this.debugView = view; }
  getLastLayout(): ViewportLayout { return this.lastLayout; }

  clear(bgHex: string | null = OBSIDIAN_VOID_HEX): void {
    this.colorPixels.fill(bgHex === null ? 0 : hexToAbgr(bgHex));
    this.lightPixels.fill(0);
  }

  putPixel(x: number, y: number, abgr: number): void {
    if (abgr === 0) return;
    const sx = snapPx(x);
    const sy = snapPx(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    this.colorPixels[sy * this.width + sx] = abgr;
  }

  ditherPixel(x: number, y: number, abgr: number, alpha: number): void {
    if (abgr === 0 || alpha <= 0) return;
    const sx = snapPx(x);
    const sy = snapPx(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    if (alpha < 1 && alpha <= (BAYER_4X4[((sy & 3) << 2) | (sx & 3)] ?? 0.5)) return;
    this.colorPixels[sy * this.width + sx] = abgr;
  }

  blendPixel(x: number, y: number, abgr: number, alpha: number): void {
    if (abgr === 0 || alpha <= 0.004) return;
    const sx = snapPx(x);
    const sy = snapPx(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    const idx = sy * this.width + sx;
    if (alpha >= 0.996) {
      this.colorPixels[idx] = abgr;
      return;
    }
    const dst = this.colorPixels[idx] ?? 0;
    const inv = 1 - alpha;
    const r = snapPx((abgr & 255) * alpha + (dst & 255) * inv);
    const g = snapPx(((abgr >>> 8) & 255) * alpha + ((dst >>> 8) & 255) * inv);
    const b = snapPx(((abgr >>> 16) & 255) * alpha + ((dst >>> 16) & 255) * inv);
    this.colorPixels[idx] = packAbgr(r, g, b, 255);
  }

  fillRect(x: number, y: number, width: number, height: number, abgr: number): void {
    if (abgr === 0) return;
    const x0 = clampInt(snapPx(x), 0, this.width);
    const y0 = clampInt(snapPx(y), 0, this.height);
    const x1 = clampInt(snapPx(x + width), 0, this.width);
    const y1 = clampInt(snapPx(y + height), 0, this.height);
    for (let py = y0; py < y1; py += 1) {
      const rowOffset = py * this.width;
      for (let px = x0; px < x1; px += 1) this.colorPixels[rowOffset + px] = abgr;
    }
  }

  strokeRect(x: number, y: number, width: number, height: number, abgr: number): void {
    const x0 = snapPx(x);
    const y0 = snapPx(y);
    const x1 = x0 + Math.max(1, snapPx(width)) - 1;
    const y1 = y0 + Math.max(1, snapPx(height)) - 1;
    this.drawLine(x0, y0, x1, y0, abgr);
    this.drawLine(x0, y1, x1, y1, abgr);
    this.drawLine(x0, y0, x0, y1, abgr);
    this.drawLine(x1, y0, x1, y1, abgr);
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, abgr: number): void {
    if (abgr === 0) return;
    let sx = snapPx(x0);
    let sy = snapPx(y0);
    const ex = snapPx(x1);
    const ey = snapPx(y1);
    const dx = Math.abs(ex - sx);
    const dy = -Math.abs(ey - sy);
    const stepX = sx < ex ? 1 : -1;
    const stepY = sy < ey ? 1 : -1;
    let err = dx + dy;

    for (;;) {
      if (sx >= 0 && sy >= 0 && sx < this.width && sy < this.height) {
        this.colorPixels[sy * this.width + sx] = abgr;
      }
      if (sx === ex && sy === ey) break;
      const e2 = err * 2;
      if (e2 >= dy) { err += dy; sx += stepX; }
      if (e2 <= dx) { err += dx; sy += stepY; }
    }
  }

  fillEllipse(cx: number, cy: number, rx: number, ry: number, abgr: number, ditherAlpha = 1): void {
    if (abgr === 0 || rx <= 0 || ry <= 0 || ditherAlpha <= 0) return;
    const scx = snapPx(cx);
    const scy = snapPx(cy);
    const irx = Math.max(1, snapPx(rx));
    const iry = Math.max(1, snapPx(ry));
    const invRx2 = 1 / (irx * irx);
    const invRy2 = 1 / (iry * iry);

    for (let dy = -iry; dy <= iry; dy += 1) {
      const py = scy + dy;
      if (py < 0 || py >= this.height) continue;
      for (let dx = -irx; dx <= irx; dx += 1) {
        if (dx * dx * invRx2 + dy * dy * invRy2 <= 1) {
          this.ditherPixel(scx + dx, py, abgr, ditherAlpha);
        }
      }
    }
  }

  addLightPixel(x: number, y: number, r: number, g: number, b: number, weight = 1): void {
    if (weight <= 0.004) return;
    const sx = snapPx(x);
    const sy = snapPx(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    const idx = sy * this.width + sx;
    const dst = this.lightPixels[idx] ?? 0;
    const nr = Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx((dst & 255) + r * weight));
    const ng = Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx(((dst >>> 8) & 255) + g * weight));
    const nb = Math.min(MAX_LIGHT_CHANNEL_VALUE, snapPx(((dst >>> 16) & 255) + b * weight));
    this.lightPixels[idx] = packAbgr(nr, ng, nb, 255);
  }

  // Quantized 2-band or 3-band discrete pixel glow rings prevent airbrushed gradients and white-out
  drawQuantizedGlow(
    x: number,
    y: number,
    radiusPx: number,
    colorHex: string,
    intensity = 0.65,
    bandCount: 2 | 3 = 3,
  ): void {
    const safeIntensity = intensity <= 0 ? 0 : intensity > 1 ? 1 : intensity;
    const rPx = snapPx(radiusPx);
    if (rPx < 1 || safeIntensity <= 0.004) return;

    const cx = snapPx(x);
    const cy = snapPx(y);
    const abgr = hexToAbgr(colorHex);
    const cr = abgr & 255;
    const cg = (abgr >>> 8) & 255;
    const cb = (abgr >>> 16) & 255;
    const rSq = rPx * rPx;
    const innerEdgeSq = bandCount === 3 ? rSq * 0.14 : rSq * 0.23;
    const midEdgeSq = rSq * 0.47;

    for (let dy = -rPx; dy <= rPx; dy += 1) {
      const py = cy + dy;
      if (py < 0 || py >= this.height) continue;
      for (let dx = -rPx; dx <= rPx; dx += 1) {
        const px = cx + dx;
        if (px < 0 || px >= this.width) continue;
        const dSq = dx * dx + dy * dy;
        if (dSq > rSq) continue;
        const bandWeight = bandCount === 3
          ? (dSq <= innerEdgeSq ? 0.76 : dSq <= midEdgeSq ? 0.42 : 0.18)
          : (dSq <= innerEdgeSq ? 0.7 : 0.25);
        this.addLightPixel(px, py, cr, cg, cb, bandWeight * safeIntensity);
      }
    }
  }

  drawPixelText(text: string, x: number, y: number, colorHex: string, options?: PixelTextOptions): void {
    const upper = text.toUpperCase();
    if (upper.length === 0) return;
    const scale = Math.max(1, snapPx(options?.scale ?? 1));
    const totalWidth = upper.length * 4 * scale - scale;
    const align = options?.align ?? 'left';
    const startX = snapPx(align === 'center' ? x - totalWidth * 0.5 : align === 'right' ? x - totalWidth : x);
    const startY = snapPx(y);
    const fg = hexToAbgr(colorHex);
    const outline = options?.outlineHex !== undefined ? hexToAbgr(options.outlineHex) : 0;

    if (outline !== 0) {
      rasterizeMiniGlyphs(upper, startX, startY, scale, (bx, by, bw, bh) => {
        this.fillRect(bx - 1, by - 1, bw + 2, bh + 2, outline);
      });
    }
    rasterizeMiniGlyphs(upper, startX, startY, scale, (bx, by, bw, bh) => {
      this.fillRect(bx, by, bw, bh, fg);
    });
  }

  countLitPixels(): number {
    let count = 0;
    for (let i = 0; i < this.lightPixels.length; i += 1) {
      if (((this.lightPixels[i] ?? 0) & 0xffffff) !== 0) count += 1;
    }
    return count;
  }

  sampleCompositedRgba(x: number, y: number): readonly [number, number, number, number] {
    const sx = snapPx(x);
    const sy = snapPx(y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return [0, 0, 0, 0];
    const idx = sy * this.width + sx;
    const c = this.debugView === 'light-only' ? hexToAbgr(OBSIDIAN_VOID_HEX) : (this.colorPixels[idx] ?? 0);
    const l = this.debugView === 'color-only' ? 0 : (this.lightPixels[idx] ?? 0);
    const k = clampLightAlpha(this.lightAlpha);
    return [
      Math.min(255, snapPx((c & 255) + (l & 255) * k)),
      Math.min(255, snapPx(((c >>> 8) & 255) + ((l >>> 8) & 255) * k)),
      Math.min(255, snapPx(((c >>> 16) & 255) + ((l >>> 16) & 255) * k)),
      (c >>> 24) & 255,
    ];
  }

  flushOffscreenBuffers(): void {
    if (this.colorCtx && this.colorImageData) {
      this.colorCtx.imageSmoothingEnabled = false;
      this.colorCtx.putImageData(this.colorImageData, 0, 0);
    }
    if (this.lightCtx && this.lightImageData) {
      this.lightCtx.imageSmoothingEnabled = false;
      this.lightCtx.putImageData(this.lightImageData, 0, 0);
    }
  }

  present(
    targetCanvas: HTMLCanvasElement,
    containerWidth: number,
    containerHeight: number,
    mode: ViewportScaleMode,
    cameraCenterX: number = LOGICAL_WIDTH * 0.5,
    cropOverride?: ViewportCropOverride,
  ): ViewportLayout {
    this.flushOffscreenBuffers();
    const layout = computeViewportLayout(containerWidth, containerHeight, mode, cameraCenterX, cropOverride);
    this.lastLayout = layout;

    if (targetCanvas.width !== layout.sourceWidth) targetCanvas.width = layout.sourceWidth;
    if (targetCanvas.height !== layout.sourceHeight) targetCanvas.height = layout.sourceHeight;

    targetCanvas.style.imageRendering = 'pixelated';
    targetCanvas.style.width = `${layout.displayWidthPx}px`;
    targetCanvas.style.height = `${layout.displayHeightPx}px`;
    targetCanvas.style.left = `${layout.offsetLeftPx}px`;
    targetCanvas.style.top = `${layout.offsetTopPx}px`;

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return layout;

    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (this.debugView === 'light-only' || !this.colorBuf) {
      ctx.fillStyle = OBSIDIAN_VOID_HEX;
      ctx.fillRect(0, 0, layout.sourceWidth, layout.sourceHeight);
    } else {
      ctx.drawImage(
        this.colorBuf,
        layout.sourceX,
        layout.sourceY,
        layout.sourceWidth,
        layout.sourceHeight,
        0,
        0,
        layout.sourceWidth,
        layout.sourceHeight,
      );
    }

    const clampedAlpha = clampLightAlpha(this.lightAlpha);
    if (this.debugView !== 'color-only' && this.lightBuf && clampedAlpha > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clampedAlpha;
      ctx.drawImage(
        this.lightBuf,
        layout.sourceX,
        layout.sourceY,
        layout.sourceWidth,
        layout.sourceHeight,
        0,
        0,
        layout.sourceWidth,
        layout.sourceHeight,
      );
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    return layout;
  }
}
