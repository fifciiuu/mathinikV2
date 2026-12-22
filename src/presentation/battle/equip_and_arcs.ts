import type { DamageType } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { ActionScript } from '../../core/timing/action_schema.ts';
import { getWeaponById } from '../../data/weapons.ts';
import type { WeaponTipTrailBuffer } from '../render/anim_clip.ts';
import { FLOOR_Y, INK_CONTOUR_HEX } from '../render/compositor.ts';
import {
  type DefenderReactionKind,
  type MeleePosePhase,
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
} from '../render/melee_poses.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import {
  type ActiveSlashArc,
  type SlashArcStyle,
  type WeaponPerspectiveState,
  computeGrazeDashX,
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
} from '../render/weapon_renderer.ts';
import type {
  BattleSceneSnapshot,
  DeathBeat,
  DodgeGhostState,
  DroppedWeaponState,
  EquipGlintState,
  GlintEffectState,
  LanePreset,
  MeleeVerdict,
  TriggeredHitGateLog,
} from './battle_types.ts';
import type { BattleCameraSnapshot } from './camera.ts';
import {
  EQUIP_SWAP_DURATION_MS,
  type FlinchTracker,
  type VerticalLaunchTracker,
  applyAttackerPose,
  getLaunchProfile,
  resolveSlashStyle,
  spawnBladeDissolveSparks,
  spawnDamageFloater,
  spawnGroundDustFx,
  spawnImpactSparksFx,
} from './choreographer_fx.ts';

export interface ActiveSlashEntry {
  readonly style: SlashArcStyle;
  readonly anchorMode: 'hand_main' | 'hand_off' | 'spear_tip' | 'target_chin' | 'static';
  readonly offsetY: number;
  originX: number;
  originY: number;
  readonly facing: 1 | -1;
  readonly aimElevationRad: number;
  readonly isCrit: boolean;
  readonly radiusPx: number;
  ageMs: number;
  readonly maxLifeMs: number;
}

export interface EquipSwapState {
  readonly fromWeapon: MeleeWeaponId;
  readonly toWeapon: MeleeWeaponId;
  readonly keepHolster: boolean;
  elapsedMs: number;
  readonly durationMs: number;
  swappedAtMidpoint: boolean;
  glintSparksFired: boolean;
}

export interface EquipSwapStepResult {
  readonly done: boolean;
  readonly swappedWeapon: MeleeWeaponId | null;
  readonly swappedHolster: MeleeWeaponId | null | undefined;
  readonly perspective: WeaponPerspectiveState;
  readonly customOrigin: { readonly x: number; readonly y: number } | null;
  readonly glint: EquipGlintState | null;
}

export function createEquipSwapState(
  fromWeapon: MeleeWeaponId,
  toWeapon: MeleeWeaponId,
  keepHolster: boolean,
): EquipSwapState {
  return {
    fromWeapon,
    toWeapon,
    keepHolster,
    elapsedMs: 0,
    durationMs: EQUIP_SWAP_DURATION_MS,
    swappedAtMidpoint: false,
    glintSparksFired: false,
  };
}

