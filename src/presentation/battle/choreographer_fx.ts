import type { DamageType } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit, ActionScript } from '../../core/timing/action_schema.ts';
import { getWeaponById } from '../../data/weapons.ts';
import type { WeaponClipSlot } from '../render/clips/clip_registry.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import {
  type MeleePosePhase,
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
  evaluateMeleeActionPose,
  evaluateMeleeStancePose,
} from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId, type SkeletonRig } from '../render/skeletons.ts';
import type { SlashArcStyle } from '../render/weapon_renderer.ts';
import type { DodgeGhostState, MeleeActionRequest, MeleeVerdict } from './battle_types.ts';
import {
  DEATH_FREEZE_MS,
  DODGE_GHOST_DECAY_MS,
  type ProgressiveDodgeTracker,
  type TragicCollapseTracker,
  stepProgressiveDodge,
  stepTragicCollapse,
} from './dodge_death.ts';

export const HIT_FLASH_DURATION_MS = 80;
export const RAPID_HIT_FLASH_DECAY_MS = 45;
export const RAPID_HIT_DARK_GAP_MS = 16;
export const LETHAL_HITSTOP_MS = DEATH_FREEZE_MS;
export const MAX_SHAKE_PX = 7;
export const POST_RETURN_STANDUP_DELAY_MS = 200;
export const EQUIP_SWAP_DURATION_MS = 280;
export const VICTORY_FLOURISH_DURATION_MS = 900;
export const BLADE_FX_SPARK_TAIL_MS = 120;
export { DODGE_GHOST_DECAY_MS };

export interface HitFlashTracker {
  lockedToHitstop: boolean;
  postFreezeRemainingMs: number;
  maxPostFreezeMs: number;
  darkGapRemainingMs: number;
  damageType: DamageType;
}
export interface FlinchTracker { tier: 0 | 1 | 2 | 3; remainingMs: number; }
export interface VerticalLaunchTracker {
  active: boolean;
  phase: 'air' | 'floor_down' | 'stand_up';
  elapsedMs: number;
  airDurationMs: number;
  peakHeightPx: number;
  postReturnWaitMs: number;
  standUpDurationMs: number;
  lethal: boolean;
}

export function createHitFlashTracker(): HitFlashTracker {
  return {
    lockedToHitstop: false,
    postFreezeRemainingMs: 0,
    maxPostFreezeMs: HIT_FLASH_DURATION_MS,
    darkGapRemainingMs: 0,
    damageType: 'PHYSICAL',
  };
}

export function createVerticalLaunchTracker(): VerticalLaunchTracker {
  return {
    active: false,
    phase: 'air',
    elapsedMs: 0,
    airDurationMs: 480,
    peakHeightPx: 48,
    postReturnWaitMs: 0,
    standUpDurationMs: 180,
    lethal: false,
  };
}

export interface LiveActionState {
  readonly request: MeleeActionRequest;
  readonly script: ActionScript;
  readonly clipSlot: WeaponClipSlot | null;
  readonly damageType: DamageType;
  readonly hitDamages: readonly number[];
  readonly dashX: number;
  readonly totalDurationMs: number;
  elapsedMs: number;
  firedHitIndices: Set<number>;
  whiffVisualFired: boolean;
  pushOffDustFired: boolean;
  landingDustFired: boolean;
  windupDustFired: boolean;
  heroReturnedHome: boolean;
  returningHome: boolean;
  airPullAccumMs: number;
  lastPoseKey: string;
}

export function createLiveActionState(
  request: MeleeActionRequest,
  script: ActionScript,
  clipSlot: WeaponClipSlot | null,
  damageType: DamageType,
  rawDamage: number,
  dashX: number,
  totalDurationMs: number,
): LiveActionState {
  return {
    request,
    script,
    clipSlot,
    damageType,
    hitDamages: splitDamageByWeights(rawDamage, script.hits),
    dashX,
    totalDurationMs,
    elapsedMs: 0,
    firedHitIndices: new Set<number>(),
    whiffVisualFired: false,
    pushOffDustFired: false,
    landingDustFired: false,
    windupDustFired: false,
    heroReturnedHome: false,
    returningHome: false,
    airPullAccumMs: 0,
    lastPoseKey: '',
  };
}

