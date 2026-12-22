import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  snapPx,
} from './compositor.ts';
import type { PixelFontVariant } from './pixel_font.ts';

export const AMBIENT_POOL_CAPACITY = 128;
export const COMBAT_FX_POOL_CAPACITY = 384;
export const FLOATER_POOL_CAPACITY = 32;

export const MIN_POOL_LIFE_MS = 16;
export const MAX_POOL_LIFE_MS = 10_000;

export const POOL_PRIORITY = {
  LOW: 0,
  NORMAL: 1,
  HIGH: 2,
  CORE_BURST: 3,
} as const;

export type PoolPriority = (typeof POOL_PRIORITY)[keyof typeof POOL_PRIORITY];
export type AmbientParticleKind = 'dust' | 'ember' | 'ash' | 'rune_mote' | 'pine_mist';
export type CombatFxLayer = 'back' | 'front';
export type CombatFxShape = 'pixel' | 'spark_line' | 'shard' | 'ring';

export interface PooledSlotBase {
  slotIndex: number;
  active: boolean;
  priority: PoolPriority;
  spawnSeq: number;
  ageMs: number;
  maxLifeMs: number;
}

export interface AmbientParticle extends PooledSlotBase {
  kind: AmbientParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  sizePx: number;
  colorHex: string;
  lightColorHex: string | null;
  lightRadiusPx: number;
  lightIntensity: number;
  alpha: number;
  driftAmpPx: number;
  driftPhaseRad: number;
}

export interface AmbientSpawnInput {
  readonly priority?: PoolPriority | undefined;
  readonly maxLifeMs: number;
  readonly kind: AmbientParticleKind;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly sizePx?: number | undefined;
  readonly colorHex: string;
  readonly lightColorHex?: string | null | undefined;
  readonly lightRadiusPx?: number | undefined;
  readonly lightIntensity?: number | undefined;
  readonly alpha?: number | undefined;
  readonly driftAmpPx?: number | undefined;
  readonly driftPhaseRad?: number | undefined;
}

export interface CombatFxParticle extends PooledSlotBase {
  layer: CombatFxLayer;
  shape: CombatFxShape;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  gravityPxPerSec2: number;
  dragPerSec: number;
  sizePx: number;
  colorHex: string;
  lightColorHex: string | null;
  lightRadiusPx: number;
  lightIntensity: number;
  glowBands: 2 | 3;
}

export interface CombatFxSpawnInput {
  readonly priority?: PoolPriority | undefined;
  readonly maxLifeMs: number;
  readonly layer?: CombatFxLayer | undefined;
  readonly shape?: CombatFxShape | undefined;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly gravityPxPerSec2?: number | undefined;
  readonly dragPerSec?: number | undefined;
  readonly sizePx?: number | undefined;
  readonly colorHex: string;
  readonly lightColorHex?: string | null | undefined;
  readonly lightRadiusPx?: number | undefined;
  readonly lightIntensity?: number | undefined;
  readonly glowBands?: 2 | 3 | undefined;
}

export interface FloaterItem extends PooledSlotBase {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravityPxPerSec2: number;
  apexHangMs: number;
  apexHangRemainingMs: number;
  hasApexHung: boolean;
  text: string;
  colorHex: string;
  outlineHex: string;
  dropShadowHex: string | null;
  topHighlightHex: string | null;
  variant: PixelFontVariant;
  critGlint: boolean;
  scale: number;
}

export interface FloaterSpawnInput {
  readonly priority?: PoolPriority | undefined;
  readonly maxLifeMs: number;
  readonly x: number;
  readonly y: number;
  readonly vx?: number | undefined;
  readonly vy?: number | undefined;
  readonly gravityPxPerSec2?: number | undefined;
  readonly apexHangMs?: number | undefined;
  readonly text: string;
  readonly colorHex: string;
  readonly outlineHex?: string | undefined;
  readonly dropShadowHex?: string | null | undefined;
  readonly topHighlightHex?: string | null | undefined;
  readonly variant?: PixelFontVariant | undefined;
  readonly critGlint?: boolean | undefined;
  readonly scale?: number | undefined;
}

