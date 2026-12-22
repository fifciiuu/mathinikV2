import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  mixAbgr,
  packAbgr,
  snapPx,
} from './compositor.ts';
import type { MeleeWeaponId } from './melee_poses.ts';
import type { FacingDirection, SocketPoint } from './skeleton_types.ts';

export const BACK_HOLSTER_BRIGHTNESS = 0.78;
export const BACK_HOLSTER_SCALE = 0.75;

export const WEAPON_PERSPECTIVE_STATES = [
  'profile',
  'horizontal_forehand',
  'horizontal_backhand',
  'diagonal_forehand',
  'diagonal_backhand',
  'overhead_hoist',
  'thrust_lunge',
  'fitted_gauntlet',
  'holstered',
] as const;

export type WeaponPerspectiveState = (typeof WEAPON_PERSPECTIVE_STATES)[number];

export interface TwoHandGripAxis {
  readonly originX: number;
  readonly originY: number;
  readonly angleRad: number;
  readonly gripLenPx: number;
  readonly pommelX: number;
  readonly pommelY: number;
}

const WBUF_W = 144;
const WBUF_H = 144;
const WBUF_OX = 72;
const WBUF_OY = 72;
const WBUF_SIZE = WBUF_W * WBUF_H;

const wbufColor = new Uint32Array(WBUF_SIZE);
const wbufMask = new Uint8Array(WBUF_SIZE);
const wbufRimEligible = new Uint8Array(WBUF_SIZE);
const wbufTouched = new Int32Array(WBUF_SIZE);
let wbufTouchedCount = 0;

const STEEL_LIT = hexToAbgr('#e6edf7');
const STEEL_MID = hexToAbgr('#9aa5ba');
const STEEL_DARK = hexToAbgr('#586278');
const STEEL_DEEP = hexToAbgr('#2e3342');
const REAR_STEEL_LIT = hexToAbgr('#8994ab');
const REAR_STEEL_MID = hexToAbgr('#555f73');
const REAR_STEEL_DARK = hexToAbgr('#323847');
const IRON_GUARD = hexToAbgr('#3b4152');
const IRON_DARK = hexToAbgr('#222633');
const HAFT_LIT = hexToAbgr('#6e5847');
const HAFT_DARK = hexToAbgr('#3d2f26');
const RUNE_EDGE = hexToAbgr('#78b8d6');

function scaleAbgrBrightness(abgr: number, factor: number): number {
  const r = Math.min(255, snapPx((abgr & 255) * factor));
  const g = Math.min(255, snapPx(((abgr >>> 8) & 255) * factor));
  const b = Math.min(255, snapPx(((abgr >>> 16) & 255) * factor));
  return packAbgr(r, g, b, 255);
}

export function resetWeaponBuffer(): void {
  for (let i = 0; i < wbufTouchedCount; i += 1) {
    const idx = wbufTouched[i] ?? 0;
    wbufMask[idx] = 0;
    wbufColor[idx] = 0;
    wbufRimEligible[idx] = 0;
  }
  wbufTouchedCount = 0;
}

function plotLocal(lx: number, ly: number, abgr: number, rimEligible = true): void {
  const gx = WBUF_OX + snapPx(lx);
  const gy = WBUF_OY + snapPx(ly);
  if (gx < 1 || gx >= WBUF_W - 1 || gy < 1 || gy >= WBUF_H - 1) return;
  const idx = gy * WBUF_W + gx;
  if ((wbufMask[idx] ?? 0) === 0) {
    wbufTouched[wbufTouchedCount] = idx;
    wbufTouchedCount += 1;
  }
  wbufMask[idx] = 1;
  wbufColor[idx] = abgr;
  wbufRimEligible[idx] = rimEligible ? 1 : 0;
}

function plotRotRect(
  cosA: number,
  sinA: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  abgr: number,
  scale = 1,
  rimEligible = true,
): void {
  const minX = Math.min(x0, x1) * scale;
  const maxX = Math.max(x0, x1) * scale;
  const minY = Math.min(y0, y1) * scale;
  const maxY = Math.max(y0, y1) * scale;
  for (let ux = minX; ux <= maxX; ux += 0.5) {
    for (let uy = minY; uy <= maxY; uy += 0.5) {
      plotLocal(ux * cosA - uy * sinA, ux * sinA + uy * cosA, abgr, rimEligible);
    }
  }
}

