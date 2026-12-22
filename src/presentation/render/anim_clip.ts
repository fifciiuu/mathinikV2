import type { WeaponPerspectiveState } from './weapon_states.ts';

export const WEAPON_CLIP_PHASES = [
  'dashCarry',
  'anticipation',
  'swingArc',
  'contact',
  'followThrough',
  'crouch',
  'backHop',
  'land',
] as const;

export type WeaponClipPhase = (typeof WEAPON_CLIP_PHASES)[number];

export type AnimEasingId =
  | 'linear'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutCubic'
  | 'easeOutExpo';

export const DEFAULT_TIP_TRAIL_CAPACITY = 12;

export interface WeaponAnimKeyframe {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponPivotLocalX: number;
  readonly weaponPivotLocalY: number;
  readonly weaponAngleRad: number;
  readonly gripMainDist: number;
  readonly gripOffDist: number | null;
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly allowFloorContact?: boolean | undefined;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly clothSwayBias: number;
}

export interface WeaponAnimClip {
  readonly id: string;
  readonly durationMs: number;
  readonly keyframes: readonly WeaponAnimKeyframe[];
}

export interface SampledWeaponAnimClip {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly segmentProgress: number;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponPivotLocalX: number;
  readonly weaponPivotLocalY: number;
  readonly weaponAngleRad: number;
  readonly gripMainDist: number;
  readonly gripOffDist: number | null;
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly allowFloorContact: boolean;
  readonly allowOverheadReach: boolean;
  readonly allowFullExtension: boolean;
  readonly clothSwayBias: number;
}

export interface WeaponTipTrailSample {
  tipX: number;
  tipY: number;
  baseX: number;
  baseY: number;
  active: boolean;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function evaluateEasing(easing: AnimEasingId, rawT: number): number {
  const t = clamp01(Number.isFinite(rawT) ? rawT : 0);
  if (easing === 'linear') return t;
  if (easing === 'easeInQuad') return t * t;
  if (easing === 'easeOutQuad') return 1 - (1 - t) * (1 - t);
  if (easing === 'easeInOutCubic') {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
  }
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function toSampledFromKey(kf: WeaponAnimKeyframe, tMs: number, progress: number): SampledWeaponAnimClip {
  return {
    tMs,
    phase: kf.phase,
    segmentProgress: progress,
    rootOffsetX: kf.rootOffsetX,
    pelvisDropPx: kf.pelvisDropPx,
    torsoLeanRad: kf.torsoLeanRad,
    headNodRad: kf.headNodRad,
    weaponPivotLocalX: kf.weaponPivotLocalX,
    weaponPivotLocalY: kf.weaponPivotLocalY,
    weaponAngleRad: kf.weaponAngleRad,
    gripMainDist: kf.gripMainDist,
    gripOffDist: kf.gripOffDist,
    handSlide: kf.handSlide,
    perspectiveState: kf.perspectiveState,
    trailActive: kf.trailActive,
    allowFloorContact: kf.allowFloorContact === true,
    allowOverheadReach: kf.allowOverheadReach !== false,
    allowFullExtension: kf.allowFullExtension !== false,
    clothSwayBias: kf.clothSwayBias,
  };
}

export function sampleAnimClip(clip: WeaponAnimClip, rawTMs: number): SampledWeaponAnimClip {
  const keys = clip.keyframes;
  const first = keys[0];
  if (!first) {
    return {
      tMs: 0,
      phase: 'dashCarry',
      segmentProgress: 0,
      rootOffsetX: 0,
      pelvisDropPx: 0,
      torsoLeanRad: 0,
      headNodRad: 0,
      weaponPivotLocalX: 0,
      weaponPivotLocalY: -18,
      weaponAngleRad: 0,
      gripMainDist: 0,
      gripOffDist: null,
      handSlide: 0,
      perspectiveState: 'profile',
      trailActive: false,
      allowFloorContact: false,
      allowOverheadReach: true,
      allowFullExtension: true,
      clothSwayBias: 0,
    };
  }

  const last = keys[keys.length - 1] ?? first;
  const safeT = Number.isFinite(rawTMs) ? rawTMs : first.tMs;
  if (keys.length === 1 || safeT <= first.tMs) return toSampledFromKey(first, first.tMs, 0);
  if (safeT >= last.tMs) return toSampledFromKey(last, last.tMs, 1);

  let segIdx = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const kNext = keys[i + 1];
    if (kNext && safeT <= kNext.tMs) {
      segIdx = i;
      break;
    }
  }

  const a = keys[segIdx] ?? first;
  const b = keys[segIdx + 1] ?? last;
  const span = Math.max(1e-5, b.tMs - a.tMs);
  const rawU = clamp01((safeT - a.tMs) / span);
  const easedU = evaluateEasing(b.easing ?? 'linear', rawU);

  const gripOffDist =
    a.gripOffDist !== null && b.gripOffDist !== null
      ? lerp(a.gripOffDist, b.gripOffDist, easedU)
      : b.gripOffDist ?? a.gripOffDist;

  return {
    tMs: safeT,
    phase: rawU < 0.999 ? a.phase : b.phase,
    segmentProgress: rawU,
    rootOffsetX: lerp(a.rootOffsetX, b.rootOffsetX, easedU),
    pelvisDropPx: lerp(a.pelvisDropPx, b.pelvisDropPx, easedU),
    torsoLeanRad: lerp(a.torsoLeanRad, b.torsoLeanRad, easedU),
    headNodRad: lerp(a.headNodRad, b.headNodRad, easedU),
    weaponPivotLocalX: lerp(a.weaponPivotLocalX, b.weaponPivotLocalX, easedU),
    weaponPivotLocalY: lerp(a.weaponPivotLocalY, b.weaponPivotLocalY, easedU),
    weaponAngleRad: lerp(a.weaponAngleRad, b.weaponAngleRad, easedU),
    gripMainDist: lerp(a.gripMainDist, b.gripMainDist, easedU),
    gripOffDist,
    handSlide: lerp(a.handSlide, b.handSlide, easedU),
    perspectiveState: rawU < 0.5 ? a.perspectiveState : b.perspectiveState,
    trailActive: a.trailActive || (rawU >= 0.999 && b.trailActive),
    allowFloorContact: a.allowFloorContact === true || (rawU >= 0.5 && b.allowFloorContact === true),
    allowOverheadReach: a.allowOverheadReach !== false || b.allowOverheadReach !== false,
    allowFullExtension: a.allowFullExtension !== false || b.allowFullExtension !== false,
    clothSwayBias: lerp(a.clothSwayBias, b.clothSwayBias, easedU),
  };
}

// Zero-allocation fixed-capacity ring buffer storing blade-tip history for Dead Cells crescent smears
export class WeaponTipTrailBuffer {
  private readonly capacity: number;
  private readonly tipX: Float64Array;
  private readonly tipY: Float64Array;
  private readonly baseX: Float64Array;
  private readonly baseY: Float64Array;
  private readonly active: Uint8Array;
  private readonly view: WeaponTipTrailSample = { tipX: 0, tipY: 0, baseX: 0, baseY: 0, active: false };
  private head = 0;
  private count = 0;