export function triggerHitFlash(
  tracker: HitFlashTracker,
  damageType: DamageType,
  lockToHitstop: boolean,
  isRapidSetupHit: boolean,
): void {
  const wasActive = tracker.lockedToHitstop || tracker.postFreezeRemainingMs > 0;
  const decayMs = isRapidSetupHit ? RAPID_HIT_FLASH_DECAY_MS : HIT_FLASH_DURATION_MS;
  tracker.damageType = damageType;
  tracker.lockedToHitstop = lockToHitstop;
  tracker.maxPostFreezeMs = decayMs;
  tracker.postFreezeRemainingMs = decayMs;
  tracker.darkGapRemainingMs = isRapidSetupHit && wasActive ? RAPID_HIT_DARK_GAP_MS : 0;
}

export function stepHitFlash(
  tracker: HitFlashTracker,
  displayDtMs: number,
  simDtMs: number,
  hitstopActive: boolean,
): void {
  if (tracker.darkGapRemainingMs > 0 && displayDtMs > 0) {
    tracker.darkGapRemainingMs = Math.max(0, tracker.darkGapRemainingMs - displayDtMs);
    return;
  }
  if (hitstopActive && tracker.lockedToHitstop) {
    return;
  }
  if (!hitstopActive && tracker.lockedToHitstop) {
    tracker.lockedToHitstop = false;
  }
  if (simDtMs > 0 && tracker.postFreezeRemainingMs > 0) {
    tracker.postFreezeRemainingMs = Math.max(0, tracker.postFreezeRemainingMs - simDtMs);
  }
}

export function getScriptForVerdict(weaponId: MeleeWeaponId, verdict: MeleeVerdict): ActionScript {
  const def = getWeaponById(weaponId);
  if (verdict === 'Crit') return def.critScript;
  if (verdict === 'Graze') return def.grazeScript;
  if (verdict === 'Whiff') return def.whiffScript;
  if (verdict === 'Backlash') return def.backlashScript;
  return def.normalScript;
}

export function getFinisherGlintDurationMs(weaponId: MeleeWeaponId): number {
  if (weaponId === 'greatsword') return 410;
  if (weaponId === 'axe_2h') return 400;
  if (weaponId === 'gauntlets') return 390;
  return 380;
}

export function splitDamageByWeights(totalDamage: number, hits: readonly ActionHit[]): readonly number[] {
  if (hits.length === 0) return [];
  const safeTotal = Math.max(hits.length, Math.floor(totalDamage));
  const parts: number[] = [];
  let sum = 0;
  for (let i = 0; i < hits.length; i += 1) {
    const h = hits[i];
    if (!h) continue;
    if (i === hits.length - 1) parts.push(Math.max(1, safeTotal - sum));
    else {
      const part = Math.max(1, Math.floor(safeTotal * h.dmgWeight));
      parts.push(part);
      sum += part;
    }
  }
  return parts;
}

export function getHopHeightForArchetype(archetypeId: SkeletonArchetypeId): number {
  if (archetypeId === 'FloatingCaster') return 3.5;
  if (archetypeId === 'Humanoid') return 14;
  if (archetypeId === 'ClockworkConstruct') return 9;
  if (archetypeId === 'HeavyBrute') return 8;
  return 5;
}

export function getLaunchProfile(
  archetypeId: SkeletonArchetypeId,
): { readonly peakHeightPx: number; readonly airDurationMs: number } {
  if (archetypeId === 'ColossalPinnacle') return { peakHeightPx: 9, airDurationMs: 310 };
  if (archetypeId === 'HeavyBrute') return { peakHeightPx: 26, airDurationMs: 400 };
  if (archetypeId === 'ClockworkConstruct') return { peakHeightPx: 38, airDurationMs: 460 };
  return { peakHeightPx: 48, airDurationMs: 520 };
}

