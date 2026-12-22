import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DODGE_CAP,
  QUICKSILVER_SPUR_DODGE_CAP,
  computeDodgeChance,
  createBattleState,
  createCombatant,
  dispatch,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
} from '../src/core/combat/combat_engine.ts';
import {
  HERO_MITIGATION_FLOOR,
  PURSUER_MITIGATION_FLOOR,
  applyShieldGain,
  computeComboMultiplier,
  computeEffectiveDefensiveStat,
  computeHyperbolicMitigation,
  computePreMitigationDamage,
  computeSurviveToReflectDamage,
  getShieldCap,
  resolveMultiHitGates,
  resolvePlayerBacklash,
  splitDamageIntoHits,
} from '../src/core/combat/damage.ts';
import {
  planEnemyTurn,
  selectNonRepeatingEnemyMove,
} from '../src/core/combat/enemy_ai.ts';
import {
  BATTLE_FSM_STATES,
  InvalidFsmTransitionError,
  assertTransition,
  canTransition,
  renderBattleFsmMermaid,
  verifyFsmIntegrity,
} from '../src/core/combat/fsm.ts';
import { applyStatus } from '../src/core/combat/statuses.ts';
import {
  MAX_EFFECTIVE_SPD,
  MIN_EFFECTIVE_SPD,
  computePostTurnTempo,
  getBaseTempoInterval,
  getEffectiveSpd,
  predictTimeline,
  stepTempoTimeline,
} from '../src/core/combat/tempo.ts';
import { SeededRng } from '../src/core/rng.ts';
import type { ActionScript } from '../src/core/timing/action_schema.ts';
import type { EnemyMove, WeaponSlotConfig } from '../src/core/types.ts';
import {
  SaveService,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
} from '../src/storage/save_service.ts';

const THREE_HIT_SCRIPT: ActionScript = {
  id: 'test_3hit_flurry',
  windupMs: 100,
  dashMs: 80,
  activeMs: 300,
  recoveryMs: 120,
  isContinuousRanged: false,
  hits: [
    { t: 0, freezeMs: 35, shakePx: 2, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 140, freezeMs: 35, shakePx: 2, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 300, freezeMs: 115, shakePx: 5, impactFlash: true, dmgWeight: 0.5, vfxId: 'impact_crit', sfxId: 'sword_crit' },
  ],
};

function makeHybridWeapons(): readonly WeaponSlotConfig[] {
  return [
    { weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT },
    { weaponId: 'tome', damageType: 'MAGIC', actionScript: THREE_HIT_SCRIPT },
  ];
}

function makeEnemyMoves(): readonly EnemyMove[] {
  return [
    { id: 'cleave_a', name: 'Iron Cleave', damageType: 'PHYSICAL', powerMult: 1.0, actionScript: THREE_HIT_SCRIPT },
    { id: 'bolt_b', name: 'Cinder Bolt', damageType: 'MAGIC', powerMult: 0.95, actionScript: THREE_HIT_SCRIPT },
    { id: 'siphon_c', name: 'Blood Siphon', damageType: 'MAGIC', powerMult: 0.85, actionScript: THREE_HIT_SCRIPT, effects: { siphonRatio: 0.4 } },
    { id: 'hex_d', name: 'Sunder Hex', damageType: 'PHYSICAL', powerMult: 0.9, actionScript: THREE_HIT_SCRIPT, effects: { applyToTarget: [{ id: 'sunder', stacks: 1 }] } },
  ];
}

const PINNACLE_ULTIMATE: EnemyMove = {
  id: 'singularity_ult',
  name: 'Singularity Judgement',
  damageType: 'TRUE',
  powerMult: 1.8,
  isUltimate: true,
  actionScript: THREE_HIT_SCRIPT,
};

