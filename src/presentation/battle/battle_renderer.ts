import type { BiomeDefinition } from '../../data/biomes.ts';
import {
  type DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  hexToAbgr,
  snapPx,
} from '../render/compositor.ts';
import type { CombatFxParticle, RenderPools } from '../render/pools.ts';
import {
  renderSkeletonBackCape,
  renderSkeletonContactShadow,
  renderSkeletonGizmos,
  renderSolvedSkeleton,
} from '../render/skeletons.ts';
import {
  getWeaponTipWorld,
  renderDroppedMeleeWeapon,
  renderEquipGlint,
  renderFinisherGlint,
  renderMeleeSlashArc,
  renderMeleeWeapon,
} from '../render/weapon_renderer.ts';
import type {
  BattleDrawLayer,
  BattleSceneSnapshot,
  FighterRenderState,
} from './battle_types.ts';
import {
  type BattleCameraSnapshot,
  CAMERA_PARALLAX_FAR,
  CAMERA_PARALLAX_MID,
  CAMERA_PARALLAX_NEAR,
  CAMERA_PARALLAX_WORLD,
  CORRIDOR_OVERDRAW_MIN_X,
  CORRIDOR_OVERDRAW_PAD_PX,
  getCameraLayerOffsetX,
  getCameraLayerOffsetY,
} from './camera.ts';

export interface BattleRendererOptions {
  readonly biome: BiomeDefinition;
  readonly pools: RenderPools;
  readonly showGizmos?: boolean | undefined;
  readonly drawBackdrop?:
    | ((
        compositor: DualBufferCompositor,
        biome: BiomeDefinition,
        showGizmos: boolean,
        camera: BattleCameraSnapshot,
      ) => void)
    | undefined;
  readonly onLayerDrawn?: ((layer: BattleDrawLayer) => void) | undefined;
}

function alignTileStart(minX: number, anchorX: number, stride: number): number {
  return anchorX + Math.floor((minX - anchorX) / stride) * stride;
}

// Phase-locked corridor tiling across [-64 .. compositor.width + 64] per layer prevents resize jumps and scroll seams
export function drawParallaxArenaBackdrop(
  compositor: DualBufferCompositor,
  biome: BiomeDefinition,
  showGizmos: boolean,
  camera: BattleCameraSnapshot,
): void {
  const pal = biome.palette;
  const bufW = compositor.width;
  const bufH = compositor.height;
  const originX = compositor.viewOriginOffsetX;
  const offFar = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_FAR, originX);
  const offMid = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_MID, originX);
  const offNear = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_NEAR, originX);
  const offWorld = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_WORLD, originX);
  const offY = getCameraLayerOffsetY(camera);
  const pad = CORRIDOR_OVERDRAW_PAD_PX;

  compositor.clear(pal.skyTop);
  compositor.fillRect(0, 38 + offY, bufW, 66, hexToAbgr(pal.skyBottom));
  compositor.fillRect(0, 104 + offY, bufW, FLOOR_Y - 104, hexToAbgr(pal.farWall));

  const farRibAbgr = hexToAbgr(pal.fogTint);
  const farStart = alignTileStart(-offFar - pad, CORRIDOR_OVERDRAW_MIN_X, 80);
  const farMaxX = bufW - offFar + pad;
  for (let fx = farStart; fx <= farMaxX; fx += 80) {
    const sx = fx + offFar;
    compositor.fillRect(sx, 26 + offY, 6, FLOOR_Y - 26, farRibAbgr);
    compositor.fillRect(sx + 26, 48 + offY, 16, 36, hexToAbgr(pal.skyTop));
  }

  const archAbgr = hexToAbgr(pal.midArch);
  const fogAbgr = hexToAbgr(pal.fogTint);
  const midStart = alignTileStart(-offMid - pad, CORRIDOR_OVERDRAW_MIN_X, 96);
  const midMaxX = bufW - offMid + pad;
  for (let ax = midStart; ax <= midMaxX; ax += 96) {
    const sx = ax + offMid;
    compositor.fillRect(sx, 56 + offY, 14, FLOOR_Y - 56, archAbgr);
    compositor.fillRect(sx + 14, 64 + offY, 82, 8, archAbgr);
    compositor.fillRect(sx + 20, 72 + offY, 70, 6, fogAbgr);
  }

  const bracketAbgr = hexToAbgr('#282436');
  const flameAbgr = hexToAbgr(pal.torchGlow);
  const nearStart = alignTileStart(-offNear - pad, CORRIDOR_OVERDRAW_MIN_X + 16, 144);
  const nearMaxX = bufW - offNear + pad;
  for (let tx = nearStart; tx <= nearMaxX; tx += 144) {
    const sx = tx + offNear;
    const ty = 114 + offY;
    compositor.fillRect(sx - 1, ty, 3, 9, bracketAbgr);
    compositor.fillRect(sx - 2, ty - 3, 5, 3, flameAbgr);
    compositor.putPixel(sx, ty - 4, hexToAbgr('#ffd666'));
    compositor.drawQuantizedGlow(sx, ty - 2, 26, pal.torchGlow, 0.52, 3);
  }

  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const floorTopY = FLOOR_Y + offY;
  compositor.fillRect(0, floorTopY, bufW, bufH - floorTopY + 16, hexToAbgr(pal.floorBase));
  compositor.fillRect(0, floorTopY, bufW, 2, hexToAbgr(pal.floorAccent));
  compositor.fillRect(0, floorTopY + 2, bufW, 1, inkAbgr);

  const floorStart = alignTileStart(-offWorld - pad, CORRIDOR_OVERDRAW_MIN_X, 32);
  const floorMaxX = bufW - offWorld + pad;
  for (let sx = floorStart; sx <= floorMaxX; sx += 32) {
    const wx = sx + offWorld;
    compositor.fillRect(wx, floorTopY + 3, 1, 14, inkAbgr);
    compositor.fillRect(wx + 16, floorTopY + 18, 1, bufH - (floorTopY + 18) + 16, inkAbgr);
  }
  compositor.fillRect(0, floorTopY + 17, bufW, 1, inkAbgr);

  if (showGizmos) {
    const guideAbgr = hexToAbgr('#5cd68d');
    for (let gx = 0; gx < bufW; gx += 6) compositor.putPixel(gx, floorTopY, guideAbgr);
  }
}

