import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  mixAbgr,
  snapPx,
} from './compositor.ts';
import type {
  ClothNode,
  MaterialRamp,
  SkeletonRenderOptions,
  SolvedLegChain,
  SolvedLimbChain,
  SolvedSkeletonFrame,
} from './skeleton_types.ts';

const SCRATCH_W = 160;
const SCRATCH_H = 144;
const SCRATCH_OX = 80;
const SCRATCH_OY = 122;
const SCRATCH_SIZE = SCRATCH_W * SCRATCH_H;

const scratchSubPart = new Uint8Array(SCRATCH_SIZE);
const scratchTone = new Uint8Array(SCRATCH_SIZE);
const scratchRampId = new Uint8Array(SCRATCH_SIZE);
const scratchFixedColor = new Uint32Array(SCRATCH_SIZE);
const scratchNormX = new Int8Array(SCRATCH_SIZE);
const scratchNormY = new Int8Array(SCRATCH_SIZE);
const scratchTouched = new Int32Array(SCRATCH_SIZE);
let scratchTouchedCount = 0;

interface CompiledRamps {
  readonly ramps: readonly (readonly [number, number, number, number])[];
  readonly inkAbgr: number;
  readonly seamAbgr: number;
  readonly rimAbgr: number;
  readonly eyeAbgr: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly hitFlashAbgr: number;
  readonly ghostAbgr: number;
  readonly ghostAlpha: number;
}

function compileRamp(r: MaterialRamp): readonly [number, number, number, number] {
  return [hexToAbgr(r.lit), hexToAbgr(r.mid), hexToAbgr(r.dark), hexToAbgr(r.deep)];
}

function resetScratch(): void {
  for (let i = 0; i < scratchTouchedCount; i += 1) {
    const idx = scratchTouched[i] ?? 0;
    scratchSubPart[idx] = 0;
    scratchFixedColor[idx] = 0;
  }
  scratchTouchedCount = 0;
}

function plotScratch(
  lx: number,
  ly: number,
  subPart: number,
  rampId: number,
  nx: number,
  ny: number,
  dimStep = 0,
  fixedAbgr = 0,
  clipFloor = true,
): void {
  if (clipFloor && ly > 0) return;
  const gx = SCRATCH_OX + lx;
  const gy = SCRATCH_OY + ly;
  if (gx < 1 || gx >= SCRATCH_W - 1 || gy < 1 || gy >= SCRATCH_H - 1) return;
  const idx = gy * SCRATCH_W + gx;

  if ((scratchSubPart[idx] ?? 0) === 0) {
    scratchTouched[scratchTouchedCount] = idx;
    scratchTouchedCount += 1;
  }

  const lightDot = nx * -0.45 + ny * -0.72 + 0.34;
  let tone = lightDot > 0.62 ? 0 : lightDot > 0.22 ? 1 : lightDot > -0.18 ? 2 : 3;
  tone = Math.min(3, tone + dimStep);

  scratchSubPart[idx] = subPart;
  scratchRampId[idx] = rampId;
  scratchTone[idx] = tone;
  scratchFixedColor[idx] = fixedAbgr;
  scratchNormX[idx] = snapPx(nx * 64);
  scratchNormY[idx] = snapPx(ny * 64);
}

function drawDisc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  subPart: number,
  rampId: number,
  dimStep = 0,
  fixedAbgr = 0,
): void {
  const x0 = Math.floor(cx - rx - 0.5);
  const x1 = Math.ceil(cx + rx + 0.5);
  const y0 = Math.floor(cy - ry - 0.5);
  const y1 = Math.ceil(cy + ry + 0.5);
  const invRx = 1 / Math.max(0.6, rx);
  const invRy = 1 / Math.max(0.6, ry);

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const dx = (px - cx) * invRx;
      const dy = (py - cy) * invRy;
      if (dx * dx + dy * dy <= 1) {
        plotScratch(px, py, subPart, rampId, dx, dy, dimStep, fixedAbgr);
      }
    }
  }
}

