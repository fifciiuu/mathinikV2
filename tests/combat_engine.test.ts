import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import {
  applySingleHitDamage,
  computeSurviveToReflectDamage,
  getShieldCap,
  resolveMultiHitGates,
} from '../src/core/combat/damage.ts';
import { canTransition } from '../src/core/combat/fsm.ts';
import { applyStatus, hasStatus } from '../src/core/combat/statuses.ts';
import type { ActionScript } from '../src/core/timing/action_schema.ts';
import {
  ALL_CLASS_IDS,
  CRIT_BUFF_IDS,
  type BattleState,
  type ClassId,
  type EnemyMove,
  type WeaponSlotConfig,
} from '../src/core/types.ts';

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

describe('Combat engine dispatch, Impact Gates, Stage 2 seams, and Last Rites', () => {
  it('commits zero t=0 HP mutations on SUBMIT_SOLVE, commits per-hit Impact Gates, and skips Staggered boss once', () => {
    const player = createCombatant({
      id: 'hero',
      name: 'Vagrant',
      role: 'HERO',
      classId: 'vagrant_bladesman',
      maxHp: 120,
      atk: 30,
      def: 12,
      res: 10,
      pen: 12,
      spd: 120,
      weapons: [{ weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT }],
    });
    const boss = createCombatant({
      id: 'titan',
      name: 'Warden Malakor',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 500,
      atk: 22,
      def: 15,
      res: 15,
      spd: 90,
      maxGuardStacks: 1,
      guard: 40,
      chargingUltimate: true,
      ultimateCounter: 3,
      movePool: makeEnemyMoves(),
    });

    let state = createBattleState({ player, enemy: boss, rngSeed: 99 });
    state = dispatch(state, { type: 'ADVANCE_INTRO' }).nextState;
    state = dispatch(state, { type: 'COMPLETE_CORRIDOR' }).nextState;
    state = dispatch(state, { type: 'COMPLETE_NAMEPLATE' }).nextState;
    state = dispatch(state, { type: 'COMPLETE_ENEMY_INTRO' }).nextState;
    state = dispatch(state, { type: 'STEP_TURN' }).nextState;
    state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
    state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    expect(state.phase).toBe('PLAYER_TURN');
    expect(state.activeProblem).not.toBeNull();
    expect(state.lockedProblemSeed).not.toBeNull();

    const answer = state.activeProblem!.expectedRaw;
    const submitted = dispatch(state, {
      type: 'SUBMIT_SOLVE',
      rawInput: answer,
      elapsedSec: 0.5,
    });
    state = submitted.nextState;

    expect(state.phase).toBe('VERDICT_HOLD');
    expect(state.enemy.hp).toBe(500);
    expect(state.enemy.guard).toBe(40);
    expect(state.pendingResolution).not.toBeNull();
    const res = state.pendingResolution!.resolution;
    expect(res.guardBroken).toBe(true);
    expect(res.hits.reduce((acc, h) => acc + h.damage, 0)).toBe(res.totalDamage);

    state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    expect(state.phase).toBe('ACTION_CINEMATIC');
    expect(state.enemy.hp).toBe(500);

    state = dispatch(state, { type: 'COMMIT_HIT_GATE', hitIndex: 0 }).nextState;
    expect(state.enemy.hp).toBe(res.hits[0]!.targetHpAfter);

    state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(state.phase).toBe('TURN_STEP');
    expect(state.enemy.staggered).toBe(true);
    expect(state.enemy.chargingUltimate).toBe(false);
    expect(state.enemy.ultimateCounter).toBe(0);

    let bossSkipped = false;
    for (let safety = 0; safety < 10 && !bossSkipped; safety += 1) {
      state = dispatch(state, { type: 'STEP_TURN' }).nextState;
      if (state.activeActorId === 'titan') {
        const dotStep = dispatch(state, { type: 'RESOLVE_DOT_TICK' });
        state = dotStep.nextState;
        expect(dotStep.events.some((e) => e.type === 'TURN_SKIPPED' && e.reason === 'STAGGERED')).toBe(true);
        expect(state.enemy.staggered).toBe(false);
        expect(state.enemy.guard).toBe(100);
        bossSkipped = true;
      } else {
        state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
        state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
        state = dispatch(state, { type: 'USE_SKIP' }).nextState;
        state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
        state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
      }
    }
    expect(bossSkipped).toBe(true);
  });

  it('emits ULTIMATE_CHARGE_STARTED and sets chargingUltimate immediately on charge beat, and enforces mutually exclusive silverBlock/shieldBroken', () => {
    const hero = createCombatant({
      id: 'h_stage2',
      name: 'Heretic',
      role: 'HERO',
      maxHp: 120,
      atk: 24,
      def: 10,
      res: 10,
      spd: 100,
      shield: 20,
    });
    const exactDrain = applySingleHitDamage(hero, 20, 'PHYSICAL');
    expect(exactDrain.hpDamage).toBe(0);
    expect(exactDrain.unit.shield).toBe(0);
    expect(exactDrain.shieldBroken).toBe(true);
    expect(exactDrain.silverBlock).toBe(false);

    const partialAbsorb = applySingleHitDamage(hero, 12, 'PHYSICAL');
    expect(partialAbsorb.hpDamage).toBe(0);
    expect(partialAbsorb.unit.shield).toBe(8);
    expect(partialAbsorb.silverBlock).toBe(true);
    expect(partialAbsorb.shieldBroken).toBe(false);

    const overflow = applySingleHitDamage(hero, 35, 'PHYSICAL');
    expect(overflow.hpDamage).toBe(15);
    expect(overflow.unit.shield).toBe(0);
    expect(overflow.shieldBroken).toBe(true);
    expect(overflow.silverBlock).toBe(false);

    const boss = createCombatant({
      id: 'champ_charge',
      name: 'Executioner Vane',
      role: 'PURSUER',
      rank: 'CHAMPION',
      maxHp: 600,
      atk: 30,
      def: 15,
      res: 15,
      spd: 100,
      maxGuardStacks: 6,
      ultimateCounter: 3,
      chargingUltimate: false,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });

    let st = createBattleState({
      phase: 'DOT_TICK',
      player: hero,
      enemy: boss,
      activeActorId: boss.id,
      applyWaveStartHooks: false,
    });
    const chargeRes = dispatch(st, { type: 'RESOLVE_DOT_TICK' });
    st = chargeRes.nextState;
    expect(st.phase).toBe('ACTION_CINEMATIC');
    expect(st.enemy.chargingUltimate).toBe(true);
    expect(
      chargeRes.events.some(
        (e) =>
          e.type === 'ULTIMATE_CHARGE_STARTED' &&
          e.actorId === boss.id &&
          e.ultimateMoveId === PINNACLE_ULTIMATE.id,
      ),
    ).toBe(true);
  });

  it('verifies Halting Seal, non-refilling verbs, Skip modes, Grievous siphon, mid-flurry Last Rites, Slumber, and Torpor', () => {
    const enemyTarget = createCombatant({
      id: 'dummy',
      name: 'Dummy',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 500,
      atk: 20,
      def: 10,
      res: 10,
      spd: 90,
      maxGuardStacks: 3,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });
    const sealHero = createCombatant({
      id: 'h_seal',
      name: 'Oracle Hero',
      role: 'HERO',
      maxHp: 120,
      atk: 25,
      def: 10,
      res: 10,
      spd: 110,
      relicIds: ['oracles_halting_seal'],
      weapons: [{ weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT }],
    });

    let sealBattle = createBattleState({ phase: 'WEAPON_SWAP', player: sealHero, enemy: enemyTarget, rngSeed: 77 });
    sealBattle = { ...sealBattle, activeActorId: sealHero.id };
    sealBattle = dispatch(sealBattle, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const sealRes = dispatch(sealBattle, {
      type: 'SUBMIT_SOLVE',
      rawInput: '',
      elapsedSec: 99,
      timedOut: true,
    });
    expect(sealRes.events.some((e) => e.type === 'HALTING_SEAL_TRIGGERED')).toBe(true);
    expect(sealRes.nextState.phase).toBe('PLAYER_TURN');
    expect(sealRes.nextState.player.haltingSealUsed).toBe(true);
    expect(sealRes.nextState.activeVerbs.rerolls).toBe(1);

    let spentVerbs = dispatch(sealRes.nextState, { type: 'USE_REROLL' }).nextState;
    spentVerbs = dispatch(spentVerbs, { type: 'USE_SKIP' }).nextState;
    expect(spentVerbs.activeVerbs).toEqual({ rerolls: 0, skips: 0 });
    const nextWaveState = dispatch(
      { ...spentVerbs, phase: 'REWARD_MODAL', outcome: 'VICTORY' },
      { type: 'COMPLETE_REWARD_MODAL', nextEnemy: enemyTarget },
    ).nextState;
    expect(nextWaveState.activeVerbs).toEqual({ rerolls: 0, skips: 0 });

    const baseHero = createCombatant({
      id: 'h_skip',
      name: 'Skipper',
      role: 'HERO',
      maxHp: 120,
      atk: 25,
      def: 10,
      res: 10,
      spd: 110,
      weapons: [{ weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT }],
    });

    let stNormal = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: enemyTarget, rngSeed: 11 });
    stNormal = { ...stNormal, activeActorId: baseHero.id };
    stNormal = dispatch(stNormal, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const skipNormal = dispatch(stNormal, { type: 'USE_SKIP' });
    expect(skipNormal.nextState.phase).toBe('VERDICT_HOLD');
    expect(skipNormal.nextState.activeVerbs.skips).toBe(0);
    expect(skipNormal.nextState.pendingResolution?.resolution.verdict).toBe('NORMAL');
    let afterNormal = dispatch(skipNormal.nextState, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    afterNormal = dispatch(afterNormal, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(afterNormal.phase).toBe('TURN_STEP');
    expect(afterNormal.enemy.hp).toBeLessThan(500);

    const grimoireHero = { ...baseHero, hasGrimoireCovenant: true };
    let stCrim = createBattleState({ phase: 'WEAPON_SWAP', player: grimoireHero, enemy: enemyTarget, rngSeed: 12 });
    stCrim = { ...stCrim, activeActorId: grimoireHero.id };
    stCrim = dispatch(stCrim, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const skipCrit = dispatch(stCrim, { type: 'USE_SKIP' });
    expect(skipCrit.nextState.pendingResolution?.resolution.verdict).toBe('CRIT');
    expect(skipCrit.nextState.pendingResolution?.resolution.isCrit).toBe(true);

    let stTimeout = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: enemyTarget, rngSeed: 13 });
    stTimeout = { ...stTimeout, activeActorId: baseHero.id };
    stTimeout = dispatch(stTimeout, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const autoSkip = dispatch(stTimeout, { type: 'SUBMIT_SOLVE', rawInput: '', elapsedSec: 99, timedOut: true });
    expect(autoSkip.nextState.pendingResolution?.resolution.verdict).toBe('GRAZE');

    let stNoSkips = createBattleState({
      phase: 'WEAPON_SWAP',
      player: baseHero,
      enemy: enemyTarget,
      rngSeed: 14,
      activeVerbs: { rerolls: 0, skips: 0 },
    });
    stNoSkips = { ...stNoSkips, activeActorId: baseHero.id };
    stNoSkips = dispatch(stNoSkips, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const noSkipTimeout = dispatch(stNoSkips, { type: 'SUBMIT_SOLVE', rawInput: '', elapsedSec: 99, timedOut: true });
    expect(noSkipTimeout.nextState.pendingResolution?.resolution.verdict).toBe('BACKLASH');

    const siphonEnemy = applyStatus(
      createCombatant({
        id: 'siphon_e',
        name: 'Leech Knight',
        role: 'PURSUER',
        maxHp: 300,
        hp: 200,
        atk: 40,
        def: 10,
        res: 10,
        spd: 100,
        movePool: [
          {
            id: 'blood_siphon',
            name: 'Blood Siphon',
            damageType: 'TRUE',
            powerMult: 1.0,
            actionScript: THREE_HIT_SCRIPT,
            effects: { siphonRatio: 0.5 },
          },
        ],
      }),
      'grievous',
    ).unit;
    let siphonState = createBattleState({
      phase: 'DOT_TICK',
      player: baseHero,
      enemy: siphonEnemy,
      rngSeed: 101,
      applyWaveStartHooks: false,
    });
    siphonState = { ...siphonState, activeActorId: siphonEnemy.id };
    siphonState = dispatch(siphonState, { type: 'RESOLVE_DOT_TICK' }).nextState;
    const siphonRes = siphonState.pendingResolution!.resolution;
    expect(siphonRes.kind).toBe('ENEMY_STRIKE');
    expect(siphonRes.actorHeal).toBe(0);
    expect(siphonRes.grievousSelfDamage).toBe(Math.round(Math.round(siphonRes.totalDamage * 0.5) * 0.5));

    const justiciar = createCombatant({
      id: 'vj',
      name: 'Vengeful Justiciar',
      role: 'HERO',
      classId: 'vengeful_justiciar',
      maxHp: 100,
      hp: 40,
      atk: 24,
      def: 14,
      res: 12,
      spd: 100,
      lastRitesCharges: 1,
      lastRitesHealRatio: 0.3,
    });
    const flurry = resolveMultiHitGates(justiciar, 100, 'TRUE', THREE_HIT_SCRIPT.hits);
    expect(flurry.gates[1]?.triggeredLastRites).toBe(true);
    expect(flurry.gates[2]?.isImmune).toBe(true);
    expect(flurry.targetAfter.hp).toBe(30);
    expect(flurry.targetAfter.lastRitesSpent).toBe(true);
    expect(
      computeSurviveToReflectDamage(
        flurry.targetAfter,
        flurry.nonLethalPostMitTaken,
        flurry.isLethal || flurry.triggeredLastRites,
        false,
      ),
    ).toBe(0);

    const slumberFoe = applyStatus(enemyTarget, 'slumber').unit;
    let slumberSt = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: slumberFoe, rngSeed: 55 });
    slumberSt = { ...slumberSt, activeActorId: baseHero.id };
    slumberSt = dispatch(slumberSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    slumberSt = dispatch(slumberSt, {
      type: 'SUBMIT_SOLVE',
      rawInput: slumberSt.activeProblem!.expectedRaw,
      elapsedSec: slumberSt.activeProblem!.timeLimitSec * 0.5,
    }).nextState;
    slumberSt = dispatch(slumberSt, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    slumberSt = dispatch(slumberSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(hasStatus(slumberSt.enemy, 'slumber')).toBe(true);

    const torpidFoe = applyStatus(enemyTarget, 'torpor').unit;
    let torporSt = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: torpidFoe, rngSeed: 56 });
    torporSt = { ...torporSt, activeActorId: baseHero.id };
    torporSt = dispatch(torporSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    torporSt = dispatch(torporSt, {
      type: 'SUBMIT_SOLVE',
      rawInput: torporSt.activeProblem!.expectedRaw,
      elapsedSec: torporSt.activeProblem!.timeLimitSec * 0.6,
    }).nextState;
    expect(torporSt.pendingResolution?.resolution.verdict).toBe('NORMAL');
    expect(torporSt.pendingResolution?.resolution.isCrit).toBe(true);
    expect(torporSt.pendingResolution?.resolution.guardDamageDealt).toBeGreaterThanOrEqual(51);
  });
});

describe('fast-check combat fuzzing & 1,000-turn < 1ms median benchmark', () => {
  it('upholds multi-turn combat invariants under fast-check fuzzing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 0x7fffffff }),
        fc.constantFrom<ClassId>(...ALL_CLASS_IDS),
        fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 8, maxLength: 24 }),
        (seed, classId, choices) => {
          const hero = createCombatant({
            id: 'hero',
            name: 'Heretic',
            role: 'HERO',
            classId,
            maxHp: 130,
            atk: 26,
            def: 12,
            res: 12,
            pen: 10,
            spd: 108,
            agility: 4,
            weapons: makeHybridWeapons(),
            ownedCritBuffs: ['aegis', 'haste', 'empower'],
            relicIds: ['iron_pendulum', 'oracles_halting_seal', 'crown_of_stolen_hours'],
            lastRitesCharges: 1,
          });
          const enemy = createCombatant({
            id: 'pursuer',
            name: 'Inquisitor',
            role: 'PURSUER',
            rank: 'CHAMPION',
            maxHp: 320,
            atk: 22,
            def: 14,
            res: 14,
            spd: 102,
            maxGuardStacks: 4,
            movePool: makeEnemyMoves(),
            ultimateMove: PINNACLE_ULTIMATE,
          });

          let st: BattleState = createBattleState({
            phase: 'TURN_STEP',
            player: hero,
            enemy,
            rngSeed: seed,
            edictIds: ['vigil_of_the_sleepless', 'trial_of_chains'],
          });

          let choiceIdx = 0;
          for (let step = 0; step < 30 && st.phase !== 'DEATH_COLLAPSE' && st.phase !== 'OUTRO'; step += 1) {
            const prevPhase = st.phase;
            if (st.phase === 'TURN_STEP') {
              st = dispatch(st, { type: 'STEP_TURN' }).nextState;
            } else if (st.phase === 'DOT_TICK') {
              st = dispatch(st, { type: 'RESOLVE_DOT_TICK' }).nextState;
            } else if (st.phase === 'WEAPON_SWAP') {
              st = dispatch(st, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
            } else if (st.phase === 'PLAYER_TURN') {
              const c = choices[choiceIdx % choices.length] ?? 0;
              choiceIdx += 1;
              const prob = st.activeProblem!;
              if (c === 0) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: prob.expectedRaw, elapsedSec: 1.0 }).nextState;
              } else if (c === 1) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: prob.expectedRaw, elapsedSec: prob.timeLimitSec * 0.6 }).nextState;
              } else if (c === 2) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: '999999', elapsedSec: 2.0 }).nextState;
              } else if (c === 3) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: '', elapsedSec: prob.timeLimitSec + 1, timedOut: true }).nextState;
              } else {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: prob.expectedRaw, elapsedSec: prob.timeLimitSec * 0.95 }).nextState;
              }
            } else if (st.phase === 'VERDICT_HOLD') {
              st = dispatch(st, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
            } else if (st.phase === 'ACTION_CINEMATIC') {
              st = dispatch(st, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
            }
            if (st.phase !== prevPhase) {
              expect(canTransition(prevPhase, st.phase)).toBe(true);
            }
            expect(st.player.hp).toBeGreaterThanOrEqual(0);
            expect(st.player.hp).toBeLessThanOrEqual(st.player.maxHp);
            expect(st.enemy.hp).toBeGreaterThanOrEqual(0);
            expect(st.enemy.hp).toBeLessThanOrEqual(st.enemy.maxHp);
            expect(st.player.shield).toBeGreaterThanOrEqual(0);
            expect(st.player.shield).toBeLessThanOrEqual(getShieldCap(st.player.maxHp));
            expect(st.enemy.shield).toBeGreaterThanOrEqual(0);
            expect(st.enemy.shield).toBeLessThanOrEqual(getShieldCap(st.enemy.maxHp));
            expect(st.player.tempo).toBeGreaterThanOrEqual(0);
            expect(st.enemy.tempo).toBeGreaterThanOrEqual(0);
            expect(st.player.hp === 0 && st.enemy.hp === 0).toBe(false);
            if (st.player.weapons.length >= 2) {
              expect(st.player.consecutiveWeaponTurns).toBeLessThanOrEqual(2);
            }
            if (st.lastTurnResolution) {
              const hitSum = st.lastTurnResolution.hits.reduce((a, h) => a + h.damage, 0);
              expect(hitSum).toBe(st.lastTurnResolution.totalDamage);
            }
          }
        },
      ),
      { numRuns: 80 },
    );
  });

  it('pre-computes 1,000 full TurnResolutions in < 1ms median', () => {
    const hero = createCombatant({
      id: 'bench_hero',
      name: 'Ravager',
      role: 'HERO',
      classId: 'spellblade_heretic',
      maxHp: 50000,
      atk: 24,
      def: 14,
      res: 14,
      pen: 10,
      spd: 110,
      agility: 3,
      weapons: makeHybridWeapons(),
      ownedCritBuffs: [...CRIT_BUFF_IDS],
      relicIds: ['iron_pendulum', 'voltaic_censer'],
    });
    const boss = createCombatant({
      id: 'bench_boss',
      name: 'Colossus',
      role: 'PURSUER',
      rank: 'PINNACLE',
      maxHp: 200000,
      atk: 25,
      def: 20,
      res: 20,
      spd: 105,
      maxGuardStacks: 10,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });

    let state = createBattleState({
      phase: 'TURN_STEP',
      player: hero,
      enemy: boss,
      rngSeed: 0x5eed1234,
      edictIds: ['vigil_of_the_sleepless', 'soul_bleed'],
    });

    const durationsMs: number[] = [];
    while (durationsMs.length < 1000) {
      if (state.player.hp < 5000 || state.enemy.hp < 5000) {
        state = {
          ...state,
          outcome: 'ONGOING',
          phase: 'TURN_STEP',
          player: { ...state.player, hp: 50000 },
          enemy: { ...state.enemy, hp: 200000 },
        };
      }

      state = dispatch(state, { type: 'STEP_TURN' }).nextState;
      if (state.activeActorId === state.enemy.id) {
        const t0 = performance.now();
        const res = dispatch(state, { type: 'RESOLVE_DOT_TICK' });
        const dt = performance.now() - t0;
        state = res.nextState;
        if (state.phase === 'ACTION_CINEMATIC') {
          durationsMs.push(dt);
          state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
        }
      } else {
        state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
        if (state.phase === 'WEAPON_SWAP') {
          state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
          const ans = state.activeProblem!.expectedRaw;
          const t0 = performance.now();
          state = dispatch(state, {
            type: 'SUBMIT_SOLVE',
            rawInput: ans,
            elapsedSec: 1.2,
          }).nextState;
          durationsMs.push(performance.now() - t0);
          state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
          state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
        }
      }
    }

    const sorted = [...durationsMs].sort((a, b) => a - b);
    const medianMs = sorted[Math.floor(sorted.length / 2)]!;
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)]!;
    const maxMs = sorted[sorted.length - 1]!;
    console.log(
      `[bench] 1,000-turn TurnResolution: median=${medianMs.toFixed(4)}ms, p95=${p95Ms.toFixed(4)}ms, max=${maxMs.toFixed(4)}ms`,
    );
    expect(sorted).toHaveLength(1000);
    expect(medianMs).toBeLessThan(1.0);
  });
});
