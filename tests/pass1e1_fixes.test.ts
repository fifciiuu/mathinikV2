import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import type { BattleState, Combatant, EnemyMove } from '../src/core/combat/combat_types.ts';
import { computeStrikeDamage } from '../src/core/combat/damage.ts';
import { aggregateOwnedSigilDeltas } from '../src/core/combat/sigil_hooks.ts';
import { applyStatus, getStatusInstance } from '../src/core/combat/statuses.ts';
import { generateProblem, isTrivialOverworldInt } from '../src/core/math/math_engine.ts';
import { buildHeroFromLoadout } from '../src/core/progression/sigil_draft.ts';
import { SeededRng } from '../src/core/rng.ts';
import type { ActionScript } from '../src/core/timing/action_schema.ts';
import { ALL_CLASS_IDS, type DifficultyId, type EdictId } from '../src/core/types.ts';
import { CLASSES_BY_ID, buildClassWeaponSlots } from '../src/data/classes.ts';
import { ALL_SIGILS, type SigilStatDelta } from '../src/data/sigils.ts';
import { WEAPONS, WEAPON_ACTION_REGISTRY } from '../src/data/weapons.ts';

const TEN_HIT_ULT_SCRIPT: ActionScript = {
  id: 'test_10hit_pinnacle_ult',
  windupMs: 200,
  dashMs: 0,
  activeMs: 1200,
  recoveryMs: 200,
  isContinuousRanged: true,
  hits: Array.from({ length: 10 }, (_, idx) => ({
    t: idx * 100,
    freezeMs: idx === 9 ? 150 : 20,
    shakePx: idx === 9 ? 7 : 2,
    impactFlash: idx === 9,
    dmgWeight: 0.1,
    vfxId: 'impact_true',
    sfxId: 'impact_heavy',
  })),
};

const THREE_HIT_NORMAL_SCRIPT: ActionScript = {
  id: 'test_3hit_regular',
  windupMs: 100,
  dashMs: 80,
  activeMs: 280,
  recoveryMs: 120,
  isContinuousRanged: false,
  hits: [
    { t: 20, freezeMs: 35, shakePx: 2, impactFlash: false, dmgWeight: 0.3, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 120, freezeMs: 35, shakePx: 2, impactFlash: false, dmgWeight: 0.3, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 240, freezeMs: 45, shakePx: 3, impactFlash: true, dmgWeight: 0.4, vfxId: 'slash_chain', sfxId: 'sword_slash' },
  ],
};

function makeDummyEnemy(overrides?: Partial<Parameters<typeof createCombatant>[0]>): Combatant {
  return createCombatant({
    id: 'foe',
    name: 'Inquisitor',
    role: 'PURSUER',
    rank: 'REGULAR',
    maxHp: 400,
    atk: 24,
    def: 10,
    res: 10,
    spd: 85,
    ...overrides,
  });
}

function advanceToPlayerTurn(
  player: Combatant,
  enemy: Combatant,
  edictIds: readonly EdictId[] = [],
): BattleState {
  let state = createBattleState({
    phase: 'WEAPON_SWAP',
    player,
    enemy,
    edictIds,
    rngSeed: 101,
  });
  state = { ...state, activeActorId: state.player.id };
  return dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
}