function drawCapsule(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  ra: number,
  rb: number,
  subPart: number,
  rampId: number,
  bulge = 0,
  dimStep = 0,
): void {
  const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const r = ra + (rb - ra) * u + Math.sin(u * Math.PI) * bulge;
    drawDisc(ax + (bx - ax) * u, ay + (by - ay) * u, r, r, subPart, rampId, dimStep);
  }
}

function drawBoxLocal(
  x0: number,
  y0: number,
  w: number,
  h: number,
  subPart: number,
  rampId: number,
  dimStep = 0,
  fixedAbgr = 0,
): void {
  const ix0 = snapPx(x0);
  const iy0 = snapPx(y0);
  const iw = Math.max(1, snapPx(w));
  const ih = Math.max(1, snapPx(h));
  const cx = ix0 + (iw - 1) * 0.5;
  const cy = iy0 + (ih - 1) * 0.5;
  const invW = 2 / Math.max(1, iw);
  const invH = 2 / Math.max(1, ih);

  for (let py = iy0; py < iy0 + ih; py += 1) {
    for (let px = ix0; px < ix0 + iw; px += 1) {
      plotScratch(px, py, subPart, rampId, (px - cx) * invW, (py - cy) * invH, dimStep, fixedAbgr);
    }
  }
}

function drawClothStrip(
  nodes: readonly ClothNode[],
  rootRadius: number,
  tipRadius: number,
  subPart: number,
  rampId: number,
  dimStep = 0,
): void {
  const denom = Math.max(1, nodes.length - 1);
  for (let i = 1; i < nodes.length; i += 1) {
    const prev = nodes[i - 1];
    const curr = nodes[i];
    if (!prev || !curr) continue;
    const r0 = rootRadius + (tipRadius - rootRadius) * ((i - 1) / denom);
    const r1 = rootRadius + (tipRadius - rootRadius) * (i / denom);
    drawCapsule(prev.x, prev.y, curr.x, curr.y, r0, r1, subPart, rampId, 0, dimStep);
  }
}

