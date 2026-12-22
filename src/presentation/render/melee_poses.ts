import {
  ARCHETYPE_SPECS,
  IDLE_FRAME_COUNT,
  type JointPose,
  type SkeletonArchetypeId,
  clampJointPose,
  evaluateIdleFramePose,
} from './skeletons.ts';

export {
  type DefenderReactionKind,
  evaluateDefenderReactionPose,
} from './reaction_poses.ts';

export const MELEE_WEAPON_IDS = [
  'sword',
  'axe_2h',
  'greatsword',
  'spear',
  'gauntlets',
] as const;

export type MeleeWeaponId = (typeof MELEE_WEAPON_IDS)[number];

export type MeleePosePhase =
  | 'idle'
  | 'windup'
  | 'dash'
  | 'recoil_cock'
  | 'strike'
  | 'follow_through'
  | 'glint'
  | 'whiff'
  | 'graze'
  | 'backlash'
  | 'victory_flourish'
  | 'backhop_crouch'
  | 'backhop_air'
  | 'backhop_land'
  | 'equip_stow'
  | 'equip_draw'
  | 'gauntlet_equip'
  | 'gauntlet_unequip';

export interface MeleePoseRequest {
  readonly archetypeId: SkeletonArchetypeId;
  readonly weaponId: MeleeWeaponId;
  readonly phase: MeleePosePhase;
  readonly idleFrameIndex: number;
  readonly isCrit?: boolean | undefined;
  readonly hitIndex?: number | undefined;
  readonly aimElevationRad?: number | undefined;
}

const TAU = Math.PI * 2;

export function isMeleeWeaponId(id: string): id is MeleeWeaponId {
  return (
    id === 'sword' ||
    id === 'axe_2h' ||
    id === 'greatsword' ||
    id === 'spear' ||
    id === 'gauntlets'
  );
}

export function evaluateMeleeStancePose(
  archetypeId: SkeletonArchetypeId,
  weaponId: MeleeWeaponId,
  frameIndex: number,
): JointPose {
  const spec = ARCHETYPE_SPECS[archetypeId];
  const base = evaluateIdleFramePose(archetypeId, frameIndex);
  const idx = ((frameIndex % IDLE_FRAME_COUNT) + IDLE_FRAME_COUNT) % IDLE_FRAME_COUNT;
  const breath = Math.sin((idx / IDLE_FRAME_COUNT) * TAU);

  if (weaponId === 'sword') {
    return clampJointPose({
      ...base,
      pelvisDropPx: base.pelvisDropPx + (spec.isFloating ? 0 : 0.8),
      torsoLeanRad: base.torsoLeanRad + 0.04,
      frontShoulderRad: -0.18 + breath * 0.05,
      frontElbowFlexRad: 1.24 - breath * 0.04,
      backShoulderRad: 0.28 - breath * 0.03,
      backElbowFlexRad: 0.42 + breath * 0.04,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.0,
      backFootOffsetX: spec.stanceSpreadPx + 0.8,
    }, spec);
  }

  if (weaponId === 'axe_2h') {
    return clampJointPose({
      ...base,
      pelvisDropPx: base.pelvisDropPx + (spec.isFloating ? 0 : 1.1),
      torsoLeanRad: base.torsoLeanRad + 0.08,
      frontShoulderRad: 1.54 + breath * 0.04,
      frontElbowFlexRad: 0.45 - breath * 0.04,
      backShoulderRad: 0.2 + breath * 0.03,
      backElbowFlexRad: 1.85 - breath * 0.03,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.5,
      backFootOffsetX: spec.stanceSpreadPx + 1.3,
    }, spec);
  }

  if (weaponId === 'greatsword') {
    return clampJointPose({
      ...base,
      pelvisDropPx: base.pelvisDropPx + (spec.isFloating ? 0 : 2.0),
      torsoLeanRad: 0.14 + breath * 0.025,
      headNodRad: 0.04 - breath * 0.02,
      frontShoulderRad: 0.22 + breath * 0.03,
      frontElbowFlexRad: 0.14 - breath * 0.02,
      backShoulderRad: 0.2 + breath * 0.02,
      backElbowFlexRad: 0.45 - breath * 0.03,
      frontFootOffsetX: -spec.stanceSpreadPx - 2.4,
      backFootOffsetX: spec.stanceSpreadPx + 2.2,
    }, spec);
  }

  if (weaponId === 'spear') {
    return clampJointPose({
      ...base,
      pelvisDropPx: base.pelvisDropPx + (spec.isFloating ? 0 : 0.9),
      torsoLeanRad: base.torsoLeanRad + 0.06,
      frontShoulderRad: -0.34 + breath * 0.04,
      frontElbowFlexRad: 1.32 - breath * 0.03,
      backShoulderRad: 1.18 + breath * 0.05,
      backElbowFlexRad: 0.52 - breath * 0.04,
      frontFootOffsetX: -spec.stanceSpreadPx - 1.3,
      backFootOffsetX: spec.stanceSpreadPx + 1.7,
    }, spec);
  }

  return clampJointPose({
    ...base,
    pelvisDropPx: base.pelvisDropPx + (spec.isFloating ? 0 : 1.6),
    torsoLeanRad: base.torsoLeanRad + 0.1,
    headNodRad: 0.06 - breath * 0.02,
    frontShoulderRad: 0.36 + breath * 0.05,
    frontElbowFlexRad: 1.74 - breath * 0.05,
    backShoulderRad: 1.02 - breath * 0.05,
    backElbowFlexRad: 1.72 + breath * 0.04,
    frontFootOffsetX: -spec.stanceSpreadPx - 1.4,
    backFootOffsetX: spec.stanceSpreadPx + 1.4,
  }, spec);
}

