import { FLOOR_Y, LOGICAL_WIDTH, PORTRAIT_CROP_WIDTH } from '../render/compositor.ts';
import {
  type DefenderReactionKind,
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
  evaluateMeleeStancePose,
} from '../render/melee_poses.ts';
import { ARCHETYPE_SPECS, type SkeletonRig } from '../render/skeletons.ts';
import type {
  DeathBeat,
  DodgeGhostState,
  DroppedWeaponState,
  LanePreset,
} from './battle_types.ts';

export const DODGE_GHOST_DECAY_MS = 220;
export const DODGE_STEP_INCREMENT_PX = 6;
export const DODGE_STEP_OFFSETS_PX = [6, 12, 18, 24] as const;
export const DODGE_WEAVE_HOP_PX = 4;
export const DODGE_ARENA_MARGIN_PX = 8;
export const DODGE_GLIDE_RETURN_MS = 210;

export const DEATH_FREEZE_MS = 260;
export const DEATH_REEL_MS = 240;
export const DEATH_KNEE_DROP_MS = 220;
export const DEATH_SLUMP_HANG_MS = 200;
export const DEATH_FLAT_FALL_MS = 230;
export const DEATH_SIM_COLLAPSE_MS = DEATH_REEL_MS + DEATH_KNEE_DROP_MS + DEATH_SLUMP_HANG_MS + DEATH_FLAT_FALL_MS;
export const DEATH_TOTAL_TRAGIC_MS = DEATH_FREEZE_MS + DEATH_SIM_COLLAPSE_MS;

export interface ProgressiveDodgeTracker {
  active: boolean;
  stepCount: number;
  lastHitIndex: number;
  lastPoseKind: DefenderReactionKind | null;
  fromOffsetX: number;
  targetOffsetX: number;
  currentOffsetX: number;
  stepElapsedMs: number;
  stepDurationMs: number;
  weaveHopActive: boolean;
  ghostsSpawnedThisStep: number;
  returning: boolean;
  returnElapsedMs: number;
}

export interface TragicCollapseTracker {
  active: boolean;
  elapsedMs: number;
  beat: DeathBeat;
  kneelDustFired: boolean;
  flatDustFired: boolean;
  lastPoseBeat: string;
}

export function createDodgeTracker(): ProgressiveDodgeTracker {
  return {
    active: false,
    stepCount: 0,
    lastHitIndex: -1,
    lastPoseKind: null,
    fromOffsetX: 0,
    targetOffsetX: 0,
    currentOffsetX: 0,
    stepElapsedMs: 0,
    stepDurationMs: 135,
    weaveHopActive: false,
    ghostsSpawnedThisStep: 0,
    returning: false,
    returnElapsedMs: 0,
  };
}

export function getArenaRightBound(lanePreset: LanePreset): number {
  return lanePreset === 'portrait'
    ? (LOGICAL_WIDTH + PORTRAIT_CROP_WIDTH) * 0.5
    : LOGICAL_WIDTH;
}

export function resolveDodgePoseForHit(hitIndex: number): DefenderReactionKind {
  if (hitIndex <= 0) return 'dodge_duck';
  if (hitIndex === 1) return 'dodge_step';
  if (hitIndex === 2) return 'dodge_sway';
  if (hitIndex === 3) return 'dodge_weave';
  return hitIndex % 2 === 1 ? 'dodge_weave' : 'dodge_sway';
}

export function createCollapseTracker(): TragicCollapseTracker {
  return {
    active: false,
    elapsedMs: 0,
    beat: 'none',
    kneelDustFired: false,
    flatDustFired: false,
    lastPoseBeat: '',
  };
}

export function pushDefenderDodgeGhost(
  rig: SkeletonRig,
  weaponId: MeleeWeaponId | null,
  ghosts: DodgeGhostState[],
  idx: number,
): void {
  const tints = ['#dce8f5', '#b8cae0', '#92a8c4'] as const;
  ghosts.push({
    frame: rig.getSolvedFrame(),
    weaponId,
    ageMs: 0,
    maxLifeMs: DODGE_GHOST_DECAY_MS,
    tintHex: tints[idx % tints.length] ?? '#c6d4e1',
  });
}