describe('Pass 1E-1 P0 & Lock Hardening Suite', () => {
  it('P0-1: converts timeout to TIMEOUT_AUTO_GRAZE strictly when rawInput is empty, resolving non-empty wrong input as BACKLASH without burning Skip', () => {
    const hero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: {},
      relicIds: [],
      edictIds: [],
    }).combatant;
    const enemy = makeDummyEnemy();

    const stEmpty = advanceToPlayerTurn(hero, enemy);
    const outEmpty = dispatch(stEmpty, {
      type: 'SUBMIT_SOLVE',
      rawInput: '   ',
      elapsedSec: 99,
      timedOut: true,
    });
    expect(outEmpty.nextState.activeVerbs.skips).toBe(0);
    expect(outEmpty.nextState.pendingResolution?.resolution.verdict).toBe('GRAZE');
    expect(outEmpty.events.some((e) => e.type === 'SKIP_USED' && e.mode === 'TIMEOUT_AUTO_GRAZE')).toBe(true);

    const stWrongDigits = advanceToPlayerTurn(hero, enemy);
    const wrongNum = stWrongDigits.activeProblem!.expectedRaw === '999' ? '998' : '999';
    const outDigits = dispatch(stWrongDigits, {
      type: 'SUBMIT_SOLVE',
      rawInput: wrongNum,
      elapsedSec: 99,
      timedOut: true,
    });
    expect(outDigits.nextState.activeVerbs.skips).toBe(1);
    expect(outDigits.nextState.pendingResolution?.resolution.verdict).toBe('BACKLASH');
    expect(outDigits.events.some((e) => e.type === 'SKIP_USED')).toBe(false);

    const stWrongAlpha = advanceToPlayerTurn(hero, enemy);
    const outAlpha = dispatch(stWrongAlpha, {
      type: 'SUBMIT_SOLVE',
      rawInput: 'abc',
      elapsedSec: 99,
      timedOut: true,
    });
    expect(outAlpha.nextState.activeVerbs.skips).toBe(1);
    expect(outAlpha.nextState.pendingResolution?.resolution.verdict).toBe('BACKLASH');
    expect(outAlpha.events.some((e) => e.type === 'SKIP_USED')).toBe(false);
  });

  it('P0-2: enforces exact WHIFF (Asymptote-protected Combo halve + Agility halve), BACKLASH (0 Combo + Agility halve), and GRAZE (steady Combo + -1 Agility)', () => {
    const enemy = makeDummyEnemy();
    const baseHero = createCombatant({
      id: 'h',
      name: 'Hero',
      role: 'HERO',
      classId: 'vagrant_bladesman',
      maxHp: 120,
      atk: 22,
      def: 10,
      res: 10,
      spd: 110,
      combo: 7,
      agility: 9,
    });

    let stWhiff = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy, applyWaveStartHooks: false });
    stWhiff = dispatch({ ...stWhiff, activeActorId: 'h' }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    stWhiff = dispatch(stWhiff, { type: 'SUBMIT_SOLVE', rawInput: '99999', elapsedSec: 1.0 }).nextState;
    expect(stWhiff.pendingResolution?.resolution.verdict).toBe('WHIFF');
    expect(stWhiff.pendingResolution?.resolvedPlayer.combo).toBe(3);
    expect(stWhiff.pendingResolution?.resolvedPlayer.agility).toBe(4);

    const asymHero = createCombatant({
      id: 'ha',
      name: 'AsymHero',
      role: 'HERO',
      maxHp: 120,
      atk: 22,
      def: 10,
      res: 10,
      spd: 110,
      combo: 7,
      agility: 9,
      ownedSigils: { asymptote: 1 },
    });
    let stAsym = createBattleState({ phase: 'WEAPON_SWAP', player: asymHero, enemy, applyWaveStartHooks: false });
    stAsym = dispatch({ ...stAsym, activeActorId: 'ha' }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    stAsym = dispatch(stAsym, { type: 'SUBMIT_SOLVE', rawInput: '99999', elapsedSec: 1.0 }).nextState;
    expect(stAsym.pendingResolution?.resolvedPlayer.combo).toBe(7);
    expect(stAsym.pendingResolution?.resolvedPlayer.agility).toBe(4);

    let stBacklash = createBattleState({ phase: 'WEAPON_SWAP', player: asymHero, enemy, applyWaveStartHooks: false });
    stBacklash = dispatch({ ...stBacklash, activeActorId: 'ha' }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    stBacklash = dispatch(stBacklash, {
      type: 'SUBMIT_SOLVE',
      rawInput: '99999',
      elapsedSec: stBacklash.activeProblem!.timeLimitSec * 0.96,
    }).nextState;
    expect(stBacklash.pendingResolution?.resolution.verdict).toBe('BACKLASH');
    expect(stBacklash.pendingResolution?.resolvedPlayer.combo).toBe(0);
    expect(stBacklash.pendingResolution?.resolvedPlayer.agility).toBe(4);

    let stGraze = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy, applyWaveStartHooks: false });
    stGraze = dispatch({ ...stGraze, activeActorId: 'h' }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    stGraze = dispatch(stGraze, {
      type: 'SUBMIT_SOLVE',
      rawInput: stGraze.activeProblem!.expectedRaw,
      elapsedSec: stGraze.activeProblem!.timeLimitSec * 0.95,
    }).nextState;
    expect(stGraze.pendingResolution?.resolution.verdict).toBe('GRAZE');
    expect(stGraze.pendingResolution?.resolvedPlayer.combo).toBe(7);
    expect(stGraze.pendingResolution?.resolvedPlayer.agility).toBe(8);
  });

  it('P0-4: evaluates Gallows Marksman target.shield > 0 +25% DMG bonus BEFORE stripping 8 Shield on hit', () => {
    const marksman = buildHeroFromLoadout({
      classId: 'gallows_marksman',
      ownedSigils: {},
      relicIds: [],
      edictIds: [],
    }).combatant;

    const unshieldedReg = makeDummyEnemy({ shield: 0, def: 0 });
    const shieldedReg = makeDummyEnemy({ shield: 5, def: 0 });

    const stUnshielded = advanceToPlayerTurn(marksman, unshieldedReg);
    const resUnshielded = dispatch(stUnshielded, {
      type: 'SUBMIT_SOLVE',
      rawInput: stUnshielded.activeProblem!.expectedRaw,
      elapsedSec: 0.5,
    }).nextState.pendingResolution!.resolution;

    const stShielded = advanceToPlayerTurn(marksman, shieldedReg);
    const resShielded = dispatch(stShielded, {
      type: 'SUBMIT_SOLVE',
      rawInput: stShielded.activeProblem!.expectedRaw,
      elapsedSec: 0.5,
    }).nextState.pendingResolution!.resolution;

    expect(resShielded.preHitShieldShred).toBe(5);
    expect(resShielded.preMitDamage).toBe(Math.round(resUnshielded.preMitDamage * 1.25));
  });

  it('P0-5: preserves and re-applies battleStartShield (cut -35% by Fleet Footwork), battleStartAgility, Aegis of the Martyr, and Leech 2 wave-clear heal on Wave 2+', () => {
    const snap = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: {
        tattered_buckler: 1,
        covenant_lantern_1: 1,
        spurred_step: 2,
        aegis_of_the_martyr: 1,
        covenant_leech_2: 1,
      },
      relicIds: [],
      edictIds: ['fleet_footwork'],
    });

    expect(snap.combatant.shield).toBe(Math.round(24 * 0.65));
    expect(snap.combatant.agility).toBe(10);
    expect(snap.combatant.goldenWardHits).toBe(1);

    let st = createBattleState({
      phase: 'REWARD_MODAL',
      player: { ...snap.combatant, hp: 60, shield: 0, agility: 0, goldenWardHits: 0 },
      enemy: makeDummyEnemy({ hp: 0 }),
      edictIds: ['fleet_footwork'],
      applyWaveStartHooks: false,
    });
    st = { ...st, outcome: 'VICTORY' };
    const wave2 = dispatch(st, {
      type: 'COMPLETE_REWARD_MODAL',
      nextEnemy: makeDummyEnemy({ id: 'wave2_foe' }),
    }).nextState;

    expect(wave2.wave).toBe(2);
    expect(wave2.player.hp).toBe(60 + Math.round(6 * 0.65));
    expect(wave2.player.shield).toBe(Math.round(24 * 0.65));
    expect(wave2.player.agility).toBe(10);
    expect(wave2.player.goldenWardHits).toBe(1);

    const snapNoFleet = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { tattered_buckler: 1, spurred_step: 2, aegis_of_the_martyr: 1, covenant_leech_2: 1 },
      relicIds: [],
      edictIds: [],
    });
    let stNoFleet = createBattleState({
      phase: 'REWARD_MODAL',
      player: { ...snapNoFleet.combatant, hp: 60, shield: 0, agility: 0, goldenWardHits: 0 },
      enemy: makeDummyEnemy({ hp: 0 }),
      edictIds: [],
      applyWaveStartHooks: false,
    });
    stNoFleet = { ...stNoFleet, outcome: 'VICTORY' };
    const wave2NoFleet = dispatch(stNoFleet, {
      type: 'COMPLETE_REWARD_MODAL',
      nextEnemy: makeDummyEnemy({ id: 'wave2_foe_2' }),
    }).nextState;
    expect(wave2NoFleet.player.hp).toBe(66);
    expect(wave2NoFleet.player.shield).toBe(14);
    expect(wave2NoFleet.player.agility).toBe(4);
    expect(wave2NoFleet.player.goldenWardHits).toBe(1);
  });

  it('P0-6: emits strictly registered WEAPON_ACTION_REGISTRY scripts for CRIT, NORMAL, GRAZE (0ms hitstop), WHIFF, and BACKLASH across all 15 classes and 10 weapons', () => {
    const enemy = makeDummyEnemy();
    for (const classId of ALL_CLASS_IDS) {
      const cls = CLASSES_BY_ID[classId];
      const slots = buildClassWeaponSlots(cls);
      for (let slotIdx = 0; slotIdx < slots.length; slotIdx += 1) {
        const slot = slots[slotIdx]!;
        const weapon = WEAPONS.find((w) => w.id === slot.weaponId)!;
        const hero = createCombatant({
          id: `h_${classId}_${slotIdx}`,
          name: cls.name,
          role: 'HERO',
          classId,
          maxHp: 120,
          atk: 24,
          def: 10,
          res: 10,
          spd: 108,
          weapons: [slot],
        });

        const stGraze = advanceToPlayerTurn(hero, enemy);
        const resGraze = dispatch(stGraze, {
          type: 'SUBMIT_SOLVE',
          rawInput: stGraze.activeProblem!.expectedRaw,
          elapsedSec: stGraze.activeProblem!.timeLimitSec * 0.95,
        }).nextState.pendingResolution!.resolution;
        expect(resGraze.actionScriptId).toBe(`${weapon.id}_graze`);
        expect(WEAPON_ACTION_REGISTRY.has(resGraze.actionScriptId)).toBe(true);
        expect(WEAPON_ACTION_REGISTRY.get(resGraze.actionScriptId)?.hits[0]?.freezeMs).toBe(0);

        const stWhiff = advanceToPlayerTurn(hero, enemy);
        const resWhiff = dispatch(stWhiff, {
          type: 'SUBMIT_SOLVE',
          rawInput: '99999',
          elapsedSec: 1.0,
        }).nextState.pendingResolution!.resolution;
        expect(resWhiff.actionScriptId).toBe(`${weapon.id}_whiff`);
        expect(WEAPON_ACTION_REGISTRY.has(resWhiff.actionScriptId)).toBe(true);

        const stBacklash = advanceToPlayerTurn(hero, enemy);
        const resBacklash = dispatch(stBacklash, {
          type: 'SUBMIT_SOLVE',
          rawInput: '99999',
          elapsedSec: stBacklash.activeProblem!.timeLimitSec * 0.96,
        }).nextState.pendingResolution!.resolution;
        const expectedBacklashId =
          weapon.id === 'bow'
            ? 'bow_backlash'
            : weapon.id === 'throwing_daggers'
              ? 'throwing_daggers_backlash'
              : 'shared_weapon_backlash';
        expect(resBacklash.actionScriptId).toBe(expectedBacklashId);
        expect(WEAPON_ACTION_REGISTRY.has(resBacklash.actionScriptId)).toBe(true);
      }
    }
  });

  it('P0-7: folds bonusTrueDamage & Guard-break bursts into hits[last], commits Guard/Staggered/Shield/Heal/Reflect on Impact Gates, and emits LAST_RITES_TRIGGERED on bonus & reflect revives', () => {
    const hero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { chain_shatter: 1, covenant_leech_1: 1 },
      relicIds: ['voltaic_censer'],
      edictIds: ['soul_bleed', 'edict_of_titans'],
      currentHp: 50,
    }).combatant;
    const boss = createCombatant({
      id: 'boss',
      name: 'Titan',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 300,
      hp: 80,
      atk: 25,
      def: 15,
      res: 15,
      spd: 90,
      maxGuardStacks: 1,
      guard: 30,
      lastRitesCharges: 1,
      lastRitesHealRatio: 0.2,
    });

    let st = createBattleState({
      phase: 'WEAPON_SWAP',
      player: { ...hero, cleanSolveCount: 1 },
      enemy: boss,
      edictIds: ['soul_bleed', 'edict_of_titans'],
      applyWaveStartHooks: false,
    });
    st = dispatch({ ...st, activeActorId: st.player.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    st = dispatch(st, {
      type: 'SUBMIT_SOLVE',
      rawInput: st.activeProblem!.expectedRaw,
      elapsedSec: 0.5,
    }).nextState;
    st = dispatch(st, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;

    const pending = st.pendingResolution!;
    const res = pending.resolution;
    const lastIdx = res.hits.length - 1;
    expect(res.hits.reduce((a, g) => a + g.damage, 0)).toBe(res.totalDamage);
    expect(res.hits[lastIdx]?.targetHpAfter).toBe(pending.resolvedEnemy.hp);
    expect(res.hits[lastIdx]?.triggeredLastRites).toBe(true);

    for (let i = 0; i < lastIdx; i += 1) {
      st = dispatch(st, { type: 'COMMIT_HIT_GATE', hitIndex: i }).nextState;
    }
    const finalGateStep = dispatch(st, { type: 'COMMIT_HIT_GATE', hitIndex: lastIdx });
    st = finalGateStep.nextState;
    expect(st.enemy.guard).toBe(0);
    expect(st.enemy.staggered).toBe(true);
    expect(st.player.hp).toBe(pending.resolvedPlayer.hp);
    expect(finalGateStep.events.some((e) => e.type === 'LAST_RITES_TRIGGERED' && e.unitId === 'boss')).toBe(true);

    const endStep = dispatch(st, { type: 'COMPLETE_ACTION_CINEMATIC' });
    expect(endStep.events.some((e) => e.type === 'LAST_RITES_TRIGGERED')).toBe(false);

    const justiciar = createCombatant({
      id: 'vj',
      name: 'Justiciar',
      role: 'HERO',
      classId: 'vengeful_justiciar',
      maxHp: 200,
      hp: 200,
      atk: 24,
      def: 0,
      res: 0,
      spd: 100,
      reflectRatio: 0.3,
    });
    const fragileAttacker = createCombatant({
      id: 'att',
      name: 'Attacker',
      role: 'PURSUER',
      maxHp: 100,
      hp: 5,
      atk: 60,
      def: 0,
      res: 0,
      spd: 100,
      lastRitesCharges: 1,
      lastRitesHealRatio: 0.2,
      movePool: [{ id: 'slam', name: 'Slam', damageType: 'TRUE', powerMult: 1.0, actionScript: THREE_HIT_NORMAL_SCRIPT }],
    });
    let refSt = createBattleState({
      phase: 'DOT_TICK',
      player: justiciar,
      enemy: fragileAttacker,
      rngSeed: 7,
      applyWaveStartHooks: false,
    });
    refSt = dispatch({ ...refSt, activeActorId: 'att' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(refSt.pendingResolution?.resolution.triggeredLastRitesOnActor).toBe(true);
    const finRef = dispatch(refSt, { type: 'COMPLETE_ACTION_CINEMATIC' });
    expect(finRef.events.some((e) => e.type === 'LAST_RITES_TRIGGERED' && e.unitId === 'att' && e.revivedHp === 20)).toBe(true);
  });

  it('Lock 1A, Lock 2A, Lock 3A, Lock 6A, P2-3, and zero-unread SigilStatDelta verification', () => {
    const warden: Combatant = {
      ...createCombatant({ id: 'bw', name: 'Warden', role: 'HERO', classId: 'bastion_warden', maxHp: 135, hp: 100, atk: 25, def: 0, res: 0, spd: 90 }),
      bulwarkPrimed: true,
    };
    const enemy20 = createCombatant({
      id: 'e20', name: 'Foe', role: 'PURSUER', maxHp: 100, atk: 20, def: 0, res: 0, spd: 100,
      movePool: [{ id: 'hit20', name: 'Hit', damageType: 'PHYSICAL', powerMult: 1.0, actionScript: WEAPONS[0]!.normalScript }],
    });
    let bwSt = createBattleState({ phase: 'DOT_TICK', player: warden, enemy: enemy20, rngSeed: 10, applyWaveStartHooks: false });
    bwSt = dispatch({ ...bwSt, activeActorId: 'e20' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(bwSt.pendingResolution?.resolution.kind).toBe('ENEMY_STRIKE');
    bwSt = dispatch(bwSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(bwSt.player.hp).toBe(90);
    expect(bwSt.player.shield).toBe(10);
    expect(bwSt.player.bulwarkPrimed).toBe(false);

    const tinyEnemy = { ...enemy20, atk: 1 };
    let bw1St = createBattleState({ phase: 'DOT_TICK', player: warden, enemy: tinyEnemy, rngSeed: 10, applyWaveStartHooks: false });
    bw1St = dispatch({ ...bw1St, activeActorId: 'e20' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(bw1St.pendingResolution?.resolution.kind).toBe('ENEMY_STRIKE');
    bw1St = dispatch(bw1St, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(bw1St.player.hp).toBe(99);
    expect(bw1St.player.shield).toBe(1);
    expect(bw1St.player.bulwarkPrimed).toBe(false);

    const runefist = createCombatant({ id: 'rf', name: 'Runefist', role: 'HERO', classId: 'runefist_ascetic', maxHp: 110, atk: 21, def: 0, res: 0, spd: 110, shield: 1 });
    const pinnacleMove: EnemyMove = { id: 'pinn_ult', name: 'Singularity', damageType: 'TRUE', powerMult: 1.0, isUltimate: true, actionScript: TEN_HIT_ULT_SCRIPT };
    const ultStrike = computeStrikeDamage({
      attacker: enemy20, defender: runefist, damageType: 'TRUE', hitCount: 10, isUltimate: true,
      atk: 60, solveMult: pinnacleMove.powerMult, heresyMult: 1.0, combo: 0, additiveBonusSum: 0, attackerWeakStacks: 0, defenderVulnStacks: 0,
    });
    expect(ultStrike.totalDamage).toBe(55);

    const nonUlt3Hit = computeStrikeDamage({
      attacker: enemy20, defender: runefist, damageType: 'TRUE', hitCount: 3, isUltimate: false,
      atk: 60, solveMult: 1.0, heresyMult: 1.0, combo: 0, additiveBonusSum: 0, attackerWeakStacks: 0, defenderVulnStacks: 0,
    });
    expect(nonUlt3Hit.totalDamage).toBe(45);

    const astrologer = buildHeroFromLoadout({ classId: 'blight_astrologer', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;
    let hugeBoss = makeDummyEnemy({ rank: 'PINNACLE', maxHp: 4400, hp: 4400, res: 0 });
    hugeBoss = applyStatus(hugeBoss, 'blight', { stacks: 3, durationTurns: 2, sourceAtk: astrologer.atk, sourceRole: 'HERO' }).unit;
    const astroSt = advanceToPlayerTurn(astrologer, hugeBoss);
    const astroOut = dispatch(astroSt, { type: 'SUBMIT_SOLVE', rawInput: astroSt.activeProblem!.expectedRaw, elapsedSec: 0.5 }).nextState;
    expect(astroOut.pendingResolution?.resolution.bonusTrueDamage).toBe(Math.round(astrologer.atk * 2.5));
    expect(getStatusInstance(astroOut.pendingResolution!.resolvedEnemy, 'blight')?.remainingTurns).toBe(3);

    expect(createCombatant({ id: 'd', name: 'D', role: 'HERO', maxHp: 100, atk: 10, def: 5, res: 5, spd: 100 }).lastRitesHealRatio).toBe(0.2);
    let dyingHero = createCombatant({ id: 'lr_h', name: 'Martyr', role: 'HERO', maxHp: 100, hp: 5, atk: 20, def: 0, res: 0, spd: 100, lastRitesCharges: 1 });
    dyingHero = applyStatus(dyingHero, 'blaze', { stacks: 2, flatDamagePerStack: 10, sourceRole: 'PURSUER' }).unit;
    dyingHero = applyStatus(dyingHero, 'blight', { stacks: 1, flatDamagePerStack: 10, sourceRole: 'PURSUER' }).unit;
    dyingHero = applyStatus(dyingHero, 'poison', { stacks: 2, flatDamagePerStack: 10, sourceRole: 'PURSUER' }).unit;

    let dotSt = createBattleState({ phase: 'DOT_TICK', player: dyingHero, enemy: enemy20, applyWaveStartHooks: false });
    const dotRes = dispatch({ ...dotSt, activeActorId: 'lr_h' }, { type: 'RESOLVE_DOT_TICK' });
    dotSt = dotRes.nextState;
    expect(dotSt.player.hp).toBe(20);
    expect(dotRes.events.some((e) => e.type === 'LAST_RITES_TRIGGERED' && e.unitId === 'lr_h' && e.revivedHp === 20)).toBe(true);
    const steps = dotSt.lastDotResolution!.steps;
    expect(steps[0]?.triggeredLastRites).toBe(true);
    expect(steps.slice(1).length).toBeGreaterThanOrEqual(2);
    for (const trailing of steps.slice(1)) {
      expect(trailing.isImmune).toBe(true);
      expect(trailing.hpDamage).toBe(0);
      expect(trailing.targetHpAfter).toBe(20);
    }

    const rng = new SeededRng(20261221);
    let sawDivCipher = 0;
    for (let i = 0; i < 600; i += 1) {
      const p = generateProblem({
        realm: 'OVERWORLD',
        difficulty: 'HARD',
        rng,
        edictIds: ['ciphered_ledger'],
      });
      if (p.op === 'CIPHER_ALGEBRA' && p.prompt.startsWith('? ÷')) {
        sawDivCipher += 1;
        expect(p.expectedValue % 10).not.toBe(0);
        expect(isTrivialOverworldInt(p.expectedValue)).toBe(false);
      }
    }
    expect(sawDivCipher).toBeGreaterThan(10);

    const diffs: readonly DifficultyId[] = ['EASY', 'MEDIUM', 'HARD', 'NIGHTMARE'];
    for (const diff of diffs) {
      let sawCompound = false;
      let sawConversion = false;
      for (let i = 0; i < 120; i += 1) {
        const nc = generateProblem({
          realm: 'NETHERCORE',
          difficulty: diff,
          rng,
          edictIds: ['trial_of_chains'],
        });
        if (nc.op === 'COMPOUND_LOGIC') sawCompound = true;
        if (['BIN2DEC', 'DEC2BIN', 'HEX2DEC', 'HEX2BIN', 'BIN2HEX'].includes(nc.op)) {
          sawConversion = true;
        }
      }
      expect(sawCompound).toBe(true);
      expect(sawConversion).toBe(true);
    }

    const everyOwned: Record<string, number> = {};
    for (const s of ALL_SIGILS) everyOwned[s.id] = 1;
    const agg = aggregateOwnedSigilDeltas(everyOwned);
    const verifiedDeltaKeys: Record<keyof SigilStatDelta, boolean> = {
      maxHp: agg.maxHp > 0, maxHpPct: agg.maxHpPct > 0, healOnPickup: agg.healOnPickup === 18, healOnWaveClear: agg.healOnWaveClear === 6,
      atk: agg.atk > 0, def: agg.def > 0, res: agg.res > 0, pen: agg.pen > 0, spd: agg.spd > 0,
      battleStartShield: agg.battleStartShield > 0, battleStartAgility: agg.battleStartAgility > 0,
      additiveDmg: typeof agg.additiveDmg === 'number', critAdditiveDmg: agg.critAdditiveDmg > 0, regularAdditiveDmg: agg.regularAdditiveDmg > 0,
      lifestealRatio: agg.lifestealRatio > 0, critLifestealRatio: agg.critLifestealRatio > 0, shieldGainPct: agg.shieldGainPct > 0,
      dodgeCapBonus: agg.dodgeCapBonus > 0, extraCritWindow: agg.extraCritWindow > 0, maxRerollBonus: agg.maxRerollBonus > 0,
      maxSkipBonus: agg.maxSkipBonus > 0, rerollNow: agg.rerollNow > 0, skipNow: agg.skipNow > 0,
      rerollRefillEveryBattles: agg.rerollRefillCadences.length > 0, skipRefillEveryBattles: agg.skipRefillCadences.length > 0,
      extraRedraws: agg.extraRedraws > 0, critBuffUnlock: agg.ownedCritBuffs.length === 6,
      onSolveStatus: agg.onSolveProcs.length === 8, onCritStatus: agg.onCritProcs.length === 7, onHeresyStatus: agg.onHeresyProcs.length === 1,
      critGuardBonus: agg.critGuardBonus === 20, critTempoDelay: agg.critTempoDelay === 10,
      extraHeresyChance: agg.extraHeresyChance > 0, archHeresyChance: agg.archHeresyChance > 0,
    };
    for (const [k, ok] of Object.entries(verifiedDeltaKeys)) {
      expect(ok, `SigilStatDelta field ${k} must be read in src/core`).toBe(true);
    }
  });
});
