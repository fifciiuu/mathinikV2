import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  snapPx,
} from './compositor.ts';
import type { FacingDirection } from './skeleton_types.ts';

export type SlashArcStyle =
  | 'sword_horiz'
  | 'sword_backhand'
  | 'sword_deep_cleave'
  | 'axe_chop'
  | 'axe_low_rip'
  | 'axe_cleave'
  | 'greatsword_sweep'
  | 'greatsword_rising'
  | 'greatsword_overhead'
  | 'spear_thrust'
  | 'spear_impale'
  | 'gauntlet_jab'
  | 'gauntlet_uppercut'
  | 'graze_clip'
  | 'whiff_air';

export interface ActiveSlashArc {
  readonly style: SlashArcStyle;
  readonly originX: number;
  readonly originY: number;
  readonly facing: FacingDirection;
  readonly aimElevationRad: number;
  readonly progress: number;
  readonly isCrit: boolean;
  readonly radiusPx: number;
  readonly bladeLocked: boolean;
}

export function renderFinisherGlint(
  compositor: DualBufferCompositor,
  x: number,
  y: number,
  progress: number,
  offsetX = 0,
  offsetY = 0,
): void {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  const env = Math.sin(p * Math.PI);
  if (env <= 0.04) return;
  const cx = x + offsetX;
  const cy = y + offsetY;
  const arm = Math.max(3, snapPx(4 + env * 10));
  const diag = Math.max(1, snapPx(1.5 + env * 4.5));
  const core = hexToAbgr('#ffffff');
  const steel = hexToAbgr('#dce6f5');
  const gold = hexToAbgr('#f2c14e');

  compositor.drawLine(cx - arm, cy, cx + arm, cy, gold);
  compositor.drawLine(cx, cy - arm, cx, cy + arm, gold);
  compositor.drawLine(cx - diag, cy - diag, cx + diag, cy + diag, steel);
  compositor.drawLine(cx - diag, cy + diag, cx + diag, cy - diag, steel);
  compositor.fillRect(cx - 1, cy - 1, 3, 3, core);
  compositor.drawQuantizedGlow(cx, cy, 9 + env * 8, '#f2c14e', 0.56 * env, 3);
}

export function renderEquipGlint(
  compositor: DualBufferCompositor,
  x: number,
  y: number,
  progress: number,
  isGauntletBurst: boolean,
  offsetX = 0,
  offsetY = 0,
): void {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  const env = Math.sin(p * Math.PI);
  if (env <= 0.05) return;
  const cx = x + offsetX;
  const cy = y + offsetY;
  const arm = Math.max(2, snapPx(2 + env * (isGauntletBurst ? 8 : 5)));
  const steel = hexToAbgr('#e6edf7');
  const cyan = hexToAbgr('#9fd3eb');
  compositor.drawLine(cx - arm, cy, cx + arm, cy, steel);
  compositor.drawLine(cx, cy - arm, cx, cy + arm, steel);
  if (isGauntletBurst) {
    const d = Math.max(1, snapPx(arm * 0.6));
    compositor.drawLine(cx - d, cy - d, cx + d, cy + d, cyan);
    compositor.drawLine(cx - d, cy + d, cx + d, cy - d, cyan);
  }
  compositor.putPixel(cx, cy, hexToAbgr('#ffffff'));
  compositor.drawQuantizedGlow(cx, cy, isGauntletBurst ? 11 : 6, '#c6d4e1', 0.45 * env, 2);
}