export function stepEquipSwapState(
  swap: EquipSwapState,
  rig: SkeletonRig,
  pools: RenderPools,
  rng: SeededRng,
  idleIdx: number,
  simDt: number,
): EquipSwapStepResult {
  swap.elapsedMs += simDt;
  const half = swap.durationMs * 0.5;
  const sockets = rig.getSockets();

  if (swap.elapsedMs < half) {
    const u = swap.elapsedMs / half;
    if (swap.fromWeapon === 'gauntlets') {
      return {
        done: false,
        swappedWeapon: null,
        swappedHolster: undefined,
        perspective: 'fitted_gauntlet',
        customOrigin: null,
        glint: { x: sockets.hand_main.x, y: sockets.hand_main.y, progress: u, isGauntletBurst: false },
      };
    }
    return {
      done: false,
      swappedWeapon: null,
      swappedHolster: undefined,
      perspective: 'profile',
      customOrigin: {
        x: sockets.hand_main.x + (sockets.back_holster.x - sockets.hand_main.x) * u,
        y: sockets.hand_main.y + (sockets.back_holster.y - sockets.hand_main.y) * u,
      },
      glint: null,
    };
  }

  let swappedWeapon: MeleeWeaponId | null = null;
  let swappedHolster: MeleeWeaponId | null | undefined = undefined;
  if (!swap.swappedAtMidpoint) {
    swap.swappedAtMidpoint = true;
    swappedWeapon = swap.toWeapon;
    swappedHolster = swap.keepHolster && swap.fromWeapon !== 'gauntlets' ? swap.fromWeapon : null;
    const drawPhase: MeleePosePhase = swap.toWeapon === 'gauntlets' ? 'gauntlet_equip' : 'equip_draw';
    applyAttackerPose(rig, swap.toWeapon, drawPhase, false, 0, idleIdx, 0, 50);
  }

  const drawU = Math.min(1, (swap.elapsedMs - half) / half);
  const isGauntletLock = swap.toWeapon === 'gauntlets';
  const perspective: WeaponPerspectiveState = isGauntletLock ? 'fitted_gauntlet' : 'profile';
  let customOrigin: { readonly x: number; readonly y: number } | null = null;
  let glint: EquipGlintState | null = null;

  if (isGauntletLock) {
    const wristX = (sockets.hand_main.x + sockets.hand_off.x) * 0.5;
    const wristY = (sockets.hand_main.y + sockets.hand_off.y) * 0.5;
    glint = { x: wristX, y: wristY, progress: drawU, isGauntletBurst: true };
    if (!swap.glintSparksFired && drawU >= 0.25) {
      swap.glintSparksFired = true;
      spawnBladeDissolveSparks(pools, rng, wristX, wristY, true);
    }
  } else {
    customOrigin = {
      x: sockets.back_holster.x + (sockets.hand_main.x - sockets.back_holster.x) * drawU,
      y: sockets.back_holster.y + (sockets.hand_main.y - sockets.back_holster.y) * drawU,
    };
    glint = { x: sockets.back_holster.x + 2, y: sockets.back_holster.y - 2, progress: drawU, isGauntletBurst: false };
  }

  if (swap.elapsedMs >= swap.durationMs) {
    return { done: true, swappedWeapon, swappedHolster, perspective, customOrigin: null, glint: null };
  }
  return { done: false, swappedWeapon, swappedHolster, perspective, customOrigin, glint };
}

export function resolveStrikePerspective(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
): WeaponPerspectiveState {
  if (weaponId === 'gauntlets') return 'fitted_gauntlet';
  if (weaponId === 'spear') return 'thrust_lunge';
  if (weaponId === 'sword') return verdict === 'Crit' && hitIndex === 1 ? 'horizontal_backhand' : 'horizontal_forehand';
  if (weaponId === 'greatsword' && verdict === 'Normal') return 'horizontal_forehand';
  return 'profile';
}

export function computeHitHeightOffsetY(weaponId: MeleeWeaponId, verdict: MeleeVerdict, hitIndex: number): number {
  if (weaponId === 'sword' && verdict === 'Crit') return hitIndex === 0 ? -2 : hitIndex === 1 ? -8 : 4;
  if (weaponId === 'gauntlets' && verdict === 'Crit' && hitIndex < 3) return hitIndex === 1 ? 4 : -9;
  if (weaponId === 'spear' && verdict === 'Crit') return hitIndex === 0 ? 4 : hitIndex === 1 ? -5 : 0;
  return 0;
}