export function resolveHitFlashHex(tracker: HitFlashTracker): string | null {
  if (tracker.darkGapRemainingMs > 0) return null;
  if (!tracker.lockedToHitstop && tracker.postFreezeRemainingMs <= 0) return null;
  if (tracker.damageType === 'MAGIC') return '#3fd2e8';
  if (tracker.damageType === 'TRUE') {
    return tracker.lockedToHitstop || tracker.postFreezeRemainingMs > tracker.maxPostFreezeMs * 0.5
      ? '#ffffff'
      : '#e03c4b';
  }
  return '#ffffff';
}

export function resolveSlashStyle(weaponId: MeleeWeaponId, verdict: MeleeVerdict, hitIndex: number): SlashArcStyle {
  if (verdict === 'Whiff') return 'whiff_air';
  if (verdict === 'Graze') return 'graze_clip';
  if (weaponId === 'sword') {
    if (verdict === 'Crit' && hitIndex === 1) return 'sword_backhand';
    if (verdict === 'Crit' && hitIndex >= 2) return 'sword_deep_cleave';
    return 'sword_horiz';
  }
  if (weaponId === 'axe_2h') return verdict === 'Crit' ? (hitIndex === 0 ? 'axe_low_rip' : 'axe_cleave') : 'axe_chop';
  if (weaponId === 'greatsword') {
    if (verdict === 'Crit') return hitIndex === 0 ? 'greatsword_rising' : 'greatsword_overhead';
    return 'greatsword_sweep';
  }
  if (weaponId === 'spear') return verdict === 'Crit' && hitIndex >= 2 ? 'spear_impale' : 'spear_thrust';
  return verdict === 'Crit' && hitIndex >= 3 ? 'gauntlet_uppercut' : 'gauntlet_jab';
}

export function resolveStrikeSwingAngle(weaponId: MeleeWeaponId, verdict: MeleeVerdict, hitIndex: number): number {
  if (weaponId === 'spear' || weaponId === 'greatsword' || weaponId === 'axe_2h') return 0;
  if (weaponId === 'gauntlets') return verdict === 'Crit' && hitIndex === 3 ? -0.9 : 0;
  if (weaponId === 'sword' && verdict === 'Crit' && hitIndex === 1) return -0.35;
  return 0.62;
}

export function spawnGroundDustFx(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  floorY: number,
  count: number,
  colorHex: string,
): void {
  for (let i = 0; i < count; i += 1) {
    const spread = (rng.next() - 0.5) * 22;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL,
      maxLifeMs: 260 + rng.nextInt(0, 140),
      layer: 'back',
      shape: 'pixel',
      x: x + spread * 0.45,
      y: floorY - 1 - rng.next() * 3,
      vx: spread * 2.3,
      vy: -15 - rng.next() * 25,
      gravityPxPerSec2: 95,
      dragPerSec: 2.8,
      sizePx: rng.next() > 0.5 ? 2 : 1,
      colorHex,
    });
  }
}

export function spawnAirPullParticle(
  pools: RenderPools,
  rng: SeededRng,
  targetX: number,
  targetY: number,
): void {
  const ang = rng.next() * Math.PI * 2;
  const dist = 16 + rng.next() * 14;
  const sx = targetX + Math.cos(ang) * dist;
  const sy = targetY + Math.sin(ang) * dist;
  const lifeMs = 150 + rng.nextInt(0, 70);
  const sec = lifeMs * 0.001;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH,
    maxLifeMs: lifeMs,
    layer: 'front',
    shape: 'spark_line',
    x: sx,
    y: sy,
    vx: (targetX - sx) / sec,
    vy: (targetY - sy) / sec,
    sizePx: 1,
    colorHex: rng.next() > 0.35 ? '#f2c14e' : '#e8eef7',
    lightColorHex: '#f2c14e',
    lightRadiusPx: 4,
    lightIntensity: 0.32,
    glowBands: 2,
  });
}

export function spawnBladeDissolveSparks(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  y: number,
  isCrit: boolean,
): void {
  const count = isCrit ? 7 : 4;
  for (let i = 0; i < count; i += 1) {
    const ang = rng.next() * Math.PI * 2;
    const spd = 22 + rng.next() * 34;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL,
      maxLifeMs: BLADE_FX_SPARK_TAIL_MS,
      layer: 'front',
      shape: 'pixel',
      x: x + (rng.next() - 0.5) * 10,
      y: y + (rng.next() - 0.5) * 8,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 10,
      gravityPxPerSec2: 140,
      dragPerSec: 3.0,
      sizePx: 1,
      colorHex: isCrit && i % 2 === 0 ? '#f2c14e' : '#dce6f5',
    });
  }
}