function drawCombatFxParticle(
  compositor: DualBufferCompositor,
  fx: CombatFxParticle,
  ox: number,
  oy: number,
): void {
  const progress = fx.maxLifeMs > 0 ? fx.ageMs / fx.maxLifeMs : 1;
  const fade = Math.max(0, 1 - progress);
  const abgr = hexToAbgr(fx.colorHex);
  const sx = snapPx(fx.x + ox);
  const sy = snapPx(fx.y + oy);

  if (fx.shape === 'spark_line') {
    compositor.drawLine(fx.prevX + ox, fx.prevY + oy, fx.x + ox, fx.y + oy, abgr);
  } else if (fx.shape === 'ring') {
    const radius = Math.max(2, snapPx(fx.sizePx * (0.55 + progress * 1.15)));
    const steps = Math.max(20, radius * 5);
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      compositor.ditherPixel(sx + Math.cos(a) * radius, sy + Math.sin(a) * radius, abgr, fade);
    }
  } else if (fx.shape === 'shard') {
    compositor.fillRect(sx - (fx.sizePx >> 1), sy - (fx.sizePx >> 1), fx.sizePx, fx.sizePx, abgr);
    compositor.putPixel(sx, sy - 1, hexToAbgr(INK_CONTOUR_HEX));
  } else if (fx.sizePx <= 1) {
    compositor.ditherPixel(sx, sy, abgr, fade);
  } else {
    compositor.fillRect(sx - (fx.sizePx >> 1), sy - (fx.sizePx >> 1), fx.sizePx, fx.sizePx, abgr);
  }
}

function drawFighterBody(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  biomeRimHex: string,
  ox: number,
  oy: number,
  drawMainWeaponInline: boolean,
): void {
  const flashHex = fighter.hitFlashHex;
  renderSolvedSkeleton(compositor, fighter.frame, {
    biomeRimHex,
    offsetX: ox,
    offsetY: oy,
    hitFlashHex: flashHex,
    skipContactShadow: true,
    skipBackCape: true,
    emitCharacterGlow: false,
    callbacks: {
      onDrawBackWeapon: (comp, sockets) => {
        if (fighter.weaponId === 'gauntlets') {
          renderMeleeWeapon(comp, {
            weaponId: 'gauntlets',
            sockets,
            frame: fighter.frame,
            facing: fighter.facing,
            biomeRimHex,
            slot: 'equipped',
            perspectiveState: 'fitted_gauntlet',
            activeGauntletHand: 'off',
            aimElevationRad: fighter.aimElevationRad,
            swingAngleOffsetRad: fighter.swingAngleOffsetRad,
            offsetX: ox,
            offsetY: oy,
            hitFlashHex: flashHex,
          });
        }
      },
      onDrawMainWeapon: drawMainWeaponInline
        ? (comp, sockets) => {
            if (!fighter.weaponId) return;
            renderMeleeWeapon(comp, {
              weaponId: fighter.weaponId,
              sockets,
              frame: fighter.frame,
              facing: fighter.facing,
              biomeRimHex,
              slot: 'equipped',
              perspectiveState: fighter.perspectiveState,
              activeGauntletHand: fighter.weaponId === 'gauntlets' ? 'main' : 'both',
              aimElevationRad: fighter.aimElevationRad,
              swingAngleOffsetRad: fighter.swingAngleOffsetRad,
              offsetX: ox,
              offsetY: oy,
              hitFlashHex: flashHex,
            });
          }
        : undefined,
    },
  });
}

