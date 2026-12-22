import { FLOOR_Y } from './compositor.ts';
import type {
  ArchetypeProportions,
  FacingDirection,
  SolvedLimbChain,
} from './skeleton_types.ts';

export const IDLE_MIN_ELBOW_FLEX_RAD = 0.18;
export const COMBAT_MIN_ELBOW_FLEX_RAD = 0.06;
export const MAX_HUMAN_ELBOW_FLEX_RAD = 2.45;
export const DEFAULT_FLOOR_CLEARANCE_PX = 2;

const FRONT_SHOULDER_COMBAT_MIN = -1.2;
const FRONT_SHOULDER_COMBAT_MAX = 2.88;
const BACK_SHOULDER_COMBAT_MIN = -1.2;
const BACK_SHOULDER_COMBAT_MAX = 2.88;
const TAU = Math.PI * 2;

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface TwoBoneIKOptions {
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly isBackArm?: boolean | undefined;
  readonly minShoulderRad?: number | undefined;
  readonly maxShoulderRad?: number | undefined;
  readonly minElbowFlexRad?: number | undefined;
  readonly maxElbowFlexRad?: number | undefined;
}

export interface TwoBoneIKInput {
  readonly shoulderX: number;
  readonly shoulderY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly upperLen: number;
  readonly foreLen: number;
  readonly options?: TwoBoneIKOptions | undefined;
}

export interface TwoBoneIKResult {
  readonly limb: SolvedLimbChain;
  readonly shoulderRad: number;
  readonly elbowFlexRad: number;
  readonly reachable: boolean;
  readonly targetErrorPx: number;
  readonly clamped: boolean;
}

export interface FloorClampResult {
  readonly pivot: Point2D;
  readonly angleRad: number;
  readonly tipX: number;
  readonly tipY: number;
  readonly clamped: boolean;
}

export interface WeaponGripIKInput {
  readonly weaponPivot: Point2D;
  readonly weaponAngleRad: number;
  readonly gripMainDist: number;
  readonly gripOffDist: number | null;
  readonly handSlide?: number | undefined;
  readonly facing: FacingDirection;
  readonly rootX: number;
  readonly floorY: number;
  readonly frontShoulderLocal: Point2D;
  readonly backShoulderLocal: Point2D;
  readonly spec: ArchetypeProportions;
  readonly bladeLengthPx?: number | undefined;
  readonly maxFloorY?: number | undefined;
  readonly allowFloorContact?: boolean | undefined;
  readonly ikOptions?: TwoBoneIKOptions | undefined;
}

