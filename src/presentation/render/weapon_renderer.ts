import { type DualBufferCompositor, FLOOR_Y } from './compositor.ts';
import type { MeleeWeaponId } from './melee_poses.ts';
import type {
  FacingDirection,
  SkeletonSockets,
  SocketPoint,
  SolvedSkeletonFrame,
} from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS,
  BACK_HOLSTER_SCALE,
  type WeaponPerspectiveState,
  computeTwoHandPommelAxis,
  flushWeaponBuffer,
  rasterizeAxe2HState,
  rasterizeFittedGauntlet,
  rasterizeGreatswordState,
  rasterizeSpearState,
  rasterizeSwordState,
  resetWeaponBuffer,
} from './weapon_states.ts';

export {
  BACK_HOLSTER_BRIGHTNESS,
  BACK_HOLSTER_SCALE,
  WEAPON_PERSPECTIVE_STATES,
  type TwoHandGripAxis,
  type WeaponPerspectiveState,
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
} from './weapon_states.ts';
export {
  type ActiveSlashArc,
  type SlashArcStyle,
  renderEquipGlint,
  renderFinisherGlint,
  renderMeleeSlashArc,
} from './slash_fx.ts';

export interface MeleeStandoffParams {
  readonly attackerHomeX: number;
  readonly attackerFacing: FacingDirection;
  readonly weaponReachPx: number;
  readonly targetHurtboxX: number;
  readonly targetFootX: number;
  readonly targetBodyHalfW: number;
}

export interface GrazeStandoffParams {
  readonly attackerHomeX: number;
  readonly attackerFacing: FacingDirection;
  readonly grazeTipOffsetPx: number;
  readonly targetHurtboxFrontX: number;
  readonly targetFootX: number;
}

export interface MeleeWeaponRenderOptions {
  readonly weaponId: MeleeWeaponId;
  readonly sockets: SkeletonSockets;
  readonly frame?: SolvedSkeletonFrame | undefined;
  readonly facing: FacingDirection;
  readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster';
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly swingAngleOffsetRad?: number | undefined;
  readonly aimElevationRad?: number | undefined;
  readonly activeGauntletHand?: 'main' | 'off' | 'both' | undefined;
  readonly customOriginX?: number | undefined;
  readonly customOriginY?: number | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
  readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined;
}

// Parametric standoff formula honoring Portrait 320x210 and Desktop 480x270 lanes
export function computeMeleeDashX(params: MeleeStandoffParams): number {
  const raw =
    params.attackerFacing === 1
      ? params.targetHurtboxX - params.weaponReachPx - params.targetBodyHalfW
      : params.targetHurtboxX + params.weaponReachPx + params.targetBodyHalfW;

  if (params.attackerFacing === 1) {
    const minX = params.attackerHomeX + 12;
    const maxX = params.targetFootX - 18;
    if (minX > maxX) return maxX;
    return raw < minX ? minX : raw > maxX ? maxX : raw;
  }

  const minX = params.targetFootX + 18;
  const maxX = params.attackerHomeX - 12;
  if (minX > maxX) return minX;
  return raw < minX ? minX : raw > maxX ? maxX : raw;
}

// Tip-based GRAZE standoff placing weapon tip 2-4px into target hurtbox front edge
export function computeGrazeDashX(params: GrazeStandoffParams): number {
  if (params.attackerFacing === 1) {
    const raw = params.targetHurtboxFrontX - params.grazeTipOffsetPx;
    const minX = params.attackerHomeX + 10;
    const maxX = params.targetFootX - 16;
    if (minX > maxX) return maxX;
    return raw < minX ? minX : raw > maxX ? maxX : raw;
  }

  const raw = params.targetHurtboxFrontX + params.grazeTipOffsetPx;
  const minX = params.targetFootX + 16;
  const maxX = params.attackerHomeX - 10;
  if (minX > maxX) return minX;
  return raw < minX ? minX : raw > maxX ? maxX : raw;
}

export function computeMeleeAimAngle(
  handX: number,
  handY: number,
  targetHurtboxCenterX: number,
  targetHurtboxCenterY: number,
  facing: FacingDirection,
): number {
  const dx = Math.max(8, (targetHurtboxCenterX - handX) * facing);
  const dy = targetHurtboxCenterY - handY;
  const raw = Math.atan2(dy, dx);
  return raw < -0.78 ? -0.78 : raw > 0.28 ? 0.28 : raw;
}

function getBaseWeaponAngle(weaponId: MeleeWeaponId, hand: SocketPoint, facing: FacingDirection): number {
  const localHandAngle = facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  if (weaponId === 'sword') return localHandAngle - 0.55;
  if (weaponId === 'axe_2h') return localHandAngle - 0.92;
  if (weaponId === 'greatsword') return localHandAngle - 1.12;
  if (weaponId === 'spear') return -0.04;
  return localHandAngle;
}

function resolveForearmAngle(
  frame: SolvedSkeletonFrame | undefined,
  socket: SocketPoint,
  facing: FacingDirection,
  isOff: boolean,
): number {
  if (frame) {
    const arm = isOff ? frame.backArmLocal : frame.frontArmLocal;
    return Math.atan2(arm.handY - arm.elbowY, arm.handX - arm.elbowX);
  }
  return facing === 1 ? socket.angleRad : Math.PI - socket.angleRad;
}