export function evaluateMeleeActionPose(req: MeleePoseRequest): JointPose {
  const spec = ARCHETYPE_SPECS[req.archetypeId];
  const stance = evaluateMeleeStancePose(req.archetypeId, req.weaponId, req.idleFrameIndex);
  if (req.phase === 'idle') return stance;

  const scale = spec.torsoLengthPx / 12;
  const aimUp = Math.max(-0.65, Math.min(0.2, req.aimElevationRad ?? 0));
  const hitIdx = req.hitIndex ?? 0;
  const p = (over: Partial<JointPose>): JointPose => clampJointPose({ ...stance, ...over }, spec);
  const drop = (v: number): number => (spec.isFloating ? 0 : v);

  if (req.phase === 'equip_stow') {
    const h = req.weaponId === 'greatsword';
    return p({ rootOffsetX: -1.4 * scale, pelvisDropPx: drop(h ? 3.0 : 1.8), torsoLeanRad: h ? -0.14 : -0.06, frontShoulderRad: 1.88, frontElbowFlexRad: 0.92, backShoulderRad: 0.42, backElbowFlexRad: 1.15, clothSwayBias: 1.2 });
  }
  if (req.phase === 'equip_draw') {
    const h = req.weaponId === 'greatsword';
    return p({ rootOffsetX: 1.4 * scale, pelvisDropPx: drop(h ? 2.6 : 1.4), torsoLeanRad: h ? 0.16 : 0.1, frontShoulderRad: h ? 0.56 : 1.18, frontElbowFlexRad: h ? 0.32 : 0.65, backShoulderRad: h ? 0.42 : 0.55, backElbowFlexRad: h ? 0.68 : 0.85, clothSwayBias: -1.1 });
  }
  if (req.phase === 'gauntlet_equip') {
    return p({ rootOffsetX: 1.2 * scale, pelvisDropPx: drop(2.8), torsoLeanRad: 0.18, headNodRad: 0.1, frontShoulderRad: 0.72, frontElbowFlexRad: 1.28, backShoulderRad: 0.68, backElbowFlexRad: 1.45, clothSwayBias: -0.9 });
  }
  if (req.phase === 'gauntlet_unequip') {
    return p({ rootOffsetX: -1.2 * scale, pelvisDropPx: drop(1.8), torsoLeanRad: -0.08, frontShoulderRad: 0.12, frontElbowFlexRad: 0.25, backShoulderRad: 0.32, backElbowFlexRad: 0.3, clothSwayBias: 0.8 });
  }

  if (req.phase === 'dash') {
    if (req.weaponId === 'greatsword') {
      return p({ rootOffsetX: 3.4 * scale, pelvisDropPx: drop(3.4), torsoLeanRad: 0.24, headNodRad: 0.06, frontShoulderRad: 0.16, frontElbowFlexRad: 0.14, backShoulderRad: 0.2, backElbowFlexRad: 0.42, frontFootOffsetX: -spec.stanceSpreadPx - 2.6, backFootOffsetX: spec.stanceSpreadPx + 3.2, clothSwayBias: -2.4 });
    }
    return p({ rootOffsetX: 3.4 * scale, pelvisDropPx: drop(3.2), torsoLeanRad: 0.28, headNodRad: 0.06, frontShoulderRad: stance.frontShoulderRad - 0.3, frontElbowFlexRad: stance.frontElbowFlexRad + 0.18, frontFootOffsetX: -spec.stanceSpreadPx - 2.4, backFootOffsetX: spec.stanceSpreadPx + 3.0, clothSwayBias: -2.4 });
  }

  if (req.phase === 'recoil_cock') {
    const highAim = req.isCrit && hitIdx === 1;
    return p({ rootOffsetX: -3.2 * scale, pelvisDropPx: drop(3.1), torsoLeanRad: -0.2, frontShoulderRad: -0.8, frontElbowFlexRad: highAim ? 1.56 : 1.72, backShoulderRad: highAim ? 1.4 : 1.24, backElbowFlexRad: 0.22, frontFootOffsetX: -spec.stanceSpreadPx - 2.2, backFootOffsetX: spec.stanceSpreadPx + 2.0, clothSwayBias: 1.85 });
  }

  if (req.phase === 'windup') {
    if (req.weaponId === 'greatsword') {
      return p({ rootOffsetX: -3.8 * scale, pelvisDropPx: drop(3.2), torsoLeanRad: -0.14, headNodRad: 0.04, frontShoulderRad: 0.14, frontElbowFlexRad: 0.12, backShoulderRad: 0.2, backElbowFlexRad: 0.52, frontFootOffsetX: -spec.stanceSpreadPx - 2.8, backFootOffsetX: spec.stanceSpreadPx + 1.8, clothSwayBias: 1.85 });
    }
    if (req.weaponId === 'axe_2h') {
      return p({ rootOffsetX: -3.6 * scale, pelvisDropPx: drop(3.0), torsoLeanRad: req.isCrit ? 0.18 : -0.26, frontShoulderRad: req.isCrit ? 0.18 : 1.88, frontElbowFlexRad: req.isCrit ? 0.42 : 0.72, backShoulderRad: req.isCrit ? 0.24 : 1.76, backElbowFlexRad: req.isCrit ? 0.65 : 1.82, clothSwayBias: 1.9 });
    }
    if (req.weaponId === 'spear') {
      return p({ rootOffsetX: -4.0 * scale, pelvisDropPx: drop(2.8), torsoLeanRad: -0.2, frontShoulderRad: -0.78, frontElbowFlexRad: 1.66, backShoulderRad: 1.32, backElbowFlexRad: 0.34, clothSwayBias: 1.65 });
    }
    if (req.weaponId === 'gauntlets') {
      return p({ rootOffsetX: -2.8 * scale, pelvisDropPx: drop(3.4), torsoLeanRad: 0.16, frontShoulderRad: -0.48, frontElbowFlexRad: 1.86, backShoulderRad: 1.14, backElbowFlexRad: 1.62, clothSwayBias: 1.45 });
    }
    return p({ rootOffsetX: -3.8 * scale, pelvisDropPx: drop(2.8), torsoLeanRad: -0.26, frontShoulderRad: -0.78, frontElbowFlexRad: 1.64, backShoulderRad: 0.24, backElbowFlexRad: 0.58, clothSwayBias: 1.75 });
  }

  if (req.phase === 'glint') {
    if (req.weaponId === 'greatsword') {
      return p({ rootOffsetX: -2.6 * scale, pelvisDropPx: drop(2.8), torsoLeanRad: -0.24, headNodRad: -0.1, frontShoulderRad: 1.98, frontElbowFlexRad: 0.85, backShoulderRad: 1.98, backElbowFlexRad: 1.85, frontFootOffsetX: -spec.stanceSpreadPx - 2.4, backFootOffsetX: spec.stanceSpreadPx + 2.2, clothSwayBias: 2.35 });
    }
    if (req.weaponId === 'axe_2h') {
      return p({ rootOffsetX: -2.4 * scale, pelvisDropPx: drop(3.0), torsoLeanRad: -0.22, headNodRad: -0.08, frontShoulderRad: 1.98, frontElbowFlexRad: 0.56, backShoulderRad: 1.52, backElbowFlexRad: 2.3, clothSwayBias: 2.15 });
    }
    if (req.weaponId === 'gauntlets') {
      return p({ rootOffsetX: -2.2 * scale, pelvisDropPx: drop(4.6), torsoLeanRad: 0.28, headNodRad: -0.06, frontShoulderRad: -0.64, frontElbowFlexRad: 1.54, backShoulderRad: 1.08, backElbowFlexRad: 1.84, frontFootOffsetX: -spec.stanceSpreadPx - 2.4, backFootOffsetX: spec.stanceSpreadPx + 2.6, clothSwayBias: 2.0 });
    }
    if (req.weaponId === 'spear') {
      return p({ rootOffsetX: -4.6 * scale, pelvisDropPx: drop(3.6), torsoLeanRad: -0.24, frontShoulderRad: -0.82, frontElbowFlexRad: 1.76, backShoulderRad: 1.48, backElbowFlexRad: 0.2, clothSwayBias: 2.2 });
    }
    return p({ rootOffsetX: -3.6 * scale, pelvisDropPx: drop(3.4), torsoLeanRad: -0.28, frontShoulderRad: -0.8, frontElbowFlexRad: 1.82, backShoulderRad: 0.24, backElbowFlexRad: 0.64, clothSwayBias: 2.05 });
  }

  if (req.phase === 'strike' || req.phase === 'follow_through') {
    const ft = req.phase === 'follow_through';
    if (req.weaponId === 'sword') {
      const backhand = req.isCrit && hitIdx === 1;
      const fin = req.isCrit && hitIdx >= 2;
      return p({ rootOffsetX: (fin ? 5.8 : backhand ? 4.0 : 4.6) * scale, pelvisDropPx: drop(fin ? 3.6 : 2.6), torsoLeanRad: backhand ? 0.14 : (fin ? 0.38 : 0.3), frontShoulderRad: (backhand ? (ft ? 0.56 : 0.68) : (ft ? 1.38 : 1.56)) - aimUp * 0.72, frontElbowFlexRad: backhand ? 0.72 : 0.08, backShoulderRad: backhand ? 0.22 : 0.24, backElbowFlexRad: backhand ? 0.36 : 0.78, clothSwayBias: -2.5 });
    }
    if (req.weaponId === 'axe_2h') {
      if (req.isCrit && hitIdx === 0) {
        return p({ rootOffsetX: 4.6 * scale, pelvisDropPx: drop(2.0), torsoLeanRad: 0.14, frontShoulderRad: 1.84 - aimUp * 0.5, frontElbowFlexRad: 0.12, backShoulderRad: 0.86, backElbowFlexRad: 2.15, clothSwayBias: -2.2 });
      }
      const fin = req.isCrit && hitIdx >= 1;
      return p({ rootOffsetX: (fin ? 6.0 : 4.8) * scale, pelvisDropPx: drop(fin ? 3.8 : 2.6), torsoLeanRad: fin ? 0.38 : 0.32, frontShoulderRad: (fin ? 1.36 : 1.44) - aimUp * 0.5, frontElbowFlexRad: 0.08, backShoulderRad: 1.42, backElbowFlexRad: 2.34, clothSwayBias: -2.6 });
    }
    if (req.weaponId === 'greatsword') {
      if (req.isCrit && hitIdx === 0) {
        return p({ rootOffsetX: 5.0 * scale, pelvisDropPx: drop(1.8), torsoLeanRad: ft ? -0.06 : 0.14, headNodRad: -0.08, frontShoulderRad: (ft ? 1.94 : 1.86) - aimUp * 0.4, frontElbowFlexRad: ft ? 0.48 : 0.12, backShoulderRad: ft ? 1.65 : 0.74, backElbowFlexRad: ft ? 2.1 : 2.24, frontFootOffsetX: -spec.stanceSpreadPx - 2.0, backFootOffsetX: spec.stanceSpreadPx + 3.0, clothSwayBias: -2.4 });
      }
      if (req.isCrit && hitIdx >= 1) {
        return p({ rootOffsetX: 6.2 * scale, pelvisDropPx: drop(4.2), torsoLeanRad: 0.4, headNodRad: 0.16, frontShoulderRad: 1.15 - aimUp * 0.35, frontElbowFlexRad: 0.08, backShoulderRad: 1.25, backElbowFlexRad: 2.35, frontFootOffsetX: -spec.stanceSpreadPx - 2.6, backFootOffsetX: spec.stanceSpreadPx + 3.8, clothSwayBias: -2.8 });
      }
      return p({ rootOffsetX: 5.6 * scale, pelvisDropPx: drop(3.2), torsoLeanRad: 0.36, frontShoulderRad: (ft ? 1.68 : 1.78) - aimUp * 0.45, frontElbowFlexRad: 0.05, backShoulderRad: 0.92, backElbowFlexRad: 2.08, frontFootOffsetX: -spec.stanceSpreadPx - 2.4, backFootOffsetX: spec.stanceSpreadPx + 3.4, clothSwayBias: -2.6 });
    }
    if (req.weaponId === 'spear') {
      const fin = req.isCrit && hitIdx >= 2;
      const highT = req.isCrit && hitIdx === 1;
      return p({ rootOffsetX: (fin ? 7.2 : 5.0) * scale, pelvisDropPx: drop(fin ? 3.4 : 2.8), torsoLeanRad: fin ? 0.38 : 0.28, frontShoulderRad: (highT ? 1.72 : 1.54) - aimUp * 0.85, frontElbowFlexRad: 0.06, backShoulderRad: (highT ? 1.48 : 1.28) - aimUp * 0.65, backElbowFlexRad: 0.14, clothSwayBias: -2.4 });
    }
    if (req.isCrit) {
      if (hitIdx === 0 || hitIdx === 2) {
        return p({ rootOffsetX: (hitIdx === 2 ? 5.2 : 4.6) * scale, pelvisDropPx: drop(2.4), torsoLeanRad: 0.32, frontShoulderRad: 0.14, frontElbowFlexRad: 1.88, backShoulderRad: (hitIdx === 0 ? 1.74 : 1.68) - aimUp * 0.72, backElbowFlexRad: 0.05, frontFootOffsetX: -spec.stanceSpreadPx - 2.0, backFootOffsetX: spec.stanceSpreadPx + 2.8, clothSwayBias: -2.1 });
      }
      if (hitIdx === 1) {
        return p({ rootOffsetX: 5.4 * scale, pelvisDropPx: drop(3.6), torsoLeanRad: 0.38, frontShoulderRad: 1.38 - aimUp * 0.6, frontElbowFlexRad: 0.05, backShoulderRad: 0.78, backElbowFlexRad: 1.88, frontFootOffsetX: -spec.stanceSpreadPx - 2.2, backFootOffsetX: spec.stanceSpreadPx + 3.2, clothSwayBias: -2.3 });
      }
      return p({ rootOffsetX: 5.6 * scale, pelvisDropPx: drop(-0.8), torsoLeanRad: -0.16, headNodRad: -0.2, frontShoulderRad: 1.98, frontElbowFlexRad: 0.24, backShoulderRad: 0.58, backElbowFlexRad: 1.84, frontFootOffsetX: -spec.stanceSpreadPx - 1.4, backFootOffsetX: spec.stanceSpreadPx + 3.0, clothSwayBias: -2.6 });
    }
    return p({ rootOffsetX: 5.2 * scale, pelvisDropPx: drop(2.8), torsoLeanRad: 0.34, frontShoulderRad: 1.58 - aimUp * 0.75, frontElbowFlexRad: 0.05, backShoulderRad: 0.88, backElbowFlexRad: 1.84, clothSwayBias: -2.2 });
  }

  if (req.phase === 'whiff') return p({ rootOffsetX: 3.6 * scale, pelvisDropPx: drop(2.2), torsoLeanRad: 0.34, frontShoulderRad: 1.18, frontElbowFlexRad: 0.14, backShoulderRad: 0.32, backElbowFlexRad: 0.95, clothSwayBias: -1.8 });
  if (req.phase === 'graze') {
    if (req.weaponId === 'greatsword') {
      return p({ rootOffsetX: 2.8 * scale, pelvisDropPx: drop(2.2), torsoLeanRad: 0.28, frontShoulderRad: 1.84 - aimUp * 0.15, frontElbowFlexRad: 0.08, backShoulderRad: 1.48, backElbowFlexRad: 2.38, clothSwayBias: -1.4 });
    }
    if (req.weaponId === 'axe_2h') {
      return p({ rootOffsetX: 2.8 * scale, pelvisDropPx: drop(2.1), torsoLeanRad: 0.26, frontShoulderRad: 1.84 - aimUp * 0.15, frontElbowFlexRad: 0.08, backShoulderRad: 1.48, backElbowFlexRad: 2.38, clothSwayBias: -1.35 });
    }
    return p({ rootOffsetX: 2.8 * scale, pelvisDropPx: drop(2.0), torsoLeanRad: 0.22, frontShoulderRad: 1.24 - aimUp * 0.35, frontElbowFlexRad: 0.45, clothSwayBias: -1.35 });
  }
  if (req.phase === 'backlash') return p({ rootOffsetX: 0, pelvisDropPx: drop(3.4), torsoLeanRad: -0.32, headNodRad: -0.26, frontShoulderRad: 0.28, frontElbowFlexRad: 1.64, backShoulderRad: 0.96, backElbowFlexRad: 1.48, clothSwayBias: 2.4 });
  if (req.phase === 'victory_flourish') {
    if (req.weaponId === 'greatsword') {
      return p({ rootOffsetX: 0.6 * scale, pelvisDropPx: drop(1.2), torsoLeanRad: -0.06, headNodRad: -0.1, frontShoulderRad: 0.88, frontElbowFlexRad: 0.65, backShoulderRad: 0.72, backElbowFlexRad: 0.84, clothSwayBias: -0.8 });
    }
    if (req.weaponId === 'gauntlets') {
      return p({ rootOffsetX: 0.8 * scale, pelvisDropPx: drop(2.0), torsoLeanRad: -0.08, headNodRad: -0.12, frontShoulderRad: 1.12, frontElbowFlexRad: 1.56, backShoulderRad: 1.38, backElbowFlexRad: 1.44, clothSwayBias: -1.0 });
    }
    return p({ rootOffsetX: 0.6 * scale, pelvisDropPx: drop(0.8), torsoLeanRad: -0.1, headNodRad: -0.14, frontShoulderRad: 1.72, frontElbowFlexRad: 0.58, backShoulderRad: 0.52, backElbowFlexRad: 1.22, clothSwayBias: -1.1 });
  }
  if (req.phase === 'backhop_crouch') return p({ rootOffsetX: 1.2 * scale, pelvisDropPx: drop(4.0), torsoLeanRad: 0.24, headNodRad: 0.06, frontFootOffsetX: -spec.stanceSpreadPx - 1.6, backFootOffsetX: spec.stanceSpreadPx + 1.8, clothSwayBias: 0.6 });
  if (req.phase === 'backhop_air') return p({ rootOffsetX: -1.2 * scale, pelvisDropPx: drop(1.5), hoverOffsetPx: spec.isFloating ? stance.hoverOffsetPx + 3.0 : 0, torsoLeanRad: 0.14, headNodRad: 0.04, frontFootOffsetX: -spec.stanceSpreadPx + 1.4, backFootOffsetX: spec.stanceSpreadPx - 1.2, clothSwayBias: 2.75 });
  return p({ rootOffsetX: -0.8 * scale, pelvisDropPx: drop(2.9), torsoLeanRad: 0.18, headNodRad: 0.05, frontFootOffsetX: -spec.stanceSpreadPx - 1.6, backFootOffsetX: spec.stanceSpreadPx + 1.4, clothSwayBias: 1.4 });
}
