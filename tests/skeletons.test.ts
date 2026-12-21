import { describe, expect, it } from 'vitest';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { DualBufferCompositor } from '../src/presentation/render/compositor.ts';
import {
  ARCHETYPE_SPECS,
  DEFAULT_POSE_BLEND_MS,
  IDLE_FRAME_COUNT,
  IDLE_FRAME_DURATION_MS,
  POKE_POSE_BLEND_MS,
  SKELETON_ARCHETYPE_IDS,
  SKELETON_DRAW_ORDER,
  SKELETON_POSE_IDS,
  SOCKET_KEYS,
  type SkeletonDrawLayer,
  SkeletonRig,
  evaluateIdleFramePose,
} from '../src/presentation/render/skeletons.ts';

describe('5 Articulated Dark-Fantasy Skeletons', () => {
  it('exposes all 10 live sockets and keeps feet.y === FLOOR_Y across all 5 skeletons and 8 biomes', () => {
    for (const archetypeId of SKELETON_ARCHETYPE_IDS) {
      for (const biome of BIOMES) {
        const rig = new SkeletonRig({
          archetypeId,
          rootX: 240,
          floorY: biome.floorY,
          facing: 1,
        });

        for (let frame = 0; frame < IDLE_FRAME_COUNT; frame += 1) {
          rig.scrubToTime(frame * IDLE_FRAME_DURATION_MS);
          const sockets = rig.getSockets();

          for (const key of SOCKET_KEYS) {
            expect(sockets[key]).toBeDefined();
          }
          expect(sockets.feet.x).toBe(240);
          expect(sockets.feet.y).toBe(ARENA_FLOOR_Y);
          expect(sockets.hurtbox.width).toBeGreaterThan(0);
          expect(sockets.hurtbox.height).toBeGreaterThan(0);
        }
      }
    }
  });

  it('mirrors sockets and hurtbox accurately when flipped to scaleX = -1', () => {
    for (const archetypeId of SKELETON_ARCHETYPE_IDS) {
      const rightRig = new SkeletonRig({
        archetypeId,
        rootX: 240,
        facing: 1,
      });
      const leftRig = new SkeletonRig({
        archetypeId,
        rootX: 240,
        facing: -1,
      });

      rightRig.setPose('strike', { blendMs: 0 });
      leftRig.setPose('strike', { blendMs: 0 });

      const sr = rightRig.getSockets();
      const sl = leftRig.getSockets();

      expect(sl.hand_main.x - 240).toBeCloseTo(-(sr.hand_main.x - 240), 5);
      expect(sl.hand_main.y).toBeCloseTo(sr.hand_main.y, 5);
      expect(sl.muzzle.x - 240).toBeCloseTo(-(sr.muzzle.x - 240), 5);
      expect(sl.back_holster.x - 240).toBeCloseTo(-(sr.back_holster.x - 240), 5);
      expect(sl.hurtbox.width).toBe(sr.hurtbox.width);
      expect(sl.hurtbox.height).toBe(sr.hurtbox.height);
      expect(sl.feet.y).toBe(ARENA_FLOOR_Y);
    }
  });

  it('loops 8-frame 12 FPS idle seamlessly and blends poses at 70ms default and 35ms poke', () => {
    for (const archetypeId of SKELETON_ARCHETYPE_IDS) {
      const f0 = evaluateIdleFramePose(archetypeId, 0);
      const f8 = evaluateIdleFramePose(archetypeId, 8);
      expect(f8).toEqual(f0);

      const rig = new SkeletonRig({ archetypeId, rootX: 240 });
      rig.setPose('windup');
      expect(rig.getBlendDurationMs()).toBe(DEFAULT_POSE_BLEND_MS);
      expect(rig.getBlendAlpha()).toBe(0);

      rig.step(35);
      expect(rig.getBlendAlpha()).toBeCloseTo(0.5, 4);
      rig.step(35);
      expect(rig.getBlendAlpha()).toBe(1);

      rig.triggerPoke();
      expect(rig.getBlendDurationMs()).toBe(POKE_POSE_BLEND_MS);
      rig.step(POKE_POSE_BLEND_MS);
      expect(rig.getBlendAlpha()).toBe(1);
    }
  });

  it('enforces strict backArm -> backWeapon -> torso -> head -> frontArm -> mainWeapon draw order and anatomical clamps', () => {
    const compositor = new DualBufferCompositor({ createCanvas: null });

    for (const archetypeId of SKELETON_ARCHETYPE_IDS) {
      const spec = ARCHETYPE_SPECS[archetypeId];
      const rig = new SkeletonRig({ archetypeId, rootX: 240 });

      for (const fromPose of SKELETON_POSE_IDS) {
        for (const toPose of SKELETON_POSE_IDS) {
          rig.setPose(fromPose, { blendMs: 0 });
          rig.setPose(toPose, { blendMs: 70 });

          for (const stepMs of [0, 18, 35, 52, 70]) {
            if (stepMs > 0) rig.step(17.5);
            const solved = rig.getSolvedFrame();

            expect(solved.pose.frontElbowFlexRad).toBeGreaterThanOrEqual(
              spec.clamps.frontElbowFlex.minRad - 1e-6,
            );
            expect(solved.pose.frontElbowFlexRad).toBeLessThanOrEqual(
              spec.clamps.frontElbowFlex.maxRad + 1e-6,
            );
            expect(solved.pose.backShoulderRad).toBeGreaterThanOrEqual(
              spec.clamps.backShoulder.minRad - 1e-6,
            );
            expect(solved.backArmLocal.elbowX).toBeGreaterThan(
              solved.backArmLocal.shoulderX,
            );
          }
        }
      }

      compositor.clear('#0b0a10');
      const recordedOrder: SkeletonDrawLayer[] = [];
      rig.render(compositor, {
        biomeRimHex: '#d9a45b',
        callbacks: {
          onLayerDrawn: (layer) => {
            recordedOrder.push(layer);
          },
        },
      });
      expect(recordedOrder).toEqual([...SKELETON_DRAW_ORDER]);
    }
  });
});