export interface PoolTelemetry {
  readonly capacity: number;
  readonly activeCount: number;
  readonly freeCount: number;
  readonly coreBurstActiveCount: number;
  readonly totalSpawned: number;
  readonly totalEvicted: number;
  readonly totalDropped: number;
  readonly droppedCoreBursts: number;
}

export interface RenderPoolsTelemetry {
  readonly ambient: PoolTelemetry;
  readonly combatFx: PoolTelemetry;
  readonly floater: PoolTelemetry;
}

// Finite lifetime clamp makes persistent floor decals structurally impossible
export function sanitizePoolLifetimeMs(lifeMs: number): number {
  if (!Number.isFinite(lifeMs)) return MAX_POOL_LIFE_MS;
  return lifeMs < MIN_POOL_LIFE_MS ? MIN_POOL_LIFE_MS : lifeMs > MAX_POOL_LIFE_MS ? MAX_POOL_LIFE_MS : lifeMs;
}

export class PriorityRingPool<TSlot extends PooledSlotBase, TInput> {
  readonly capacity: number;
  private readonly slots: TSlot[];
  private readonly freeStack: Int32Array;
  private readonly activeIndices: Int32Array;
  private readonly slotToActivePos: Int32Array;
  private readonly initializer: (slot: TSlot, input: TInput) => void;
  private readonly stepper: (slot: TSlot, dtMs: number) => void;
  private readonly resetter: (slot: TSlot) => void;

  private freeTop: number;
  private activeCount = 0;
  private nextSpawnSeq = 1;
  private totalSpawned = 0;
  private totalEvicted = 0;
  private totalDropped = 0;
  private droppedCoreBursts = 0;

  constructor(
    capacity: number,
    factory: (slotIndex: number) => TSlot,
    initializer: (slot: TSlot, input: TInput) => void,
    stepper: (slot: TSlot, dtMs: number) => void,
    resetter: (slot: TSlot) => void,
  ) {
    const cap = Math.max(1, Math.floor(capacity));
    this.capacity = cap;
    this.slots = new Array<TSlot>(cap);
    this.freeStack = new Int32Array(cap);
    this.activeIndices = new Int32Array(cap);
    this.slotToActivePos = new Int32Array(cap);
    this.slotToActivePos.fill(-1);
    this.initializer = initializer;
    this.stepper = stepper;
    this.resetter = resetter;

    for (let i = 0; i < cap; i += 1) {
      this.slots[i] = factory(i);
      this.freeStack[i] = cap - 1 - i;
    }
    this.freeTop = cap;
  }

  getActiveCount(): number { return this.activeCount; }
  getFreeCount(): number { return this.freeTop; }

  spawn(input: TInput, priority: PoolPriority = POOL_PRIORITY.NORMAL, maxLifeMs = 450): TSlot | null {
    let slotIndex = -1;
    if (this.freeTop > 0) {
      this.freeTop -= 1;
      slotIndex = this.freeStack[this.freeTop] ?? -1;
      if (slotIndex < 0) return null;
      this.activeIndices[this.activeCount] = slotIndex;
      this.slotToActivePos[slotIndex] = this.activeCount;
      this.activeCount += 1;
    } else {
      const victimSlot = this.findEvictionVictim(priority);
      if (victimSlot < 0) {
        this.totalDropped += 1;
        if (priority === POOL_PRIORITY.CORE_BURST) this.droppedCoreBursts += 1;
        return null;
      }
      const victim = this.slots[victimSlot];
      if (victim) this.resetter(victim);
      slotIndex = victimSlot;
      this.totalEvicted += 1;
    }

    const slot = this.slots[slotIndex];
    if (!slot) return null;
    slot.active = true;
    slot.priority = priority;
    slot.spawnSeq = this.nextSpawnSeq;
    this.nextSpawnSeq += 1;
    slot.ageMs = 0;
    slot.maxLifeMs = sanitizePoolLifetimeMs(maxLifeMs);
    this.initializer(slot, input);
    this.totalSpawned += 1;
    return slot;
  }