function drawDodgeGhosts(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  biomeRimHex: string,
  ox: number,
  oy: number,
): void {
  for (let i = 0; i < fighter.dodgeGhosts.length; i += 1) {
    const ghost = fighter.dodgeGhosts[i];
    if (!ghost) continue;
    const fade = Math.max(0, 1 - ghost.ageMs / Math.max(1, ghost.maxLifeMs));
    const alpha = fade * 0.64;
    if (alpha <= 0.04) continue;
    renderSolvedSkeleton(compositor, ghost.frame, {
      biomeRimHex,
      offsetX: ox,
      offsetY: oy,
      ghostTintHex: ghost.tintHex,
      ghostAlpha: alpha,
      skipContactShadow: true,
      emitCharacterGlow: false,
    });
  }
}

function emitFighterAdditiveGlow(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  ox: number,
  oy: number,
): void {
  const pal = fighter.frame.archetype.palette;
  if (!pal.coreGlowHex || fighter.isFallen) return;
  const sockets = fighter.frame.sockets;
  const id = fighter.frame.archetype.id;
  if (id === 'FloatingCaster') {
    compositor.drawQuantizedGlow(sockets.muzzle.x + ox, sockets.muzzle.y + oy, 9, pal.coreGlowHex, 0.52, 2);
  } else if (id === 'ClockworkConstruct') {
    compositor.drawQuantizedGlow(sockets.torso.x + fighter.facing * 2 + ox, sockets.torso.y + oy, 12, pal.coreGlowHex, 0.58, 3);
  } else if (id === 'ColossalPinnacle') {
    compositor.drawQuantizedGlow(sockets.torso.x + fighter.facing * 2 + ox, sockets.torso.y - 2 + oy, 15, pal.coreGlowHex, 0.55, 3);
    compositor.drawQuantizedGlow(sockets.head.x + ox, sockets.head.y - 3 + oy, 13, pal.eyeGlowHex, 0.38, 2);
  }
}

function drawSwordVictoryEmberSparks(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  glintProgress: number,
  ox: number,
  oy: number,
): void {
  const elapsedMs = glintProgress * 0.72 * 1650;
  const hand = fighter.frame.sockets.hand_main;
  const localHandAngle = fighter.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  const bladeAngle = localHandAngle - 0.55 + fighter.aimElevationRad + fighter.swingAngleOffsetRad;
  const tip = getWeaponTipWorld('sword', hand.x, hand.y, bladeAngle, fighter.facing, fighter.perspectiveState);

  if (elapsedMs < 240 || (elapsedMs >= 840 && elapsedMs <= 1185)) {
    const starP = elapsedMs < 240 ? elapsedMs / 240 : (elapsedMs - 840) / 345;
    renderFinisherGlint(compositor, tip.x, tip.y, starP, ox, oy);
  }

  const beats: readonly (readonly [number, number, number])[] = [
    [255, 470, 0],
    [585, 820, 1],
  ];
  for (let b = 0; b < beats.length; b += 1) {
    const beat = beats[b];
    if (!beat) continue;
    const [startMs, endMs, seed] = beat;
    if (elapsedMs < startMs || elapsedMs > endMs) continue;
    const u = (elapsedMs - startMs) / (endMs - startMs);
    const fade = Math.max(0, 1 - u);
    const steel = hexToAbgr('#e8eef7');
    const ember = hexToAbgr('#f2a64e');
    const hot = hexToAbgr('#fff3b0');
    for (let i = 0; i < 10; i += 1) {
      const ang = -0.85 + i * 0.24 + seed * 0.14;
      const dist = 3 + (12 + i * 3.6) * u;
      const sx = tip.x + Math.cos(ang) * dist * fighter.facing + ox;
      const sy = tip.y + Math.sin(ang) * dist + u * u * 11 + oy;
      const col = i % 3 === 0 ? hot : i % 2 === 0 ? ember : steel;
      compositor.ditherPixel(sx, sy, col, fade);
      if (i < 6 && fade > 0.24) {
        compositor.drawLine(sx - fighter.facing * 3, sy - 1, sx, sy, col);
      }
    }
    compositor.drawQuantizedGlow(tip.x + ox, tip.y + oy, 12, '#f2a64e', 0.5 * fade, 3);
  }
}