// Flushes one layered anatomical group with lone-pixel cleanup, 1px #08070d contour, and 1px biome rim
function flushScratchLayer(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  compiled: CompiledRamps,
  enableRimLight: boolean,
): void {
  if (scratchTouchedCount === 0) return;

  for (let i = 0; i < scratchTouchedCount; i += 1) {
    const idx = scratchTouched[i] ?? 0;
    if ((scratchFixedColor[idx] ?? 0) !== 0) continue;
    const sp = scratchSubPart[idx] ?? 0;
    const myTone = scratchTone[idx] ?? 1;
    let sameNeighbor = false;
    const votes = [0, 0, 0, 0];
    const neighbors = [idx - 1, idx + 1, idx - SCRATCH_W, idx + SCRATCH_W];

    for (let n = 0; n < 4; n += 1) {
      const nIdx = neighbors[n] ?? 0;
      if ((scratchSubPart[nIdx] ?? 0) !== sp) continue;
      const nt = scratchTone[nIdx] ?? 1;
      votes[nt] = (votes[nt] ?? 0) + 1;
      if (nt === myTone) sameNeighbor = true;
    }
    if (!sameNeighbor) {
      let bestTone = myTone;
      let bestVotes = 0;
      for (let t = 0; t < 4; t += 1) {
        const count = votes[t] ?? 0;
        if (count > bestVotes) { bestVotes = count; bestTone = t; }
      }
      if (bestVotes > 0) scratchTone[idx] = bestTone;
    }
  }

  for (let i = 0; i < scratchTouchedCount; i += 1) {
    const idx = scratchTouched[i] ?? 0;
    const lx = (idx % SCRATCH_W) - SCRATCH_OX;
    const ly = Math.floor(idx / SCRATCH_W) - SCRATCH_OY;
    const sp = scratchSubPart[idx] ?? 0;
    const fixed = scratchFixedColor[idx] ?? 0;
    const ramp = compiled.ramps[scratchRampId[idx] ?? 0] ?? compiled.ramps[0];
    let color = fixed !== 0 ? fixed : (ramp?.[scratchTone[idx] ?? 1] ?? compiled.inkAbgr);

    const upEmpty = (scratchSubPart[idx - SCRATCH_W] ?? 0) === 0;
    const fwdEmpty = (scratchSubPart[idx + 1] ?? 0) === 0;
    if (enableRimLight && fixed === 0 && (upEmpty || fwdEmpty)) {
      if ((scratchNormY[idx] ?? 0) <= -14 || (scratchNormX[idx] ?? 0) >= 18) {
        color = mixAbgr(color, compiled.rimAbgr, 0.56);
      }
    }

    const downSp = scratchSubPart[idx + SCRATCH_W] ?? 0;
    const rightSp = scratchSubPart[idx + 1] ?? 0;
    if (fixed === 0 && ((downSp !== 0 && downSp > sp + 1) || (rightSp !== 0 && rightSp > sp + 1))) {
      color = compiled.seamAbgr;
    }

    const wx = frame.rootX + lx * frame.facing + compiled.offsetX;
    const wy = frame.floorY + ly + compiled.offsetY;

    if (compiled.ghostAbgr !== 0) {
      compositor.ditherPixel(wx, wy, compiled.ghostAbgr, compiled.ghostAlpha);
      continue;
    }

    const finalColor = compiled.hitFlashAbgr !== 0 ? compiled.hitFlashAbgr : color;
    compositor.putPixel(wx, wy, finalColor);

    const neighbors: readonly (readonly [number, number, number])[] = [
      [idx - 1, lx - 1, ly],
      [idx + 1, lx + 1, ly],
      [idx - SCRATCH_W, lx, ly - 1],
      [idx + SCRATCH_W, lx, ly + 1],
    ];
    for (let k = 0; k < 4; k += 1) {
      const entry = neighbors[k];
      if (!entry) continue;
      const [nIdx, nlx, nly] = entry;
      if (nly <= 0 && (scratchSubPart[nIdx] ?? 0) === 0) {
        compositor.putPixel(
          frame.rootX + nlx * frame.facing + compiled.offsetX,
          frame.floorY + nly + compiled.offsetY,
          compiled.inkAbgr,
        );
      }
    }
  }
  resetScratch();
}

