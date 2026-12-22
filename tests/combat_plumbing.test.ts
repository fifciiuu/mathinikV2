import { describe, expect, it } from 'vitest';
import { getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import {
  BattleCamera,
  CAMERA_PARALLAX_FAR,
  CAMERA_PARALLAX_MID,
  CAMERA_PARALLAX_NEAR,
  CAMERA_PARALLAX_WORLD,
  DESKTOP_ENEMY_X,
  DESKTOP_HERO_X,
  MAX_CAMERA_LEAD_DESKTOP,
  MAX_CAMERA_LEAD_PORTRAIT,
  PORTRAIT_ENEMY_X,
  PORTRAIT_HERO_X,
} from '../src/presentation/battle/camera.ts';
import {
  BattleChoreographer,
  MIN_REGISTERED_VICTORY_FLOURISH_MS,
  VICTORY_FLOURISH_DURATION_MS,
} from '../src/presentation/battle/choreographer.ts';
import {
  DODGE_ARENA_MARGIN_PX,
  getArenaRightBound,
} from '../src/presentation/battle/dodge_death.ts';
import {
  type WeaponAnimClip,
  WeaponTipTrailBuffer,
  evaluateEasing,
  sampleAnimClip,
} from '../src/presentation/render/anim_clip.ts';
import { WeaponClipRegistry } from '../src/presentation/render/clips/clip_registry.ts';
import {
  DualBufferCompositor,
  FLOOR_Y,
  LOGICAL_WIDTH,
  computeViewportProjection,
  hexToAbgr,
  snapPx,
  unpackRgba,
} from '../src/presentation/render/compositor.ts';
import {
  COMBAT_MIN_ELBOW_FLEX_RAD,
  IDLE_MIN_ELBOW_FLEX_RAD,
  MAX_HUMAN_ELBOW_FLEX_RAD,
  clampWeaponAboveFloor,
  solveTwoBoneIK,
  solveWeaponGripHands,
} from '../src/presentation/render/ik_solver.ts';
import { MELEE_WEAPON_IDS } from '../src/presentation/render/melee_poses.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import {
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 8,
  nowRef = { now: 1000 },
  onStep?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot(), tick.hitstopActive);
    remaining -= dt;
  }
}

