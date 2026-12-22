import { snapPx } from '../render/compositor.ts';

export const DESKTOP_HERO_X = 114;
export const DESKTOP_ENEMY_X = 366;
export const PORTRAIT_HERO_X = 150;
export const PORTRAIT_ENEMY_X = 330;

export const MAX_CAMERA_LEAD_DESKTOP = 14;
export const MAX_CAMERA_LEAD_PORTRAIT = 6;
export const MAX_CAMERA_SHAKE_PX = 7;

export const CAMERA_PARALLAX_FAR = 0.15;
export const CAMERA_PARALLAX_MID = 0.4;
export const CAMERA_PARALLAX_NEAR = 0.7;
export const CAMERA_PARALLAX_WORLD = 1.0;

export const CORRIDOR_OVERDRAW_PAD_PX = 64;
export const CORRIDOR_OVERDRAW_MIN_X = -64;
export const CORRIDOR_OVERDRAW_MAX_X = 544;

export interface BattleCameraSnapshot {
  readonly x: number;
  readonly shakeX: number;
  readonly shakeY: number;
  readonly shakeAmplitudePx: number;
  readonly viewOriginOffsetX: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function computeCameraTargetLeadX(
  dashDisplacementX: number,
  maxDashSpanX: number,
  isPortrait: boolean,
  isBacklash: boolean,
): number {
  if (isBacklash) return 0;
  const maxLead = isPortrait ? MAX_CAMERA_LEAD_PORTRAIT : MAX_CAMERA_LEAD_DESKTOP;
  const span = Math.max(1, Math.abs(maxDashSpanX));
  const ratio = clamp(dashDisplacementX / span, -1, 1);
  return ratio * maxLead;
}

export function getCameraLayerOffsetX(
  cam: BattleCameraSnapshot,
  parallaxFactor: number = CAMERA_PARALLAX_WORLD,
  viewOriginOffsetX?: number,
): number {
  const originX = viewOriginOffsetX !== undefined ? viewOriginOffsetX : cam.viewOriginOffsetX;
  return snapPx(originX) - snapPx(cam.x * parallaxFactor) + snapPx(cam.shakeX);
}

export function getCameraLayerOffsetY(cam: BattleCameraSnapshot): number {
  return snapPx(cam.shakeY);
}

export function worldToScreenXFromState(
  cam: BattleCameraSnapshot,
  worldX: number,
  parallaxFactor: number = CAMERA_PARALLAX_WORLD,
  viewOriginOffsetX?: number,
): number {
  return worldX + getCameraLayerOffsetX(cam, parallaxFactor, viewOriginOffsetX);
}

export function createNeutralCameraSnapshot(viewOriginOffsetX = 0): BattleCameraSnapshot {
  return {
    x: 0,
    shakeX: 0,
    shakeY: 0,
    shakeAmplitudePx: 0,
    viewOriginOffsetX: Number.isFinite(viewOriginOffsetX) ? snapPx(viewOriginOffsetX) : 0,
  };
}

export class BattleCamera {
  private _x = 0;
  private targetX = 0;
  private backlashLocked = false;
  private _viewOriginOffsetX = 0;

  private _shakeX = 0;
  private _shakeY = 0;
  private shakeAmplitudePx = 0;
  private shakeRemainingMs = 0;
  private shakeDurationMs = 1;
  private shakePhase = 0;

  get x(): number {
    return this._x;
  }

  get shakeX(): number {
    return this._shakeX;
  }

  get shakeY(): number {
    return this._shakeY;
  }

  get viewOriginOffsetX(): number {
    return this._viewOriginOffsetX;
  }

  setViewOriginOffsetX(offsetX: number): void {
    this._viewOriginOffsetX = Number.isFinite(offsetX) ? snapPx(offsetX) : 0;
  }

  getShakeAmplitudePx(): number {
    return this.shakeAmplitudePx;
  }

  worldToScreenX(
    worldX: number,
    parallaxFactor: number = CAMERA_PARALLAX_WORLD,
    viewOriginOffsetX: number = this._viewOriginOffsetX,
  ): number {
    return worldX + snapPx(viewOriginOffsetX) - snapPx(this._x * parallaxFactor) + snapPx(this._shakeX);
  }

  worldToScreenY(worldY: number): number {
    return worldY + snapPx(this._shakeY);
  }

  setLeadFromDash(
    dashDisplacementX: number,
    maxDashSpanX: number,
    isPortrait: boolean,
    isBacklash: boolean,
  ): void {
    this.backlashLocked = isBacklash;
    if (isBacklash) {
      this.targetX = 0;
      this._x = 0;
      return;
    }
    this.targetX = computeCameraTargetLeadX(dashDisplacementX, maxDashSpanX, isPortrait, false);
    this._x = this.targetX;
  }

  setIdleTarget(): void {
    this.backlashLocked = false;
    this.targetX = 0;
  }

  lockBacklash(): void {
    this.backlashLocked = true;
    this.targetX = 0;
    this._x = 0;
  }

  triggerShake(amplitudePx: number, durationMs: number): void {
    const clamped = clamp(amplitudePx, 0, MAX_CAMERA_SHAKE_PX);
    if (clamped >= this.shakeAmplitudePx || this.shakeRemainingMs <= 0) {
      this.shakeAmplitudePx = clamped;
      this.shakeDurationMs = Math.max(40, durationMs);
      this.shakeRemainingMs = this.shakeDurationMs;
    }
  }

  step(displayDtMs: number, simDtMs: number): void {
    if (displayDtMs > 0) {
      if (this.shakeRemainingMs > 0) {
        this.shakeRemainingMs = Math.max(0, this.shakeRemainingMs - displayDtMs);
        const decay = this.shakeDurationMs > 0 ? this.shakeRemainingMs / this.shakeDurationMs : 0;
        const amp = this.shakeAmplitudePx * (0.35 + 0.65 * decay);
        this.shakePhase += displayDtMs * 0.14;
        this._shakeX = Math.sin(this.shakePhase * 2.7) * amp;
        this._shakeY = Math.cos(this.shakePhase * 3.4) * amp * 0.65;
      } else {
        this.shakeAmplitudePx = 0;
        this._shakeX = 0;
        this._shakeY = 0;
      }
    }

    if (this.backlashLocked) {
      this._x = 0;
      return;
    }

    if (simDtMs > 0) {
      const alpha = Math.min(1, 1 - Math.exp(-simDtMs * 0.022));
      this._x += (this.targetX - this._x) * alpha;
      if (Math.abs(this._x - this.targetX) < 0.05) {
        this._x = this.targetX;
      }
    }
  }

  reset(): void {
    this._x = 0;
    this.targetX = 0;
    this.backlashLocked = false;
    this._shakeX = 0;
    this._shakeY = 0;
    this.shakeAmplitudePx = 0;
    this.shakeRemainingMs = 0;
    this.shakeDurationMs = 1;
    this.shakePhase = 0;
  }

  getSnapshot(): BattleCameraSnapshot {
    return {
      x: this._x,
      shakeX: this._shakeX,
      shakeY: this._shakeY,
      shakeAmplitudePx: this.shakeAmplitudePx,
      viewOriginOffsetX: this._viewOriginOffsetX,
    };
  }
}