export function flushWeaponBuffer(
  compositor: DualBufferCompositor,
  originX: number,
  originY: number,
  facing: FacingDirection,
  biomeRimHex: string,
  brightness: number,
  hitFlashHex: string | null,
  ghostTintHex: string | null,
  ghostAlpha: number,
  clipFloorY: number | null = null,
): void {
  if (wbufTouchedCount === 0) return;
  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const rimAbgr = hexToAbgr(biomeRimHex);
  const flashAbgr = hitFlashHex ? hexToAbgr(hitFlashHex) : 0;
  const ghostAbgr = ghostTintHex ? hexToAbgr(ghostTintHex) : 0;

  for (let i = 0; i < wbufTouchedCount; i += 1) {
    const idx = wbufTouched[i] ?? 0;
    const lx = (idx % WBUF_W) - WBUF_OX;
    const ly = Math.floor(idx / WBUF_W) - WBUF_OY;
    const wx = originX + lx * facing;
    const wy = originY + ly;
    if (clipFloorY !== null && wy > clipFloorY) continue;

    if (ghostAbgr !== 0) {
      compositor.ditherPixel(wx, wy, ghostAbgr, ghostAlpha);
      continue;
    }

    let col = wbufColor[idx] ?? STEEL_MID;
    if (brightness < 0.99) col = scaleAbgrBrightness(col, brightness);

    const upEmpty = (wbufMask[idx - WBUF_W] ?? 0) === 0;
    if (flashAbgr === 0 && upEmpty && (wbufRimEligible[idx] ?? 0) === 1 && brightness >= 0.95) {
      col = mixAbgr(col, rimAbgr, 0.42);
    }

    compositor.putPixel(wx, wy, flashAbgr !== 0 ? flashAbgr : col);

    const nbs: readonly (readonly [number, number, number])[] = [
      [idx - 1, lx - 1, ly],
      [idx + 1, lx + 1, ly],
      [idx - WBUF_W, lx, ly - 1],
      [idx + WBUF_W, lx, ly + 1],
    ];
    for (let k = 0; k < 4; k += 1) {
      const nb = nbs[k];
      if (!nb) continue;
      const [nIdx, nlx, nly] = nb;
      const nwy = originY + nly;
      if ((wbufMask[nIdx] ?? 0) === 0 && (clipFloorY === null || nwy <= clipFloorY)) {
        compositor.putPixel(originX + nlx * facing, nwy, inkAbgr);
      }
    }
  }
  resetWeaponBuffer();
}

// Strict two-handed pommel-lock deriving weapon axis directly from hand_off (pommel) -> hand_main (crossguard)
export function computeTwoHandPommelAxis(
  handMain: SocketPoint,
  handOff: SocketPoint,
  facing: FacingDirection,
): TwoHandGripAxis {
  const dx = (handMain.x - handOff.x) * facing;
  const dy = handMain.y - handOff.y;
  const dist = Math.hypot(dx, dy);
  const angleRad = dist > 1.5 ? Math.atan2(dy, dx) : 0;
  const gripLenPx = Math.max(6, Math.min(14, dist));
  return {
    originX: handMain.x,
    originY: handMain.y,
    angleRad,
    gripLenPx,
    pommelX: handOff.x,
    pommelY: handOff.y,
  };
}

export function rasterizeSwordState(
  angleRad: number,
  state: WeaponPerspectiveState,
  scale = 1,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);

  if (
    state === 'horizontal_forehand' ||
    state === 'horizontal_backhand' ||
    state === 'diagonal_forehand' ||
    state === 'diagonal_backhand'
  ) {
    const isBack = state === 'horizontal_backhand' || state === 'diagonal_backhand';
    const isDiag = state === 'diagonal_forehand' || state === 'diagonal_backhand';
    const bladeEnd = isDiag ? (isBack ? 21.5 : 22.0) : (isBack ? 19.5 : 20.5);
    const tipEnd = bladeEnd + (isDiag ? 3.8 : 3.2);

    plotRotRect(c, s, -3.6, -2.2, -1.1, 1.1, IRON_GUARD, scale);
    plotRotRect(c, s, -3.2, -2.5, -0.7, 0.7, STEEL_MID, scale);
    plotRotRect(c, s, -2.2, 1.1, -0.8, 0.8, HAFT_DARK, scale, false);
    plotRotRect(c, s, 0.9, 2.5, -3.5, 3.5, IRON_GUARD, scale);
    plotRotRect(c, s, 1.3, 2.1, isBack ? 0.6 : -2.8, isBack ? 2.8 : -0.6, STEEL_MID, scale);

    plotRotRect(c, s, 2.5, bladeEnd, -1.25, 1.25, STEEL_DARK, scale);
    plotRotRect(c, s, 2.5, bladeEnd + 0.5, isBack ? -1.25 : -0.15, isBack ? 0.15 : 1.25, STEEL_MID, scale);
    plotRotRect(c, s, 3.2, bladeEnd + 1.2, isBack ? -1.25 : 0.35, isBack ? -0.35 : 1.25, STEEL_LIT, scale);
    plotRotRect(c, s, bladeEnd, tipEnd - 1.2, -0.75, 0.75, STEEL_LIT, scale);
    plotRotRect(c, s, tipEnd - 1.2, tipEnd, -0.35, 0.35, STEEL_LIT, scale);
    return;
  }

  plotRotRect(c, s, -3.8, -2.3, -1.25, 1.25, IRON_GUARD, scale);
  plotRotRect(c, s, -3.4, -2.6, -0.8, 0.8, STEEL_MID, scale);
  plotRotRect(c, s, -2.3, 1.2, -0.85, 0.85, HAFT_DARK, scale, false);
  plotRotRect(c, s, 1.1, 2.9, -4.3, 4.3, IRON_GUARD, scale);
  plotRotRect(c, s, 1.5, 2.3, -3.6, -1.2, STEEL_MID, scale);
  plotRotRect(c, s, 2.9, 22.0, -1.55, 1.55, STEEL_DARK, scale);
  plotRotRect(c, s, 2.9, 22.0, -1.55, 0.05, STEEL_MID, scale);
  plotRotRect(c, s, 3.5, 21.5, -1.55, -0.7, STEEL_LIT, scale);
  plotRotRect(c, s, 4.5, 16.5, -0.25, 0.35, STEEL_DEEP, scale, false);
  plotRotRect(c, s, 22.0, 26.2, -0.95, 0.95, STEEL_LIT, scale);
  plotRotRect(c, s, 26.2, 28.0, -0.4, 0.4, STEEL_LIT, scale);
}

