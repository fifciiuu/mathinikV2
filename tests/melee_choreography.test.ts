import { describe, expect, it } from 'vitest';
import {
  getActionTotalDurationMs,
  getHitAbsoluteTimeMs,
} from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import {
  BATTLE_DRAW_ORDER,
  type BattleDrawLayer,
  type DeathBeat,
} from '../src/presentation/battle/battle_types.ts';
import {
  BattleChoreographer,
  DEATH_TOTAL_TRAGIC_MS,
  DESKTOP_ENEMY_X,
  DESKTOP_HERO_X,
  DODGE_GHOST_DECAY_MS,
  EQUIP_SWAP_DURATION_MS,
  HIT_FLASH_DURATION_MS,
  LETHAL_HITSTOP_MS,
  MAX_SHAKE_PX,
  PORTRAIT_ENEMY_X,
  PORTRAIT_HERO_X,
  POST_RETURN_STANDUP_DELAY_MS,
} from '../src/presentation/battle/choreographer.ts';
import { DualBufferCompositor, snapPx } from '../src/presentation/render/compositor.ts';
import {
  MELEE_WEAPON_IDS,
  evaluateMeleeActionPose,
  evaluateMeleeStancePose,
} from '../src/presentation/render/melee_poses.ts';
import { measurePixelTextWidth } from '../src/presentation/render/pixel_font.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import {
  BACK_HOLSTER_BRIGHTNESS,
  BACK_HOLSTER_SCALE,
  computeMeleeAimAngle,
  computeMeleeDashX,
  computeTwoHandPommelAxis,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreographer(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
  startNowRef = { now: 1000 },
  onStep?: (snap: ReturnType<BattleChoreographer['getSnapshot']>) => void,
): void {
  clock.step(startNowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    startNowRef.now += dt;
    const tick = clock.step(startNowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot());
    remaining -= dt;
  }
}

