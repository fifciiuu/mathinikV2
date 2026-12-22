import {
  LOGICAL_ARENA_HEIGHT,
  LOGICAL_ARENA_WIDTH,
} from '../../data/biomes.ts';

export const LOGICAL_WIDTH = LOGICAL_ARENA_WIDTH;
export const LOGICAL_HEIGHT = LOGICAL_ARENA_HEIGHT;

export const ADAPTIVE_MIN_LOGICAL_WIDTH = LOGICAL_WIDTH;
export const ADAPTIVE_MAX_LOGICAL_WIDTH = 640;

export const PORTRAIT_CROP_WIDTH = 320;
export const PORTRAIT_CROP_HEIGHT = 210;
export const PORTRAIT_DEFAULT_CROP_Y = 36;
export const DESKTOP_COVER_FOCUS_Y = 148;

export type ViewportScaleMode =
  | 'adaptive-wide'
  | 'desktop-cover'
  | 'portrait-crop'
  | 'integer-fit'
  | 'fit-16x9';

export interface ViewportCropOverride {
  readonly width: number;
  readonly height: number;
  readonly y?: number | undefined;
}

export interface ViewportProjection {
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly viewOriginOffsetX: number;
  readonly visibleMinX: number;
  readonly visibleMaxX: number;
}

export interface ViewportLayout extends ViewportProjection {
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

// Half-up draw snap keeping float trajectories symmetric across positive and negative axes
export function snapPx(v: number): number {
  return Math.floor(v + 0.5);
}

function clampInt(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clampAdaptiveLogicalWidth(width: number): number {
  if (!Number.isFinite(width)) return ADAPTIVE_MIN_LOGICAL_WIDTH;
  const even = snapPx(width * 0.5) * 2;
  return clampInt(even, ADAPTIVE_MIN_LOGICAL_WIDTH, ADAPTIVE_MAX_LOGICAL_WIDTH);
}

export function computeAdaptiveLogicalWidth(availW: number, availH: number): number {
  const cw = Math.max(1, snapPx(availW));
  const ch = Math.max(1, snapPx(availH));
  const aspect = cw / ch;
  if (aspect <= LOGICAL_WIDTH / LOGICAL_HEIGHT) {
    return ADAPTIVE_MIN_LOGICAL_WIDTH;
  }
  return clampAdaptiveLogicalWidth(LOGICAL_HEIGHT * aspect);
}

export function computeViewportProjection(logicalWidth: number = LOGICAL_WIDTH): ViewportProjection {
  const safeW = clampAdaptiveLogicalWidth(logicalWidth);
  const viewOriginOffsetX = (safeW - LOGICAL_WIDTH) * 0.5;
  return {
    logicalWidth: safeW,
    logicalHeight: LOGICAL_HEIGHT,
    viewOriginOffsetX,
    visibleMinX: -viewOriginOffsetX,
    visibleMaxX: LOGICAL_WIDTH + viewOriginOffsetX,
  };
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
  const baseProj = computeViewportProjection(LOGICAL_WIDTH);

  if (mode === 'adaptive-wide') {
    if (cropOverride) {
      const sourceWidth = clampInt(snapPx(cropOverride.width), 1, LOGICAL_WIDTH);
      const sourceHeight = clampInt(snapPx(cropOverride.height), 1, LOGICAL_HEIGHT);
      const sourceX = clampInt(snapPx(focusX - sourceWidth * 0.5), 0, LOGICAL_WIDTH - sourceWidth);
      const sourceY = clampInt(
        cropOverride.y !== undefined
          ? snapPx(cropOverride.y)
          : sourceHeight < LOGICAL_HEIGHT
            ? PORTRAIT_DEFAULT_CROP_Y
            : 0,
        0,
        LOGICAL_HEIGHT - sourceHeight,
      );
      const scaleX = cw / sourceWidth;
      const scaleY = ch / sourceHeight;
      const scale = Math.max(0.01, Math.min(scaleX, scaleY));
      const widthLimited = scaleX <= scaleY;
      const displayWidthPx = widthLimited ? cw : clampInt(snapPx(sourceWidth * scale), 1, cw);
      const displayHeightPx = widthLimited ? clampInt(snapPx(sourceHeight * scale), 1, ch) : ch;
      return {
        ...baseProj,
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

    const aspect = cw / ch;
    const baseAspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const maxAspect = ADAPTIVE_MAX_LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const logicalWidth = computeAdaptiveLogicalWidth(cw, ch);
    const proj = computeViewportProjection(logicalWidth);

    if (aspect < baseAspect - 1e-6) {
      const scale = Math.max(0.01, cw / LOGICAL_WIDTH);
      const displayWidthPx = cw;
      const displayHeightPx = clampInt(snapPx(LOGICAL_HEIGHT * scale), 1, ch);
      return {
        ...proj,
        mode,
        scale,
        sourceX: 0,
        sourceY: 0,
        sourceWidth: LOGICAL_WIDTH,
        sourceHeight: LOGICAL_HEIGHT,
        displayWidthPx,
        displayHeightPx,
        offsetLeftPx: 0,
        offsetTopPx: snapPx((ch - displayHeightPx) * 0.5),
      };
    }

    if (aspect <= maxAspect + 1e-6) {
      const scale = Math.max(0.01, ch / LOGICAL_HEIGHT);
      return {
        ...proj,
        mode,
        scale,
        sourceX: 0,
        sourceY: 0,
        sourceWidth: logicalWidth,
        sourceHeight: LOGICAL_HEIGHT,
        displayWidthPx: cw,
        displayHeightPx: ch,
        offsetLeftPx: 0,
        offsetTopPx: 0,
      };
    }

    const scale = Math.max(0.01, ch / LOGICAL_HEIGHT);
    const displayWidthPx = clampInt(snapPx(logicalWidth * scale), 1, cw);
    return {
      ...proj,
      mode,
      scale,
      sourceX: 0,
      sourceY: 0,
      sourceWidth: logicalWidth,
      sourceHeight: LOGICAL_HEIGHT,
      displayWidthPx,
      displayHeightPx: ch,
      offsetLeftPx: snapPx((cw - displayWidthPx) * 0.5),
      offsetTopPx: 0,
    };
  }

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
      ...baseProj,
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
      ...baseProj,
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

  if (mode === 'fit-16x9') {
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
    const scaleX = cw / sourceWidth;
    const scaleY = ch / sourceHeight;
    const scale = Math.max(0.01, Math.min(scaleX, scaleY));
    const widthLimited = scaleX <= scaleY;
    const displayWidthPx = widthLimited ? cw : clampInt(snapPx(sourceWidth * scale), 1, cw);
    const displayHeightPx = widthLimited ? clampInt(snapPx(sourceHeight * scale), 1, ch) : ch;
    return {
      ...baseProj,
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
    ...baseProj,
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