export function buildBladeLockedSlashEntry(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
  isFinalHit: boolean,
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
  aimRad: number,
  perspective: WeaponPerspectiveState,
): ActiveSlashEntry {
  const atkSockets = attackerRig.getSockets();
  const defSockets = defenderRig.getSockets();
  const reachPx = getWeaponById(weaponId).reachPx;
  const style = resolveSlashStyle(weaponId, verdict, hitIndex);
  const isLeftGauntlet = weaponId === 'gauntlets' && verdict === 'Crit' && (hitIndex === 0 || hitIndex === 2);
  const isUppercut = style === 'gauntlet_uppercut';
  const isSpear = style === 'spear_thrust' || style === 'spear_impale';
  const offsetY = computeHitHeightOffsetY(weaponId, verdict, hitIndex);

  const anchorMode: ActiveSlashEntry['anchorMode'] = isUppercut
    ? 'target_chin'
    : isSpear
      ? 'spear_tip'
      : isLeftGauntlet
        ? 'hand_off'
        : 'hand_main';
  const tip = isSpear
    ? getWeaponTipWorld('spear', atkSockets.hand_main.x, atkSockets.hand_main.y, aimRad, 1, perspective)
    : null;

  return {
    style,
    anchorMode,
    offsetY,
    originX: isUppercut ? defSockets.hurtbox.centerX : tip ? tip.x : isLeftGauntlet ? atkSockets.hand_off.x : atkSockets.hand_main.x,
    originY: isUppercut ? defSockets.head.y + 6 : (tip ? tip.y : isLeftGauntlet ? atkSockets.hand_off.y : atkSockets.hand_main.y) + offsetY,
    facing: 1,
    aimElevationRad: aimRad,
    isCrit: verdict === 'Crit',
    radiusPx: verdict === 'Graze' ? reachPx * 0.72 : reachPx * (verdict === 'Crit' && isFinalHit ? 1.15 : 0.96),
    ageMs: 0,
    maxLifeMs: verdict === 'Crit' && isFinalHit ? 110 : 92,
  };
}

export function snapOffBladeLockedSlashEntries(
  slashArcs: ActiveSlashEntry[],
  pools: RenderPools,
  rng: SeededRng,
): void {
  while (slashArcs.length > 0) {
    const removed = slashArcs.pop();
    if (removed && removed.style !== 'whiff_air') {
      spawnBladeDissolveSparks(pools, rng, removed.originX, removed.originY, removed.isCrit);
    }
  }
}

export function stepBladeLockedSlashEntries(
  slashArcs: ActiveSlashEntry[],
  attackerRig: SkeletonRig,
  defenderRig: SkeletonRig,
  aimRad: number,
  perspective: WeaponPerspectiveState,
  pools: RenderPools,
  rng: SeededRng,
  simDt: number,
): void {
  const atkSockets = attackerRig.getSockets();
  const defSockets = defenderRig.getSockets();
  for (let i = slashArcs.length - 1; i >= 0; i -= 1) {
    const arc = slashArcs[i];
    if (!arc) continue;
    arc.ageMs += simDt;
    if (arc.anchorMode === 'hand_main') {
      arc.originX = atkSockets.hand_main.x;
      arc.originY = atkSockets.hand_main.y + arc.offsetY;
    } else if (arc.anchorMode === 'hand_off') {
      arc.originX = atkSockets.hand_off.x;
      arc.originY = atkSockets.hand_off.y + arc.offsetY;
    } else if (arc.anchorMode === 'spear_tip') {
      const tip = getWeaponTipWorld('spear', atkSockets.hand_main.x, atkSockets.hand_main.y, aimRad, 1, perspective);
      arc.originX = tip.x;
      arc.originY = tip.y + arc.offsetY;
    } else if (arc.anchorMode === 'target_chin') {
      arc.originX = defSockets.hurtbox.centerX;
      arc.originY = defSockets.head.y + 6;
    }
    if (arc.ageMs >= arc.maxLifeMs) {
      slashArcs.splice(i, 1);
      if (arc.style !== 'whiff_air') spawnBladeDissolveSparks(pools, rng, arc.originX, arc.originY, arc.isCrit);
    }
  }
}