function rasterizeArm(frame: SolvedSkeletonFrame, arm: SolvedLimbChain, isBackArm: boolean): void {
  const spec = frame.archetype;
  const dim = isBackArm ? 1 : 0;
  const id = spec.id;
  const pauldronR = id === 'HeavyBrute'
    ? spec.upperArmRadiusPx * 1.6
    : id === 'ColossalPinnacle'
      ? spec.upperArmRadiusPx * 1.7
      : spec.upperArmRadiusPx * 1.32;

  drawCapsule(arm.shoulderX, arm.shoulderY, arm.elbowX, arm.elbowY, spec.upperArmRadiusPx, spec.upperArmRadiusPx * 0.85, 2, id === 'FloatingCaster' ? 0 : 3, 0.2, dim);
  drawDisc(arm.shoulderX, arm.shoulderY - 0.5, pauldronR, pauldronR * 0.9, 3, 0, dim);

  if (!isBackArm && (id === 'HeavyBrute' || id === 'ColossalPinnacle')) {
    drawCapsule(arm.shoulderX - 1, arm.shoulderY - pauldronR, arm.shoulderX - 2.5, arm.shoulderY - pauldronR - 3.2, 1.4, 0.6, 4, 2, 0, dim);
  }

  drawDisc(arm.elbowX, arm.elbowY, spec.foreArmRadiusPx * 0.92, spec.foreArmRadiusPx * 0.92, 3, 2, dim);
  drawCapsule(arm.elbowX, arm.elbowY, arm.handX, arm.handY, spec.foreArmRadiusPx * 1.12, spec.foreArmRadiusPx * 0.72, 4, 0, id === 'FloatingCaster' ? 0.75 : 0.22, dim);
  const cuffX = arm.elbowX + (arm.handX - arm.elbowX) * 0.72;
  const cuffY = arm.elbowY + (arm.handY - arm.elbowY) * 0.72;
  drawDisc(cuffX, cuffY, spec.foreArmRadiusPx * 1.02, spec.foreArmRadiusPx * 1.02, 4, 2, dim);

  const fdx = Math.sin(arm.foreAngleRad);
  const fdy = Math.cos(arm.foreAngleRad);
  const px = -fdy;
  const py = fdx;
  if (id === 'ClockworkConstruct') {
    drawCapsule(arm.handX, arm.handY, arm.handX + fdx * 3.0 + px * 1.6, arm.handY + fdy * 3.0 + py * 1.6, 1.2, 0.7, 5, 2, 0, dim);
    drawCapsule(arm.handX, arm.handY, arm.handX + fdx * 3.0 - px * 1.6, arm.handY + fdy * 3.0 - py * 1.6, 1.2, 0.7, 5, 2, 0, dim);
  } else if (id === 'FloatingCaster') {
    drawDisc(arm.handX, arm.handY, spec.foreArmRadiusPx * 0.75, spec.foreArmRadiusPx * 0.75, 5, 2, dim);
    drawCapsule(arm.handX, arm.handY, arm.handX + fdx * 2.4 + px * 0.8, arm.handY + fdy * 2.4 + py * 0.8, 0.9, 0.5, 5, 2, 0, dim);
  } else {
    drawDisc(arm.handX + fdx * 0.5, arm.handY + fdy * 0.5, spec.foreArmRadiusPx * 0.94, spec.foreArmRadiusPx * 0.88, 5, 2, dim);
  }
}

function rasterizeLeg(frame: SolvedSkeletonFrame, leg: SolvedLegChain, subPartBase: number, dim: number): void {
  const spec = frame.archetype;
  drawCapsule(leg.hipX, leg.hipY, leg.kneeX, leg.kneeY, spec.thighRadiusPx, spec.thighRadiusPx * 0.84, subPartBase, 3, 0.25, dim);
  drawDisc(leg.kneeX + 0.4, leg.kneeY, spec.shinRadiusPx * 0.95, spec.shinRadiusPx * 0.95, subPartBase + 1, 2, dim);
  drawCapsule(leg.kneeX, leg.kneeY, leg.ankleX, leg.ankleY, spec.shinRadiusPx, spec.shinRadiusPx * 0.84, subPartBase + 1, 0, 0.2, dim);
  const footTopY = leg.ankleY - 1.5;
  drawBoxLocal(leg.ankleX - spec.shinRadiusPx * 0.95, footTopY, spec.shinRadiusPx * 1.7, 3.5, subPartBase + 1, 0, dim);
  drawBoxLocal(leg.ankleX + spec.shinRadiusPx * 0.35, footTopY + 1.3, spec.shinRadiusPx * 1.45, 2.2, subPartBase + 1, 2, dim);
}

function rasterizeBackCape(frame: SolvedSkeletonFrame): void {
  const id = frame.archetype.id;
  const capeR = id === 'ColossalPinnacle' ? 4.4 : id === 'FloatingCaster' ? 2.8 : 2.1;
  drawClothStrip(frame.backClothLocal, capeR, Math.max(1.1, capeR * 0.55), 1, 1, 1);
}

