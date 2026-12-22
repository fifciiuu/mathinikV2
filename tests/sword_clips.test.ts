import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  WEAPON_CLIP_SLOTS,
  getVictoryFlourishDurationMs,
  getWeaponClip,
  hasWeaponClip,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  SWORD_CRIT_CLIP,
  SWORD_GRAZE_CLIP,
  SWORD_IDLE_CLIP,
  SWORD_NORMAL_CLIP,
  SWORD_VICTORY_DURATION_MS,
  SWORD_VICTORY_FLOURISH_CLIP,
  SWORD_WHIFF_CLIP,
} from '../src/presentation/render/clips/sword_clips.ts';
import { DualBufferCompositor, FLOOR_Y, snapPx } from '../src/presentation/render/compositor.ts';
import { COMBAT_MIN_ELBOW_FLEX_RAD, MAX_HUMAN_ELBOW_FLEX_RAD } from '../src/presentation/render/ik_solver.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import {
  getWeaponTipWorld,
  renderMeleeWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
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

function getSwordBladeWorldAngle(snap: ReturnType<BattleChoreographer['getSnapshot']>): number {
  const hand = snap.attacker.frame.sockets.hand_main;
  const localHand = snap.attacker.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  return localHand - 0.55 + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
}

function computeArcDeviationPx(points: readonly (readonly [number, number])[]): number {
  if (points.length < 3) return 0;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const dx = last[0] - first[0];
  const dy = last[1] - first[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return 0;
  let maxDev = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i]!;
    const dist = Math.abs(dy * p[0] - dx * p[1] + last[0] * first[1] - last[1] * first[0]) / len;
    if (dist > maxDev) maxDev = dist;
  }
  return maxDev;
}