export function emitHitFeedbackFx(
  pools: RenderPools,
  rng: SeededRng,
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  damageType: DamageType,
  hitIndex: number,
  totalHits: number,
  damage: number,
  isFinalHit: boolean,
  triggerLethalNow: boolean,
  defenderRig: SkeletonRig,
  defenderHomeX: number,
): void {
  const defSockets = defenderRig.getSockets();
  const offsetY = computeHitHeightOffsetY(weaponId, verdict, hitIndex);
  const sparkColor =
    damageType === 'MAGIC'
      ? '#3fd2e8'
      : damageType === 'TRUE'
        ? '#f55362'
        : verdict === 'Crit' && isFinalHit
          ? '#f2c14e'
          : '#dce6f5';
  const risingBias = (weaponId === 'axe_2h' || weaponId === 'greatsword') && verdict === 'Crit' && hitIndex === 0;
  spawnImpactSparksFx(
    pools,
    rng,
    defSockets.hurtbox.centerX - 4,
    defSockets.hurtbox.centerY + offsetY * 0.4,
    verdict === 'Crit' && isFinalHit ? 18 : verdict === 'Graze' ? 6 : 11,
    sparkColor,
    '#ffffff',
    verdict === 'Crit' && isFinalHit,
    risingBias,
  );
  if (weaponId === 'sword' && verdict === 'Graze') {
    for (let s = 0; s < 4; s += 1) {
      pools.spawnCombatFx({
        priority: POOL_PRIORITY.NORMAL,
        maxLifeMs: 260 + rng.nextInt(0, 120),
        layer: 'front',
        shape: 'pixel',
        x: defSockets.hurtbox.x - 1 + (rng.next() - 0.5) * 4,
        y: defSockets.hurtbox.centerY + (rng.next() - 0.5) * 6,
        vx: -8 - rng.next() * 14,
        vy: -14 - rng.next() * 12,
        gravityPxPerSec2: -12,
        dragPerSec: 2.2,
        sizePx: s % 2 === 0 ? 2 : 1,
        colorHex: s % 2 === 0 ? '#9b93a8' : '#736c82',
      });
    }
  }
  if (weaponId === 'greatsword' && (verdict === 'Normal' || (verdict === 'Crit' && isFinalHit))) {
    spawnGroundDustFx(pools, rng, defenderHomeX - 10, FLOOR_Y, isFinalHit && verdict === 'Crit' ? 16 : 9, '#c6d4e1');
  } else if (weaponId === 'axe_2h' && verdict === 'Crit' && isFinalHit) {
    spawnGroundDustFx(pools, rng, defenderHomeX - 8, FLOOR_Y, 12, '#c6d4e1');
  }
  spawnDamageFloater(pools, defSockets.hurtbox.centerX, defSockets.head.y - 12, damage, verdict, hitIndex, totalHits, triggerLethalNow);
}