function rasterizeTorsoGroup(frame: SolvedSkeletonFrame, compiled: CompiledRamps, skipBackCape: boolean): void {
  const spec = frame.archetype;
  const id = spec.id;
  if (!skipBackCape) {
    rasterizeBackCape(frame);
  }

  if (spec.isFloating) {
    const hemY = frame.pelvisLocalY + 13.5;
    for (let i = 0; i <= 10; i += 1) {
      const u = i / 10;
      const y = frame.pelvisLocalY + (hemY - frame.pelvisLocalY) * u;
      const rx = spec.torsoHalfWidthWaistPx * (1 + u * 0.65);
      drawDisc(frame.pelvisLocalX + frame.pose.clothSwayBias * u * 1.4, y, rx, 1.8, 3, 0, 0);
    }
    for (const jagX of [-4, -1, 2, 5]) {
      drawCapsule(
        frame.pelvisLocalX + jagX + frame.pose.clothSwayBias,
        hemY - 1,
        frame.pelvisLocalX + jagX + frame.pose.clothSwayBias * 1.4,
        hemY + 3.5,
        1.5,
        0.7,
        3,
        0,
        0,
      );
    }
  } else {
    rasterizeLeg(frame, frame.backLegLocal, 2, 1);
    rasterizeLeg(frame, frame.frontLegLocal, 4, 0);
  }

  drawDisc(frame.pelvisLocalX, frame.pelvisLocalY, spec.torsoHalfWidthWaistPx * 1.05, 3.2, 6, 3, 0);

  const torsoSteps = Math.max(6, Math.ceil(spec.torsoLengthPx));
  for (let i = 0; i <= torsoSteps; i += 1) {
    const u = i / torsoSteps;
    const tx = frame.pelvisLocalX + (frame.chestLocalX - frame.pelvisLocalX) * u;
    const ty = frame.pelvisLocalY + (frame.chestLocalY - frame.pelvisLocalY) * u;
    const rx = spec.torsoHalfWidthWaistPx * 0.9 + (spec.torsoHalfWidthTopPx - spec.torsoHalfWidthWaistPx * 0.9) * (u * u);
    drawDisc(tx, ty, rx, 2.4, 7, 0, 0);
  }

  if (id === 'ColossalPinnacle' || id === 'HeavyBrute') {
    const fauldLen = id === 'ColossalPinnacle' ? 8.5 : 5.5;
    drawCapsule(frame.pelvisLocalX - spec.torsoHalfWidthWaistPx * 0.8, frame.pelvisLocalY + 1, frame.pelvisLocalX - spec.torsoHalfWidthWaistPx * 0.98, frame.pelvisLocalY + fauldLen, 2.4, 1.6, 8, 0, 0);
    drawCapsule(frame.pelvisLocalX + spec.torsoHalfWidthWaistPx * 0.75, frame.pelvisLocalY + 1, frame.pelvisLocalX + spec.torsoHalfWidthWaistPx * 0.92, frame.pelvisLocalY + fauldLen, 2.2, 1.5, 8, 0, 0);
  }

  drawBoxLocal(frame.pelvisLocalX - spec.torsoHalfWidthWaistPx, frame.pelvisLocalY - 1.5, spec.torsoHalfWidthWaistPx * 2.05, 2.4, 8, 2, 0);
  drawClothStrip(frame.frontStoleLocal, id === 'ColossalPinnacle' ? 2.4 : 1.8, 1.1, 9, id === 'ColossalPinnacle' || id === 'FloatingCaster' ? 2 : 1, 0);

  const midChestX = (frame.pelvisLocalX + frame.chestLocalX) * 0.5 + 1.2;
  const midChestY = (frame.pelvisLocalY + frame.chestLocalY) * 0.5;

  if (id === 'ClockworkConstruct') {
    drawBoxLocal(midChestX - 2.5, midChestY - 3, 6, 6, 10, 3, 0, hexToAbgr('#ff9b42'));
    drawBoxLocal(midChestX - 1, midChestY - 3, 1, 6, 10, 2, 0, compiled.inkAbgr);
    drawBoxLocal(midChestX + 1.5, midChestY - 3, 1, 6, 10, 2, 0, compiled.inkAbgr);
  } else if (id === 'ColossalPinnacle') {
    drawCapsule(frame.chestLocalX - spec.torsoHalfWidthTopPx * 0.85, frame.chestLocalY - 0.5, frame.chestLocalX + spec.torsoHalfWidthTopPx * 0.95, frame.chestLocalY - 0.5, 1.8, 1.8, 10, 2, 0);
    drawDisc(midChestX + 0.8, midChestY - 1, 3.3, 3.8, 10, 3, 0);
    drawDisc(midChestX + 0.8, midChestY - 1, 2.0, 2.4, 11, 2, 0, compiled.eyeAbgr);
  } else if (id === 'HeavyBrute') {
    drawCapsule(frame.chestLocalX - 5.5, frame.chestLocalY + 1.5, frame.pelvisLocalX + 5.0, frame.pelvisLocalY - 1.5, 1.3, 1.3, 10, 2, 0);
  } else if (id === 'Humanoid') {
    drawCapsule(frame.chestLocalX - 3.5, frame.chestLocalY + 1, frame.pelvisLocalX + 3.5, frame.pelvisLocalY - 1, 1.0, 1.0, 10, 2, 0);
  }
}