describe('Battle FSM & Mermaid exporter parity', () => {
  it('verifies all 15 canonical states, full spine connectivity, and zero deadlocks', () => {
    expect(BATTLE_FSM_STATES).toHaveLength(15);
    expect(BATTLE_FSM_STATES).toEqual([
      'INTRO',
      'CORRIDOR',
      'NAMEPLATE',
      'ENEMY_INTRO',
      'TURN_STEP',
      'DOT_TICK',
      'WEAPON_SWAP',
      'PLAYER_TURN',
      'VERDICT_HOLD',
      'ACTION_CINEMATIC',
      'DEATH_COLLAPSE',
      'VICTORY_FLOURISH',
      'REWARD_MODAL',
      'STAIRS',
      'OUTRO',
    ]);
    const report = verifyFsmIntegrity();
    expect(report.valid).toBe(true);
    expect(report.unreachableStates).toEqual([]);
    expect(report.deadEndStates).toEqual([]);
    expect(report.brokenSpineEdges).toEqual([]);

    expect(() => assertTransition('PLAYER_TURN', 'REWARD_MODAL')).toThrow(
      InvalidFsmTransitionError,
    );
    expect(canTransition('DEATH_COLLAPSE', 'REWARD_MODAL')).toBe(false);
    expect(canTransition('DEATH_COLLAPSE', 'VICTORY_FLOURISH')).toBe(true);
    expect(canTransition('DEATH_COLLAPSE', 'OUTRO')).toBe(true);
    expect(canTransition('VICTORY_FLOURISH', 'REWARD_MODAL')).toBe(true);
    expect(canTransition('VICTORY_FLOURISH', 'OUTRO')).toBe(true);
    expect(canTransition('PLAYER_TURN', 'TURN_STEP')).toBe(false);
    expect(canTransition('PLAYER_TURN', 'VERDICT_HOLD')).toBe(true);
    const chart = renderBattleFsmMermaid();
    expect(chart).toContain('stateDiagram-v2');
    expect(chart).toContain('PLAYER_TURN --> VERDICT_HOLD : skip_verb_used');
    expect(chart).not.toContain('PLAYER_TURN --> TURN_STEP');
    expect(chart).toContain('DOT_TICK --> DEATH_COLLAPSE : lethal_dot_abort');
    expect(chart).toContain('DEATH_COLLAPSE --> VICTORY_FLOURISH : enemy_defeated');
    expect(chart).toContain('DEATH_COLLAPSE --> OUTRO : hero_fallen');
    expect(chart).toContain('VICTORY_FLOURISH --> REWARD_MODAL : wave_cleared');
    expect(chart).toContain('VICTORY_FLOURISH --> OUTRO : victory_outro');
    expect(chart).toContain('OUTRO --> [*]');
  });

  it('routes enemy defeat through VICTORY_FLOURISH, bypasses it on hero defeat, and preserves TURN_BOUNDARY SaveService persistence', async () => {
    const hero = createCombatant({
      id: 'hero_fsm',
      name: 'Vagrant',
      role: 'HERO',
      classId: 'vagrant_bladesman',
      maxHp: 120,
      atk: 30,
      def: 12,
      res: 10,
      spd: 110,
      weapons: makeHybridWeapons(),
    });
    const enemy = createCombatant({
      id: 'foe_fsm',
      name: 'Pursuer',
      role: 'PURSUER',
      rank: 'REGULAR',
      maxHp: 100,
      atk: 18,
      def: 8,
      res: 8,
      spd: 95,
      movePool: makeEnemyMoves(),
    });

    const victoryCollapse = {
      ...createBattleState({ phase: 'DEATH_COLLAPSE', player: hero, enemy: { ...enemy, hp: 0 }, rngSeed: 42 }),
      outcome: 'VICTORY' as const,
    };
    const toFlourish = dispatch(victoryCollapse, { type: 'COMPLETE_DEATH_COLLAPSE' });
    expect(toFlourish.nextState.phase).toBe('VICTORY_FLOURISH');
    expect(toFlourish.events).toContainEqual({
      type: 'PHASE_CHANGED',
      from: 'DEATH_COLLAPSE',
      to: 'VICTORY_FLOURISH',
    });

    const toReward = dispatch(toFlourish.nextState, { type: 'COMPLETE_VICTORY_FLOURISH' });
    expect(toReward.nextState.phase).toBe('REWARD_MODAL');

    const toVictoryOutro = dispatch(toFlourish.nextState, {
      type: 'COMPLETE_VICTORY_FLOURISH',
      directVictoryOutro: true,
    });
    expect(toVictoryOutro.nextState.phase).toBe('OUTRO');

    const heroDefeatCollapse = {
      ...createBattleState({ phase: 'DEATH_COLLAPSE', player: { ...hero, hp: 0 }, enemy, rngSeed: 43 }),
      outcome: 'DEFEAT' as const,
    };
    const toDefeatOutro = dispatch(heroDefeatCollapse, { type: 'COMPLETE_DEATH_COLLAPSE' });
    expect(toDefeatOutro.nextState.phase).toBe('OUTRO');
    expect(toDefeatOutro.events.some((e) => e.type === 'PHASE_CHANGED' && e.to === 'VICTORY_FLOURISH')).toBe(false);

    let activeTurn = createBattleState({
      phase: 'WEAPON_SWAP',
      player: hero,
      enemy,
      activeActorId: hero.id,
      rngSeed: 901,
    });
    activeTurn = dispatch(activeTurn, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    expect(activeTurn.phase).toBe('PLAYER_TURN');

    const saveService = new SaveService({ idbFactory: null });
    const record = serializeBattleStateToActiveRun({
      state: activeTurn,
      checkpointKind: 'TURN_BOUNDARY',
      savedAtMs: 1_750_000_000_000,
      runicGoldEarned: 50,
      remainingRedraws: 2,
      maxRerolls: 1,
      maxSkips: 1,
    });
    await saveService.saveActiveRun(record);
    const loaded = await saveService.loadActiveRun();
    const resumed = resumeBattleStateFromActiveRun({
      record: loaded!,
      heroTemplate: hero,
      enemyTemplate: enemy,
    });
    expect(resumed.phase).toBe('PLAYER_TURN');
    expect(resumed.activeProblem).toEqual(activeTurn.activeProblem);
    expect(resumed.lockedProblemSeed).toBe(activeTurn.lockedProblemSeed);
  });
});

describe('Damage stack, mitigation, shield cap, Backlash, and survive-to-reflect', () => {
  it('computes exact damage stack, combo caps, and flat-before-percent DEF/RES clamping >= 0', () => {
    expect(computeComboMultiplier(1, false)).toBe(1.0);
    expect(computeComboMultiplier(100, false)).toBe(1.6);
    expect(computeComboMultiplier(100, true)).toBe(1.9);

    const preMit = computePreMitigationDamage({
      atk: 25,
      solveMult: 1.5,
      heresyMult: 1.5,
      combo: 5,
      hasAsymptote: false,
      additiveBonusSum: 0.25,
      attackerWeakStacks: 2,
      defenderVulnStacks: 1,
    });
    expect(preMit).toBe(Math.round(25 * 1.5 * 1.5 * 1.4 * 1.25 * 0.7 * 1.15));

    let target = createCombatant({
      id: 'boss',
      name: 'Boss',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 400,
      atk: 20,
      def: 50,
      res: 40,
      spd: 95,
      maxGuardStacks: 4,
    });
    target = applyStatus(target, 'sunder', { stacks: 2 }).unit;
    target = applyStatus(target, 'gangrene', { stacks: 1 }).unit;
    target = applyStatus(target, 'branded', { stacks: 2 }).unit;

    expect(computeEffectiveDefensiveStat(target, 'PHYSICAL')).toBeCloseTo(7, 6);

    target = applyStatus(target, 'sunder', { stacks: 3 }).unit;
    const clampedDef = computeEffectiveDefensiveStat(target, 'PHYSICAL');
    expect(clampedDef).toBe(0);
    expect(computeHyperbolicMitigation(clampedDef, 12, 'PHYSICAL', 'PURSUER')).toBe(1.0);

    const staggered = { ...target, def: 200, staggered: true };
    expect(computeEffectiveDefensiveStat(staggered, 'PHYSICAL')).toBe(0);
    expect(computeHyperbolicMitigation(999, 0, 'TRUE', 'PURSUER')).toBe(1.0);
    expect(computeHyperbolicMitigation(10_000, 0, 'PHYSICAL', 'HERO')).toBe(HERO_MITIGATION_FLOOR);
    expect(computeHyperbolicMitigation(10_000, 0, 'PHYSICAL', 'PURSUER')).toBe(PURSUER_MITIGATION_FLOOR);
  });

  it('enforces Shield cap 2.0 * maxHp, Player Backlash vs Heretics Brand, and survive-to-reflect atomicity', () => {
    const hero = createCombatant({
      id: 'hero',
      name: 'Justiciar',
      role: 'HERO',
      classId: 'vengeful_justiciar',
      maxHp: 100,
      atk: 24,
      def: 14,
      res: 12,
      spd: 100,
      shield: 20,
    });
    expect(getShieldCap(100)).toBe(200);
    const overShielded = applyShieldGain(hero, 500);
    expect(overShielded.unit.shield).toBe(200);

    const normalBacklash = resolvePlayerBacklash(hero, []);
    expect(normalBacklash.recoilDamage).toBe(12);
    expect(normalBacklash.playerAfter.shield).toBe(8);
    expect(normalBacklash.playerAfter.hp).toBe(100);

    const brandedBacklash = resolvePlayerBacklash(hero, ['heretics_brand']);
    expect(brandedBacklash.recoilDamage).toBe(18);
    expect(brandedBacklash.shieldShattered).toBe(20);
    expect(brandedBacklash.playerAfter.shield).toBe(0);
    expect(brandedBacklash.playerAfter.hp).toBe(82);

    const survivedGates = resolveMultiHitGates(hero, 50, 'TRUE', THREE_HIT_SCRIPT.hits);
    expect(survivedGates.targetAfter.hp).toBe(50);
    expect(
      computeSurviveToReflectDamage(
        survivedGates.targetAfter,
        survivedGates.nonLethalPostMitTaken,
        survivedGates.isLethal,
        false,
      ),
    ).toBe(15);
    expect(
      computeSurviveToReflectDamage(
        survivedGates.targetAfter,
        survivedGates.nonLethalPostMitTaken,
        false,
        true,
      ),
    ).toBe(0);

    const lethalGates = resolveMultiHitGates(hero, 120, 'TRUE', THREE_HIT_SCRIPT.hits);
    expect(lethalGates.targetAfter.hp).toBe(0);
    expect(
      computeSurviveToReflectDamage(
        lethalGates.targetAfter,
        lethalGates.nonLethalPostMitTaken,
        lethalGates.isLethal,
        false,
      ),
    ).toBe(0);
  });

  it('upholds mitigation and remainder-split invariants under fast-check fuzzing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.array(fc.double({ min: 0.05, max: 1, noNaN: true }), { minLength: 1, maxLength: 10 }),
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 6 }),
        fc.integer({ min: 0, max: 6 }),
        (rawTotal, rawWeights, baseDef, sunderStacks, brandedStacks) => {
          const wSum = rawWeights.reduce((a, b) => a + b, 0);
          const normWeights = rawWeights.map((w) => w / wSum);
          const split = splitDamageIntoHits(rawTotal, normWeights);
          expect(split.reduce((a, b) => a + b, 0)).toBe(rawTotal);
          for (const h of split) {
            expect(Number.isInteger(h)).toBe(true);
            expect(h).toBeGreaterThanOrEqual(0);
          }

          let unit = createCombatant({
            id: 'u',
            name: 'U',
            role: 'PURSUER',
            maxHp: 200,
            atk: 20,
            def: baseDef,
            res: baseDef,
            spd: 100,
          });
          if (sunderStacks > 0) unit = applyStatus(unit, 'sunder', { stacks: sunderStacks }).unit;
          if (brandedStacks > 0) unit = applyStatus(unit, 'branded', { stacks: brandedStacks }).unit;
          const eff = computeEffectiveDefensiveStat(unit, 'PHYSICAL');
          expect(eff).toBeGreaterThanOrEqual(0);
          const mit = computeHyperbolicMitigation(eff, 15, 'PHYSICAL', 'PURSUER');
          expect(mit).toBeGreaterThanOrEqual(PURSUER_MITIGATION_FLOOR);
          expect(mit).toBeLessThanOrEqual(1.0);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Tempo timeline, Enemy AI, Hybrid AABB swap, and Agility dodge', () => {
  it('clamps effectiveSpd [30, 300], favors Player on ties, caps raw speed at 2 turns, and bypasses cap on bonus turn', () => {
    let fast = createCombatant({ id: 'p', name: 'P', role: 'HERO', maxHp: 100, atk: 20, def: 10, res: 10, spd: 500 });
    let slow = createCombatant({ id: 'e', name: 'E', role: 'PURSUER', maxHp: 100, atk: 20, def: 10, res: 10, spd: 10 });
    expect(getEffectiveSpd(fast)).toBe(MAX_EFFECTIVE_SPD);
    expect(getEffectiveSpd(slow)).toBe(MIN_EFFECTIVE_SPD);

    fast = { ...fast, tempo: 50 };
    slow = { ...slow, tempo: 50 };
    const tieStep = stepTempoTimeline({
      player: fast,
      enemy: slow,
      lastActorId: null,
      consecutiveActorTurns: 0,
      queuedBonusTurnActorId: null,
    });
    expect(tieStep.activeActorId).toBe('p');

    expect(computePostTurnTempo(fast, 0.3)).toBeCloseTo(getBaseTempoInterval(fast) * 0.7, 6);
    const pred = predictTimeline(
      {
        player: { ...fast, tempo: 10 },
        enemy: { ...slow, tempo: 300 },
        lastActorId: null,
        consecutiveActorTurns: 0,
        queuedBonusTurnActorId: null,
      },
      4,
    );
    expect(pred.map((s) => s.actorId)).toEqual(['p', 'p', 'e', 'p']);
    expect(pred[2]?.softCapTriggered).toBe(true);

    const bonusStep = stepTempoTimeline({
      player: { ...fast, tempo: 80 },
      enemy: { ...slow, tempo: 5 },
      lastActorId: 'p',
      consecutiveActorTurns: 2,
      queuedBonusTurnActorId: 'p',
    });
    expect(bonusStep.activeActorId).toBe('p');
    expect(bonusStep.bypassedSoftCap).toBe(true);
  });

  it('enforces Enemy AI anti-repeat, 4th/3rd-turn Desperation Ultimate Charge, Hybrid AABB cap, Dodge rules, and flat 5% Backlash', () => {
    const rng = new SeededRng(1337);
    let champ = createCombatant({
      id: 'champ',
      name: 'Executioner',
      role: 'PURSUER',
      rank: 'CHAMPION',
      maxHp: 400,
      atk: 26,
      def: 15,
      res: 15,
      spd: 100,
      maxGuardStacks: 6,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });

    let prevMove: string | null = null;
    for (let i = 0; i < 300; i += 1) {
      const m = selectNonRepeatingEnemyMove({ ...champ, lastMoveId: prevMove }, rng);
      expect(m.id).not.toBe(prevMove);
      prevMove = m.id;
    }

    for (let t = 1; t <= 3; t += 1) {
      const plan = planEnemyTurn(champ, rng);
      expect(plan.kind).not.toBe('BEGIN_ULTIMATE_CHARGE');
      champ = { ...champ, ultimateCounter: plan.nextUltimateCounter, lastMoveId: plan.nextLastMoveId };
    }
    const fourthPlan = planEnemyTurn(champ, rng);
    expect(fourthPlan.kind).toBe('BEGIN_ULTIMATE_CHARGE');
    expect(fourthPlan.nextChargingUltimate).toBe(true);

    const despChamp = { ...champ, hp: 100, ultimateCounter: 2, chargingUltimate: false };
    expect(planEnemyTurn(despChamp, rng).kind).toBe('BEGIN_ULTIMATE_CHARGE');

    let hybrid = createCombatant({
      id: 'hyb',
      name: 'Spellblade',
      role: 'HERO',
      classId: 'spellblade_heretic',
      maxHp: 106,
      atk: 22,
      def: 10,
      res: 10,
      spd: 106,
      weapons: makeHybridWeapons(),
    });
    const historySlots: number[] = [];
    for (let i = 0; i < 400; i += 1) {
      const sw = resolveHybridWeaponSwap(hybrid, rng);
      hybrid = sw.actor;
      historySlots.push(sw.toSlot);
      expect(sw.consecutiveTurns).toBeLessThanOrEqual(2);
      if (i === 0) expect(sw.toSlot).toBe(0);
      if (i >= 2) {
        const a = historySlots[i - 2];
        const b = historySlots[i - 1];
        const c = historySlots[i];
        expect(a === b && b === c).toBe(false);
      }
    }

    const agile10 = createCombatant({
      id: 'ag',
      name: 'Agile',
      role: 'HERO',
      maxHp: 100,
      atk: 20,
      def: 10,
      res: 10,
      spd: 110,
      agility: 10,
      extraDodgeChance: 0.4,
    });
    expect(computeDodgeChance(agile10)).toBeCloseTo(DEFAULT_DODGE_CAP, 6);
    const spurred = { ...agile10, relicIds: ['quicksilver_spur'] as const };
    expect(computeDodgeChance(spurred)).toBeCloseTo(QUICKSILVER_SPUR_DODGE_CAP, 6);
    expect(rollAgilityDodge({ ...spurred, extraDodgeChance: 1.0 }, true, rng).dodged).toBe(false);
    const dodgedNormal = rollAgilityDodge({ ...spurred, agility: 5, extraDodgeChance: 1.0 }, false, rng);
    expect(dodgedNormal.dodged).toBe(true);
    expect(dodgedNormal.defenderAfter.agility).toBe(4);

    const regularFoe = createCombatant({
      id: 'reg_foe',
      name: 'Zealot',
      role: 'PURSUER',
      rank: 'REGULAR',
      maxHp: 200,
      atk: 30,
      def: 10,
      res: 10,
      spd: 100,
      movePool: makeEnemyMoves(),
    });
    const bRng = new SeededRng(2026);
    let sawEnemyBacklash = false;
    for (let i = 0; i < 200; i += 1) {
      const p = planEnemyTurn(regularFoe, bRng);
      if (p.kind === 'ENEMY_BACKLASH') {
        sawEnemyBacklash = true;
        expect(p.backlashSelfDamage).toBe(15);
      }
    }
    expect(sawEnemyBacklash).toBe(true);

    const ultChamp = createCombatant({
      id: 'ult_c',
      name: 'Pinnacle',
      role: 'PURSUER',
      rank: 'PINNACLE',
      maxHp: 1000,
      atk: 35,
      def: 20,
      res: 20,
      spd: 100,
      maxGuardStacks: 10,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });
    const ultRng = new SeededRng(9001);
    for (let i = 0; i < 500; i += 1) {
      const chargePlan = planEnemyTurn({ ...ultChamp, ultimateCounter: 3, chargingUltimate: false }, ultRng);
      expect(chargePlan.kind).toBe('BEGIN_ULTIMATE_CHARGE');
      const firePlan = planEnemyTurn({ ...ultChamp, ultimateCounter: 4, chargingUltimate: true }, ultRng);
      expect(firePlan.kind).toBe('FIRE_ULTIMATE');
    }
  });
});