  release(slotIndex: number): boolean {
    if (slotIndex < 0 || slotIndex >= this.capacity) return false;
    const activePos = this.slotToActivePos[slotIndex] ?? -1;
    if (activePos < 0) return false;
    const slot = this.slots[slotIndex];
    if (!slot || !slot.active) return false;

    slot.active = false;
    this.resetter(slot);

    const lastActivePos = this.activeCount - 1;
    if (activePos !== lastActivePos) {
      const movedSlotIdx = this.activeIndices[lastActivePos] ?? 0;
      this.activeIndices[activePos] = movedSlotIdx;
      this.slotToActivePos[movedSlotIdx] = activePos;
    }
    this.slotToActivePos[slotIndex] = -1;
    this.activeCount -= 1;
    this.freeStack[this.freeTop] = slotIndex;
    this.freeTop += 1;
    return true;
  }

  step(dtMs: number): void {
    if (!Number.isFinite(dtMs) || dtMs <= 0 || this.activeCount === 0) return;
    let idx = 0;
    while (idx < this.activeCount) {
      const slotIndex = this.activeIndices[idx] ?? -1;
      const slot = slotIndex >= 0 ? this.slots[slotIndex] : undefined;
      if (!slot || !slot.active) { idx += 1; continue; }
      slot.ageMs += dtMs;
      if (slot.ageMs >= slot.maxLifeMs) { this.release(slotIndex); continue; }
      this.stepper(slot, dtMs);
      idx += 1;
    }
  }

  forEachActive(visitor: (slot: TSlot) => void): void {
    for (let i = 0; i < this.activeCount; i += 1) {
      const slotIdx = this.activeIndices[i] ?? -1;
      const slot = slotIdx >= 0 ? this.slots[slotIdx] : undefined;
      if (slot && slot.active) visitor(slot);
    }
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i += 1) {
      const slot = this.slots[i];
      if (slot) { slot.active = false; this.resetter(slot); }
      this.slotToActivePos[i] = -1;
      this.freeStack[i] = this.capacity - 1 - i;
    }
    this.activeCount = 0;
    this.freeTop = this.capacity;
  }

  getTelemetry(): PoolTelemetry {
    let coreBurstActiveCount = 0;
    this.forEachActive((slot) => {
      if (slot.priority === POOL_PRIORITY.CORE_BURST) coreBurstActiveCount += 1;
    });
    return {
      capacity: this.capacity,
      activeCount: this.activeCount,
      freeCount: this.freeTop,
      coreBurstActiveCount,
      totalSpawned: this.totalSpawned,
      totalEvicted: this.totalEvicted,
      totalDropped: this.totalDropped,
      droppedCoreBursts: this.droppedCoreBursts,
    };
  }

  private findEvictionVictim(incomingPriority: PoolPriority): number {
    let bestSlot = -1;
    let bestPriority = 999;
    let bestNormAge = -1;
    let bestSpawnSeq = Infinity;

    for (let i = 0; i < this.activeCount; i += 1) {
      const slotIdx = this.activeIndices[i] ?? -1;
      const slot = slotIdx >= 0 ? this.slots[slotIdx] : undefined;
      if (!slot || !slot.active || slot.priority > incomingPriority) continue;

      const normAge = slot.maxLifeMs > 0 ? slot.ageMs / slot.maxLifeMs : 1;
      const isLowerTier = slot.priority < bestPriority;
      const isSameTierOlder = slot.priority === bestPriority &&
        (normAge > bestNormAge + 1e-9 || (Math.abs(normAge - bestNormAge) <= 1e-9 && slot.spawnSeq < bestSpawnSeq));

      if (isLowerTier || isSameTierOlder) {
        bestSlot = slotIdx;
        bestPriority = slot.priority;
        bestNormAge = normAge;
        bestSpawnSeq = slot.spawnSeq;
      }
    }
    return bestSlot;
  }
}