function rasterizeHeadGroup(frame: SolvedSkeletonFrame, compiled: CompiledRamps): void {
  const spec = frame.archetype;
  const id = spec.id;
  const hx = frame.headLocalX;
  const hy = frame.headLocalY;

  if (id === 'ColossalPinnacle') {
    for (let deg = 0; deg < 360; deg += 12) {
      const rad = (deg * Math.PI) / 180;
      drawDisc(hx - 1 + Math.cos(rad) * 10.5, hy - 2 + Math.sin(rad) * 10.5, 1.0, 1.0, 1, 2, 0);
    }
  }

  drawCapsule(frame.chestLocalX, frame.chestLocalY, hx, hy + 1.5, spec.headRxPx * 0.55, spec.headRxPx * 0.5, 2, 3, 0);

  if (id === 'Humanoid') {
    drawDisc(hx, hy, spec.headRxPx, spec.headRyPx, 3, 1, 0);
    drawCapsule(hx - 1.5, hy - spec.headRyPx + 1, hx - 4.5, hy - spec.headRyPx - spec.crownExtraPx, 2.4, 0.8, 3, 1, 0);
    drawBoxLocal(hx + 0.5, hy - 1.6, 3.2, 3.2, 4, 3, 0, compiled.inkAbgr);
    plotScratch(snapPx(hx + 2.2), snapPx(hy - 0.5), 5, 2, 0, -1, 0, compiled.eyeAbgr);
    plotScratch(snapPx(hx + 1.2), snapPx(hy - 0.5), 5, 2, 0, -1, 0, compiled.eyeAbgr);
  } else if (id === 'HeavyBrute') {
    drawDisc(hx + 0.6, hy, spec.headRxPx, spec.headRyPx, 3, 0, 0);
    drawBoxLocal(hx - spec.headRxPx + 1, hy + 0.5, spec.headRxPx * 2 - 1, 3.5, 3, 0, 0);
    drawCapsule(hx + 1, hy - spec.headRyPx, hx + 2.5, hy - spec.headRyPx - 3, 1.5, 0.7, 4, 2, 0);
    drawBoxLocal(hx + 1.5, hy - 1.5, 3.2, 1.2, 5, 3, 0, compiled.inkAbgr);
    drawBoxLocal(hx + 2.6, hy - 1.5, 1.2, 4.0, 5, 3, 0, compiled.inkAbgr);
    plotScratch(snapPx(hx + 2.8), snapPx(hy - 1.0), 6, 2, 1, 0, 0, compiled.eyeAbgr);
  } else if (id === 'FloatingCaster') {
    drawDisc(hx, hy, spec.headRxPx, spec.headRyPx, 3, 0, 0);
    drawCapsule(hx, hy - spec.headRyPx + 1, hx - 1.8, hy - spec.headRyPx - spec.crownExtraPx, 3.0, 0.8, 3, 0, 0);
    drawCapsule(hx - 3, hy - 2.2, hx + 3.5, hy - 2.2, 1.0, 1.0, 4, 2, 0);
    drawBoxLocal(hx + 0.5, hy - 1.2, 3.4, 3.4, 5, 3, 0, compiled.inkAbgr);
    plotScratch(snapPx(hx + 1.6), snapPx(hy), 6, 1, 1, 0, 0, compiled.eyeAbgr);
    plotScratch(snapPx(hx + 3.0), snapPx(hy), 6, 1, 1, 0, 0, compiled.eyeAbgr);
  } else if (id === 'ClockworkConstruct') {
    drawBoxLocal(hx - spec.headRxPx, hy - spec.headRyPx, spec.headRxPx * 2, spec.headRyPx * 2, 3, 0, 0);
    drawCapsule(hx - 0.5, hy - spec.headRyPx, hx - 0.5, hy - spec.headRyPx - spec.crownExtraPx, 1.2, 0.8, 4, 2, 0);
    drawBoxLocal(hx + 0.5, hy - 1.0, 4.0, 2.0, 5, 3, 0, compiled.inkAbgr);
    plotScratch(snapPx(hx + 2.0), snapPx(hy), 6, 2, 1, 0, 0, compiled.eyeAbgr);
    plotScratch(snapPx(hx + 3.0), snapPx(hy), 6, 2, 1, 0, 0, compiled.eyeAbgr);
  } else {
    drawDisc(hx, hy, spec.headRxPx, spec.headRyPx, 3, 0, 0);
    drawCapsule(hx, hy - spec.headRyPx + 1, hx + 0.4, hy - spec.headRyPx - spec.crownExtraPx, 3.8, 0.9, 4, 2, 0);
    drawCapsule(hx - 3.2, hy - spec.headRyPx, hx - 4.2, hy - spec.headRyPx - 6.5, 1.3, 0.6, 4, 2, 0);
    drawCapsule(hx + 3.2, hy - spec.headRyPx, hx + 4.2, hy - spec.headRyPx - 6.5, 1.3, 0.6, 4, 2, 0);
    drawDisc(hx + 1.4, hy + 0.4, 3.0, 3.6, 5, 2, 0);
    plotScratch(snapPx(hx + 2.4), snapPx(hy - 0.4), 6, 2, 1, 0, 0, compiled.eyeAbgr);
  }
}