function drawSpearNeedleCone(
  compositor: DualBufferCompositor,
  ox: number,
  oy: number,
  f: FacingDirection,
  aim: number,
  p: number,
  fade: number,
  isImpale: boolean,
  isCrit: boolean,
): void {
  const dx = Math.cos(aim) * f;
  const dy = Math.sin(aim);
  const px = -dy;
  const py = dx;
  const coreCol = hexToAbgr('#ffffff');
  const steelCol = hexToAbgr(isCrit ? '#dce8f8' : '#c6d4e1');
  const rimCol = hexToAbgr(isImpale ? '#f2c14e' : '#7b8ca8');

  const len = isImpale ? 30 : 21;
  const halfSpread = isImpale ? 4.4 : 3.0;
  const tipX = ox + dx * (len * 0.42);
  const tipY = oy + dy * (len * 0.42);
  const tailX = ox - dx * (len * 0.58);
  const tailY = oy - dy * (len * 0.58);

  for (let s = -halfSpread; s <= halfSpread; s += 0.65) {
    const ratio = Math.abs(s) / halfSpread;
    const col = ratio < 0.28 ? coreCol : ratio < 0.7 ? steelCol : rimCol;
    const startShift = ratio * 5;
    compositor.drawLine(
      tailX + px * s + dx * startShift,
      tailY + py * s + dy * startShift,
      tipX + px * (s * 0.14),
      tipY + py * (s * 0.14),
      col,
    );
  }

  const ringRx = Math.max(2, snapPx((isImpale ? 6.5 : 4.2) * (0.65 + p * 0.55)));
  const ringRy = Math.max(3, snapPx((isImpale ? 11.5 : 7.5) * (0.65 + p * 0.55)));
  const ringSteps = 28;
  for (let i = 0; i < ringSteps; i += 1) {
    const a = (i / ringSteps) * Math.PI * 2;
    const rx = ox + Math.cos(a) * ringRx;
    const ry = oy + Math.sin(a) * ringRy;
    compositor.ditherPixel(rx, ry, i % 3 === 0 ? coreCol : steelCol, fade);
  }
  compositor.drawQuantizedGlow(ox, oy, isImpale ? 14 : 9, isImpale ? '#f2c14e' : '#c6d4e1', 0.48 * fade, 2);
}

function drawKnuckleShockCone(
  compositor: DualBufferCompositor,
  ox: number,
  oy: number,
  f: FacingDirection,
  aim: number,
  p: number,
  fade: number,
  isCrit: boolean,
): void {
  const dx = Math.cos(aim) * f;
  const dy = Math.sin(aim);
  const px = -dy;
  const py = dx;
  const coneLen = isCrit ? 14 : 11;
  const halfSpread = isCrit ? 5.2 : 4.2;
  const core = hexToAbgr('#ffffff');
  const silver = hexToAbgr('#d5e1f0');
  const edge = hexToAbgr('#7889a6');

  const frontX = ox + dx * (coneLen * (0.75 + p * 0.25));
  const frontY = oy + dy * (coneLen * (0.75 + p * 0.25));
  for (let s = -halfSpread; s <= halfSpread; s += 0.65) {
    const r = Math.abs(s) / halfSpread;
    const col = r < 0.35 ? core : r < 0.72 ? silver : edge;
    compositor.drawLine(ox + px * (s * 0.45), oy + py * (s * 0.45), frontX + px * s - dx * (r * 4.5), frontY + py * s - dy * (r * 4.5), col);
  }
  compositor.drawQuantizedGlow(ox + dx * 6, oy + dy * 6, 8, '#dce8f8', 0.42 * fade, 2);
}