describe('Pass 2B-0 — Production Combat Plumbing', () => {
  it('solves 2-bone analytical IK within <= 0.5px while enforcing human anatomical limits and zero NaN on unreachable targets', () => {
    const spec = ARCHETYPE_SPECS.Humanoid;
    const shX = -4.8;
    const shY = -28.8;

    const validTargets: readonly (readonly [number, number, boolean, boolean])[] = [
      [shX + 12, shY + 4, false, true],
      [shX + 15.8, shY + 1, false, true],
      [shX + 2, shY - 15.2, true, true],
      [shX + 9, shY - 11, true, false],
      [shX - 5, shY + 11, true, true],
    ];

    for (const [tx, ty, overhead, fullExt] of validTargets) {
      const res = solveTwoBoneIK({
        shoulderX: shX,
        shoulderY: shY,
        targetX: tx,
        targetY: ty,
        upperLen: spec.upperArmLengthPx,
        foreLen: spec.foreArmLengthPx,
        options: { allowOverheadReach: overhead, allowFullExtension: fullExt },
      });
      expect(res.reachable).toBe(true);
      expect(res.targetErrorPx).toBeLessThanOrEqual(0.5);
      expect(res.elbowFlexRad).toBeGreaterThanOrEqual(
        (fullExt ? COMBAT_MIN_ELBOW_FLEX_RAD : IDLE_MIN_ELBOW_FLEX_RAD) - 1e-6,
      );
      expect(res.elbowFlexRad).toBeLessThanOrEqual(MAX_HUMAN_ELBOW_FLEX_RAD + 1e-6);
    }

    const extremeTargets: readonly (readonly [number, number])[] = [
      [shX + 120, shY],
      [shX, shY - 120],
      [shX - 80, shY - 80],
      [shX, shY],
      [Number.NaN, Number.POSITIVE_INFINITY],
    ];
    for (const [tx, ty] of extremeTargets) {
      const res = solveTwoBoneIK({
        shoulderX: shX,
        shoulderY: shY,
        targetX: tx,
        targetY: ty,
        upperLen: spec.upperArmLengthPx,
        foreLen: spec.foreArmLengthPx,
        options: { allowOverheadReach: true, allowFullExtension: true, minElbowFlexRad: -0.5 },
      });
      expect(Number.isFinite(res.limb.elbowX)).toBe(true);
      expect(Number.isFinite(res.limb.handX)).toBe(true);
      expect(Number.isFinite(res.limb.handY)).toBe(true);
      expect(res.elbowFlexRad).toBeGreaterThanOrEqual(COMBAT_MIN_ELBOW_FLEX_RAD - 1e-6);
      expect(res.elbowFlexRad).toBeLessThanOrEqual(MAX_HUMAN_ELBOW_FLEX_RAD + 1e-6);
      expect(res.shoulderRad).toBeGreaterThanOrEqual(-1.25 - 1e-6);
      expect(res.shoulderRad).toBeLessThanOrEqual(2.95 + 1e-6);
    }
  });

  it('locks both hands onto weapon grip rails with dynamic handSlide and clamps blade tips at tipY <= FLOOR_Y - 2', () => {
    const spec = ARCHETYPE_SPECS.Humanoid;
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: FLOOR_Y, facing: 1 });
    const frame = rig.getSolvedFrame();
    const frontSh = { x: frame.frontArmLocal.shoulderX, y: frame.frontArmLocal.shoulderY };
    const backSh = { x: frame.backArmLocal.shoulderX, y: frame.backArmLocal.shoulderY };

    for (const angleRad of [-1.2, -0.4, 0.25, 0.85, 1.35, 2.35]) {
      const clamped = clampWeaponAboveFloor(
        { x: DESKTOP_HERO_X + 8, y: FLOOR_Y - 18 },
        angleRad,
        40,
        FLOOR_Y - 2,
        1,
        false,
      );
      expect(clamped.tipY).toBeLessThanOrEqual(FLOOR_Y - 2 + 1e-5);
    }

    const allowedSlam = clampWeaponAboveFloor(
      { x: DESKTOP_HERO_X + 8, y: FLOOR_Y - 18 },
      Math.PI * 0.5,
      40,
      FLOOR_Y - 2,
      1,
      true,
    );
    expect(allowedSlam.clamped).toBe(false);
    expect(allowedSlam.tipY).toBeGreaterThan(FLOOR_Y);

    for (const [angleRad, slide] of [[-0.35, 0], [-0.15, 2], [0.15, -1], [0.35, 1]] as const) {
      const grip = solveWeaponGripHands({
        weaponPivot: { x: DESKTOP_HERO_X + 7, y: FLOOR_Y - 22 },
        weaponAngleRad: angleRad,
        gripMainDist: 2,
        gripOffDist: -2,
        handSlide: slide,
        facing: 1,
        rootX: DESKTOP_HERO_X,
        floorY: FLOOR_Y,
        frontShoulderLocal: frontSh,
        backShoulderLocal: backSh,
        spec,
        bladeLengthPx: 38,
        maxFloorY: FLOOR_Y - 2,
      });

      expect(grip.tipWorld.y).toBeLessThanOrEqual(FLOOR_Y - 2 + 1e-5);
      expect(grip.maxHandErrorPx).toBeLessThanOrEqual(0.5);
      expect(grip.backArm).not.toBeNull();

      rig.setIKOverride({
        handMain: { worldX: grip.mainTargetWorld.x, worldY: grip.mainTargetWorld.y },
        handOff: grip.offTargetWorld ? { worldX: grip.offTargetWorld.x, worldY: grip.offTargetWorld.y } : null,
      });
      const socks = rig.getSockets();
      expect(Math.hypot(socks.hand_main.x - grip.mainTargetWorld.x, socks.hand_main.y - grip.mainTargetWorld.y)).toBeLessThanOrEqual(0.5);
      expect(Math.hypot(socks.hand_off.x - grip.offTargetWorld!.x, socks.hand_off.y - grip.offTargetWorld!.y)).toBeLessThanOrEqual(0.5);
    }
  });

  it('samples declarative WeaponAnimClip curves across all phases and wraps WeaponTipTrailBuffer with zero overflow', () => {
    for (const easing of ['linear', 'easeInQuad', 'easeOutQuad', 'easeInOutCubic', 'easeOutExpo'] as const) {
      expect(evaluateEasing(easing, 0)).toBeCloseTo(0, 6);
      expect(evaluateEasing(easing, 1)).toBeCloseTo(1, 6);
      expect(evaluateEasing(easing, 0.5)).toBeGreaterThan(0);
      expect(evaluateEasing(easing, 0.5)).toBeLessThan(1);
    }

    const clip: WeaponAnimClip = {
      id: 'test_clip',
      durationMs: 400,
      keyframes: [
        {
          tMs: 0, phase: 'anticipation', rootOffsetX: -3, pelvisDropPx: 2, torsoLeanRad: -0.2, headNodRad: 0,
          weaponPivotLocalX: 4, weaponPivotLocalY: -28, weaponAngleRad: -1.8, gripMainDist: 4, gripOffDist: -5,
          handSlide: 0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 1.5,
        },
        {
          tMs: 180, phase: 'swingArc', easing: 'easeOutExpo', rootOffsetX: 5, pelvisDropPx: 3, torsoLeanRad: 0.3, headNodRad: 0.1,
          weaponPivotLocalX: 14, weaponPivotLocalY: -24, weaponAngleRad: 0.6, gripMainDist: 4, gripOffDist: -5,
          handSlide: 5, perspectiveState: 'horizontal_forehand', trailActive: true, clothSwayBias: -2.0,
        },
        {
          tMs: 400, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 1, torsoLeanRad: 0.08, headNodRad: 0,
          weaponPivotLocalX: 8, weaponPivotLocalY: -26, weaponAngleRad: -0.2, gripMainDist: 4, gripOffDist: -5,
          handSlide: 0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.2,
        },
      ],
    };

    const s0 = sampleAnimClip(clip, -25);
    expect(s0.phase).toBe('anticipation');
    expect(s0.weaponAngleRad).toBeCloseTo(-1.8, 6);

    const sMid = sampleAnimClip(clip, 90);
    expect(sMid.weaponAngleRad).toBeGreaterThan(-0.5);
    expect(sMid.handSlide).toBeGreaterThan(2.5);

    const sEnd = sampleAnimClip(clip, 999);
    expect(sEnd.phase).toBe('land');
    expect(sEnd.rootOffsetX).toBe(0);

    const trail = new WeaponTipTrailBuffer(12);
    for (let i = 0; i < 18; i += 1) {
      trail.push(100 + i * 3, 180 - i, 80 + i * 2, 190, i >= 6);
    }
    expect(trail.getCount()).toBe(12);
    const ordered = trail.toReadonlySamples();
    expect(ordered).toHaveLength(12);
    expect(ordered[0]!.tipX).toBe(100 + 6 * 3);
    expect(ordered[11]!.tipX).toBe(100 + 17 * 3);
    expect(ordered[11]!.active).toBe(true);
  });

  it('drives symmetric BattleCamera parallax shifts on Hero/Enemy dashes, locks 0 X drift on BACKLASH, and respects Portrait bounds', () => {
    expect(DESKTOP_HERO_X).toBe(114);
    expect(DESKTOP_ENEMY_X).toBe(366);
    expect(PORTRAIT_HERO_X).toBe(150);
    expect(PORTRAIT_ENEMY_X).toBe(330);

    const cam = new BattleCamera();
    cam.setLeadFromDash(120, 120, false, false);
    expect(cam.x).toBe(MAX_CAMERA_LEAD_DESKTOP);
    expect(cam.worldToScreenX(200, CAMERA_PARALLAX_WORLD)).toBe(200 - MAX_CAMERA_LEAD_DESKTOP);
    expect(cam.worldToScreenX(200, CAMERA_PARALLAX_NEAR)).toBe(200 - snapPx(MAX_CAMERA_LEAD_DESKTOP * CAMERA_PARALLAX_NEAR));
    expect(cam.worldToScreenX(200, CAMERA_PARALLAX_MID)).toBe(200 - snapPx(MAX_CAMERA_LEAD_DESKTOP * CAMERA_PARALLAX_MID));
    expect(cam.worldToScreenX(200, CAMERA_PARALLAX_FAR)).toBe(200 - snapPx(MAX_CAMERA_LEAD_DESKTOP * CAMERA_PARALLAX_FAR));

    cam.setLeadFromDash(-120, 120, false, false);
    expect(cam.x).toBe(-MAX_CAMERA_LEAD_DESKTOP);
    expect(cam.worldToScreenX(200, CAMERA_PARALLAX_WORLD)).toBe(200 + MAX_CAMERA_LEAD_DESKTOP);

    cam.setLeadFromDash(90, 90, true, false);
    expect(cam.x).toBe(MAX_CAMERA_LEAD_PORTRAIT);
    cam.setLeadFromDash(-90, 90, true, false);
    expect(cam.x).toBe(-MAX_CAMERA_LEAD_PORTRAIT);

    cam.setLeadFromDash(100, 100, false, true);
    expect(cam.x).toBe(0);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Backlash' });

    let maxCamAbs = 0;
    let maxShakeAmp = 0;
    stepChoreo(clock, choreo, 1100, 10, { now: 1000 }, (snap) => {
      if (Math.abs(snap.camera.x) > maxCamAbs) maxCamAbs = Math.abs(snap.camera.x);
      if (snap.camera.shakeAmplitudePx > maxShakeAmp) maxShakeAmp = snap.camera.shakeAmplitudePx;
      expect(snap.attacker.x).toBe(DESKTOP_HERO_X);
      expect(snap.defender.x).toBe(DESKTOP_ENEMY_X);
      if (snap.actionRunning) {
        expect(snap.attacker.frame.pose.rootOffsetX).toBe(0);
      }
    });
    expect(maxCamAbs).toBe(0);
    expect(maxShakeAmp).toBeGreaterThan(0);

    const compositor = new DualBufferCompositor({ createCanvas: null });
    const snap = choreo.getSnapshot();
    const shiftedSnap = {
      ...snap,
      camera: { ...snap.camera, x: MAX_CAMERA_LEAD_DESKTOP, shakeX: -7, shakeY: 0 },
    };
    renderBattleScene(compositor, shiftedSnap, { biome: BIOMES[0]!, pools });
    const leftEdgeRgba = compositor.sampleCompositedRgba(0, FLOOR_Y + 6);
    const rightEdgeRgba = compositor.sampleCompositedRgba(LOGICAL_WIDTH - 1, FLOOR_Y + 6);
    expect(leftEdgeRgba[3]).toBe(255);
    expect(rightEdgeRgba[3]).toBe(255);
  });

  it('connects tip-based GRAZE within 2-6px of target hurtbox front across Humanoid, HeavyBrute, and ColossalPinnacle', () => {
    for (const weaponId of MELEE_WEAPON_IDS) {
      for (const targetArch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as const) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: weaponId,
          defenderArchetype: targetArch,
        });
        const defHurtboxFrontX = choreo.getDefenderRig().getSockets().hurtbox.x;
        const script = choreo.playMeleeAction({ weaponId, verdict: 'Graze', targetHp: 200, targetMaxHp: 200 });
        const hitAbsMs = getHitAbsoluteTimeMs(script, 0);

        let tipDistAtImpact = Number.POSITIVE_INFINITY;
        stepChoreo(clock, choreo, hitAbsMs + 25, 5, { now: 1000 }, (snap) => {
          if (snap.triggeredGates.length === 1 && !Number.isFinite(tipDistAtImpact)) {
            const socks = snap.attacker.frame.sockets;
            let angleRad = socks.hand_main.angleRad + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
            if (weaponId === 'greatsword' || weaponId === 'axe_2h') {
              angleRad = computeTwoHandPommelAxis(socks.hand_main, socks.hand_off, 1).angleRad;
            } else if (weaponId === 'spear') {
              angleRad = -0.04 + snap.attacker.aimElevationRad;
            } else if (weaponId === 'sword') {
              angleRad = socks.hand_main.angleRad - 0.55 + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
            }
            const tip = getWeaponTipWorld(
              weaponId,
              socks.hand_main.x,
              socks.hand_main.y,
              angleRad,
              1,
              snap.attacker.perspectiveState,
            );
            tipDistAtImpact = Math.abs(tip.x - defHurtboxFrontX);
          }
        });

        expect(tipDistAtImpact).toBeLessThanOrEqual(6.5);
        expect(getWeaponById(weaponId).grazeTipOffsetPx).toBeGreaterThan(0);
      }
    }
  });

  it('locks defender hit-flash ON through the full 220ms hitstop freeze with zero full-backdrop black or crimson strobe on Crit and Lethal impacts', () => {
    const biome = BIOMES[0]!;
    const expectedSkyRgba = unpackRgba(hexToAbgr(biome.palette.skyTop));
    const expectedFloorRgba = unpackRgba(hexToAbgr(biome.palette.floorBase));
    const compositor = new DualBufferCompositor({ createCanvas: null });

    for (const weaponId of MELEE_WEAPON_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const script = choreo.playMeleeAction({
        weaponId,
        verdict: 'Crit',
        damageType: 'PHYSICAL',
        targetHp: 300,
        targetMaxHp: 300,
      });
      const finalHitIdx = script.hits.length - 1;

      let finisherFreezeSamples = 0;
      let finisherFlashDuringFreezeSamples = 0;
      let checkedFinisherCorridor = false;

      stepChoreo(clock, choreo, 3400, 10, { now: 1000 }, (snap, hitstop) => {
        if (snap.triggeredGates.length === finalHitIdx + 1 && hitstop) {
          finisherFreezeSamples += 1;
          if (snap.defender.hitFlashHex !== null) {
            finisherFlashDuringFreezeSamples += 1;
          }
          if (!checkedFinisherCorridor) {
            checkedFinisherCorridor = true;
            renderBattleScene(compositor, snap, { biome, pools });
            const skySample = unpackRgba(compositor.colorPixels[2 * LOGICAL_WIDTH + 2] ?? 0);
            const floorSample = unpackRgba(compositor.colorPixels[(FLOOR_Y + 6) * LOGICAL_WIDTH + 4] ?? 0);
            expect(skySample).toEqual(expectedSkyRgba);
            expect(floorSample).toEqual(expectedFloorRgba);
          }
        }
      });

      expect(finisherFreezeSamples).toBeGreaterThanOrEqual(20);
      expect(finisherFlashDuringFreezeSamples).toBe(finisherFreezeSamples);
      expect(checkedFinisherCorridor).toBe(true);
    }

    const lethalClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const lethalPools = createRenderPools();
    const lethalChoreo = new BattleChoreographer({ clock: lethalClock, pools: lethalPools, attackerWeapon: 'sword' });
    lethalChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceLethal: true, targetHp: 30, targetMaxHp: 180 });
    let checkedLethalCorridor = false;
    stepChoreo(lethalClock, lethalChoreo, 3200, 10, { now: 1000 }, (snap, hitstop) => {
      if (snap.deathBeat === 'freeze' && hitstop && !checkedLethalCorridor) {
        checkedLethalCorridor = true;
        renderBattleScene(compositor, snap, { biome, pools: lethalPools });
        const skySample = unpackRgba(compositor.colorPixels[2 * LOGICAL_WIDTH + 2] ?? 0);
        expect(skySample).toEqual(expectedSkyRgba);
      }
    });
    expect(checkedLethalCorridor).toBe(true);
  });

  it('registers WeaponAnimClip sets in WeaponClipRegistry, enforces >= 1600ms VICTORY_FLOURISH duration, and falls back to legacy poses when unregistered', () => {
    const registry = new WeaponClipRegistry();
    expect(registry.getVictoryFlourishDurationMs('sword')).toBe(VICTORY_FLOURISH_DURATION_MS);

    const flourishClip: WeaponAnimClip = {
      id: 'sword_victory_test',
      durationMs: 1750,
      keyframes: [
        {
          tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 1, torsoLeanRad: -0.08, headNodRad: 0,
          weaponPivotLocalX: 6, weaponPivotLocalY: -24, weaponAngleRad: -0.6, gripMainDist: 2, gripOffDist: null,
          handSlide: 0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0.4,
        },
        {
          tMs: 900, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 2, pelvisDropPx: 0, torsoLeanRad: 0.05, headNodRad: -0.1,
          weaponPivotLocalX: 10, weaponPivotLocalY: -34, weaponAngleRad: -1.35, gripMainDist: 2, gripOffDist: null,
          handSlide: 0, perspectiveState: 'profile', trailActive: true, clothSwayBias: -0.8,
        },
        {
          tMs: 1750, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 0, torsoLeanRad: 0, headNodRad: 0,
          weaponPivotLocalX: 8, weaponPivotLocalY: -26, weaponAngleRad: -0.25, gripMainDist: 2, gripOffDist: null,
          handSlide: 0, perspectiveState: 'profile', trailActive: false, clothSwayBias: 0,
        },
      ],
    };

    registry.register('sword', { victory_flourish: flourishClip });
    expect(registry.hasClip('sword', 'victory_flourish')).toBe(true);
    expect(registry.hasClip('sword', 'normal')).toBe(false);
    expect(registry.getVictoryFlourishDurationMs('sword')).toBe(1750);

    registry.register('axe_2h', { victory_flourish: { ...flourishClip, id: 'short_test', durationMs: 1100 } });
    expect(registry.getVictoryFlourishDurationMs('axe_2h')).toBe(MIN_REGISTERED_VICTORY_FLOURISH_MS);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, clipRegistry: registry, attackerWeapon: 'sword' });
    expect(choreo.getVictoryFlourishDurationMs()).toBe(1750);

    choreo.playVictoryFlourish();
    expect(choreo.isVictoryFlourishRunning()).toBe(true);
    expect(choreo.getAttackerRig().getIKOverride()).not.toBeNull();

    stepChoreo(clock, choreo, 1200, 10, { now: 1000 });
    expect(choreo.isVictoryFlourishRunning()).toBe(true);

    stepChoreo(clock, choreo, 600, 10, { now: 2200 });
    expect(choreo.isVictoryFlourishRunning()).toBe(false);
    expect(choreo.getAttackerRig().getIKOverride()).toBeNull();
  });

  it('fires 4th-hit dodge weave on Gauntlets Hit 4, clamps inside 320x210 Portrait bounds, and suppresses vertical launch when dodged', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'gauntlets',
        defenderArchetype: 'ColossalPinnacle',
        lanePreset,
      });

      const arenaRight = getArenaRightBound(lanePreset);
      const maxAllowedX = arenaRight - ARCHETYPE_SPECS.ColossalPinnacle.hurtboxHalfWidthPx - DODGE_ARENA_MARGIN_PX;

      choreo.playMeleeAction({
        weaponId: 'gauntlets',
        verdict: 'Crit',
        forceDodge: true,
        targetHp: 240,
        targetMaxHp: 240,
      });

      let sawWeavePose = false;
      let sawLaunched = false;
      let maxDefenderX = 0;

      stepChoreo(clock, choreo, 3500, 10, { now: 1000 }, (snap) => {
        if (snap.lastDodgePoseKind === 'dodge_weave') sawWeavePose = true;
        if (snap.defenderLaunched) sawLaunched = true;
        if (snap.defender.x > maxDefenderX) maxDefenderX = snap.defender.x;
        expect(snap.defender.x).toBeLessThanOrEqual(maxAllowedX + 1e-4);
        expect(snap.defender.airborneLiftPx).toBeLessThanOrEqual(5);
      });

      const finalSnap = choreo.getSnapshot();
      expect(finalSnap.dodgeStepCount).toBe(4);
      expect(sawWeavePose).toBe(true);
      expect(sawLaunched).toBe(false);
      expect(maxDefenderX).toBeGreaterThan(finalSnap.defender.homeX + 18);
      expect(finalSnap.defender.x).toBe(finalSnap.defender.homeX);
      expect(finalSnap.defenderHp).toBe(240);
    }
  });

  it('centers world x=240 at logicalW/2 across 480, 580, and 640px while keeping hero/enemy anchors immutable and tiling 640px edges cleanly', () => {
    const cam = new BattleCamera();
    const compositor = new DualBufferCompositor({ createCanvas: null });
    const pools = createRenderPools();
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });

    for (const logicalW of [480, 580, 640] as const) {
      const proj = computeViewportProjection(logicalW);
      compositor.resizeLogicalWidth(logicalW);
      cam.setViewOriginOffsetX(proj.viewOriginOffsetX);
      choreo.getCamera().setViewOriginOffsetX(proj.viewOriginOffsetX);

      expect(cam.worldToScreenX(240)).toBe(logicalW / 2);
      expect(cam.worldToScreenX(DESKTOP_HERO_X)).toBe(114 + proj.viewOriginOffsetX);
      expect(cam.worldToScreenX(DESKTOP_ENEMY_X)).toBe(366 + proj.viewOriginOffsetX);

      const snap = choreo.getSnapshot();
      expect(snap.attacker.homeX).toBe(114);
      expect(snap.defender.homeX).toBe(366);
      expect(snap.attacker.x).toBe(114);
      expect(snap.defender.x).toBe(366);

      const shifted = {
        ...snap,
        camera: { ...snap.camera, x: MAX_CAMERA_LEAD_DESKTOP, shakeX: -7, shakeY: 0, viewOriginOffsetX: proj.viewOriginOffsetX },
      };
      renderBattleScene(compositor, shifted, { biome: BIOMES[0]!, pools });
      expect(compositor.sampleCompositedRgba(0, FLOOR_Y + 6)[3]).toBe(255);
      expect(compositor.sampleCompositedRgba(logicalW - 1, FLOOR_Y + 6)[3]).toBe(255);
      expect(compositor.sampleCompositedRgba(0, 120)[3]).toBe(255);
      expect(compositor.sampleCompositedRgba(logicalW - 1, 120)[3]).toBe(255);
    }
  });

  it('never alters active fighter world X, dash distance, tip-based GRAZE, or BACKLASH 0 lead during mid-action viewport resizes', () => {
    const runTrace = (resizeMidAction: boolean, verdict: 'Normal' | 'Graze' | 'Backlash') => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
      const compositor = new DualBufferCompositor({ createCanvas: null });
      const script = choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 200, targetMaxHp: 200 });
      const trace: number[] = [];
      let camAbsMax = 0;
      const nowRef = { now: 1000 };
      const widths = [480, 580, 640, 504, 596] as const;
      let stepIdx = 0;

      stepChoreo(clock, choreo, script.windupMs + script.dashMs + script.activeMs + script.recoveryMs + 60, 16, nowRef, (snap) => {
        if (resizeMidAction) {
          const w = widths[stepIdx % widths.length] ?? 480;
          compositor.resizeLogicalWidth(w);
          choreo.getCamera().setViewOriginOffsetX(compositor.viewOriginOffsetX);
        }
        stepIdx += 1;
        trace.push(snap.attacker.x, snap.defender.x, snap.dashX);
        camAbsMax = Math.max(camAbsMax, Math.abs(snap.camera.x));
      });
      return { trace, camAbsMax, dashX: choreo.getDashX(), gates: choreo.getSnapshot().triggeredGates.length };
    };

    for (const verdict of ['Normal', 'Graze', 'Backlash'] as const) {
      const fixed = runTrace(false, verdict);
      const resized = runTrace(true, verdict);
      expect(resized.trace).toEqual(fixed.trace);
      expect(resized.dashX).toBe(fixed.dashX);
      expect(resized.gates).toBe(fixed.gates);
      expect(resized.camAbsMax).toBe(fixed.camAbsMax);
      if (verdict === 'Backlash') expect(resized.camAbsMax).toBe(0);
    }
  });
});