function buildCompiledRamps(frame: SolvedSkeletonFrame, options: SkeletonRenderOptions): CompiledRamps {
  const pal = frame.archetype.palette;
  return {
    ramps: [
      compileRamp(pal.primaryArmor),
      compileRamp(pal.secondaryCloth),
      compileRamp(pal.trimMetal),
      compileRamp(pal.underSuit),
    ],
    inkAbgr: hexToAbgr(INK_CONTOUR_HEX),
    seamAbgr: hexToAbgr('#12101c'),
    rimAbgr: hexToAbgr(options.biomeRimHex),
    eyeAbgr: hexToAbgr(pal.eyeGlowHex),
    offsetX: options.offsetX ?? 0,
    offsetY: options.offsetY ?? 0,
    hitFlashAbgr: options.hitFlashHex ? hexToAbgr(options.hitFlashHex) : 0,
    ghostAbgr: options.ghostTintHex ? hexToAbgr(options.ghostTintHex) : 0,
    ghostAlpha: options.ghostAlpha ?? 0.5,
  };
}

export function renderSkeletonContactShadow(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options?: { readonly offsetX?: number | undefined; readonly offsetY?: number | undefined; readonly shadowScale?: number | undefined },
): void {
  const spec = frame.archetype;
  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const hoverScale = spec.isFloating ? Math.max(0.75, 1 - frame.pose.hoverOffsetPx * 0.04) : 1;
  const liftScale = frame.airborneLiftPx > 0 ? Math.max(0.42, 1 - frame.airborneLiftPx / 95) : 1;
  const collapseSpread = 1 + frame.collapseProgress * 0.35;
  const scale = (options?.shadowScale ?? 1) * hoverScale * liftScale * collapseSpread;
  const shadowRx = Math.max(4, snapPx(spec.shadowRxPx * scale));
  const shadowRy = Math.max(1, spec.shadowRyPx);
  const sx = frame.sockets.feet.x + (options?.offsetX ?? 0);
  const sy = frame.sockets.feet.y + (options?.offsetY ?? 0);
  compositor.fillEllipse(sx, sy + 1, shadowRx + 2, shadowRy + 1, inkAbgr, 0.45);
  compositor.fillEllipse(sx, sy, shadowRx, shadowRy, inkAbgr, 0.92);
}

