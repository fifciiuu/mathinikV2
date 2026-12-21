import type { SeededRng } from '../core/rng.ts';
import type { BiomeDefinition } from '../data/biomes.ts';
import {
  type DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  hexToAbgr,
} from '../presentation/render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../presentation/render/pools.ts';
import type {
  FacingDirection,
  SkeletonArchetypeId,
  SkeletonRig,
} from '../presentation/render/skeletons.ts';

export const LINEUP_X: Readonly<Record<SkeletonArchetypeId, number>> = {
  Humanoid: 52,
  FloatingCaster: 132,
  HeavyBrute: 218,
  ClockworkConstruct: 310,
  ColossalPinnacle: 412,
};

export const SHORT_NAMES: Readonly<Record<SkeletonArchetypeId, string>> = {
  Humanoid: 'HUMANOID',
  HeavyBrute: 'BRUTE',
  FloatingCaster: 'CASTER',
  ClockworkConstruct: 'CLOCKWORK',
  ColossalPinnacle: 'PINNACLE',
};

export function drawTestStageBackdrop(
  compositor: DualBufferCompositor,
  biome: BiomeDefinition,
  showGizmos: boolean,
): void {
  const pal = biome.palette;
  compositor.clear(pal.skyTop);
  compositor.fillRect(0, 38, LOGICAL_WIDTH, 66, hexToAbgr(pal.skyBottom));
  compositor.fillRect(0, 104, LOGICAL_WIDTH, FLOOR_Y - 104, hexToAbgr(pal.farWall));

  const archAbgr = hexToAbgr(pal.midArch);
  const fogAbgr = hexToAbgr(pal.fogTint);
  for (let ax = 16; ax < LOGICAL_WIDTH; ax += 96) {
    compositor.fillRect(ax, 56, 14, FLOOR_Y - 56, archAbgr);
    compositor.fillRect(ax + 14, 64, 68, 8, archAbgr);
    compositor.fillRect(ax + 20, 72, 56, 6, fogAbgr);
  }

  const bracketAbgr = hexToAbgr('#282436');
  const flameAbgr = hexToAbgr(pal.torchGlow);
  const torchPositions = [96, 240, 384];
  for (let i = 0; i < torchPositions.length; i += 1) {
    const tx = torchPositions[i] ?? 240;
    const ty = 114;
    compositor.fillRect(tx - 1, ty, 3, 9, bracketAbgr);
    compositor.fillRect(tx - 2, ty - 3, 5, 3, flameAbgr);
    compositor.putPixel(tx, ty - 4, hexToAbgr('#ffd666'));
    compositor.drawQuantizedGlow(tx, ty - 2, 26, pal.torchGlow, 0.56, 3);
  }

  const floorBaseAbgr = hexToAbgr(pal.floorBase);
  const floorAccentAbgr = hexToAbgr(pal.floorAccent);
  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  compositor.fillRect(0, FLOOR_Y, LOGICAL_WIDTH, LOGICAL_HEIGHT - FLOOR_Y, floorBaseAbgr);
  compositor.fillRect(0, FLOOR_Y, LOGICAL_WIDTH, 2, floorAccentAbgr);
  compositor.fillRect(0, FLOOR_Y + 2, LOGICAL_WIDTH, 1, inkAbgr);

  for (let sx = 0; sx < LOGICAL_WIDTH; sx += 32) {
    compositor.fillRect(sx, FLOOR_Y + 3, 1, 14, inkAbgr);
    compositor.fillRect(sx + 16, FLOOR_Y + 18, 1, LOGICAL_HEIGHT - (FLOOR_Y + 18), inkAbgr);
  }
  compositor.fillRect(0, FLOOR_Y + 17, LOGICAL_WIDTH, 1, inkAbgr);

  if (showGizmos) {
    const guideAbgr = hexToAbgr('#5cd68d');
    for (let gx = 0; gx < LOGICAL_WIDTH; gx += 6) compositor.putPixel(gx, FLOOR_Y, guideAbgr);
    compositor.drawPixelText('FLOOR Y 216', 8, FLOOR_Y + 5, '#5cd68d', { outlineHex: INK_CONTOUR_HEX });
  }
}

export function seedInitialAmbientMotes(
  pools: RenderPools,
  biome: BiomeDefinition | undefined,
  rng: SeededRng,
  count = 18,
): void {
  if (!biome) return;
  for (let i = 0; i < count; i += 1) {
    pools.spawnAmbient({
      kind: biome.ambientParticleKind,
      maxLifeMs: 1400 + rng.nextInt(0, 1200),
      x: rng.nextInt(16, LOGICAL_WIDTH - 16),
      y: rng.nextInt(32, FLOOR_Y - 8),
      vx: (rng.next() - 0.5) * 8,
      vy: -4 - rng.next() * 7,
      colorHex: biome.palette.rimLight,
      lightColorHex: biome.palette.torchGlow,
      lightRadiusPx: 5,
      lightIntensity: 0.25,
      driftAmpPx: 5,
      driftPhaseRad: rng.next() * 6.28,
    });
  }
}

export function emitDevLabPoolBurst(
  pools: RenderPools,
  visibleRigs: readonly SkeletonRig[],
  facing: FacingDirection,
  rng: SeededRng,
): void {
  for (let r = 0; r < visibleRigs.length; r += 1) {
    const rig = visibleRigs[r];
    if (!rig) continue;
    const sockets = rig.getSockets();

    pools.spawnCombatFx({
      priority: POOL_PRIORITY.CORE_BURST,
      maxLifeMs: 520,
      layer: 'front',
      shape: 'ring',
      x: sockets.muzzle.x,
      y: sockets.muzzle.y,
      vx: facing * 14,
      vy: -4,
      sizePx: 7,
      colorHex: '#f2c14e',
      lightColorHex: '#f2c14e',
      lightRadiusPx: 16,
      lightIntensity: 0.72,
      glowBands: 3,
    });

    for (let k = 0; k < 12; k += 1) {
      const ang = (k / 12) * Math.PI * 2;
      const speed = 28 + rng.next() * 44;
      pools.spawnCombatFx({
        priority: k < 4 ? POOL_PRIORITY.HIGH : POOL_PRIORITY.NORMAL,
        maxLifeMs: 360 + rng.nextInt(0, 180),
        layer: k % 3 === 0 ? 'back' : 'front',
        shape: k % 2 === 0 ? 'spark_line' : 'shard',
        x: sockets.hand_main.x,
        y: sockets.hand_main.y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 18,
        gravityPxPerSec2: 140,
        dragPerSec: 1.8,
        sizePx: 2,
        colorHex: k % 2 === 0 ? '#3fd2e8' : '#e2b144',
        lightColorHex: '#3fd2e8',
        lightRadiusPx: 7,
        lightIntensity: 0.42,
        glowBands: 2,
      });
    }

    pools.spawnFloater({
      priority: POOL_PRIORITY.CORE_BURST,
      maxLifeMs: 700,
      x: sockets.head.x,
      y: sockets.head.y - 12,
      vy: -20,
      text: 'CRIT 42',
      colorHex: '#f2c14e',
      outlineHex: INK_CONTOUR_HEX,
      scale: 1,
    });
  }
}