export function spawnImpactSparksFx(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  y: number,
  count: number,
  primaryHex: string,
  coreHex: string,
  isCritFinisher: boolean,
  risingBias = false,
): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST,
    maxLifeMs: isCritFinisher ? 220 : 155,
    layer: 'front',
    shape: 'ring',
    x,
    y,
    vx: 0,
    vy: 0,
    sizePx: isCritFinisher ? 11 : 7,
    colorHex: coreHex,
    lightColorHex: primaryHex,
    lightRadiusPx: isCritFinisher ? 18 : 11,
    lightIntensity: isCritFinisher ? 0.65 : 0.42,
    glowBands: isCritFinisher ? 3 : 2,
  });
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH,
    maxLifeMs: isCritFinisher ? 160 : 115,
    layer: 'front',
    shape: 'ring',
    x,
    y,
    vx: 0,
    vy: 0,
    sizePx: isCritFinisher ? 6 : 4,
    colorHex: primaryHex,
  });

  for (let i = 0; i < count; i += 1) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + (rng.next() - 0.5) * 0.45;
    const spd = (isCritFinisher ? 56 : 36) + rng.next() * 60;
    pools.spawnCombatFx({
      priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH,
      maxLifeMs: 170 + rng.nextInt(0, 140),
      layer: 'front',
      shape: i % 2 === 0 ? 'spark_line' : 'shard',
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (risingBias ? 38 : 14),
      gravityPxPerSec2: 195,
      dragPerSec: 2.0,
      sizePx: i % 3 === 0 ? 2 : 1,
      colorHex: i % 3 === 0 ? coreHex : primaryHex,
      lightColorHex: primaryHex,
      lightRadiusPx: 6,
      lightIntensity: 0.34,
      glowBands: 2,
    });
  }
}

export function spawnDamageFloater(
  pools: RenderPools,
  x: number,
  y: number,
  damage: number,
  verdict: MeleeVerdict,
  hitIndex: number,
  totalHits: number,
  isLethal: boolean,
): void {
  const isFinalHit = hitIndex === totalHits - 1;
  const isCritBig = (verdict === 'Crit' && isFinalHit) || isLethal;
  const isMulti = totalHits > 1;
  const staggerX = isMulti ? ((hitIndex % 2 === 0 ? -1 : 1) * (10 + hitIndex * 3)) : 6;
  const staggerY = isMulti ? -hitIndex * 9 : 0;

  if (isCritBig) {
    pools.spawnFloater({
      priority: POOL_PRIORITY.CORE_BURST,
      maxLifeMs: 920,
      x: x + staggerX,
      y: y + staggerY - 4,
      vx: isMulti ? staggerX * 0.7 : 12,
      vy: isMulti ? -62 : -84,
      gravityPxPerSec2: isMulti ? 190 : 250,
      apexHangMs: isMulti ? 110 : 175,
      text: `${damage}!`,
      colorHex: isLethal ? '#ff7d66' : '#f2c14e',
      outlineHex: INK_CONTOUR_HEX,
      dropShadowHex: INK_CONTOUR_HEX,
      topHighlightHex: '#fff5c4',
      variant: 'crit_8x11',
      critGlint: true,
      scale: 1,
    });
    return;
  }

  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST,
    maxLifeMs: isMulti ? 720 : 820,
    x: x + staggerX,
    y: y + staggerY,
    vx: isMulti ? staggerX * 0.85 : 14,
    vy: isMulti ? -56 : -76,
    gravityPxPerSec2: isMulti ? 185 : 240,
    apexHangMs: isMulti ? 70 : 155,
    text: verdict === 'Graze' ? `${damage}` : String(damage),
    colorHex: verdict === 'Graze' ? '#d49a52' : verdict === 'Crit' ? '#f5d47a' : '#f0ece1',
    outlineHex: INK_CONTOUR_HEX,
    dropShadowHex: INK_CONTOUR_HEX,
    topHighlightHex: verdict === 'Graze' ? null : '#ffffff',
    variant: 'bold_5x7',
    scale: 1,
  });
}

