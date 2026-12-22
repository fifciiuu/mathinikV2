import { FLOOR_Y } from './compositor.ts';
import { solveTwoBoneIK } from './ik_solver.ts';
import { ARCHETYPE_SPECS } from './skeleton_specs.ts';
import {
  type ArchetypeProportions,
  type ClothNode,
  type FacingDirection,
  IDLE_FRAME_COUNT,
  IDLE_FRAME_DURATION_MS,
  type JointPose,
  type SkeletonArchetypeId,
  type SkeletonIKOverride,
  type SkeletonPoseId,
  type SkeletonSockets,
  type SolvedLegChain,
  type SolvedLimbChain,
  type SolvedSkeletonFrame,
} from './skeleton_types.ts';

export { ARCHETYPE_SPECS } from './skeleton_specs.ts';

const TAU = Math.PI * 2;

function clampScalar(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function get12FpsFrameIndex(simTimeMs: number): number {
  const safeMs = Number.isFinite(simTimeMs) && simTimeMs >= 0 ? simTimeMs : 0;
  return Math.floor(safeMs / IDLE_FRAME_DURATION_MS) % IDLE_FRAME_COUNT;
}

export function get12FpsTickCounter(simTimeMs: number): number {
  const safeMs = Number.isFinite(simTimeMs) && simTimeMs >= 0 ? simTimeMs : 0;
  return Math.floor(safeMs / IDLE_FRAME_DURATION_MS);
}

function pointToSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clampScalar(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// Clamps shoulder/elbow joint angles and pushes forearm clear of head radius so limbs never clip
export function clampJointPose(pose: JointPose, spec: ArchetypeProportions): JointPose {
  const c = spec.clamps;
  const torsoLeanRad = clampScalar(pose.torsoLeanRad, c.torsoLean.minRad, c.torsoLean.maxRad);
  const headNodRad = clampScalar(pose.headNodRad, c.headNod.minRad, c.headNod.maxRad);
  let frontShoulderRad = clampScalar(pose.frontShoulderRad, c.frontShoulder.minRad, c.frontShoulder.maxRad);
  let frontElbowFlexRad = clampScalar(pose.frontElbowFlexRad, c.frontElbowFlex.minRad, c.frontElbowFlex.maxRad);
  const backShoulderRad = clampScalar(pose.backShoulderRad, c.backShoulder.minRad, c.backShoulder.maxRad);
  const backElbowFlexRad = clampScalar(pose.backElbowFlexRad, c.backElbowFlex.minRad, c.backElbowFlex.maxRad);

  const pelvisY = -spec.pelvisHeightPx + pose.pelvisDropPx - (spec.isFloating ? spec.hoverBasePx + pose.hoverOffsetPx : 0);
  const chestX = pose.rootOffsetX + Math.sin(torsoLeanRad) * spec.torsoLengthPx;
  const chestY = pelvisY - Math.cos(torsoLeanRad) * spec.torsoLengthPx;
  const headReach = spec.neckLengthPx + spec.headRyPx;
  const headX = chestX + Math.sin(torsoLeanRad * 0.5 + headNodRad) * headReach;
  const headY = chestY - Math.cos(torsoLeanRad * 0.5 + headNodRad) * headReach;

  const shX = chestX + spec.shoulderRearOffsetX;
  const shY = chestY + spec.shoulderOffsetY;
  const elX = shX + Math.sin(frontShoulderRad) * spec.upperArmLengthPx;
  const elY = shY + Math.cos(frontShoulderRad) * spec.upperArmLengthPx;
  const foreAng = frontShoulderRad + frontElbowFlexRad;
  const haX = elX + Math.sin(foreAng) * spec.foreArmLengthPx;
  const haY = elY + Math.cos(foreAng) * spec.foreArmLengthPx;

  if (pointToSegmentDistance(headX, headY, elX, elY, haX, haY) < c.headClearancePx) {
    frontElbowFlexRad = clampScalar(frontElbowFlexRad - 0.45, c.frontElbowFlex.minRad, c.frontElbowFlex.maxRad);
    if (frontShoulderRad > 1.45) frontShoulderRad = 1.45;
  }

  return {
    rootOffsetX: pose.rootOffsetX,
    pelvisDropPx: pose.pelvisDropPx,
    hoverOffsetPx: pose.hoverOffsetPx,
    torsoLeanRad,
    headNodRad,
    frontShoulderRad,
    frontElbowFlexRad,
    backShoulderRad,
    backElbowFlexRad,
    frontFootOffsetX: pose.frontFootOffsetX,
    backFootOffsetX: pose.backFootOffsetX,
    clothSwayBias: pose.clothSwayBias,
  };
}

export function evaluateIdleFramePose(archetypeId: SkeletonArchetypeId, frameIndex: number): JointPose {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const idx = ((frameIndex % IDLE_FRAME_COUNT) + IDLE_FRAME_COUNT) % IDLE_FRAME_COUNT;
  const phase = (idx / IDLE_FRAME_COUNT) * TAU;
  const s1 = Math.sin(phase);
  const c1 = Math.cos(phase);
  const s2 = Math.sin(phase * 2);

  if (archetypeId === 'FloatingCaster') {
    return clampJointPose({
      rootOffsetX: c1 * 0.6, pelvisDropPx: 0, hoverOffsetPx: s1 * 2.5,
      torsoLeanRad: 0.06 + s1 * 0.035, headNodRad: -0.02 + c1 * 0.04,
      frontShoulderRad: 0.28 + s1 * 0.08, frontElbowFlexRad: 1.56 - s1 * 0.08,
      backShoulderRad: 0.56 - c1 * 0.08, backElbowFlexRad: 1.46 + s1 * 0.07,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.85 + c1 * 0.35,
    }, spec);
  }

  if (archetypeId === 'ClockworkConstruct') {
    const ratchet = idx === 0 || idx === 4 ? 1.1 : idx === 2 || idx === 6 ? -0.8 : 0.2;
    return clampJointPose({
      rootOffsetX: 0, pelvisDropPx: Math.max(0, ratchet * 0.7), hoverOffsetPx: 0,
      torsoLeanRad: 0.08 + ratchet * 0.02, headNodRad: ratchet * 0.03,
      frontShoulderRad: -0.14 + s1 * 0.05, frontElbowFlexRad: 1.12 + ratchet * 0.05,
      backShoulderRad: 0.34 + c1 * 0.05, backElbowFlexRad: 0.78 - ratchet * 0.04,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.55,
    }, spec);
  }

  if (archetypeId === 'HeavyBrute') {
    return clampJointPose({
      rootOffsetX: s1 * 0.4, pelvisDropPx: (1 - c1) * 0.95, hoverOffsetPx: 0,
      torsoLeanRad: 0.16 + s1 * 0.04, headNodRad: 0.09 - s1 * 0.035,
      frontShoulderRad: -0.2 + s1 * 0.06, frontElbowFlexRad: 0.74 + c1 * 0.05,
      backShoulderRad: 0.3 + s1 * 0.05, backElbowFlexRad: 0.58 - c1 * 0.05,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.5,
    }, spec);
  }

  if (archetypeId === 'ColossalPinnacle') {
    return clampJointPose({
      rootOffsetX: 0, pelvisDropPx: (1 - c1) * 0.75, hoverOffsetPx: 0,
      torsoLeanRad: 0.04 + s1 * 0.025, headNodRad: 0.03 + c1 * 0.025,
      frontShoulderRad: -0.12 + s1 * 0.05, frontElbowFlexRad: 0.78 - s1 * 0.04,
      backShoulderRad: 0.3 + c1 * 0.04, backElbowFlexRad: 1.56 + s1 * 0.05,
      frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
      clothSwayBias: s1 * 0.95 + s2 * 0.2,
    }, spec);
  }

  return clampJointPose({
    rootOffsetX: s1 * 0.35, pelvisDropPx: (1 - c1) * 0.85, hoverOffsetPx: 0,
    torsoLeanRad: 0.09 + s1 * 0.035, headNodRad: 0.02 - s1 * 0.03,
    frontShoulderRad: -0.22 + s1 * 0.06, frontElbowFlexRad: 1.24 + c1 * 0.05,
    backShoulderRad: 0.38 - s1 * 0.05, backElbowFlexRad: 1.52 - c1 * 0.04,
    frontFootOffsetX: -spec.stanceSpreadPx, backFootOffsetX: spec.stanceSpreadPx,
    clothSwayBias: s1 * 0.7 + s2 * 0.18,
  }, spec);
}

export function evaluateTargetPose(
  archetypeId: SkeletonArchetypeId,
  poseId: SkeletonPoseId,
  idleFrameIndex: number,
): JointPose {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const idle = evaluateIdleFramePose(archetypeId, idleFrameIndex);
  if (poseId === 'idle') return idle;
  const scaleReach = spec.torsoLengthPx / 14;

  if (poseId === 'windup') {
    return clampJointPose({
      rootOffsetX: -3.4 * scaleReach,
      pelvisDropPx: spec.isFloating ? 0 : 2.8,
      hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx + 2.2 : 0,
      torsoLeanRad: -0.27,
      headNodRad: -0.08,
      frontShoulderRad: -0.78,
      frontElbowFlexRad: 1.86,
      backShoulderRad: 0.62,
      backElbowFlexRad: 1.48,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.8,
      backFootOffsetX: spec.stanceSpreadPx - 1.2,
      clothSwayBias: 1.65,
    }, spec);
  }

  if (poseId === 'strike') {
    return clampJointPose({
      rootOffsetX: 5.0 * scaleReach,
      pelvisDropPx: spec.isFloating ? 0 : 3.0,
      hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx - 1.2 : 0,
      torsoLeanRad: 0.35,
      headNodRad: 0.1,
      frontShoulderRad: 1.42,
      frontElbowFlexRad: 0.2,
      backShoulderRad: 0.2,
      backElbowFlexRad: 1.86,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.8,
      backFootOffsetX: spec.stanceSpreadPx + 3.4,
      clothSwayBias: -2.35,
    }, spec);
  }

  if (poseId === 'poke') {
    return clampJointPose({
      rootOffsetX: 2.8 * scaleReach,
      pelvisDropPx: spec.isFloating ? 0 : 1.5,
      hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx + 1.0 : 0,
      torsoLeanRad: 0.22,
      headNodRad: 0.05,
      frontShoulderRad: 1.24,
      frontElbowFlexRad: 0.32,
      backShoulderRad: 0.44,
      backElbowFlexRad: 1.58,
      frontFootOffsetX: -spec.stanceSpreadPx,
      backFootOffsetX: spec.stanceSpreadPx + 2.0,
      clothSwayBias: -1.45,
    }, spec);
  }

  return clampJointPose({
    rootOffsetX: -3.6 * scaleReach,
    pelvisDropPx: spec.isFloating ? 0 : 2.6,
    hoverOffsetPx: spec.isFloating ? idle.hoverOffsetPx - 1.8 : 0,
    torsoLeanRad: -0.3,
    headNodRad: -0.24,
    frontShoulderRad: 0.38,
    frontElbowFlexRad: 1.56,
    backShoulderRad: 0.88,
    backElbowFlexRad: 1.36,
    frontFootOffsetX: -spec.stanceSpreadPx - 2.0,
    backFootOffsetX: spec.stanceSpreadPx - 0.8,
    clothSwayBias: 1.95,
  }, spec);
}

export function blendJointPoses(
  fromPose: JointPose,
  toPose: JointPose,
  rawAlpha: number,
  spec: ArchetypeProportions,
): JointPose {
  const t = clampScalar(rawAlpha, 0, 1);
  // Smooth weighted cubic ease matching medieval inertia
  const e = 1 - (1 - t) * (1 - t) * (1 - t);
  const lerp = (a: number, b: number): number => a + (b - a) * e;

  return clampJointPose({
    rootOffsetX: lerp(fromPose.rootOffsetX, toPose.rootOffsetX),
    pelvisDropPx: lerp(fromPose.pelvisDropPx, toPose.pelvisDropPx),
    hoverOffsetPx: lerp(fromPose.hoverOffsetPx, toPose.hoverOffsetPx),
    torsoLeanRad: lerp(fromPose.torsoLeanRad, toPose.torsoLeanRad),
    headNodRad: lerp(fromPose.headNodRad, toPose.headNodRad),
    frontShoulderRad: lerp(fromPose.frontShoulderRad, toPose.frontShoulderRad),
    frontElbowFlexRad: lerp(fromPose.frontElbowFlexRad, toPose.frontElbowFlexRad),
    backShoulderRad: lerp(fromPose.backShoulderRad, toPose.backShoulderRad),
    backElbowFlexRad: lerp(fromPose.backElbowFlexRad, toPose.backElbowFlexRad),
    frontFootOffsetX: lerp(fromPose.frontFootOffsetX, toPose.frontFootOffsetX),
    backFootOffsetX: lerp(fromPose.backFootOffsetX, toPose.backFootOffsetX),
    clothSwayBias: lerp(fromPose.clothSwayBias, toPose.clothSwayBias),
  }, spec);
}

function solveArmChain(
  shoulderX: number,
  shoulderY: number,
  upperLen: number,
  foreLen: number,
  shoulderRad: number,
  elbowFlexRad: number,
): SolvedLimbChain {
  const elbowX = shoulderX + Math.sin(shoulderRad) * upperLen;
  const elbowY = shoulderY + Math.cos(shoulderRad) * upperLen;
  const foreAngleRad = shoulderRad + elbowFlexRad;
  return {
    shoulderX,
    shoulderY,
    elbowX,
    elbowY,
    handX: elbowX + Math.sin(foreAngleRad) * foreLen,
    handY: elbowY + Math.cos(foreAngleRad) * foreLen,
    upperAngleRad: shoulderRad,
    foreAngleRad,
  };
}

function solveLegChain(
  hipX: number,
  hipY: number,
  ankleX: number,
  ankleY: number,
  thighLen: number,
  shinLen: number,
  kneeBendScale = 1,
): SolvedLegChain {
  const dx = ankleX - hipX;
  const dy = ankleY - hipY;
  const rawDist = Math.hypot(dx, dy);
  const dist = Math.min((thighLen + shinLen) * 0.994, Math.max(1, rawDist));
  const ux = dx / (rawDist || 1);
  const uy = dy / (rawDist || 1);
  const along = (thighLen * thighLen - shinLen * shinLen + dist * dist) / (2 * dist);
  const bendH = Math.sqrt(Math.max(0, thighLen * thighLen - along * along)) * kneeBendScale;
  const sign = uy >= 0 ? 1 : -1;
  return {
    hipX,
    hipY,
    kneeX: hipX + ux * along + uy * sign * bendH,
    kneeY: hipY + uy * along - ux * sign * bendH,
    ankleX,
    ankleY,
  };
}

function solveClothChain(
  anchorX: number,
  anchorY: number,
  segments: number,
  segLen: number,
  clothTick12Fps: number,
  swayBias: number,
  baseHangX: number,
): readonly ClothNode[] {
  const nodes: ClothNode[] = [{ x: anchorX, y: anchorY }];
  let x = anchorX;
  let y = anchorY;
  const wavePhase = ((clothTick12Fps % IDLE_FRAME_COUNT) / IDLE_FRAME_COUNT) * TAU;

  for (let i = 1; i <= segments; i += 1) {
    const ratio = i / segments;
    const flutter = Math.sin(wavePhase - i * 0.85) * (0.9 + ratio * 1.6);
    const clampedDx = clampScalar(baseHangX + (swayBias * 1.35 + flutter) * ratio, -segLen * 0.82, segLen * 0.82);
    x += clampedDx;
    y += Math.sqrt(Math.max(1, segLen * segLen - clampedDx * clampedDx));
    nodes.push({ x, y });
  }
  return nodes;
}

export function solveSkeletonFrame(
  archetypeId: SkeletonArchetypeId,
  pose: JointPose,
  rootX: number,
  floorY: number = FLOOR_Y,
  facing: FacingDirection = 1,
  simTimeMs = 0,
  airborneLiftPx = 0,
  collapseProgress = 0,
  ikOverride: SkeletonIKOverride | null = null,
): SolvedSkeletonFrame {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const clamped = clampJointPose(pose, spec);
  const idleFrameIndex = get12FpsFrameIndex(simTimeMs);
  const clothFrameIndex = get12FpsTickCounter(simTimeMs);
  const lift = Math.max(0, Number.isFinite(airborneLiftPx) ? airborneLiftPx : 0);
  const collapse = clampScalar(Number.isFinite(collapseProgress) ? collapseProgress : 0, 0, 1);

  const hoverY = spec.isFloating ? spec.hoverBasePx + clamped.hoverOffsetPx : 0;
  const collapseDrop = collapse * Math.max(0, spec.pelvisHeightPx - 4.5 + hoverY);
  const collapseLean = clamped.torsoLeanRad + collapse * (1.18 - clamped.torsoLeanRad);
  const collapseHead = clamped.headNodRad + collapse * (0.48 - clamped.headNodRad);

  const pelvisLocalX = clamped.rootOffsetX - collapse * 3.5;
  const pelvisLocalY = -spec.pelvisHeightPx + clamped.pelvisDropPx - hoverY - lift + collapseDrop;
  const chestLocalX = pelvisLocalX + Math.sin(collapseLean) * spec.torsoLengthPx;
  const chestLocalY = pelvisLocalY - Math.cos(collapseLean) * spec.torsoLengthPx;
  const neckLocalX = chestLocalX + Math.sin(collapseLean * 0.65) * spec.neckLengthPx;
  const neckLocalY = chestLocalY - Math.cos(collapseLean * 0.65) * spec.neckLengthPx;

  const headTilt = collapseLean * 0.45 + collapseHead;
  const headLocalX = neckLocalX + Math.sin(headTilt) * (spec.headRyPx * 0.82);
  const headLocalY = neckLocalY - Math.cos(headTilt) * (spec.headRyPx * 0.82);

  const frontShoulderX = chestLocalX + spec.shoulderRearOffsetX * (1 - collapse * 0.45);
  const frontShoulderY = chestLocalY + spec.shoulderOffsetY;
  const backShoulderX = chestLocalX + spec.shoulderFrontOffsetX * (1 - collapse * 0.45);
  const backShoulderY = chestLocalY + spec.shoulderOffsetY;

  const frontSh = clamped.frontShoulderRad * (1 - collapse) + 0.35 * collapse;
  const frontEl = clamped.frontElbowFlexRad * (1 - collapse) + 0.55 * collapse;
  const backSh = clamped.backShoulderRad * (1 - collapse) + 0.92 * collapse;
  const backEl = clamped.backElbowFlexRad * (1 - collapse) + 0.42 * collapse;

  let frontArmLocal = solveArmChain(frontShoulderX, frontShoulderY, spec.upperArmLengthPx, spec.foreArmLengthPx, frontSh, frontEl);
  let backArmLocal = solveArmChain(backShoulderX, backShoulderY, spec.upperArmLengthPx, spec.foreArmLengthPx, backSh, backEl);

  if (ikOverride && collapse < 0.01) {
    if (ikOverride.handMain) {
      frontArmLocal = solveTwoBoneIK({
        shoulderX: frontShoulderX,
        shoulderY: frontShoulderY,
        targetX: (ikOverride.handMain.worldX - rootX) * facing,
        targetY: ikOverride.handMain.worldY - floorY,
        upperLen: spec.upperArmLengthPx,
        foreLen: spec.foreArmLengthPx,
        options: {
          allowOverheadReach: ikOverride.handMain.allowOverheadReach ?? true,
          allowFullExtension: ikOverride.handMain.allowFullExtension ?? true,
          isBackArm: false,
        },
      }).limb;
    }
    if (ikOverride.handOff) {
      backArmLocal = solveTwoBoneIK({
        shoulderX: backShoulderX,
        shoulderY: backShoulderY,
        targetX: (ikOverride.handOff.worldX - rootX) * facing,
        targetY: ikOverride.handOff.worldY - floorY,
        upperLen: spec.upperArmLengthPx,
        foreLen: spec.foreArmLengthPx,
        options: {
          allowOverheadReach: ikOverride.handOff.allowOverheadReach ?? true,
          allowFullExtension: ikOverride.handOff.allowFullExtension ?? true,
          isBackArm: true,
        },
      }).limb;
    }
  }

  const ankleBaseY = (spec.isFloating ? -hoverY - 2 : -2) - lift;
  const frontLegLocal = solveLegChain(
    pelvisLocalX - spec.stanceSpreadPx * 0.56,
    pelvisLocalY + 1,
    clamped.frontFootOffsetX - collapse * 3.5,
    ankleBaseY,
    spec.thighLengthPx,
    spec.shinLengthPx,
    0.22 + collapse * 0.72,
  );
  const backLegLocal = solveLegChain(
    pelvisLocalX + spec.stanceSpreadPx * 0.46,
    pelvisLocalY + 1,
    clamped.backFootOffsetX - collapse * 2.0,
    ankleBaseY,
    spec.thighLengthPx,
    spec.shinLengthPx,
    0.85,
  );

  const backClothLocal = solveClothChain(chestLocalX - spec.torsoHalfWidthTopPx * 0.72, chestLocalY + 1.5, spec.clothSegments, spec.clothSegmentLenPx, clothFrameIndex, clamped.clothSwayBias * (1 - collapse * 0.8), -1.4 - collapse * 1.2);
  const frontStoleLocal = solveClothChain(pelvisLocalX + 1.2, pelvisLocalY + 1.0, Math.max(3, spec.clothSegments - 1), spec.clothSegmentLenPx * 0.76, clothFrameIndex + 2, clamped.clothSwayBias * 0.65 * (1 - collapse * 0.8), 0.3);

  const toWorldX = (lx: number): number => rootX + lx * facing;
  const toWorldY = (ly: number): number => floorY + ly;
  const toWorldScreenAngle = (ang: number): number => (facing === 1 ? ang : Math.PI - ang);
  const armDirAngle = (fromDownRad: number): number =>
    toWorldScreenAngle(Math.atan2(Math.cos(fromDownRad), Math.sin(fromDownRad)));

  const muzzleLocalX = frontArmLocal.handX + Math.sin(frontArmLocal.foreAngleRad) * spec.muzzleForwardPx;
  const muzzleLocalY = frontArmLocal.handY + Math.cos(frontArmLocal.foreAngleRad) * spec.muzzleForwardPx * 0.35;
  const torsoCenterLocalX = (pelvisLocalX + chestLocalX) * 0.5;
  const torsoCenterLocalY = (pelvisLocalY + chestLocalY) * 0.5;

  const hurtboxCenterWorldX = toWorldX(torsoCenterLocalX);
  const hurtboxWidth = spec.hurtboxHalfWidthPx * 2;
  const hurtboxHeight = Math.max(12, (spec.hurtboxHeightPx - clamped.pelvisDropPx) * (1 - collapse * 0.55));
  const hurtboxTopWorldY = floorY - hurtboxHeight - lift - (spec.isFloating ? hoverY * 0.4 : 0);

  const sockets: SkeletonSockets = {
    head: { x: toWorldX(headLocalX), y: toWorldY(headLocalY), angleRad: toWorldScreenAngle(headTilt) },
    torso: { x: toWorldX(torsoCenterLocalX), y: toWorldY(torsoCenterLocalY), angleRad: toWorldScreenAngle(collapseLean) },
    shoulder_l: { x: toWorldX(backShoulderX), y: toWorldY(backShoulderY), angleRad: armDirAngle(backArmLocal.upperAngleRad) },
    shoulder_r: { x: toWorldX(frontShoulderX), y: toWorldY(frontShoulderY), angleRad: armDirAngle(frontArmLocal.upperAngleRad) },
    hand_main: { x: toWorldX(frontArmLocal.handX), y: toWorldY(frontArmLocal.handY), angleRad: armDirAngle(frontArmLocal.foreAngleRad) },
    hand_off: { x: toWorldX(backArmLocal.handX), y: toWorldY(backArmLocal.handY), angleRad: armDirAngle(backArmLocal.foreAngleRad) },
    muzzle: { x: toWorldX(muzzleLocalX), y: toWorldY(muzzleLocalY), angleRad: armDirAngle(frontArmLocal.foreAngleRad) },
    back_holster: { x: toWorldX(chestLocalX + spec.holsterOffsetX), y: toWorldY(chestLocalY + spec.holsterOffsetY), angleRad: toWorldScreenAngle(spec.holsterAngleRad) },
    hurtbox: {
      x: hurtboxCenterWorldX - hurtboxWidth * 0.5,
      y: hurtboxTopWorldY,
      width: hurtboxWidth,
      height: hurtboxHeight,
      centerX: hurtboxCenterWorldX,
      centerY: hurtboxTopWorldY + hurtboxHeight * 0.5,
    },
    feet: { x: rootX, y: floorY, angleRad: facing === 1 ? 0 : Math.PI },
  };

  return {
    archetype: spec,
    rootX,
    floorY,
    facing,
    idleFrameIndex,
    clothFrameIndex,
    airborneLiftPx: lift,
    collapseProgress: collapse,
    pose: clamped,
    pelvisLocalX,
    pelvisLocalY,
    chestLocalX,
    chestLocalY,
    neckLocalX,
    neckLocalY,
    headLocalX,
    headLocalY,
    frontArmLocal,
    backArmLocal,
    frontLegLocal,
    backLegLocal,
    backClothLocal,
    frontStoleLocal,
    sockets,
  };
}