export function triggerProgressiveDodgeHit(
  dodge: ProgressiveDodgeTracker,
  rig: SkeletonRig,
  homeX: number,
  lanePreset: LanePreset,
  weaponId: MeleeWeaponId | null,
  ghosts: DodgeGhostState[],
  hitIndex: number,
  idleIdx: number,
): void {
  const safeIdx = Math.max(0, Math.floor(hitIndex));
  const rawStepOffset = (safeIdx + 1) * DODGE_STEP_INCREMENT_PX;
  const spec = ARCHETYPE_SPECS[rig.getArchetypeId()];
  const arenaRightBound = getArenaRightBound(lanePreset);
  const maxDefenderX = arenaRightBound - spec.hurtboxHalfWidthPx - DODGE_ARENA_MARGIN_PX;
  const maxEvadeOffset = Math.max(0, maxDefenderX - homeX);
  const stepOffset = Math.min(rawStepOffset, maxEvadeOffset);
  const poseKind = resolveDodgePoseForHit(safeIdx);

  dodge.active = true;
  dodge.returning = false;
  dodge.returnElapsedMs = 0;
  dodge.stepCount += 1;
  dodge.lastHitIndex = safeIdx;
  dodge.lastPoseKind = poseKind;
  dodge.fromOffsetX = dodge.currentOffsetX;
  dodge.targetOffsetX = stepOffset;
  dodge.stepElapsedMs = 0;
  dodge.stepDurationMs = 135;
  dodge.weaveHopActive = poseKind === 'dodge_weave';
  dodge.ghostsSpawnedThisStep = 1;

  pushDefenderDodgeGhost(rig, weaponId, ghosts, 0);
  rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), poseKind, idleIdx), 35);
}

export function stepProgressiveDodge(
  dodge: ProgressiveDodgeTracker,
  rig: SkeletonRig,
  homeX: number,
  weaponId: MeleeWeaponId | null,
  ghosts: DodgeGhostState[],
  attackerReturningHome: boolean,
  idleIdx: number,
  simDt: number,
): void {
  if (!dodge.active) return;

  if (!dodge.returning) {
    dodge.stepElapsedMs += simDt;
    const u = Math.min(1, dodge.stepElapsedMs / Math.max(1, dodge.stepDurationMs));
    const eased = 1 - (1 - u) * (1 - u);
    dodge.currentOffsetX = dodge.fromOffsetX + (dodge.targetOffsetX - dodge.fromOffsetX) * eased;
    rig.setRootX(homeX + dodge.currentOffsetX);
    rig.setAirborneLiftPx(dodge.weaveHopActive && u < 1 ? Math.sin(u * Math.PI) * DODGE_WEAVE_HOP_PX : 0);

    if (dodge.ghostsSpawnedThisStep === 1 && dodge.stepElapsedMs >= 38) {
      pushDefenderDodgeGhost(rig, weaponId, ghosts, 1);
      dodge.ghostsSpawnedThisStep = 2;
    } else if (dodge.ghostsSpawnedThisStep === 2 && dodge.stepElapsedMs >= 78) {
      pushDefenderDodgeGhost(rig, weaponId, ghosts, 2);
      dodge.ghostsSpawnedThisStep = 3;
    }

    if (attackerReturningHome && u >= 0.8) {
      dodge.returning = true;
      dodge.weaveHopActive = false;
      dodge.returnElapsedMs = 0;
      dodge.fromOffsetX = dodge.currentOffsetX;
      rig.setAirborneLiftPx(0);
      if (weaponId) rig.setCustomPose(evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx), 75);
      else rig.setPose('idle', { blendMs: 75 });
    }
    return;
  }

  dodge.returnElapsedMs += simDt;
  const ru = Math.min(1, dodge.returnElapsedMs / DODGE_GLIDE_RETURN_MS);
  const easedReturn = 1 - (1 - ru) * (1 - ru);
  dodge.currentOffsetX = dodge.fromOffsetX * (1 - easedReturn);
  rig.setRootX(homeX + dodge.currentOffsetX);
  rig.setAirborneLiftPx(0);
  if (ru >= 1) {
    dodge.active = false;
    dodge.currentOffsetX = 0;
    rig.setRootX(homeX);
  }
}