export function renderSkeletonBackCape(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options: SkeletonRenderOptions,
): void {
  const compiled = buildCompiledRamps(frame, options);
  resetScratch();
  rasterizeBackCape(frame);
  flushScratchLayer(compositor, frame, compiled, true);
}

export function renderSolvedSkeleton(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options: SkeletonRenderOptions,
): void {
  const spec = frame.archetype;
  const pal = spec.palette;
  const compiled = buildCompiledRamps(frame, options);
  const isGhost = compiled.ghostAbgr !== 0;

  if (!options.skipContactShadow && !isGhost) {
    renderSkeletonContactShadow(compositor, frame, {
      offsetX: options.offsetX,
      offsetY: options.offsetY,
      shadowScale: options.shadowScale,
    });
  }

  resetScratch();
  rasterizeArm(frame, frame.backArmLocal, true);
  flushScratchLayer(compositor, frame, compiled, false);
  options.callbacks?.onLayerDrawn?.('backArm');

  options.callbacks?.onDrawBackWeapon?.(compositor, frame.sockets);
  options.callbacks?.onLayerDrawn?.('backWeapon');

  resetScratch();
  rasterizeTorsoGroup(frame, compiled, options.skipBackCape === true);
  flushScratchLayer(compositor, frame, compiled, true);
  options.callbacks?.onLayerDrawn?.('torso');

  resetScratch();
  rasterizeHeadGroup(frame, compiled);
  flushScratchLayer(compositor, frame, compiled, true);
  options.callbacks?.onLayerDrawn?.('head');

  resetScratch();
  rasterizeArm(frame, frame.frontArmLocal, false);
  flushScratchLayer(compositor, frame, compiled, true);
  options.callbacks?.onLayerDrawn?.('frontArm');

  options.callbacks?.onDrawMainWeapon?.(compositor, frame.sockets);
  options.callbacks?.onLayerDrawn?.('mainWeapon');

  if (!isGhost && options.emitCharacterGlow !== false && pal.coreGlowHex) {
    const ox = compiled.offsetX;
    const oy = compiled.offsetY;
    if (spec.id === 'FloatingCaster') {
      compositor.drawQuantizedGlow(frame.sockets.muzzle.x + ox, frame.sockets.muzzle.y + oy, 9, pal.coreGlowHex, 0.52, 2);
    } else if (spec.id === 'ClockworkConstruct') {
      compositor.drawQuantizedGlow(frame.sockets.torso.x + frame.facing * 2 + ox, frame.sockets.torso.y + oy, 12, pal.coreGlowHex, 0.58, 3);
    } else if (spec.id === 'ColossalPinnacle') {
      compositor.drawQuantizedGlow(frame.sockets.torso.x + frame.facing * 2 + ox, frame.sockets.torso.y - 2 + oy, 15, pal.coreGlowHex, 0.55, 3);
      compositor.drawQuantizedGlow(frame.sockets.head.x + ox, frame.sockets.head.y - 3 + oy, 13, pal.eyeGlowHex, 0.38, 2);
    }
  }
}
