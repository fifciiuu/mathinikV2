import {
  ARCHETYPE_SPECS,
  type JointPose,
  type SkeletonArchetypeId,
  clampJointPose,
  evaluateIdleFramePose,
} from './skeletons.ts';

export type DefenderReactionKind =
  | 'flinch1'
  | 'flinch2'
  | 'flinch3'
  | 'launch_air'
  | 'floor_down'
  | 'stand_up'
  | 'dodge_duck'
  | 'dodge_step'
  | 'dodge_sway'
  | 'dodge_weave'
  | 'death_reel'
  | 'death_kneel'
  | 'death_flat';

export function evaluateDefenderReactionPose(
  archetypeId: SkeletonArchetypeId,
  kind: DefenderReactionKind,
  idleFrameIndex: number,
): JointPose {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const base = evaluateIdleFramePose(archetypeId, idleFrameIndex);
  const scale = spec.torsoLengthPx / 12;

  if (kind === 'dodge_duck') {
    return clampJointPose({
      ...base,
      rootOffsetX: -1.6 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 3.8,
      torsoLeanRad: 0.24,
      headNodRad: 0.14,
      clothSwayBias: 1.6,
    }, spec);
  }

  if (kind === 'dodge_step') {
    return clampJointPose({
      ...base,
      rootOffsetX: -2.8 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 2.6,
      torsoLeanRad: -0.22,
      headNodRad: -0.1,
      clothSwayBias: 2.1,
    }, spec);
  }

  if (kind === 'dodge_sway') {
    return clampJointPose({
      ...base,
      rootOffsetX: -4.2 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 3.4,
      torsoLeanRad: -0.34,
      headNodRad: -0.2,
      clothSwayBias: 2.7,
    }, spec);
  }

  if (kind === 'dodge_weave') {
    return clampJointPose({
      ...base,
      rootOffsetX: -5.4 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 1.0,
      torsoLeanRad: -0.34,
      headNodRad: -0.3,
      frontShoulderRad: 0.72,
      frontElbowFlexRad: 1.72,
      backShoulderRad: 1.24,
      backElbowFlexRad: 1.56,
      frontFootOffsetX: -spec.stanceSpreadPx - 2.6,
      backFootOffsetX: spec.stanceSpreadPx + 1.8,
      clothSwayBias: 3.1,
    }, spec);
  }

  if (kind === 'death_reel') {
    return clampJointPose({
      ...base,
      rootOffsetX: -5.4 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 3.2,
      torsoLeanRad: -0.34,
      headNodRad: -0.32,
      frontShoulderRad: 0.92,
      frontElbowFlexRad: 0.54,
      backShoulderRad: 1.38,
      backElbowFlexRad: 0.62,
      clothSwayBias: 2.8,
    }, spec);
  }

  if (kind === 'death_kneel') {
    return clampJointPose({
      ...base,
      rootOffsetX: -2.6 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 4.6,
      torsoLeanRad: 0.36,
      headNodRad: 0.36,
      frontShoulderRad: 0.22,
      frontElbowFlexRad: 0.45,
      backShoulderRad: 0.48,
      backElbowFlexRad: 0.55,
      frontFootOffsetX: -spec.stanceSpreadPx - 2.2,
      backFootOffsetX: spec.stanceSpreadPx - 2.6,
      clothSwayBias: 0.5,
    }, spec);
  }

  if (kind === 'death_flat' || kind === 'floor_down') {
    return clampJointPose({
      ...base,
      rootOffsetX: -2.0 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 4.2,
      torsoLeanRad: 0.4,
      headNodRad: 0.34,
      frontShoulderRad: 0.34,
      frontElbowFlexRad: 0.52,
      backShoulderRad: 0.74,
      backElbowFlexRad: 0.48,
      clothSwayBias: 0.3,
    }, spec);
  }

  if (kind === 'flinch1') {
    return clampJointPose({
      ...base,
      rootOffsetX: -2.0 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 1.6,
      torsoLeanRad: -0.18,
      headNodRad: -0.16,
      clothSwayBias: 1.35,
    }, spec);
  }

  if (kind === 'flinch2') {
    return clampJointPose({
      ...base,
      rootOffsetX: -3.5 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 2.8,
      torsoLeanRad: -0.28,
      headNodRad: -0.24,
      frontShoulderRad: 0.42,
      frontElbowFlexRad: 1.58,
      backShoulderRad: 0.88,
      backElbowFlexRad: 1.38,
      clothSwayBias: 2.0,
    }, spec);
  }

  if (kind === 'flinch3') {
    return clampJointPose({
      ...base,
      rootOffsetX: -5.2 * scale,
      pelvisDropPx: spec.isFloating ? 0 : 4.0,
      torsoLeanRad: -0.34,
      headNodRad: -0.32,
      frontShoulderRad: 0.65,
      frontElbowFlexRad: 1.24,
      backShoulderRad: 1.18,
      backElbowFlexRad: 1.04,
      frontFootOffsetX: -spec.stanceSpreadPx - 2.4,
      backFootOffsetX: spec.stanceSpreadPx - 1.4,
      clothSwayBias: 2.65,
    }, spec);
  }

  if (kind === 'launch_air') {
    return clampJointPose({
      ...base,
      rootOffsetX: -1.4 * scale,
      pelvisDropPx: 0,
      torsoLeanRad: -0.34,
      headNodRad: -0.32,
      frontShoulderRad: 1.85,
      frontElbowFlexRad: 0.48,
      backShoulderRad: 1.72,
      backElbowFlexRad: 0.56,
      frontFootOffsetX: -spec.stanceSpreadPx + 1.8,
      backFootOffsetX: spec.stanceSpreadPx - 1.5,
      clothSwayBias: 2.4,
    }, spec);
  }

  return clampJointPose({
    ...base,
    rootOffsetX: -0.8 * scale,
    pelvisDropPx: spec.isFloating ? 0 : 2.8,
    torsoLeanRad: 0.24,
    headNodRad: 0.1,
    frontShoulderRad: 0.16,
    frontElbowFlexRad: 1.12,
    backShoulderRad: 0.58,
    backElbowFlexRad: 1.1,
    clothSwayBias: 0.5,
  }, spec);
}