export function stepTragicCollapse(
  collapse: TragicCollapseTracker,
  rig: SkeletonRig,
  homeX: number,
  idleIdx: number,
  simDt: number,
  onGroundDust: (x: number, count: number, colorHex: string) => void,
  onCameraShake: (ampPx: number, durationMs: number) => void,
): void {
  if (!collapse.active) return;
  collapse.elapsedMs += simDt;
  const t = collapse.elapsedMs;
  const reelEnd = DEATH_REEL_MS;
  const kneeEnd = reelEnd + DEATH_KNEE_DROP_MS;
  const hangEnd = kneeEnd + DEATH_SLUMP_HANG_MS;

  if (t < reelEnd) {
    collapse.beat = 'reel';
    const u = t / reelEnd;
    rig.setRootX(homeX + Math.sin(u * Math.PI * 0.5) * 6);
    rig.setCollapseProgress(u * 0.12);
    if (collapse.lastPoseBeat !== 'reel') {
      collapse.lastPoseBeat = 'reel';
      rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), 'death_reel', idleIdx), 45);
    }
    return;
  }

  if (t < kneeEnd) {
    collapse.beat = 'kneel_hang';
    const u = (t - reelEnd) / DEATH_KNEE_DROP_MS;
    const eased = u * u;
    rig.setRootX(homeX + 6 - u * 1.5);
    rig.setCollapseProgress(0.12 + eased * 0.36);
    if (collapse.lastPoseBeat !== 'kneel') {
      collapse.lastPoseBeat = 'kneel';
      rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), 'death_kneel', idleIdx), 70);
    }
    if (!collapse.kneelDustFired && u >= 0.85) {
      collapse.kneelDustFired = true;
      onGroundDust(homeX + 4, 6, '#9b93a8');
    }
    return;
  }

  if (t < hangEnd) {
    collapse.beat = 'kneel_hang';
    const hangU = (t - kneeEnd) / DEATH_SLUMP_HANG_MS;
    const tremor = Math.sin(hangU * Math.PI * 6) * 0.55;
    rig.setRootX(homeX + 4.5 + tremor);
    rig.setCollapseProgress(0.48 + hangU * 0.04);
    return;
  }

  collapse.beat = 'flat';
  const fallU = Math.min(1, (t - hangEnd) / DEATH_FLAT_FALL_MS);
  const easedFall = fallU * fallU;
  rig.setRootX(homeX + 4.5 + easedFall * 2.5);
  rig.setCollapseProgress(0.52 + easedFall * 0.48);
  if (collapse.lastPoseBeat !== 'flat') {
    collapse.lastPoseBeat = 'flat';
    rig.setCustomPose(evaluateDefenderReactionPose(rig.getArchetypeId(), 'death_flat', idleIdx), 65);
  }
  if (!collapse.flatDustFired && fallU >= 0.92) {
    collapse.flatDustFired = true;
    onGroundDust(homeX + 6, 14, '#c6d4e1');
    onCameraShake(3, 120);
  }
}

export function stepDroppedWeaponPhysics(
  dw: DroppedWeaponState | null,
  simDt: number,
  onBounce: (x: number) => void,
): DroppedWeaponState | null {
  if (!dw || dw.settled) return dw;
  const dtSec = simDt * 0.001;
  const ny = dw.y + dw.vy * dtSec;
  const nx = dw.x + dw.vx * dtSec;
  const nvy = dw.vy + 420 * dtSec;
  const restY = FLOOR_Y - 2;
  if (ny >= restY) {
    if (dw.bounceCount < 1 && Math.abs(nvy) > 36) {
      onBounce(nx);
      return {
        ...dw,
        x: nx,
        y: restY,
        vx: dw.vx * 0.48,
        vy: -Math.max(46, Math.abs(nvy) * 0.34),
        angleRad: dw.angleRad * 0.35,
        bounceCount: dw.bounceCount + 1,
        settled: false,
      };
    }
    return {
      ...dw,
      x: nx,
      y: restY,
      vx: 0,
      vy: 0,
      angleRad: 0.04,
      settled: true,
    };
  }
  return {
    ...dw,
    x: nx,
    y: ny,
    vy: nvy,
    angleRad: dw.angleRad + (0.04 - dw.angleRad) * Math.min(1, dtSec * 4.2),
  };
}

export function stepDodgeGhosts(ghosts: DodgeGhostState[], simDt: number): void {
  for (let i = ghosts.length - 1; i >= 0; i -= 1) {
    const g = ghosts[i];
    if (!g) continue;
    if (g.ageMs + simDt >= g.maxLifeMs) ghosts.splice(i, 1);
    else ghosts[i] = { ...g, ageMs: g.ageMs + simDt };
  }
}

export function beginTragicCollapse(
  collapse: TragicCollapseTracker,
  rig: SkeletonRig,
  defenderWeapon: MeleeWeaponId | null,
  currentDropped: DroppedWeaponState | null,
): DroppedWeaponState | null {
  if (collapse.active) return currentDropped;
  collapse.active = true;
  collapse.elapsedMs = 0;
  collapse.beat = 'reel';
  if (defenderWeapon && !currentDropped) {
    const hand = rig.getSockets().hand_main;
    return {
      weaponId: defenderWeapon,
      x: hand.x,
      y: hand.y,
      vx: 22,
      vy: -58,
      angleRad: -0.35,
      facing: -1,
      bounceCount: 0,
      settled: false,
    };
  }
  return currentDropped;
}