// Bearded executioner's axe head reduced ~38% vs bulky club-axe with crescent edge & rear spike
export function rasterizeAxe2HState(
  angleRad: number,
  state: WeaponPerspectiveState,
  gripLenPx = 11,
  scale = 1,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const tailX = -Math.max(8, Math.min(14, gripLenPx));
  const shaftEnd = state === 'overhead_hoist' ? 21 : 23;

  plotRotRect(c, s, tailX, shaftEnd, -0.95, 0.95, HAFT_DARK, scale, false);
  plotRotRect(c, s, tailX, shaftEnd, -0.95, -0.15, HAFT_LIT, scale, false);
  plotRotRect(c, s, tailX - 2, tailX + 0.5, -1.3, 1.3, IRON_GUARD, scale);
  plotRotRect(c, s, 15.5, 21.5, -1.6, 1.6, IRON_DARK, scale);
  plotRotRect(c, s, shaftEnd - 0.5, shaftEnd + 3.2, -0.75, 0.75, STEEL_MID, scale);
  plotRotRect(c, s, 17.2, 20.4, -4.6, -1.4, IRON_GUARD, scale);
  plotRotRect(c, s, 17.8, 19.6, -6.0, -4.0, STEEL_LIT, scale);

  plotRotRect(c, s, 16.2, 22.0, 1.4, 4.8, STEEL_DARK, scale);
  plotRotRect(c, s, 15.2, 22.4, 3.2, 5.8, STEEL_MID, scale);
  plotRotRect(c, s, 14.2, 22.8, 4.8, 6.4, STEEL_LIT, scale);
  plotRotRect(c, s, 13.4, 15.8, 3.6, 6.1, STEEL_LIT, scale);
}

export function rasterizeGreatswordState(
  angleRad: number,
  state: WeaponPerspectiveState,
  gripLenPx = 11,
  scale = 1,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const pommelStart = -Math.max(7.5, Math.min(13.5, gripLenPx));

  plotRotRect(c, s, pommelStart - 2.4, pommelStart, -1.8, 1.8, IRON_GUARD, scale);
  plotRotRect(c, s, pommelStart - 1.8, pommelStart - 0.5, -1.2, 1.2, STEEL_MID, scale);
  plotRotRect(c, s, pommelStart, 1.2, -1.05, 1.05, HAFT_DARK, scale, false);
  plotRotRect(c, s, pommelStart + 1, 0.5, -1.05, -0.2, HAFT_LIT, scale, false);
  plotRotRect(c, s, 1.0, 3.6, -5.8, 5.8, IRON_GUARD, scale);
  plotRotRect(c, s, 1.5, 2.9, -5.0, 5.0, STEEL_MID, scale);

  if (state === 'horizontal_forehand') {
    plotRotRect(c, s, 3.6, 30, -1.7, 1.7, STEEL_DARK, scale);
    plotRotRect(c, s, 3.6, 31, -1.2, 0.3, STEEL_MID, scale);
    plotRotRect(c, s, 4.2, 33, -0.7, 0.2, STEEL_LIT, scale);
    plotRotRect(c, s, 31, 36.5, -0.6, 0.6, STEEL_LIT, scale);
    return;
  }

  const bladeLen = state === 'overhead_hoist' ? 32 : 34;
  plotRotRect(c, s, 3.6, bladeLen, -2.8, 2.8, STEEL_DARK, scale);
  plotRotRect(c, s, 3.6, bladeLen, -2.8, 0.2, STEEL_MID, scale);
  plotRotRect(c, s, 4.2, bladeLen - 0.5, -2.8, -1.35, STEEL_LIT, scale);
  plotRotRect(c, s, 6.0, bladeLen - 6.5, -0.5, 0.55, STEEL_DEEP, scale, false);
  plotRotRect(c, s, 10.0, 11.6, -3.5, 3.5, STEEL_MID, scale);
  plotRotRect(c, s, bladeLen, bladeLen + 5.0, -1.7, 1.7, STEEL_LIT, scale);
  plotRotRect(c, s, bladeLen + 5.0, bladeLen + 7.8, -0.65, 0.65, STEEL_LIT, scale);
}