export interface BackHopStepContext {
  readonly attackerRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly dashX: number;
  readonly dashMs: number;
  readonly request: MeleeActionRequest;
  readonly recU: number;
  readonly idleIdx: number;
  readonly aimElevationRad: number;
  readonly pushOffDustFired: boolean;
  readonly landingDustFired: boolean;
  readonly setPhasePose: (phase: MeleePosePhase, hitIndex: number, idleIdx: number, blendMs: number) => void;
  readonly onGroundDust: (x: number, count: number, colorHex: string) => void;
}

export interface BackHopStepResult {
  readonly pushOffDustFired: boolean;
  readonly landingDustFired: boolean;
  readonly heroReturnedHome: boolean;
}

export function stepCoiledBackHopReturn(ctx: BackHopStepContext): BackHopStepResult {
  ctx.attackerRig.setFacing(1);
  if (ctx.dashMs <= 0) {
    ctx.attackerRig.setRootX(ctx.attackerHomeX);
    ctx.attackerRig.setAirborneLiftPx(0);
    ctx.setPhasePose('idle', 0, ctx.idleIdx, 70);
    return { pushOffDustFired: ctx.pushOffDustFired, landingDustFired: ctx.landingDustFired, heroReturnedHome: true };
  }

  const crouchEnd = 0.14;
  const airEnd = 0.82;
  const portraitScale = Math.max(0.38, Math.min(1, Math.abs(ctx.dashX - ctx.attackerHomeX) / 58));
  const maxLift = getHopHeightForArchetype(ctx.attackerRig.getArchetypeId()) * portraitScale;

  if (ctx.recU < crouchEnd) {
    ctx.attackerRig.setRootX(ctx.dashX);
    ctx.attackerRig.setAirborneLiftPx(0);
    if (!ctx.pushOffDustFired) ctx.onGroundDust(ctx.dashX, 5, '#9b93a8');
    ctx.setPhasePose('backhop_crouch', 0, ctx.idleIdx, 40);
    return { pushOffDustFired: true, landingDustFired: ctx.landingDustFired, heroReturnedHome: false };
  }

  if (ctx.recU < airEnd) {
    const airU = (ctx.recU - crouchEnd) / (airEnd - crouchEnd);
    const easedX = 1 - (1 - airU) * (1 - airU);
    ctx.attackerRig.setRootX(ctx.dashX + (ctx.attackerHomeX - ctx.dashX) * easedX);
    const isFloating = ARCHETYPE_SPECS[ctx.attackerRig.getArchetypeId()].isFloating;
    ctx.attackerRig.setAirborneLiftPx(isFloating ? Math.sin(airU * Math.PI) * maxLift : 4 * airU * (1 - airU) * maxLift);
    ctx.setPhasePose('backhop_air', 0, ctx.idleIdx, 50);
    return { pushOffDustFired: ctx.pushOffDustFired, landingDustFired: ctx.landingDustFired, heroReturnedHome: false };
  }

  ctx.attackerRig.setRootX(ctx.attackerHomeX);
  ctx.attackerRig.setAirborneLiftPx(0);
  if (!ctx.landingDustFired) ctx.onGroundDust(ctx.attackerHomeX, 7, '#9b93a8');
  ctx.setPhasePose(ctx.recU > 0.92 ? 'idle' : 'backhop_land', 0, ctx.idleIdx, 68);
  return { pushOffDustFired: ctx.pushOffDustFired, landingDustFired: true, heroReturnedHome: true };
}

export interface DefenderReactionContext {
  readonly rig: SkeletonRig;
  readonly homeX: number;
  readonly weaponId: MeleeWeaponId | null;
  readonly idleIdx: number;
  readonly heroReturnedHome: boolean;
  readonly attackerReturningHome: boolean;
  readonly flinch: FlinchTracker;
  readonly launch: VerticalLaunchTracker;
  readonly dodge: ProgressiveDodgeTracker;
  readonly collapse: TragicCollapseTracker;
  readonly dodgeGhosts: DodgeGhostState[];
  readonly onGroundDust: (x: number, count: number, colorHex: string) => void;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: () => void;
}