export interface WeaponGripIKResult {
  readonly weaponPivot: Point2D;
  readonly weaponAngleRad: number;
  readonly tipWorld: Point2D;
  readonly clampedToFloor: boolean;
  readonly mainTargetWorld: Point2D;
  readonly offTargetWorld: Point2D | null;
  readonly frontArm: TwoBoneIKResult;
  readonly backArm: TwoBoneIKResult | null;
  readonly maxHandErrorPx: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeNear(angle: number, center: number): number {
  let a = angle;
  while (a - center > Math.PI) a -= TAU;
  while (a - center < -Math.PI) a += TAU;
  return a;
}

function resolveShoulderBounds(
  options: TwoBoneIKOptions | undefined,
): readonly [number, number] {
  const isBack = options?.isBackArm === true;
  const overhead = options?.allowOverheadReach === true;
  const defaultMin = overhead
    ? (isBack ? BACK_SHOULDER_COMBAT_MIN : FRONT_SHOULDER_COMBAT_MIN)
    : (isBack ? 0.2 : -0.82);
  const defaultMax = overhead
    ? (isBack ? BACK_SHOULDER_COMBAT_MAX : FRONT_SHOULDER_COMBAT_MAX)
    : (isBack ? 2.12 : 1.98);
  const hardMin = -1.25;
  const hardMax = 2.95;
  const minS = clamp(options?.minShoulderRad ?? defaultMin, hardMin, hardMax);
  const maxS = clamp(options?.maxShoulderRad ?? defaultMax, minS, hardMax);
  return [minS, maxS];
}

// Analytical 2-bone arm IK in skeleton (sin, cos) angle convention with strict human anatomical caps
export function solveTwoBoneIK(input: TwoBoneIKInput): TwoBoneIKResult {
  const sx = Number.isFinite(input.shoulderX) ? input.shoulderX : 0;
  const sy = Number.isFinite(input.shoulderY) ? input.shoulderY : 0;
  const tx = Number.isFinite(input.targetX) ? input.targetX : sx;
  const ty = Number.isFinite(input.targetY) ? input.targetY : sy + 1;
  const l1 = Math.max(1, Number.isFinite(input.upperLen) ? input.upperLen : 8);
  const l2 = Math.max(1, Number.isFinite(input.foreLen) ? input.foreLen : 8);

  const opts = input.options;
  const [minShoulder, maxShoulder] = resolveShoulderBounds(opts);
  const defaultMinFlex = opts?.allowFullExtension
    ? COMBAT_MIN_ELBOW_FLEX_RAD
    : IDLE_MIN_ELBOW_FLEX_RAD;
  const minFlex = Math.max(
    COMBAT_MIN_ELBOW_FLEX_RAD,
    opts?.minElbowFlexRad ?? defaultMinFlex,
  );
  const maxFlex = Math.min(
    MAX_HUMAN_ELBOW_FLEX_RAD,
    Math.max(minFlex, opts?.maxElbowFlexRad ?? MAX_HUMAN_ELBOW_FLEX_RAD),
  );

  const maxReach = Math.sqrt(Math.max(1e-4, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(minFlex)));
  const minReach = Math.sqrt(Math.max(1e-4, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(maxFlex)));

  const dx = tx - sx;
  const dy = ty - sy;
  const rawDist = Math.hypot(dx, dy);
  const dist = clamp(rawDist, minReach, maxReach);
  const targetAngle = rawDist > 1e-6 ? Math.atan2(dx, dy) : 0.45;

  const cosBeta = clamp((dist * dist - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1);
  const rawFlex = Math.acos(cosBeta);
  const elbowFlexRad = clamp(rawFlex, minFlex, maxFlex);

  const phi = Math.atan2(l2 * Math.sin(elbowFlexRad), l1 + l2 * Math.cos(elbowFlexRad));
  const rawShoulder = normalizeNear(targetAngle - phi, (minShoulder + maxShoulder) * 0.5);
  const shoulderRad = clamp(rawShoulder, minShoulder, maxShoulder);

  const elbowX = sx + Math.sin(shoulderRad) * l1;
  const elbowY = sy + Math.cos(shoulderRad) * l1;
  const foreAngleRad = shoulderRad + elbowFlexRad;
  const handX = elbowX + Math.sin(foreAngleRad) * l2;
  const handY = elbowY + Math.cos(foreAngleRad) * l2;
  const targetErrorPx = Math.hypot(handX - tx, handY - ty);

  const clamped =
    Math.abs(shoulderRad - rawShoulder) > 1e-5 ||
    Math.abs(elbowFlexRad - rawFlex) > 1e-5 ||
    Math.abs(dist - rawDist) > 1e-4;

  return {
    limb: {
      shoulderX: sx,
      shoulderY: sy,
      elbowX,
      elbowY,
      handX,
      handY,
      upperAngleRad: shoulderRad,
      foreAngleRad,
    },
    shoulderRad,
    elbowFlexRad,
    reachable: targetErrorPx <= 0.5,
    targetErrorPx,
    clamped,
  };
}

export function clampWeaponAboveFloor(
  pivot: Point2D,
  angleRad: number,
  bladeLengthPx: number,
  maxY: number = FLOOR_Y - DEFAULT_FLOOR_CLEARANCE_PX,
  facing: FacingDirection = 1,
  allowFloorContact = false,
): FloorClampResult {
  const safePivotX = Number.isFinite(pivot.x) ? pivot.x : 0;
  const safePivotY = Number.isFinite(pivot.y) ? pivot.y : maxY;
  const safeAngle = Number.isFinite(angleRad) ? angleRad : 0;
  const safeLen = Math.max(0, Number.isFinite(bladeLengthPx) ? bladeLengthPx : 0);

  const rawTipX = safePivotX + Math.cos(safeAngle) * safeLen * facing;
  const rawTipY = safePivotY + Math.sin(safeAngle) * safeLen;

  if (allowFloorContact || safeLen <= 1e-5 || rawTipY <= maxY) {
    return {
      pivot: { x: safePivotX, y: safePivotY },
      angleRad: safeAngle,
      tipX: rawTipX,
      tipY: rawTipY,
      clamped: false,
    };
  }

  const clampedPivotY = Math.min(safePivotY, maxY);
  const maxSin = clamp((maxY - clampedPivotY) / safeLen, -1, 1);
  const asinVal = Math.asin(maxSin);
  const clampedAngle = Math.cos(safeAngle) >= 0 ? asinVal : Math.PI - asinVal;
  const tipX = safePivotX + Math.cos(clampedAngle) * safeLen * facing;
  const tipY = Math.min(maxY, clampedPivotY + Math.sin(clampedAngle) * safeLen);

  return {
    pivot: { x: safePivotX, y: clampedPivotY },
    angleRad: clampedAngle,
    tipX,
    tipY,
    clamped: true,
  };
}

export function solveWeaponGripHands(input: WeaponGripIKInput): WeaponGripIKResult {
  const maxFloorY = input.maxFloorY ?? FLOOR_Y - DEFAULT_FLOOR_CLEARANCE_PX;
  const bladeLen = input.bladeLengthPx ?? 0;
  const floorCheck = clampWeaponAboveFloor(
    input.weaponPivot,
    input.weaponAngleRad,
    bladeLen,
    maxFloorY,
    input.facing,
    input.allowFloorContact === true,
  );

  const pivot = floorCheck.pivot;
  const angle = floorCheck.angleRad;
  const dirX = Math.cos(angle) * input.facing;
  const dirY = Math.sin(angle);
  const mainDist = input.gripMainDist + (input.handSlide ?? 0);

  const mainTargetWorld: Point2D = {
    x: pivot.x + dirX * mainDist,
    y: pivot.y + dirY * mainDist,
  };
  const offTargetWorld: Point2D | null =
    input.gripOffDist !== null
      ? {
          x: pivot.x + dirX * input.gripOffDist,
          y: pivot.y + dirY * input.gripOffDist,
        }
      : null;

  const mainLocalX = (mainTargetWorld.x - input.rootX) * input.facing;
  const mainLocalY = mainTargetWorld.y - input.floorY;

  const frontArm = solveTwoBoneIK({
    shoulderX: input.frontShoulderLocal.x,
    shoulderY: input.frontShoulderLocal.y,
    targetX: mainLocalX,
    targetY: mainLocalY,
    upperLen: input.spec.upperArmLengthPx,
    foreLen: input.spec.foreArmLengthPx,
    options: {
      allowOverheadReach: input.ikOptions?.allowOverheadReach ?? true,
      allowFullExtension: input.ikOptions?.allowFullExtension ?? true,
      isBackArm: false,
      minShoulderRad: input.ikOptions?.minShoulderRad,
      maxShoulderRad: input.ikOptions?.maxShoulderRad,
      minElbowFlexRad: input.ikOptions?.minElbowFlexRad,
      maxElbowFlexRad: input.ikOptions?.maxElbowFlexRad,
    },
  });

  let backArm: TwoBoneIKResult | null = null;
  if (offTargetWorld !== null) {
    const offLocalX = (offTargetWorld.x - input.rootX) * input.facing;
    const offLocalY = offTargetWorld.y - input.floorY;
    backArm = solveTwoBoneIK({
      shoulderX: input.backShoulderLocal.x,
      shoulderY: input.backShoulderLocal.y,
      targetX: offLocalX,
      targetY: offLocalY,
      upperLen: input.spec.upperArmLengthPx,
      foreLen: input.spec.foreArmLengthPx,
      options: {
        allowOverheadReach: input.ikOptions?.allowOverheadReach ?? true,
        allowFullExtension: input.ikOptions?.allowFullExtension ?? true,
        isBackArm: true,
        minShoulderRad: input.ikOptions?.minShoulderRad,
        maxShoulderRad: input.ikOptions?.maxShoulderRad,
        minElbowFlexRad: input.ikOptions?.minElbowFlexRad,
        maxElbowFlexRad: input.ikOptions?.maxElbowFlexRad,
      },
    });
  }

  const maxHandErrorPx = backArm
    ? Math.max(frontArm.targetErrorPx, backArm.targetErrorPx)
    : frontArm.targetErrorPx;

  return {
    weaponPivot: pivot,
    weaponAngleRad: angle,
    tipWorld: { x: floorCheck.tipX, y: floorCheck.tipY },
    clampedToFloor: floorCheck.clamped,
    mainTargetWorld,
    offTargetWorld,
    frontArm,
    backArm,
    maxHandErrorPx,
  };
}