describe('Pass 2B-M1 — Sword Isolated Clip Overhaul', () => {
  it('registers all 6 Sword clips in clip_registry with >= 1650ms victory flourish and angled knightly idle guard', () => {
    for (const slot of WEAPON_CLIP_SLOTS) {
      expect(hasWeaponClip('sword', slot)).toBe(true);
      expect(getWeaponClip('sword', slot)).not.toBeNull();
    }
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.listRegisteredWeapons()).toContain('sword');
    expect(SWORD_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1650);
    expect(getVictoryFlourishDurationMs('sword')).toBeGreaterThanOrEqual(1650);
    expect(SWORD_VICTORY_FLOURISH_CLIP.durationMs).toBeGreaterThanOrEqual(1650);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });

    const idleAnglesDeg: number[] = [];
    stepChoreo(clock, choreo, 680, 20, { now: 1000 }, (snap) => {
      const angRad = getSwordBladeWorldAngle(snap);
      const deg = (angRad * 180) / Math.PI;
      idleAnglesDeg.push(deg);
      expect(deg).toBeLessThanOrEqual(-41);
      expect(deg).toBeGreaterThanOrEqual(-51);
    });
    expect(idleAnglesDeg.length).toBeGreaterThan(20);
  });

  it('eliminates the spear-hold rear overhang behind hand_main in idle and keeps pommel clear of rear ribs', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    const snap = choreo.getSnapshot();
    const hand = snap.attacker.frame.sockets.hand_main;
    const torso = snap.attacker.frame.sockets.torso;
    const angleRad = getSwordBladeWorldAngle(snap);

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    const bgAbgr = comp.colorPixels[0] ?? 0;

    renderMeleeWeapon(comp, {
      weaponId: 'sword',
      sockets: snap.attacker.frame.sockets,
      frame: snap.attacker.frame,
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'equipped',
      perspectiveState: 'profile',
      swingAngleOffsetRad: snap.attacker.swingAngleOffsetRad,
      aimElevationRad: 0,
    });

    const dirX = Math.cos(angleRad);
    const dirY = Math.sin(angleRad);
    let maxBehindPx = 0;
    let minWorldX = Number.POSITIVE_INFINITY;
    for (let y = 0; y < comp.height; y += 1) {
      for (let x = 0; x < comp.width; x += 1) {
        if ((comp.colorPixels[y * comp.width + x] ?? 0) === bgAbgr) continue;
        const proj = (x - snapPx(hand.x)) * dirX + (y - snapPx(hand.y)) * dirY;
        if (proj < 0 && -proj > maxBehindPx) maxBehindPx = -proj;
        if (x < minWorldX) minWorldX = x;
      }
    }

    expect(maxBehindPx).toBeGreaterThanOrEqual(2.5);
    expect(maxBehindPx).toBeLessThanOrEqual(5.5);
    expect(minWorldX).toBeGreaterThan(torso.x - ARCHETYPE_SPECS.Humanoid.torsoHalfWidthWaistPx);
  });

  it('upholds realistic human anatomical joint caps, zero NaN, and tipY <= FLOOR_Y - 2 across all 6 Sword clips', () => {
    const verdicts = ['Normal', 'Crit', 'Graze', 'Whiff'] as const;
    const targets: readonly SkeletonArchetypeId[] = ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'];

    for (const targetArch of targets) {
      for (const verdict of verdicts) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: 'sword',
          defenderArchetype: targetArch,
        });
        choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 300, targetMaxHp: 300 });

        let sawDashCarryLow = false;
        let sawPrematureOverheadDuringDash = false;
        const script = getWeaponById('sword')[
          verdict === 'Crit' ? 'critScript' : verdict === 'Graze' ? 'grazeScript' : verdict === 'Whiff' ? 'whiffScript' : 'normalScript'
        ];

        stepChoreo(clock, choreo, 3000, 12, { now: 1000 }, (snap) => {
          const front = snap.attacker.frame.frontArmLocal;
          const back = snap.attacker.frame.backArmLocal;
          const frontFlex = front.foreAngleRad - front.upperAngleRad;
          const backFlex = back.foreAngleRad - back.upperAngleRad;

          expect(Number.isFinite(front.shoulderX)).toBe(true);
          expect(Number.isFinite(front.elbowX)).toBe(true);
          expect(Number.isFinite(front.handX)).toBe(true);
          expect(Number.isFinite(front.handY)).toBe(true);
          expect(frontFlex).toBeGreaterThanOrEqual(COMBAT_MIN_ELBOW_FLEX_RAD - 1e-4);
          expect(frontFlex).toBeLessThanOrEqual(MAX_HUMAN_ELBOW_FLEX_RAD + 1e-4);
          expect(backFlex).toBeGreaterThanOrEqual(COMBAT_MIN_ELBOW_FLEX_RAD - 1e-4);
          expect(backFlex).toBeLessThanOrEqual(MAX_HUMAN_ELBOW_FLEX_RAD + 1e-4);
          expect(front.upperAngleRad).toBeGreaterThanOrEqual(-1.26);
          expect(front.upperAngleRad).toBeLessThanOrEqual(2.96);

          const hand = snap.attacker.frame.sockets.hand_main;
          const ang = getSwordBladeWorldAngle(snap);
          const tip = getWeaponTipWorld('sword', hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);
          expect(Number.isFinite(tip.x)).toBe(true);
          expect(Number.isFinite(tip.y)).toBe(true);
          expect(tip.y).toBeLessThanOrEqual(FLOOR_Y - 2 + 0.5);

          if (snap.actionRunning && snap.actionElapsedMs >= 160 && snap.actionElapsedMs <= script.windupMs + script.dashMs * 0.72) {
            sawDashCarryLow = true;
            if (hand.y < snap.attacker.frame.sockets.head.y) {
              sawPrematureOverheadDuringDash = true;
            }
          }
          if (targetArch === 'ColossalPinnacle') {
            if (snap.actionElapsedMs < script.windupMs + script.dashMs + script.activeMs) {
              expect(snap.attacker.airborneLiftPx).toBe(0);
            }
          }
        });

        expect(sawDashCarryLow).toBe(true);
        expect(sawPrematureOverheadDuringDash).toBe(false);
      }
    }

    const vClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vPools = createRenderPools();
    const vChoreo = new BattleChoreographer({ clock: vClock, pools: vPools, attackerWeapon: 'sword' });
    vChoreo.playVictoryFlourish();
    let activeTrailCount = 0;
    let minVictoryAngle = Number.POSITIVE_INFINITY;
    let maxVictoryAngle = Number.NEGATIVE_INFINITY;
    stepChoreo(vClock, vChoreo, 1750, 12, { now: 1000 }, (snap) => {
      const front = snap.attacker.frame.frontArmLocal;
      const flex = front.foreAngleRad - front.upperAngleRad;
      expect(flex).toBeGreaterThanOrEqual(COMBAT_MIN_ELBOW_FLEX_RAD - 1e-4);
      expect(flex).toBeLessThanOrEqual(MAX_HUMAN_ELBOW_FLEX_RAD + 1e-4);

      const hand = snap.attacker.frame.sockets.hand_main;
      const ang = getSwordBladeWorldAngle(snap);
      const tip = getWeaponTipWorld('sword', hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);
      expect(tip.y).toBeLessThanOrEqual(FLOOR_Y - 2 + 0.5);
      if (snap.victoryFlourishRunning) {
        if (ang < minVictoryAngle) minVictoryAngle = ang;
        if (ang > maxVictoryAngle) maxVictoryAngle = ang;
        const samples = vChoreo.getWeaponTipTrail().toReadonlySamples();
        if (samples.some((s) => s.active)) activeTrailCount += 1;
      }
    });
    expect(vChoreo.isVictoryFlourishRunning()).toBe(false);
    expect(activeTrailCount).toBeGreaterThan(10);
    expect(maxVictoryAngle - minVictoryAngle).toBeGreaterThan(Math.PI * 1.5);
  });

  it('produces curved weapon-tip trails matching \\ on Normal and Crit Hits 1 & 3 and rising / X-cut on Crit Hit 2', () => {
    const collectActiveTrailWindow = (
      verdict: 'Normal' | 'Crit',
      startMs: number,
      endMs: number,
    ): (readonly [number, number])[] => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
      choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 300, targetMaxHp: 300 });
      const pts: (readonly [number, number])[] = [];

      stepChoreo(clock, choreo, 2800, 10, { now: 1000 }, (snap, hitstop) => {
        if (hitstop || !snap.actionRunning) return;
        if (snap.actionElapsedMs >= startMs && snap.actionElapsedMs <= endMs) {
          const samples = choreo.getWeaponTipTrail().toReadonlySamples();
          const newest = samples[samples.length - 1];
          if (newest && newest.active) {
            pts.push([newest.tipX, newest.tipY]);
          }
        }
      });
      return pts;
    };

    const normalArc = collectActiveTrailWindow('Normal', 540, 665);
    expect(normalArc.length).toBeGreaterThanOrEqual(6);
    expect(normalArc[normalArc.length - 1]![1] - normalArc[0]![1]).toBeGreaterThan(22);
    expect(computeArcDeviationPx(normalArc)).toBeGreaterThan(4);

    const critHit1Arc = collectActiveTrailWindow('Crit', 520, 645);
    expect(critHit1Arc.length).toBeGreaterThanOrEqual(6);
    expect(critHit1Arc[critHit1Arc.length - 1]![1] - critHit1Arc[0]![1]).toBeGreaterThan(22);
    expect(computeArcDeviationPx(critHit1Arc)).toBeGreaterThan(4);

    const critHit2Arc = collectActiveTrailWindow('Crit', 775, 915);
    expect(critHit2Arc.length).toBeGreaterThanOrEqual(6);
    expect(critHit2Arc[critHit2Arc.length - 1]![1] - critHit2Arc[0]![1]).toBeLessThan(-22);
    expect(computeArcDeviationPx(critHit2Arc)).toBeGreaterThan(4);

    const critHit3Arc = collectActiveTrailWindow('Crit', 1295, 1425);
    expect(critHit3Arc.length).toBeGreaterThanOrEqual(6);
    expect(critHit3Arc[critHit3Arc.length - 1]![1] - critHit3Arc[0]![1]).toBeGreaterThan(22);
    expect(computeArcDeviationPx(critHit3Arc)).toBeGreaterThan(4);
  });

  it('preserves hitstop, progressive dodge, tip-calibrated graze, whiff empty-air, and upward ColossalPinnacle targeting', () => {
    for (const targetArch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const critClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const critPools = createRenderPools();
      const critChoreo = new BattleChoreographer({
        clock: critClock,
        pools: critPools,
        attackerWeapon: 'sword',
        defenderArchetype: targetArch,
      });
      critChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 300, targetMaxHp: 300 });
      let minAimRad = 0;
      let sawGlintAtTip = false;
      stepChoreo(critClock, critChoreo, 3000, 10, { now: 1000 }, (snap) => {
        if (snap.attacker.aimElevationRad < minAimRad) minAimRad = snap.attacker.aimElevationRad;
        if (snap.activeGlint && snap.activeGlint.y < snap.attacker.frame.sockets.head.y) {
          sawGlintAtTip = true;
        }
      });
      expect(critChoreo.getSnapshot().triggeredGates).toHaveLength(3);
      expect(critChoreo.getSnapshot().triggeredGates[0]!.freezeMs).toBe(90);
      expect(critChoreo.getSnapshot().triggeredGates[2]!.freezeMs).toBe(220);
      expect(sawGlintAtTip).toBe(true);
      if (targetArch === 'ColossalPinnacle') {
        expect(minAimRad).toBeLessThan(-0.15);
      }

      const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const dodgePools = createRenderPools();
      const dodgeChoreo = new BattleChoreographer({
        clock: dodgeClock,
        pools: dodgePools,
        attackerWeapon: 'sword',
        defenderArchetype: targetArch,
      });
      dodgeChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true, targetHp: 220, targetMaxHp: 220 });
      stepChoreo(dodgeClock, dodgeChoreo, 3000, 10, { now: 1000 });
      expect(dodgeChoreo.getSnapshot().dodgeStepCount).toBe(3);
      expect(dodgeChoreo.getSnapshot().defenderHp).toBe(220);

      const grazeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const grazePools = createRenderPools();
      const grazeChoreo = new BattleChoreographer({
        clock: grazeClock,
        pools: grazePools,
        attackerWeapon: 'sword',
        defenderArchetype: targetArch,
      });
      grazeChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Graze', targetHp: 220, targetMaxHp: 220 });
      let grazeFxPeak = 0;
      stepChoreo(grazeClock, grazeChoreo, 1500, 10, { now: 1000 }, () => {
        const count = grazePools.combatFxPool.getActiveCount();
        if (count > grazeFxPeak) grazeFxPeak = count;
      });
      expect(grazeChoreo.getSnapshot().triggeredGates).toHaveLength(1);
      expect(grazeChoreo.getSnapshot().triggeredGates[0]!.freezeMs).toBe(0);
      expect(grazeFxPeak).toBeGreaterThanOrEqual(8);

      const whiffClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const whiffPools = createRenderPools();
      const whiffChoreo = new BattleChoreographer({
        clock: whiffClock,
        pools: whiffPools,
        attackerWeapon: 'sword',
        defenderArchetype: targetArch,
      });
      whiffChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Whiff', targetHp: 220, targetMaxHp: 220 });
      stepChoreo(whiffClock, whiffChoreo, 1500, 10, { now: 1000 });
      expect(whiffChoreo.getSnapshot().triggeredGates).toHaveLength(0);
      expect(whiffChoreo.getSnapshot().dodgeStepCount).toBe(0);
      expect(whiffChoreo.getSnapshot().defenderHp).toBe(220);
    }

    for (const clip of [
      SWORD_IDLE_CLIP,
      SWORD_NORMAL_CLIP,
      SWORD_CRIT_CLIP,
      SWORD_GRAZE_CLIP,
      SWORD_WHIFF_CLIP,
      SWORD_VICTORY_FLOURISH_CLIP,
    ]) {
      const mid = sampleAnimClip(clip, clip.durationMs * 0.5);
      expect(Number.isFinite(mid.weaponAngleRad)).toBe(true);
      expect(Number.isFinite(mid.weaponPivotLocalX)).toBe(true);
    }
  });
});