export function stepDefenderReactionState(ctx: DefenderReactionContext, simDt: number): void {
  const { rig, homeX, weaponId, idleIdx, dodge, launch, collapse, flinch } = ctx;

  if (dodge.active) {
    stepProgressiveDodge(dodge, rig, homeX, weaponId, ctx.dodgeGhosts, ctx.attackerReturningHome, idleIdx, simDt);
    return;
  }

  if (launch.active) {
    launch.elapsedMs += simDt;
    rig.setRootX(homeX);
    if (launch.phase === 'air') {
      const u = Math.min(1, launch.elapsedMs / launch.airDurationMs);
      rig.setAirborneLiftPx(4 * u * (1 - u) * launch.peakHeightPx);
      if (u >= 1) {
        rig.setAirborneLiftPx(0);
        ctx.onGroundDust(homeX, 11, '#c6d4e1');
        ctx.onCameraShake(2, 100);
        if (launch.lethal) {
          launch.active = false;
          ctx.onStartCollapse();
          return;
        }
        launch.phase = 'floor_down';
        launch.elapsedMs = 0;
        launch.postReturnWaitMs = 0;
        rig.setCollapseProgress(rig.getArchetypeId() === 'ColossalPinnacle' ? 0.18 : 0.62);
        rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), 'floor_down', idleIdx), 50);
      }
      return;
    }
    if (launch.phase === 'floor_down') {
      if (ctx.heroReturnedHome) {
        launch.postReturnWaitMs += simDt;
        if (launch.postReturnWaitMs >= POST_RETURN_STANDUP_DELAY_MS) {
          launch.phase = 'stand_up';
          launch.elapsedMs = 0;
          rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), 'stand_up', idleIdx), 75);
        }
      }
      return;
    }
    const standU = Math.min(1, launch.elapsedMs / launch.standUpDurationMs);
    const startCollapse = rig.getArchetypeId() === 'ColossalPinnacle' ? 0.18 : 0.62;
    rig.setCollapseProgress(startCollapse * (1 - standU));
    if (standU >= 1) {
      launch.active = false;
      rig.setCollapseProgress(0);
      if (weaponId) rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx), 70);
      else rig.setPose('idle', { blendMs: 70 });
    }
    return;
  }

  if (collapse.active) {
    stepTragicCollapse(collapse, rig, homeX, idleIdx, simDt, ctx.onGroundDust, ctx.onCameraShake);
    return;
  }

  if (flinch.remainingMs > 0) {
    flinch.remainingMs = Math.max(0, flinch.remainingMs - simDt);
    if (flinch.remainingMs <= 0) {
      flinch.tier = 0;
      if (weaponId) rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx), 75);
      else rig.setPose('idle', { blendMs: 75 });
    }
  }
}

export function applyAttackerPose(
  rig: SkeletonRig,
  weaponId: MeleeWeaponId,
  phase: MeleePosePhase,
  isCrit: boolean,
  hitIndex: number,
  idleIdx: number,
  aimElevationRad: number,
  blendMs: number,
  isBacklash = false,
): void {
  if (isBacklash) {
    const base = evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx);
    const raw = phase === 'backlash'
      ? { ...base, rootOffsetX: 0, pelvisDropPx: base.pelvisDropPx + 2.4, torsoLeanRad: -0.32, headNodRad: -0.26, frontShoulderRad: 0.28, frontElbowFlexRad: 1.64, backShoulderRad: 0.96, backElbowFlexRad: 1.48, clothSwayBias: 2.4 }
      : { ...base, rootOffsetX: 0 };
    rig.setCustomPose(raw, blendMs);
    return;
  }
  rig.setCustomPose(
    evaluateMeleeActionPose({
      archetypeId: rig.getArchetypeId(),
      weaponId,
      phase,
      idleFrameIndex: idleIdx,
      isCrit,
      hitIndex,
      aimElevationRad,
    }),
    blendMs,
  );
}