export function renderMeleeSlashArc(
  compositor: DualBufferCompositor,
  arc: ActiveSlashArc,
  offsetX = 0,
  offsetY = 0,
): void {
  const p = arc.progress < 0 ? 0 : arc.progress > 1 ? 1 : arc.progress;
  const fade = Math.max(0, 1 - p);
  if (fade <= 0.05) return;

  const ox = arc.originX + offsetX;
  const oy = arc.originY + offsetY;
  const f = arc.facing;
  const aim = arc.aimElevationRad;

  if (arc.style === 'spear_thrust' || arc.style === 'spear_impale') {
    drawSpearNeedleCone(compositor, ox, oy, f, aim, p, fade, arc.style === 'spear_impale', arc.isCrit);
    return;
  }

  if (arc.style === 'gauntlet_jab') {
    drawKnuckleShockCone(compositor, ox, oy, f, aim, p, fade, arc.isCrit);
    return;
  }

  const isWhiff = arc.style === 'whiff_air';
  const isGraze = arc.style === 'graze_clip';
  const edgeCol = hexToAbgr(isWhiff ? '#8e889c' : isGraze ? '#d49a52' : '#ffffff');
  const midCol = hexToAbgr(
    isWhiff ? '#5c586b' : isGraze ? '#a36f33' : arc.isCrit ? '#e8eef7' : '#c6d4e1',
  );
  const trailCol = hexToAbgr(
    isWhiff ? '#2e2b3b' : isGraze ? '#69441e' : arc.isCrit ? '#f2c14e' : '#5e6b85',
  );
  const glowHex = isWhiff ? '#8e889c' : isGraze ? '#d49a52' : arc.isCrit ? '#f2c14e' : '#c6d4e1';

  let startA = -0.68;
  let endA = 0.68;
  let squashY = 0.26;
  let bandPx = 6;
  let radiusX = arc.radiusPx;

  if (arc.style === 'sword_horiz') {
    startA = -1.72;
    endA = 0.54;
    squashY = 0.88;
    bandPx = 7;
    radiusX = arc.radiusPx * 1.08;
  } else if (arc.style === 'sword_backhand') {
    startA = 1.32;
    endA = -0.96;
    squashY = 0.9;
    bandPx = 7;
    radiusX = arc.radiusPx * 1.1;
  } else if (arc.style === 'sword_deep_cleave') {
    startA = -1.82;
    endA = 0.68;
    squashY = 0.94;
    bandPx = 11;
    radiusX = arc.radiusPx * 1.5;
  } else if (arc.style === 'greatsword_sweep') {
    startA = -1.28;
    endA = 1.12;
    squashY = 0.3;
    bandPx = 10;
    radiusX = arc.radiusPx * 1.08;
  } else if (arc.style === 'greatsword_rising') {
    startA = 0.88;
    endA = -1.32;
    squashY = 0.88;
    bandPx = 10;
  } else if (arc.style === 'greatsword_overhead') {
    startA = -1.86;
    endA = 0.62;
    squashY = 1.04;
    bandPx = 13;
  } else if (arc.style === 'axe_chop' || arc.style === 'axe_cleave') {
    startA = -1.38;
    endA = 0.56;
    squashY = 0.84;
    bandPx = arc.style === 'axe_cleave' ? 10 : 8;
  } else if (arc.style === 'axe_low_rip') {
    startA = 0.72;
    endA = -1.06;
    squashY = 0.82;
    bandPx = 8;
  } else if (arc.style === 'gauntlet_uppercut') {
    startA = 0.72;
    endA = -1.68;
    squashY = 1.04;
    bandPx = 10;
  } else if (isGraze) {
    startA = -0.46;
    endA = 0.38;
    squashY = 0.34;
    bandPx = 4;
  } else {
    startA = -0.58;
    endA = 0.52;
    squashY = 0.28;
    bandPx = 4;
  }

  const arcSpan = Math.abs(endA - startA);
  const steps = Math.max(96, Math.ceil(radiusX * arcSpan * 2.8));
  const leadCut = p * 0.38;
  const inkCol = hexToAbgr(INK_CONTOUR_HEX);

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    if (u < leadCut) continue;
    const normU = (u - leadCut) / Math.max(0.05, 1 - leadCut);
    const ang = startA + (endA - startA) * u + aim * 0.55;
    const taper = Math.sin(normU * Math.PI);
    const thickness = Math.max(1, snapPx(bandPx * Math.pow(taper, 0.72) * fade));
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang) * squashY;

    if (!isWhiff && thickness >= 2 && fade > 0.35) {
      compositor.putPixel(ox + cosA * (radiusX + 1) * f, oy + sinA * (radiusX + 1), inkCol);
    }

    for (let b = 0; b < thickness; b += 1) {
      const r = radiusX - b;
      const col = b <= 1 ? edgeCol : b <= thickness * 0.55 ? midCol : trailCol;
      const alpha = b <= 1 ? Math.min(1, fade * 1.25) : Math.min(1, fade * (1.05 - (b / Math.max(1, thickness)) * 0.35));
      compositor.ditherPixel(ox + cosA * r * f, oy + sinA * r, col, alpha);
    }
  }

  const midAng = (startA + endA) * 0.5 + aim * 0.55;
  const glowX = ox + Math.cos(midAng) * (radiusX * 0.85) * f;
  const glowY = oy + Math.sin(midAng) * (radiusX * 0.85) * squashY;
  compositor.drawQuantizedGlow(
    glowX,
    glowY,
    isWhiff ? 6 : arc.isCrit ? 14 : 9,
    glowHex,
    (isWhiff ? 0.18 : arc.isCrit ? 0.52 : 0.34) * fade,
    arc.isCrit ? 3 : 2,
  );
}
