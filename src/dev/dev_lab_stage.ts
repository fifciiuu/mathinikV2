import type { SeededRng } from '../core/rng.ts';
import type { BiomeDefinition } from '../data/biomes.ts';
import { drawParallaxArenaBackdrop } from '../presentation/battle/battle_renderer.ts';
import {
  type BattleCameraSnapshot,
  createNeutralCameraSnapshot,
  getCameraLayerOffsetY,
} from '../presentation/battle/camera.ts';
import {
  type DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  LOGICAL_WIDTH,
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
  camera: BattleCameraSnapshot = createNeutralCameraSnapshot(),
): void {
  drawParallaxArenaBackdrop(compositor, biome, showGizmos, camera);
  if (showGizmos) {
    const offY = getCameraLayerOffsetY(camera);
    compositor.drawPixelText('FLOOR Y 216', 8, FLOOR_Y + 5 + offY, '#5cd68d', { outlineHex: INK_CONTOUR_HEX });
  }
}

export function seedInitialAmbientMotes(
  pools: RenderPools,
  biome: BiomeDefinition | undefined,
  rng: SeededRng,
  count = 18,
  minX = -64,
  maxX = LOGICAL_WIDTH + 64,
): void {
  if (!biome) return;
  for (let i = 0; i < count; i += 1) {
    pools.spawnAmbient({
      kind: biome.ambientParticleKind,
      maxLifeMs: 1400 + rng.nextInt(0, 1200),
      x: rng.nextInt(minX, maxX),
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