export function renderBattleScene(
  compositor: DualBufferCompositor,
  snapshot: BattleSceneSnapshot,
  options: BattleRendererOptions,
): void {
  const { biome, pools, onLayerDrawn } = options;
  const showGizmos = options.showGizmos === true;
  const rimHex = biome.palette.rimLight;
  const camera = snapshot.camera;
  const originX = compositor.viewOriginOffsetX;
  const worldX = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_WORLD, originX);
  const nearX = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_NEAR, originX);
  const worldY = getCameraLayerOffsetY(camera);
  const { attacker, defender } = snapshot;

  if (options.drawBackdrop) {
    options.drawBackdrop(compositor, biome, showGizmos, camera);
  } else {
    drawParallaxArenaBackdrop(compositor, biome, showGizmos, camera);
  }
  onLayerDrawn?.('biomeBG');

  renderSkeletonContactShadow(compositor, defender.frame, { offsetX: worldX, offsetY: worldY });
  renderSkeletonContactShadow(compositor, attacker.frame, { offsetX: worldX, offsetY: worldY });
  onLayerDrawn?.('contactShadows');

  if (defender.isFallen) {
    renderSkeletonBackCape(compositor, defender.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: defender.hitFlashHex });
    drawFighterBody(compositor, defender, rimHex, worldX, worldY, false);
  }
  if (defender.droppedWeapon) {
    const dw = defender.droppedWeapon;
    renderDroppedMeleeWeapon(compositor, dw.weaponId, dw.x, dw.y, dw.angleRad, dw.facing, rimHex, worldX, worldY);
  }
  onLayerDrawn?.('fallenBodies');

  if (attacker.holsterWeaponId) {
    renderMeleeWeapon(compositor, {
      weaponId: attacker.holsterWeaponId,
      sockets: attacker.frame.sockets,
      frame: attacker.frame,
      facing: attacker.facing,
      biomeRimHex: rimHex,
      slot: 'back_holster',
      perspectiveState: 'holstered',
      offsetX: worldX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
    });
  }
  onLayerDrawn?.('backHolster');

  if (!defender.isFallen) {
    renderSkeletonBackCape(compositor, defender.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: defender.hitFlashHex });
  }
  renderSkeletonBackCape(compositor, attacker.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: attacker.hitFlashHex });
  onLayerDrawn?.('backCape');

  drawDodgeGhosts(compositor, defender, rimHex, worldX, worldY);
  if (!defender.isFallen) {
    drawFighterBody(compositor, defender, rimHex, worldX, worldY, true);
  }
  onLayerDrawn?.('defenderBody');

  pools.combatFxPool.forEachActive((fx) => {
    if (fx.layer === 'back') drawCombatFxParticle(compositor, fx, worldX, worldY);
  });
  onLayerDrawn?.('groundDust');

  drawFighterBody(compositor, attacker, rimHex, worldX, worldY, false);
  onLayerDrawn?.('attackerBody');

  if (attacker.weaponId) {
    renderMeleeWeapon(compositor, {
      weaponId: attacker.weaponId,
      sockets: attacker.frame.sockets,
      frame: attacker.frame,
      facing: attacker.facing,
      biomeRimHex: rimHex,
      slot: 'equipped',
      perspectiveState: attacker.perspectiveState,
      activeGauntletHand: attacker.weaponId === 'gauntlets' ? 'main' : 'both',
      customOriginX: attacker.customWeaponOrigin?.x,
      customOriginY: attacker.customWeaponOrigin?.y,
      aimElevationRad: attacker.aimElevationRad,
      swingAngleOffsetRad: attacker.swingAngleOffsetRad,
      offsetX: worldX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
    });
  }
  if (snapshot.activeGlint) {
    if (snapshot.victoryFlourishRunning && attacker.weaponId === 'sword') {
      drawSwordVictoryEmberSparks(compositor, attacker, snapshot.activeGlint.progress, worldX, worldY);
    } else {
      renderFinisherGlint(compositor, snapshot.activeGlint.x, snapshot.activeGlint.y, snapshot.activeGlint.progress, worldX, worldY);
    }
  }
  if (snapshot.equipGlint) {
    renderEquipGlint(compositor, snapshot.equipGlint.x, snapshot.equipGlint.y, snapshot.equipGlint.progress, snapshot.equipGlint.isGauntletBurst, worldX, worldY);
  }
  onLayerDrawn?.('mainWeapon');

  for (let i = 0; i < snapshot.slashArcs.length; i += 1) {
    const arc = snapshot.slashArcs[i];
    if (arc) renderMeleeSlashArc(compositor, arc, worldX, worldY);
  }
  onLayerDrawn?.('slashArcs');

  pools.combatFxPool.forEachActive((fx) => {
    if (fx.layer === 'front') drawCombatFxParticle(compositor, fx, worldX, worldY);
  });
  onLayerDrawn?.('impacts');

  emitFighterAdditiveGlow(compositor, defender, worldX, worldY);
  emitFighterAdditiveGlow(compositor, attacker, worldX, worldY);
  pools.combatFxPool.forEachActive((fx) => {
    if (fx.lightColorHex && fx.lightRadiusPx > 0 && fx.lightIntensity > 0) {
      const fade = Math.max(0, 1 - (fx.maxLifeMs > 0 ? fx.ageMs / fx.maxLifeMs : 1));
      compositor.drawQuantizedGlow(fx.x + worldX, fx.y + worldY, fx.lightRadiusPx, fx.lightColorHex, fx.lightIntensity * fade, fx.glowBands);
    }
  });
  onLayerDrawn?.('additiveLightBuf');

  pools.ambientPool.forEachActive((mote) => {
    const p = mote.maxLifeMs > 0 ? mote.ageMs / mote.maxLifeMs : 1;
    const env = p < 0.2 ? p / 0.2 : p > 0.8 ? (1 - p) / 0.2 : 1;
    const alpha = mote.alpha * Math.max(0, env);
    const abgr = hexToAbgr(mote.colorHex);
    const sx = snapPx(mote.x + nearX);
    const sy = snapPx(mote.y + worldY);
    for (let dy = 0; dy < mote.sizePx; dy += 1) {
      for (let dx = 0; dx < mote.sizePx; dx += 1) compositor.ditherPixel(sx + dx, sy + dy, abgr, alpha);
    }
    if (mote.lightColorHex && mote.lightRadiusPx > 0 && mote.lightIntensity > 0) {
      compositor.drawQuantizedGlow(sx, sy, mote.lightRadiusPx, mote.lightColorHex, mote.lightIntensity * env, 2);
    }
  });
  onLayerDrawn?.('foregroundMotes');

  pools.floaterPool.forEachActive((floater) => {
    const fx = floater.x + worldX;
    const fy = floater.y + worldY;
    compositor.drawPixelText(floater.text, fx, fy, floater.colorHex, {
      align: 'center',
      outlineHex: floater.outlineHex,
      dropShadowHex: floater.dropShadowHex ?? undefined,
      topHighlightHex: floater.topHighlightHex ?? undefined,
      variant: floater.variant,
      scale: floater.scale,
    });
    if (floater.critGlint && floater.ageMs < 240) {
      const env = Math.sin((floater.ageMs / 240) * Math.PI);
      const gx = snapPx(fx + floater.text.length * 4 + 2);
      const gy = snapPx(fy - 1);
      const gold = hexToAbgr('#fff3b0');
      compositor.drawLine(gx - 3, gy, gx + 3, gy, gold);
      compositor.drawLine(gx, gy - 3, gx, gy + 3, gold);
      compositor.drawQuantizedGlow(gx, gy, 7, '#f2c14e', 0.5 * env, 2);
    }
  });
  onLayerDrawn?.('floatingNumbers');

  if (showGizmos) {
    renderSkeletonGizmos(compositor, attacker.frame.sockets, { showLabels: false, showHurtbox: true, offsetX: worldX, offsetY: worldY });
    renderSkeletonGizmos(compositor, defender.frame.sockets, { showLabels: false, showHurtbox: true, offsetX: worldX, offsetY: worldY });
    const dx = snapPx(snapshot.dashX) + worldX;
    compositor.drawLine(dx, FLOOR_Y - 12 + worldY, dx, FLOOR_Y + 4 + worldY, hexToAbgr('#f2c14e'));
    compositor.drawPixelText(`DASH ${snapPx(snapshot.dashX)}`, dx, FLOOR_Y + 6 + worldY, '#f2c14e', { align: 'center', outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' });
  }
}