describe('Pass 2B-1b — Combat Feel Overhaul, Perspectives, Holsters & Choreography', () => {
  it('enforces wide corridor anchors (114/366 Desktop, 150/330 Portrait) and clamps parametric dashX', () => {
    expect(DESKTOP_HERO_X).toBe(114);
    expect(DESKTOP_ENEMY_X).toBe(366);
    expect(DESKTOP_ENEMY_X - DESKTOP_HERO_X).toBe(252);
    expect(PORTRAIT_HERO_X).toBe(150);
    expect(PORTRAIT_ENEMY_X).toBe(330);

    for (const weaponId of MELEE_WEAPON_IDS) {
      const reachPx = getWeaponById(weaponId).reachPx;
      for (const targetArch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as const) {
        const bodyHalfW = ARCHETYPE_SPECS[targetArch].hurtboxHalfWidthPx;
        const desktopDash = computeMeleeDashX({
          attackerHomeX: DESKTOP_HERO_X,
          attackerFacing: 1,
          weaponReachPx: reachPx,
          targetHurtboxX: DESKTOP_ENEMY_X,
          targetFootX: DESKTOP_ENEMY_X,
          targetBodyHalfW: bodyHalfW,
        });
        expect(desktopDash).toBeGreaterThanOrEqual(DESKTOP_HERO_X + 12);
        expect(desktopDash).toBeLessThanOrEqual(DESKTOP_ENEMY_X - 18);

        const portraitDash = computeMeleeDashX({
          attackerHomeX: PORTRAIT_HERO_X,
          attackerFacing: 1,
          weaponReachPx: reachPx,
          targetHurtboxX: PORTRAIT_ENEMY_X,
          targetFootX: PORTRAIT_ENEMY_X,
          targetBodyHalfW: bodyHalfW,
        });
        expect(portraitDash).toBeGreaterThanOrEqual(PORTRAIT_HERO_X + 12);
        expect(portraitDash).toBeLessThanOrEqual(PORTRAIT_ENEMY_X - 18);
      }
    }
  });

  it('locks heavy Blasphemous pacing, 2-hit Greatsword Crit (0.30/0.70), Spear tap-tap rhythm, and hitstop tiers', () => {
    for (const id of MELEE_WEAPON_IDS) {
      const def = getWeaponById(id);
      const normTotal = getActionTotalDurationMs(def.normalScript);
      expect(normTotal).toBeGreaterThanOrEqual(1300);
      expect(normTotal).toBeLessThanOrEqual(1800);
      expect(def.normalScript.hits[0]!.freezeMs).toBe(100);
      expect(def.grazeScript.hits[0]!.freezeMs).toBe(0);

      const crit = def.critScript;
      const critRealMs = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
      expect(critRealMs).toBeGreaterThanOrEqual(2200);
      expect(critRealMs).toBeLessThanOrEqual(3300);
      expect(crit.hits[crit.hits.length - 1]!.freezeMs).toBe(220);
      for (let i = 0; i < crit.hits.length - 1; i += 1) {
        expect(crit.hits[i]!.freezeMs).toBe(90);
        expect(crit.hits[i]!.impactFlash).toBe(false);
      }
    }

    const gsCrit = WEAPON_ACTION_REGISTRY.get('greatsword_crit')!;
    expect(gsCrit.hits).toHaveLength(2);
    expect(gsCrit.hits[0]!.dmgWeight).toBeCloseTo(0.3, 6);
    expect(gsCrit.hits[1]!.dmgWeight).toBeCloseTo(0.7, 6);
    expect(gsCrit.hits[1]!.t - gsCrit.hits[0]!.t).toBeGreaterThanOrEqual(410);

    const spearCrit = WEAPON_ACTION_REGISTRY.get('spear_crit')!;
    expect(spearCrit.hits).toHaveLength(3);
    expect(spearCrit.hits[1]!.t - spearCrit.hits[0]!.t).toBe(160);
    expect(spearCrit.hits[2]!.t - spearCrit.hits[1]!.t).toBeGreaterThanOrEqual(380);

    const gauntletsCrit = WEAPON_ACTION_REGISTRY.get('gauntlets_crit')!;
    expect(gauntletsCrit.hits).toHaveLength(4);
    expect(gauntletsCrit.hits[3]!.vfxId).toBe('gauntlet_uppercut');
    expect(gauntletsCrit.hits[3]!.t - gauntletsCrit.hits[2]!.t).toBeGreaterThanOrEqual(390);
    expect(LETHAL_HITSTOP_MS).toBe(260);
  });

  it('derives Greatsword two-handed pommel-lock strictly from hand_off -> hand_main with low rear-drag idle and zero slip', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, facing: 1 });
    rig.setCustomPose(evaluateMeleeStancePose('Humanoid', 'greatsword', 0), 0);
    const idleSockets = rig.getSockets();
    const idleAxis = computeTwoHandPommelAxis(idleSockets.hand_main, idleSockets.hand_off, 1);

    expect(Math.cos(idleAxis.angleRad)).toBeLessThan(-0.7);
    expect(Math.sin(idleAxis.angleRad)).toBeGreaterThan(0);
    expect(idleAxis.gripLenPx).toBeGreaterThanOrEqual(6);
    expect(idleAxis.gripLenPx).toBeLessThanOrEqual(14);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 300, targetMaxHp: 300 });

    let sawOverheadHoist = false;
    let sawRisingSlash = false;
    let sawOverheadSlash = false;
    stepChoreographer(clock, choreo, 3200, 10, { now: 1000 }, (snap) => {
      if (snap.attacker.perspectiveState === 'overhead_hoist') sawOverheadHoist = true;
      for (const arc of snap.slashArcs) {
        if (arc.style === 'greatsword_rising') sawRisingSlash = true;
        if (arc.style === 'greatsword_overhead') sawOverheadSlash = true;
      }
      const axis = computeTwoHandPommelAxis(snap.attacker.frame.sockets.hand_main, snap.attacker.frame.sockets.hand_off, 1);
      expect(Number.isFinite(axis.angleRad)).toBe(true);
    });

    expect(sawOverheadHoist).toBe(true);
    expect(sawRisingSlash).toBe(true);
    expect(sawOverheadSlash).toBe(true);
    expect(choreo.getSnapshot().triggeredGates).toHaveLength(2);
  });

  it('uses exclusively horizontal Z-plane swings and foreshortened perspectives on Sword and snaps blade-locked Spear FX off before retract', () => {
    const swordClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const swordPools = createRenderPools();
    const swordChoreo = new BattleChoreographer({ clock: swordClock, pools: swordPools, attackerWeapon: 'sword' });
    swordChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 300, targetMaxHp: 300 });

    const swordStyles = new Set<string>();
    const swordPerspectives = new Set<string>();
    stepChoreographer(swordClock, swordChoreo, 3000, 10, { now: 1000 }, (snap) => {
      swordPerspectives.add(snap.attacker.perspectiveState);
      for (const a of snap.slashArcs) swordStyles.add(a.style);
    });
    expect(swordStyles.has('sword_horiz')).toBe(true);
    expect(swordStyles.has('sword_backhand')).toBe(true);
    expect(swordStyles.has('sword_deep_cleave')).toBe(true);
    expect(swordPerspectives.has('horizontal_forehand')).toBe(true);
    expect(swordPerspectives.has('horizontal_backhand')).toBe(true);

    for (const verdict of ['Normal', 'Crit'] as const) {
      const spClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const spPools = createRenderPools();
      const spChoreo = new BattleChoreographer({ clock: spClock, pools: spPools, attackerWeapon: 'spear' });
      const script = spChoreo.playMeleeAction({ weaponId: 'spear', verdict, targetHp: 300, targetMaxHp: 300 });
      const recoveryStart = script.windupMs + script.dashMs + script.activeMs;

      let sawThrustLunge = false;
      let sawActiveSpearArc = false;
      let sawLingeringArcInRecovery = false;
      stepChoreographer(spClock, spChoreo, 3000, 10, { now: 1500 }, (snap) => {
        if (snap.attacker.perspectiveState === 'thrust_lunge') sawThrustLunge = true;
        if (snap.slashArcs.some((a) => a.style === 'spear_thrust' || a.style === 'spear_impale')) {
          sawActiveSpearArc = true;
          if (snap.actionElapsedMs >= recoveryStart) sawLingeringArcInRecovery = true;
        }
      });
      expect(sawThrustLunge).toBe(true);
      expect(sawActiveSpearArc).toBe(true);
      expect(sawLingeringArcInRecovery).toBe(false);
    }
  });

  it('renders bold 5x7 and 8x11 floaters with gravity arc apex hang, continuous corridor visibility, and snapPx camera lead', () => {
    expect(measurePixelTextWidth('68!', 'crit_8x11')).toBeGreaterThan(measurePixelTextWidth('68!', 'bold_5x7'));
    expect(measurePixelTextWidth('68', 'bold_5x7')).toBeGreaterThan(measurePixelTextWidth('68', 'mini_3x5'));

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    const nowRef = { now: 1000 };
    const script = choreo.playMeleeAction({
      weaponId: 'sword',
      verdict: 'Crit',
      damageType: 'PHYSICAL',
      totalDamage: 72,
      targetHp: 220,
      targetMaxHp: 220,
    });

    const firstHitAbs = getHitAbsoluteTimeMs(script, 0);
    stepChoreographer(clock, choreo, firstHitAbs - 15, 5, nowRef);
    expect(choreo.getSnapshot().triggeredGates).toHaveLength(0);
    expect(choreo.getSnapshot().defenderHp).toBe(220);

    let maxCamLead = 0;
    let sawBold5x7 = false;
    let sawCrit8x11 = false;
    let sawApexHang = false;
    let sawDefenderHitFlash = false;
    let sawShakeDuringHitstop = false;
    let prevShakeX = 0;

    stepChoreographer(clock, choreo, 3200, 5, nowRef, (snap) => {
      if (snap.cameraLeadX > maxCamLead) maxCamLead = snap.cameraLeadX;
      if (snap.defender.hitFlashHex !== null) sawDefenderHitFlash = true;
      if (clock.isHitstopActive()) {
        if (Math.abs(snap.shakeOffsetX - prevShakeX) > 1e-4) sawShakeDuringHitstop = true;
        prevShakeX = snap.shakeOffsetX;
      }
      pools.floaterPool.forEachActive((flt) => {
        if (flt.variant === 'bold_5x7') sawBold5x7 = true;
        if (flt.variant === 'crit_8x11' && flt.text.endsWith('!') && flt.critGlint) sawCrit8x11 = true;
        if (flt.apexHangRemainingMs > 0) sawApexHang = true;
      });
    });

    expect(snapPx(maxCamLead)).toBeGreaterThanOrEqual(10);
    expect(snapPx(maxCamLead)).toBeLessThanOrEqual(14);
    expect(choreo.getSnapshot().cameraLeadX).toBe(0);
    expect(sawBold5x7).toBe(true);
    expect(sawCrit8x11).toBe(true);
    expect(sawApexHang).toBe(true);
    expect(sawDefenderHitFlash).toBe(true);
    expect(sawShakeDuringHitstop).toBe(true);
    expect(HIT_FLASH_DURATION_MS).toBe(80);
  });

  it('runs progressive per-hit multi-hit dodge (-6 -> -12 -> -18) holding evaded until back-hop and spawning 3 ghosts per hit', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });

    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true });

    let maxEvadeOffset = 0;
    let maxGhostBurst = 0;
    const homeX = choreo.getSnapshot().defender.homeX;
    let stayedEvadedDuringCombo = false;

    stepChoreographer(clock, choreo, 3100, 10, { now: 1000 }, (snap) => {
      const offset = snap.defender.x - homeX;
      if (offset > maxEvadeOffset) maxEvadeOffset = offset;
      if (snap.defender.dodgeGhosts.length > maxGhostBurst) maxGhostBurst = snap.defender.dodgeGhosts.length;
      if (snap.triggeredGates.length === 2 && offset >= 10) stayedEvadedDuringCombo = true;
      for (const g of snap.defender.dodgeGhosts) expect(g.maxLifeMs).toBe(DODGE_GHOST_DECAY_MS);
    });

    expect(choreo.getSnapshot().dodgeStepCount).toBe(3);
    expect(maxEvadeOffset).toBeGreaterThanOrEqual(17.5);
    expect(stayedEvadedDuringCombo).toBe(true);
    expect(maxGhostBurst).toBeGreaterThanOrEqual(3);
    expect(choreo.getSnapshot().defender.x).toBe(homeX);
    expect(choreo.getSnapshot().defenderHp).toBe(180);
  });

  it('clamps overkill HP at 0 through setup hits and triggers ~1.15s tragic 3-beat lethal collapse strictly on Finisher Impact Gate', () => {
    expect(DEATH_TOTAL_TRAGIC_MS).toBe(1150);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });

    choreo.playMeleeAction({
      weaponId: 'sword',
      verdict: 'Crit',
      totalDamage: 240,
      targetHp: 20,
      targetMaxHp: 180,
      forceLethal: true,
    });

    const seenBeats = new Set<DeathBeat>();
    let collapsedEarlyBeforeFinisher = false;
    let clampedAtZeroBeforeFinisher = false;

    stepChoreographer(clock, choreo, 4400, 10, { now: 1000 }, (snap) => {
      seenBeats.add(snap.deathBeat);
      if (snap.triggeredGates.length === 1) {
        if (snap.defenderHp === 0) clampedAtZeroBeforeFinisher = true;
        if (snap.defender.isFallen || snap.deathBeat !== 'none') collapsedEarlyBeforeFinisher = true;
      }
    });

    const finalSnap = choreo.getSnapshot();
    expect(clampedAtZeroBeforeFinisher).toBe(true);
    expect(collapsedEarlyBeforeFinisher).toBe(false);
    expect(seenBeats.has('freeze')).toBe(true);
    expect(seenBeats.has('reel')).toBe(true);
    expect(seenBeats.has('kneel_hang')).toBe(true);
    expect(seenBeats.has('flat')).toBe(true);
    expect(finalSnap.triggeredGates[2]!.freezeMs).toBe(LETHAL_HITSTOP_MS);
    expect(finalSnap.defender.isFallen).toBe(true);
    expect(finalSnap.defender.collapseProgress).toBe(1);
    expect(finalSnap.defender.droppedWeapon?.settled).toBe(true);
    expect(finalSnap.defender.droppedWeapon?.bounceCount).toBe(1);
  });

  it('executes ~280ms Melee & Gauntlets equip/unequip swaps and enforces Hybrids-only 0.75x holster hiding inactive Gauntlets', () => {
    expect(EQUIP_SWAP_DURATION_MS).toBe(280);
    expect(BACK_HOLSTER_SCALE).toBe(0.75);
    expect(BACK_HOLSTER_BRIGHTNESS).toBeGreaterThanOrEqual(0.75);
    expect(BACK_HOLSTER_BRIGHTNESS).toBeLessThanOrEqual(0.8);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe_2h', holsterWeapon: 'sword' });

    choreo.playEquipSwap('gauntlets', true);
    let sawGauntletBurst = false;
    stepChoreographer(clock, choreo, 340, 10, { now: 1000 }, (snap) => {
      if (snap.equipGlint?.isGauntletBurst) sawGauntletBurst = true;
    });

    expect(sawGauntletBurst).toBe(true);
    expect(choreo.getAttackerWeapon()).toBe('gauntlets');
    expect(choreo.getHolsterWeapon()).toBe('axe_2h');
    expect(choreo.isEquipSwapRunning()).toBe(false);

    choreo.playEquipSwap('axe_2h', true);
    stepChoreographer(clock, choreo, 340, 10, { now: 2000 });
    expect(choreo.getAttackerWeapon()).toBe('axe_2h');
    expect(choreo.getHolsterWeapon()).toBeNull();
  });

  it('unlocks Gauntlets 0.05 rad punch extension, anchors Hit 4 uppercut on defender chin, launches strictly vertically, and preserves 14-layer Z-order', () => {
    const jabPose = evaluateMeleeActionPose({
      archetypeId: 'Humanoid',
      weaponId: 'gauntlets',
      phase: 'strike',
      idleFrameIndex: 0,
      isCrit: true,
      hitIndex: 1,
    });
    expect(jabPose.frontElbowFlexRad).toBeCloseTo(0.05, 3);

    const peaks: Record<string, number> = {};
    for (const targetArch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets', defenderArchetype: targetArch });
      const homeX = choreo.getSnapshot().defender.homeX;
      choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', totalDamage: 64, targetHp: 240, targetMaxHp: 240 });

      let maxLift = 0;
      let uppercutAnchoredOnDefender = false;
      stepChoreographer(clock, choreo, 3600, 10, { now: 1000 }, (snap) => {
        expect(snap.defender.x).toBe(homeX);
        expect(snap.defender.frame.sockets.feet.y).toBe(ARENA_FLOOR_Y);
        if (snap.defender.airborneLiftPx > maxLift) maxLift = snap.defender.airborneLiftPx;
        for (const arc of snap.slashArcs) {
          if (arc.style === 'gauntlet_uppercut') {
            expect(Math.abs(arc.originX - snap.defender.frame.sockets.hurtbox.centerX)).toBeLessThanOrEqual(2);
            uppercutAnchoredOnDefender = true;
          }
        }
      });
      peaks[targetArch] = maxLift;
      expect(uppercutAnchoredOnDefender).toBe(true);
      expect(choreo.getSnapshot().defender.airborneLiftPx).toBe(0);
      expect(choreo.getSnapshot().defender.collapseProgress).toBe(0);
    }

    expect(peaks.Humanoid!).toBeGreaterThan(peaks.HeavyBrute!);
    expect(peaks.HeavyBrute!).toBeGreaterThan(peaks.ColossalPinnacle!);
    expect(POST_RETURN_STANDUP_DELAY_MS).toBe(200);
    expect(MAX_SHAKE_PX).toBe(7);

    const zClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const zPools = createRenderPools();
    const zChoreo = new BattleChoreographer({ clock: zClock, pools: zPools, attackerWeapon: 'greatsword', holsterWeapon: 'sword', defenderArchetype: 'ColossalPinnacle' });
    const compositor = new DualBufferCompositor({ createCanvas: null });
    const recordedLayers: BattleDrawLayer[] = [];
    renderBattleScene(compositor, zChoreo.getSnapshot(), {
      biome: BIOMES[0]!,
      pools: zPools,
      onLayerDrawn: (layer) => recordedLayers.push(layer),
    });
    expect(recordedLayers).toEqual([...BATTLE_DRAW_ORDER]);

    const heroRig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 255, facing: 1 });
    const bossRig = new SkeletonRig({ archetypeId: 'ColossalPinnacle', rootX: DESKTOP_ENEMY_X, facing: -1 });
    expect(computeMeleeAimAngle(heroRig.getSockets().hand_main.x, heroRig.getSockets().hand_main.y, bossRig.getSockets().hurtbox.centerX, bossRig.getSockets().hurtbox.centerY, 1)).toBeLessThan(-0.15);
  });
});