export function spawnWhiffFeedback(
  slashArcs: ActiveSlashEntry[],
  pools: RenderPools,
  attackerRig: SkeletonRig,
  weaponId: MeleeWeaponId,
): void {
  const hand = attackerRig.getSockets().hand_main;
  slashArcs.push({
    style: 'whiff_air', anchorMode: 'static', offsetY: 0, originX: hand.x + 8, originY: hand.y,
    facing: 1, aimElevationRad: 0, isCrit: false, radiusPx: Math.max(20, getWeaponById(weaponId).reachPx * 0.72),
    ageMs: 0, maxLifeMs: 110,
  });
  pools.spawnFloater({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: attackerRig.getRootX() + 18,
    y: attackerRig.getSockets().head.y - 12, vy: -22, text: 'WHIFF',
    colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function spawnDodgeFloater(
  pools: RenderPools,
  defenderHomeX: number,
  headY: number,
): void {
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST,
    maxLifeMs: 700,
    x: defenderHomeX + 6,
    y: headY - 14,
    vy: -22,
    text: 'DODGE',
    colorHex: '#dce6f5',
    outlineHex: INK_CONTOUR_HEX,
    dropShadowHex: INK_CONTOUR_HEX,
    variant: 'bold_5x7',
    scale: 1,
  });
}

export function findSpearRecoilHitIndex(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  script: ActionScript,
  firedHitIndices: ReadonlySet<number>,
  activeElapsed: number,
): number {
  if (weaponId !== 'spear' || (verdict !== 'Normal' && verdict !== 'Crit')) return -1;
  for (let i = 0; i < script.hits.length; i += 1) {
    const hit = script.hits[i];
    if (!hit || firedHitIndices.has(i)) continue;
    const cockStart = i === 0 ? 0 : Math.max(0, hit.t - 105);
    if (activeElapsed >= cockStart && activeElapsed < hit.t && (verdict === 'Normal' || i < script.hits.length - 1)) {
      return i;
    }
  }
  return -1;
}

export function spawnBacklashFeedback(
  pools: RenderPools,
  rng: SeededRng,
  attackerRig: SkeletonRig,
  damage: number,
): void {
  const atkTorso = attackerRig.getSockets().torso;
  spawnImpactSparksFx(pools, rng, atkTorso.x, atkTorso.y, 12, '#e03c4b', '#f2c14e', false);
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: attackerRig.getSockets().head.y - 14, vy: -30, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function resolveFinisherGlintAnchor(
  attackerRig: SkeletonRig,
  weaponId: MeleeWeaponId,
): { readonly x: number; readonly y: number } {
  const sockets = attackerRig.getSockets();
  if (weaponId === 'sword') {
    const f = attackerRig.getFacing();
    const hand = sockets.hand_main;
    if (hand.y <= sockets.head.y + 6) {
      return { x: hand.x - 8 * f, y: hand.y - 25 };
    }
    return { x: hand.x + 15 * f, y: hand.y - 16 };
  }
  const anchor = weaponId === 'gauntlets' ? sockets.shoulder_r : sockets.hand_main;
  return {
    x: anchor.x + (weaponId === 'gauntlets' ? 2 : weaponId === 'greatsword' ? 0 : 8),
    y: anchor.y + (weaponId === 'greatsword' || weaponId === 'axe_2h' ? -12 : -2),
  };
}

export function applyDefenderHitReaction(
  defenderRig: SkeletonRig,
  defenderHomeX: number,
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  hitIndex: number,
  isFinalHit: boolean,
  willBeDead: boolean,
  triggerLethalNow: boolean,
  hitDodged: boolean,
  idleIdx: number,
  flinch: FlinchTracker,
  launch: VerticalLaunchTracker,
  pools: RenderPools,
  rng: SeededRng,
): boolean {
  if (hitDodged) return false;
  if (weaponId === 'gauntlets' && verdict === 'Crit' && hitIndex === 3) {
    const profile = getLaunchProfile(defenderRig.getArchetypeId());
    flinch.remainingMs = 0;
    launch.active = true;
    launch.phase = 'air';
    launch.elapsedMs = 0;
    launch.airDurationMs = profile.airDurationMs;
    launch.peakHeightPx = profile.peakHeightPx;
    launch.postReturnWaitMs = 0;
    launch.standUpDurationMs = 185;
    launch.lethal = triggerLethalNow;
    defenderRig.setRootX(defenderHomeX);
    defenderRig.setCustomPose(evaluateDefenderReactionPose(defenderRig.getArchetypeId(), 'launch_air', idleIdx), 40);
    return false;
  }
  if (triggerLethalNow) {
    flinch.tier = 3;
    flinch.remainingMs = 0;
    defenderRig.setCustomPose(evaluateDefenderReactionPose(defenderRig.getArchetypeId(), 'death_reel', idleIdx), 30);
    return true;
  }
  const tier: 1 | 2 | 3 = verdict === 'Graze' ? 1 : (willBeDead || (verdict === 'Crit' && isFinalHit)) ? 3 : 2;
  flinch.tier = tier;
  flinch.remainingMs = tier === 3 ? 290 : tier === 2 ? 210 : 140;
  defenderRig.setCustomPose(evaluateDefenderReactionPose(defenderRig.getArchetypeId(), tier === 3 ? 'flinch3' : tier === 2 ? 'flinch2' : 'flinch1', idleIdx), 42);
  if (tier === 3) spawnGroundDustFx(pools, rng, defenderHomeX + 5, FLOOR_Y, 6, '#9b93a8');
  return false;
}

export interface SnapshotBuildParams {
  readonly lanePreset: LanePreset;
  readonly activeScript: ActionScript | null;
  readonly activeVerdict: MeleeVerdict | null;
  readonly actionRunning: boolean;
  readonly equipSwapRunning: boolean;
  readonly victoryFlourishRunning: boolean;
  readonly actionElapsedMs: number;
  readonly actionDurationMs: number;
  readonly dashX: number;
  readonly camera: BattleCameraSnapshot;
  readonly attackerRig: SkeletonRig;
  readonly defenderRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly defenderHomeX: number;
  readonly attackerWeapon: MeleeWeaponId;
  readonly defenderWeapon: MeleeWeaponId | null;
  readonly holsterWeapon: MeleeWeaponId | null;
  readonly attackerPerspective: WeaponPerspectiveState;
  readonly attackerCustomOrigin: { readonly x: number; readonly y: number } | null;
  readonly attackerSwingAngleRad: number;
  readonly attackerAimRad: number;
  readonly attackerHitFlashHex: string | null;
  readonly defenderHitFlashHex: string | null;
  readonly defenderFallen: boolean;
  readonly defenderLaunched: boolean;
  readonly defenderDroppedWeapon: DroppedWeaponState | null;
  readonly defenderDodgeGhosts: readonly DodgeGhostState[];
  readonly slashArcs: readonly ActiveSlashEntry[];
  readonly activeGlint: GlintEffectState | null;
  readonly equipGlint: EquipGlintState | null;
  readonly defenderHp: number;
  readonly defenderMaxHp: number;
  readonly dodgeStepCount: number;
  readonly lastDodgePoseKind: DefenderReactionKind | null;
  readonly deathBeat: DeathBeat;
  readonly triggeredGates: readonly TriggeredHitGateLog[];
}

export function resolveActionDashX(
  weaponId: MeleeWeaponId,
  verdict: MeleeVerdict,
  dashMs: number,
  attackerHomeX: number,
  defenderHomeX: number,
  fullDashX: number,
  defHurtboxFrontX: number,
): number {
  if (verdict === 'Backlash' || dashMs <= 0) return attackerHomeX;
  if (verdict === 'Graze') {
    return computeGrazeDashX({
      attackerHomeX,
      attackerFacing: 1,
      grazeTipOffsetPx: getWeaponById(weaponId).grazeTipOffsetPx,
      targetHurtboxFrontX: defHurtboxFrontX,
      targetFootX: defenderHomeX,
    });
  }
  if (verdict === 'Whiff') return attackerHomeX + (fullDashX - attackerHomeX) * 0.68;
  return fullDashX;
}

export function recordAttackerWeaponTip(
  trail: WeaponTipTrailBuffer,
  attackerRig: SkeletonRig,
  weaponId: MeleeWeaponId,
  aimRad: number,
  swingAngleRad: number,
  perspective: WeaponPerspectiveState,
  active: boolean,
): void {
  const sockets = attackerRig.getSockets();
  const hand = sockets.hand_main;
  let angleRad = hand.angleRad + aimRad + swingAngleRad;
  if (weaponId === 'greatsword' || weaponId === 'axe_2h') {
    angleRad = computeTwoHandPommelAxis(sockets.hand_main, sockets.hand_off, attackerRig.getFacing()).angleRad;
  } else if (weaponId === 'spear') {
    angleRad = -0.04 + aimRad;
  } else if (weaponId === 'sword') {
    angleRad = hand.angleRad - 0.55 + aimRad + swingAngleRad;
  }
  const tip = getWeaponTipWorld(weaponId, hand.x, hand.y, angleRad, attackerRig.getFacing(), perspective);
  trail.push(tip.x, tip.y, hand.x, hand.y, active);
}

export function buildBattleSceneSnapshot(p: SnapshotBuildParams): BattleSceneSnapshot {
  const arcs: ActiveSlashArc[] = p.slashArcs.map((a) => ({
    style: a.style, originX: a.originX, originY: a.originY, facing: a.facing,
    aimElevationRad: a.aimElevationRad, progress: a.maxLifeMs > 0 ? Math.min(1, a.ageMs / a.maxLifeMs) : 1,
    isCrit: a.isCrit, radiusPx: a.radiusPx, bladeLocked: true,
  }));
  return {
    lanePreset: p.lanePreset,
    activeScript: p.activeScript,
    activeVerdict: p.activeVerdict,
    actionRunning: p.actionRunning,
    equipSwapRunning: p.equipSwapRunning,
    victoryFlourishRunning: p.victoryFlourishRunning,
    actionElapsedMs: p.actionElapsedMs,
    actionDurationMs: p.actionDurationMs,
    dashX: p.dashX,
    camera: p.camera,
    cameraLeadX: p.camera.x,
    shakeOffsetX: p.camera.shakeX,
    shakeOffsetY: p.camera.shakeY,
    shakeAmplitudePx: p.camera.shakeAmplitudePx,
    attacker: {
      role: 'attacker', archetypeId: p.attackerRig.getArchetypeId(), facing: p.attackerRig.getFacing(),
      homeX: p.attackerHomeX, x: p.attackerRig.getRootX(), airborneLiftPx: p.attackerRig.getAirborneLiftPx(),
      collapseProgress: p.attackerRig.getCollapseProgress(), isFallen: false, frame: p.attackerRig.getSolvedFrame(),
      weaponId: p.attackerWeapon, holsterWeaponId: p.holsterWeapon === 'gauntlets' ? null : p.holsterWeapon,
      perspectiveState: p.attackerPerspective, customWeaponOrigin: p.attackerCustomOrigin,
      swingAngleOffsetRad: p.attackerSwingAngleRad, aimElevationRad: p.attackerAimRad,
      hitFlashHex: p.attackerHitFlashHex, droppedWeapon: null, dodgeGhosts: [],
    },
    defender: {
      role: 'defender', archetypeId: p.defenderRig.getArchetypeId(), facing: p.defenderRig.getFacing(),
      homeX: p.defenderHomeX, x: p.defenderRig.getRootX(), airborneLiftPx: p.defenderRig.getAirborneLiftPx(),
      collapseProgress: p.defenderRig.getCollapseProgress(), isFallen: p.defenderFallen,
      frame: p.defenderRig.getSolvedFrame(), weaponId: p.defenderDroppedWeapon ? null : p.defenderWeapon,
      holsterWeaponId: null, perspectiveState: p.defenderWeapon === 'gauntlets' ? 'fitted_gauntlet' : 'profile',
      customWeaponOrigin: null, swingAngleOffsetRad: 0, aimElevationRad: 0,
      hitFlashHex: p.defenderHitFlashHex, droppedWeapon: p.defenderDroppedWeapon,
      dodgeGhosts: p.defenderDodgeGhosts,
    },
    slashArcs: arcs, activeGlint: p.activeGlint, equipGlint: p.equipGlint,
    defenderHp: p.defenderHp, defenderMaxHp: p.defenderMaxHp,
    defenderLaunched: p.defenderLaunched,
    dodgeStepCount: p.dodgeStepCount, lastDodgePoseKind: p.lastDodgePoseKind,
    deathBeat: p.deathBeat, triggeredGates: [...p.triggeredGates],
  };
}