export function rasterizeSpearState(
  angleRad: number,
  state: WeaponPerspectiveState,
  scale = 1,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const lungeExt = state === 'thrust_lunge' ? 5.5 : 0;

  plotRotRect(c, s, -17 + lungeExt * 0.3, 29 + lungeExt, -0.85, 0.85, HAFT_DARK, scale, false);
  plotRotRect(c, s, -17 + lungeExt * 0.3, 29 + lungeExt, -0.85, -0.1, HAFT_LIT, scale, false);
  plotRotRect(c, s, -19.5 + lungeExt * 0.3, -16.5 + lungeExt * 0.3, -1.25, 1.25, IRON_GUARD, scale);
  plotRotRect(c, s, 27 + lungeExt, 30.2 + lungeExt, -2.9, 2.9, IRON_GUARD, scale);
  plotRotRect(c, s, 30.2 + lungeExt, 40.5 + lungeExt, -1.9, 1.9, STEEL_DARK, scale);
  plotRotRect(c, s, 30.2 + lungeExt, 40.5 + lungeExt, -1.9, 0.0, STEEL_MID, scale);
  plotRotRect(c, s, 30.8 + lungeExt, 41.5 + lungeExt, -1.3, -0.35, STEEL_LIT, scale);
  plotRotRect(c, s, 40.5 + lungeExt, 45.5 + lungeExt, -0.8, 0.8, STEEL_LIT, scale);
}

// Slim articulated forearm bracer + plated knuckle guard hugging the elbow -> hand bone axis
export function rasterizeFittedGauntlet(
  foreArmAngleRad: number,
  isLeadFist: boolean,
  scale = 1,
): void {
  const c = Math.cos(foreArmAngleRad);
  const s = Math.sin(foreArmAngleRad);
  const lit = isLeadFist ? STEEL_LIT : REAR_STEEL_LIT;
  const mid = isLeadFist ? STEEL_MID : REAR_STEEL_MID;
  const dark = isLeadFist ? STEEL_DARK : REAR_STEEL_DARK;

  plotRotRect(c, s, -7.2, -1.2, -1.85, 1.85, dark, scale);
  plotRotRect(c, s, -6.8, -1.6, -1.85, -0.2, mid, scale);
  plotRotRect(c, s, -6.4, -2.0, -1.85, -1.0, lit, scale);
  plotRotRect(c, s, -4.6, -3.8, -2.0, 2.0, IRON_DARK, scale, false);
  plotRotRect(c, s, -1.2, 2.2, -2.0, 2.0, dark, scale);
  plotRotRect(c, s, -0.8, 2.4, -1.9, -0.1, mid, scale);
  plotRotRect(c, s, 1.8, 3.6, -2.1, 2.1, lit, scale);
  plotRotRect(c, s, 2.8, 4.3, -1.9, -0.95, lit, scale);
  plotRotRect(c, s, 3.0, 4.5, -0.4, 0.4, lit, scale);
  plotRotRect(c, s, 2.8, 4.3, 0.95, 1.9, lit, scale);
  if (isLeadFist) {
    plotRotRect(c, s, -4.2, 0.8, -0.35, 0.35, RUNE_EDGE, scale);
  }
}

export function getWeaponTipWorld(
  weaponId: MeleeWeaponId,
  originX: number,
  originY: number,
  angleRad: number,
  facing: FacingDirection,
  state: WeaponPerspectiveState,
): { readonly x: number; readonly y: number } {
  const reach =
    weaponId === 'spear'
      ? state === 'thrust_lunge' ? 50 : 45
      : weaponId === 'greatsword'
        ? state === 'horizontal_forehand' ? 36 : 41
        : weaponId === 'axe_2h'
          ? 25
          : weaponId === 'sword'
            ? state === 'horizontal_forehand' || state === 'horizontal_backhand'
              ? 23.5
              : state === 'diagonal_forehand' || state === 'diagonal_backhand'
                ? 25.5
                : 28
            : 5;
  return {
    x: originX + Math.cos(angleRad) * reach * facing,
    y: originY + Math.sin(angleRad) * reach,
  };
}