export interface RenderPools {
  readonly ambientPool: PriorityRingPool<AmbientParticle, AmbientSpawnInput>;
  readonly combatFxPool: PriorityRingPool<CombatFxParticle, CombatFxSpawnInput>;
  readonly floaterPool: PriorityRingPool<FloaterItem, FloaterSpawnInput>;
  spawnAmbient(input: AmbientSpawnInput): AmbientParticle | null;
  spawnCombatFx(input: CombatFxSpawnInput): CombatFxParticle | null;
  spawnFloater(input: FloaterSpawnInput): FloaterItem | null;
  stepAll(dtMs: number): void;
  clearAll(): void;
  getTelemetry(): RenderPoolsTelemetry;
  renderAmbientAndBackFx(compositor: DualBufferCompositor): void;
  renderFrontFxAndFloaters(compositor: DualBufferCompositor): void;
}

export function createRenderPools(): RenderPools {
  const ambientPool = new PriorityRingPool<AmbientParticle, AmbientSpawnInput>(
    AMBIENT_POOL_CAPACITY,
    (slotIndex) => ({
      slotIndex, active: false, priority: POOL_PRIORITY.LOW, spawnSeq: 0, ageMs: 0, maxLifeMs: 1000,
      kind: 'dust', x: 0, y: 0, vx: 0, vy: 0, sizePx: 1, colorHex: '#9b93a8',
      lightColorHex: null, lightRadiusPx: 0, lightIntensity: 0, alpha: 1, driftAmpPx: 0, driftPhaseRad: 0,
    }),
    (slot, input) => {
      slot.kind = input.kind;
      slot.x = input.x;
      slot.y = input.y;
      slot.vx = input.vx;
      slot.vy = input.vy;
      slot.sizePx = Math.max(1, snapPx(input.sizePx ?? 1));
      slot.colorHex = input.colorHex;
      slot.lightColorHex = input.lightColorHex ?? null;
      slot.lightRadiusPx = input.lightRadiusPx ?? 0;
      slot.lightIntensity = input.lightIntensity ?? 0;
      slot.alpha = input.alpha ?? 0.85;
      slot.driftAmpPx = input.driftAmpPx ?? 0;
      slot.driftPhaseRad = input.driftPhaseRad ?? 0;
    },
    (slot, dtMs) => {
      const dtSec = dtMs * 0.001;
      slot.driftPhaseRad += dtSec * 2.4;
      slot.x += (slot.vx + Math.sin(slot.driftPhaseRad) * slot.driftAmpPx) * dtSec;
      slot.y += slot.vy * dtSec;
    },
    (slot) => { slot.lightColorHex = null; slot.lightRadiusPx = 0; slot.lightIntensity = 0; },
  );

  const combatFxPool = new PriorityRingPool<CombatFxParticle, CombatFxSpawnInput>(
    COMBAT_FX_POOL_CAPACITY,
    (slotIndex) => ({
      slotIndex, active: false, priority: POOL_PRIORITY.NORMAL, spawnSeq: 0, ageMs: 0, maxLifeMs: 300,
      layer: 'front', shape: 'pixel', x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0,
      gravityPxPerSec2: 0, dragPerSec: 0, sizePx: 1, colorHex: '#e9e2d0',
      lightColorHex: null, lightRadiusPx: 0, lightIntensity: 0, glowBands: 3,
    }),
    (slot, input) => {
      slot.layer = input.layer ?? 'front';
      slot.shape = input.shape ?? 'pixel';
      slot.x = input.x;
      slot.y = input.y;
      slot.prevX = input.x;
      slot.prevY = input.y;
      slot.vx = input.vx;
      slot.vy = input.vy;
      slot.gravityPxPerSec2 = input.gravityPxPerSec2 ?? 0;
      slot.dragPerSec = input.dragPerSec ?? 0;
      slot.sizePx = Math.max(1, snapPx(input.sizePx ?? 1));
      slot.colorHex = input.colorHex;
      slot.lightColorHex = input.lightColorHex ?? null;
      slot.lightRadiusPx = input.lightRadiusPx ?? 0;
      slot.lightIntensity = input.lightIntensity ?? 0;
      slot.glowBands = input.glowBands ?? 3;
    },
    (slot, dtMs) => {
      const dtSec = dtMs * 0.001;
      slot.prevX = slot.x;
      slot.prevY = slot.y;
      if (slot.dragPerSec > 0) {
        const damp = Math.max(0, 1 - slot.dragPerSec * dtSec);
        slot.vx *= damp;
        slot.vy *= damp;
      }
      slot.vy += slot.gravityPxPerSec2 * dtSec;
      slot.x += slot.vx * dtSec;
      slot.y += slot.vy * dtSec;
    },
    (slot) => { slot.lightColorHex = null; slot.lightRadiusPx = 0; slot.lightIntensity = 0; },
  );

  const floaterPool = new PriorityRingPool<FloaterItem, FloaterSpawnInput>(
    FLOATER_POOL_CAPACITY,
    (slotIndex) => ({
      slotIndex, active: false, priority: POOL_PRIORITY.NORMAL, spawnSeq: 0, ageMs: 0, maxLifeMs: 650,
      x: 0, y: 0, vx: 0, vy: -18, gravityPxPerSec2: 0, apexHangMs: 0, apexHangRemainingMs: 0, hasApexHung: false,
      text: '', colorHex: '#e9e2d0', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX,
      topHighlightHex: null, variant: 'bold_5x7', critGlint: false, scale: 1,
    }),
    (slot, input) => {
      slot.x = input.x;
      slot.y = input.y;
      slot.vx = input.vx ?? 0;
      slot.vy = input.vy ?? -18;
      slot.gravityPxPerSec2 = input.gravityPxPerSec2 ?? 0;
      slot.apexHangMs = input.apexHangMs ?? 0;
      slot.apexHangRemainingMs = 0;
      slot.hasApexHung = false;
      slot.text = input.text;
      slot.colorHex = input.colorHex;
      slot.outlineHex = input.outlineHex ?? INK_CONTOUR_HEX;
      slot.dropShadowHex = input.dropShadowHex !== undefined ? input.dropShadowHex : INK_CONTOUR_HEX;
      slot.topHighlightHex = input.topHighlightHex ?? null;
      slot.variant = input.variant ?? 'bold_5x7';
      slot.critGlint = input.critGlint === true;
      slot.scale = Math.max(1, snapPx(input.scale ?? 1));
    },
    (slot, dtMs) => {
      const dtSec = dtMs * 0.001;
      if (slot.gravityPxPerSec2 > 0) {
        if (!slot.hasApexHung && slot.apexHangMs > 0 && slot.vy >= -16) {
          slot.hasApexHung = true;
          slot.apexHangRemainingMs = slot.apexHangMs;
          slot.vy = 0;
        }
        if (slot.apexHangRemainingMs > 0) {
          slot.apexHangRemainingMs = Math.max(0, slot.apexHangRemainingMs - dtMs);
          slot.vx *= Math.max(0, 1 - 6 * dtSec);
          slot.x += slot.vx * dtSec;
        } else {
          slot.vy += slot.gravityPxPerSec2 * dtSec;
          slot.x += slot.vx * dtSec;
          slot.y += slot.vy * dtSec;
        }
      } else {
        slot.x += slot.vx * dtSec;
        slot.y += slot.vy * dtSec;
        slot.vy *= Math.max(0, 1 - 2.6 * dtSec);
        slot.vx *= Math.max(0, 1 - 2.6 * dtSec);
      }
    },
    (slot) => { slot.text = ''; slot.critGlint = false; slot.topHighlightHex = null; },
  );

  function drawCombatFxSlot(compositor: DualBufferCompositor, fx: CombatFxParticle, ox: number): void {
    const progress = fx.maxLifeMs > 0 ? fx.ageMs / fx.maxLifeMs : 1;
    const fade = Math.max(0, 1 - progress);
    const abgr = hexToAbgr(fx.colorHex);
    const sx = snapPx(fx.x + ox);
    const sy = snapPx(fx.y);

    if (fx.shape === 'spark_line') {
      compositor.drawLine(fx.prevX + ox, fx.prevY, fx.x + ox, fx.y, abgr);
    } else if (fx.shape === 'ring') {
      const radius = Math.max(1, snapPx(fx.sizePx * (0.45 + progress * 0.85)));
      compositor.fillEllipse(sx, sy, radius, radius, abgr, fade * 0.7);
    } else if (fx.shape === 'shard') {
      compositor.fillRect(sx - (fx.sizePx >> 1), sy - (fx.sizePx >> 1), fx.sizePx, fx.sizePx, abgr);
      compositor.putPixel(sx, sy - 1, hexToAbgr(INK_CONTOUR_HEX));
    } else if (fx.sizePx <= 1) {
      compositor.ditherPixel(sx, sy, abgr, fade);
    } else {
      compositor.fillRect(sx - (fx.sizePx >> 1), sy - (fx.sizePx >> 1), fx.sizePx, fx.sizePx, abgr);
    }

    if (fx.lightColorHex && fx.lightRadiusPx > 0 && fx.lightIntensity > 0) {
      compositor.drawQuantizedGlow(fx.x + ox, fx.y, fx.lightRadiusPx, fx.lightColorHex, fx.lightIntensity * fade, fx.glowBands);
    }
  }

  return {
    ambientPool,
    combatFxPool,
    floaterPool,
    spawnAmbient: (input) => ambientPool.spawn(input, input.priority ?? POOL_PRIORITY.LOW, input.maxLifeMs),
    spawnCombatFx: (input) => combatFxPool.spawn(input, input.priority ?? POOL_PRIORITY.NORMAL, input.maxLifeMs),
    spawnFloater: (input) => floaterPool.spawn(input, input.priority ?? POOL_PRIORITY.NORMAL, input.maxLifeMs),
    stepAll(dtMs: number): void {
      ambientPool.step(dtMs);
      combatFxPool.step(dtMs);
      floaterPool.step(dtMs);
    },
    clearAll(): void {
      ambientPool.clear();
      combatFxPool.clear();
      floaterPool.clear();
    },
    getTelemetry: () => ({
      ambient: ambientPool.getTelemetry(),
      combatFx: combatFxPool.getTelemetry(),
      floater: floaterPool.getTelemetry(),
    }),
    renderAmbientAndBackFx(compositor: DualBufferCompositor): void {
      const ox = compositor.viewOriginOffsetX;
      ambientPool.forEachActive((mote) => {
        const p = mote.maxLifeMs > 0 ? mote.ageMs / mote.maxLifeMs : 1;
        const env = p < 0.2 ? p / 0.2 : p > 0.8 ? (1 - p) / 0.2 : 1;
        const alpha = mote.alpha * Math.max(0, env);
        const abgr = hexToAbgr(mote.colorHex);
        const sx = snapPx(mote.x + ox);
        const sy = snapPx(mote.y);
        for (let dy = 0; dy < mote.sizePx; dy += 1) {
          for (let dx = 0; dx < mote.sizePx; dx += 1) compositor.ditherPixel(sx + dx, sy + dy, abgr, alpha);
        }
        if (mote.lightColorHex && mote.lightRadiusPx > 0 && mote.lightIntensity > 0) {
          compositor.drawQuantizedGlow(mote.x + ox, mote.y, mote.lightRadiusPx, mote.lightColorHex, mote.lightIntensity * env, 2);
        }
      });
      combatFxPool.forEachActive((fx) => { if (fx.layer === 'back') drawCombatFxSlot(compositor, fx, ox); });
    },
    renderFrontFxAndFloaters(compositor: DualBufferCompositor): void {
      const ox = compositor.viewOriginOffsetX;
      combatFxPool.forEachActive((fx) => { if (fx.layer === 'front') drawCombatFxSlot(compositor, fx, ox); });
      floaterPool.forEachActive((floater) => {
        compositor.drawPixelText(floater.text, floater.x + ox, floater.y, floater.colorHex, {
          align: 'center',
          outlineHex: floater.outlineHex,
          dropShadowHex: floater.dropShadowHex ?? undefined,
          topHighlightHex: floater.topHighlightHex ?? undefined,
          variant: floater.variant,
          scale: floater.scale,
        });
      });
    },
  };
}