export function renderMeleeWeapon(
  compositor: DualBufferCompositor,
  options: MeleeWeaponRenderOptions,
): void {
  const ox = options.offsetX ?? 0;
  const oy = options.offsetY ?? 0;
  const hitFlash = options.hitFlashHex ?? null;
  const ghostTint = options.ghostTintHex ?? null;
  const ghostAlpha = options.ghostAlpha ?? 0.5;

  if (options.slot === 'back_holster') {
    if (options.weaponId === 'gauntlets') return;
    const holster = options.sockets.back_holster;
    const localAng = options.facing === 1 ? holster.angleRad : Math.PI - holster.angleRad;
    const shiftBack = options.weaponId === 'spear' ? -4 : options.weaponId === 'greatsword' ? -5 : -4;
    const hx = holster.x + Math.cos(localAng) * shiftBack * options.facing + ox;
    const hy = holster.y + Math.sin(localAng) * shiftBack + 5 + oy;
    resetWeaponBuffer();
    if (options.weaponId === 'sword') rasterizeSwordState(localAng, 'holstered', BACK_HOLSTER_SCALE);
    else if (options.weaponId === 'axe_2h') rasterizeAxe2HState(localAng, 'holstered', 10, BACK_HOLSTER_SCALE);
    else if (options.weaponId === 'greatsword') rasterizeGreatswordState(localAng, 'holstered', 10, BACK_HOLSTER_SCALE);
    else rasterizeSpearState(localAng, 'holstered', BACK_HOLSTER_SCALE);
    flushWeaponBuffer(
      compositor,
      hx,
      hy,
      options.facing,
      options.biomeRimHex,
      BACK_HOLSTER_BRIGHTNESS,
      hitFlash,
      ghostTint,
      ghostAlpha,
    );
    return;
  }

  if (options.weaponId === 'gauntlets') {
    const drawHand = (socket: SocketPoint, isOff: boolean): void => {
      const foreAng = resolveForearmAngle(options.frame, socket, options.facing, isOff);
      resetWeaponBuffer();
      rasterizeFittedGauntlet(foreAng, !isOff, 1.0);
      flushWeaponBuffer(
        compositor,
        socket.x + ox,
        socket.y + oy,
        options.facing,
        options.biomeRimHex,
        1.0,
        hitFlash,
        ghostTint,
        ghostAlpha,
      );
    };
    const which = options.activeGauntletHand ?? 'both';
    if (which === 'off' || which === 'both') drawHand(options.sockets.hand_off, true);
    if (which === 'main' || which === 'both') drawHand(options.sockets.hand_main, false);
    return;
  }

  const state: WeaponPerspectiveState = options.perspectiveState ?? 'profile';

  if ((options.weaponId === 'greatsword' || options.weaponId === 'axe_2h') && options.customOriginX === undefined) {
    const axis = computeTwoHandPommelAxis(options.sockets.hand_main, options.sockets.hand_off, options.facing);
    resetWeaponBuffer();
    if (options.weaponId === 'greatsword') {
      rasterizeGreatswordState(axis.angleRad, state, axis.gripLenPx, 1.0);
    } else {
      rasterizeAxe2HState(axis.angleRad, state, axis.gripLenPx, 1.0);
    }
    flushWeaponBuffer(
      compositor,
      axis.originX + ox,
      axis.originY + oy,
      options.facing,
      options.biomeRimHex,
      1.0,
      hitFlash,
      ghostTint,
      ghostAlpha,
      (options.frame?.floorY ?? FLOOR_Y) + oy + 2,
    );
    return;
  }

  const hand = options.sockets.hand_main;
  const originX = options.customOriginX !== undefined ? options.customOriginX : hand.x;
  const originY = options.customOriginY !== undefined ? options.customOriginY : hand.y;
  const baseAng = getBaseWeaponAngle(options.weaponId, hand, options.facing);
  const angleRad =
    options.weaponId !== 'sword' && (state === 'horizontal_forehand' || state === 'horizontal_backhand')
      ? (options.aimElevationRad ?? 0) * 0.5
      : baseAng + (options.aimElevationRad ?? 0) + (options.swingAngleOffsetRad ?? 0);

  resetWeaponBuffer();
  if (options.weaponId === 'sword') rasterizeSwordState(angleRad, state, 1.0);
  else if (options.weaponId === 'axe_2h') rasterizeAxe2HState(angleRad, state, 10, 1.0);
  else if (options.weaponId === 'greatsword') rasterizeGreatswordState(angleRad, state, 10, 1.0);
  else rasterizeSpearState(angleRad, state, 1.0);

  flushWeaponBuffer(
    compositor,
    originX + ox,
    originY + oy,
    options.facing,
    options.biomeRimHex,
    1.0,
    hitFlash,
    ghostTint,
    ghostAlpha,
  );
}

export function renderDroppedMeleeWeapon(
  compositor: DualBufferCompositor,
  weaponId: MeleeWeaponId,
  x: number,
  y: number,
  angleRad: number,
  facing: FacingDirection,
  biomeRimHex: string,
  offsetX = 0,
  offsetY = 0,
): void {
  resetWeaponBuffer();
  if (weaponId === 'sword') rasterizeSwordState(angleRad, 'profile', 1.0);
  else if (weaponId === 'axe_2h') rasterizeAxe2HState(angleRad, 'profile', 10, 1.0);
  else if (weaponId === 'greatsword') rasterizeGreatswordState(angleRad, 'profile', 10, 1.0);
  else if (weaponId === 'spear') rasterizeSpearState(angleRad, 'profile', 1.0);
  else rasterizeFittedGauntlet(angleRad, false, 1.0);
  flushWeaponBuffer(compositor, x + offsetX, y + offsetY, facing, biomeRimHex, 0.88, null, null, 0);
}