  constructor(capacity: number = DEFAULT_TIP_TRAIL_CAPACITY) {
    this.capacity = Math.max(2, Math.floor(capacity));
    this.tipX = new Float64Array(this.capacity);
    this.tipY = new Float64Array(this.capacity);
    this.baseX = new Float64Array(this.capacity);
    this.baseY = new Float64Array(this.capacity);
    this.active = new Uint8Array(this.capacity);
  }

  getCapacity(): number {
    return this.capacity;
  }

  getCount(): number {
    return this.count;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.active.fill(0);
  }

  push(tipX: number, tipY: number, baseX: number, baseY: number, active: boolean): void {
    const slot = this.head;
    this.tipX[slot] = tipX;
    this.tipY[slot] = tipY;
    this.baseX[slot] = baseX;
    this.baseY[slot] = baseY;
    this.active[slot] = active ? 1 : 0;
    this.head = (slot + 1) % this.capacity;
    if (this.count < this.capacity) this.count += 1;
  }

  getSampleFromNewest(index: number, out: WeaponTipTrailSample): boolean {
    if (index < 0 || index >= this.count) return false;
    const slot = (this.head - 1 - index + this.capacity * 2) % this.capacity;
    out.tipX = this.tipX[slot] ?? 0;
    out.tipY = this.tipY[slot] ?? 0;
    out.baseX = this.baseX[slot] ?? 0;
    out.baseY = this.baseY[slot] ?? 0;
    out.active = (this.active[slot] ?? 0) === 1;
    return true;
  }

  forEachChronological(
    callback: (sample: Readonly<WeaponTipTrailSample>, index: number, total: number) => void,
  ): void {
    const total = this.count;
    if (total === 0) return;
    const start = (this.head - total + this.capacity) % this.capacity;
    for (let i = 0; i < total; i += 1) {
      const slot = (start + i) % this.capacity;
      this.view.tipX = this.tipX[slot] ?? 0;
      this.view.tipY = this.tipY[slot] ?? 0;
      this.view.baseX = this.baseX[slot] ?? 0;
      this.view.baseY = this.baseY[slot] ?? 0;
      this.view.active = (this.active[slot] ?? 0) === 1;
      callback(this.view, i, total);
    }
  }

  toReadonlySamples(): readonly WeaponTipTrailSample[] {
    const result: WeaponTipTrailSample[] = [];
    this.forEachChronological((s) => {
      result.push({ tipX: s.tipX, tipY: s.tipY, baseX: s.baseX, baseY: s.baseY, active: s.active });
    });
    return result;
  }
}
