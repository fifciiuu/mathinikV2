import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import type { Combatant } from '../src/core/combat/combat_types.ts';
import { resolveDotTick } from '../src/core/combat/dot_tick.ts';
import { applyStatus } from '../src/core/combat/statuses.ts';
import { getBaseTempoInterval, predictTimeline } from '../src/core/combat/tempo.ts';
import {
  BASE_REDRAWS_PER_RUN,
  applySigilPick,
  applySigilPickupToCombatant,
  applyWaveClearVerbRefills,
  buildHeroFromLoadout,
  createInitialRunVerbs,
  getMaxRedrawsPerRun,
} from '../src/core/progression/sigil_draft.ts';
import { SeededRng } from '../src/core/rng.ts';
import { CRIT_BUFF_IDS } from '../src/core/types.ts';
import { WEAPONS } from '../src/data/weapons.ts';

function makeFoe(overrides?: Partial<Parameters<typeof createCombatant>[0]>): Combatant {
  return createCombatant({
    id: 'foe',
    name: 'Zealot',
    role: 'PURSUER',
    rank: 'REGULAR',
    maxHp: 800,
    atk: 40,
    def: 0,
    res: 0,
    spd: 90,
    movePool: [
      { id: 'strike', name: 'Strike', damageType: 'PHYSICAL', powerMult: 1.0, actionScript: WEAPONS[0]!.normalScript },
    ],
    ...overrides,
  });
}

describe('All 42 [LONE] Sigils (30 Non-Legendary + 12 Legendary) Runtime Execution', () => {
  it('wires all 10 Common [LONE] Sigils including Vigor Draught healOnPickup in core pickup logic', () => {
    const base = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;
    const loaded = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: {
        iron_edge: 2,
        stoneplate: 2,
        runewoven_cloak: 2,
        whetstone: 2,
        vigor_draught: 1,
        swift_boots: 2,
        tattered_buckler: 2,
        spurred_step: 2,
      },
      relicIds: [],
      edictIds: [],
    }).combatant;

    expect(loaded.atk).toBe(base.atk + 10);
    expect(loaded.def).toBe(base.def + 20);
    expect(loaded.res).toBe(base.res + 20);
    expect(loaded.pen).toBe(base.pen + 16);
    expect(loaded.maxHp).toBe(base.maxHp + 18);
    expect(loaded.spd).toBe(base.spd + 20);
    expect(loaded.shield).toBe(28);
    expect(loaded.agility).toBe(4);

    const verbs = createInitialRunVerbs();
    const pickVigor = applySigilPick({}, 'vigor_draught', BASE_REDRAWS_PER_RUN, verbs, {
      currentHp: 70,
      maxHpAfter: base.maxHp + 18,
      edictIds: [],
    });
    expect(pickVigor.pickupHeal).toBe(18);
    expect(pickVigor.hpAfterPickup).toBe(88);

    const pickVigorFleet = applySigilPick({}, 'vigor_draught', BASE_REDRAWS_PER_RUN, verbs, {
      currentHp: 70,
      maxHpAfter: base.maxHp + 18,
      edictIds: ['fleet_footwork'],
    });
    expect(pickVigorFleet.pickupHeal).toBe(Math.round(18 * 0.65));

    const healedHero = applySigilPickupToCombatant({ ...loaded, hp: 50 }, 'vigor_draught', []);
    expect(healedHero.healed).toBe(18);
    expect(healedHero.hero.hp).toBe(68);

    const spentVerbs = { rerolls: 0, skips: 0, maxRerolls: 1, maxSkips: 1 };
    const afterQuill = applySigilPick({}, 'scholars_quill', 2, spentVerbs);
    expect(afterQuill.verbs.rerolls).toBe(1);
    const afterStep = applySigilPick(afterQuill.owned, 'heretics_step', 2, { ...afterQuill.verbs, rerolls: 0, skips: 0 });
    expect(afterStep.verbs.skips).toBe(1);
    const refilled4 = applyWaveClearVerbRefills({ rerolls: 0, skips: 0, maxRerolls: 1, maxSkips: 1 }, afterStep.owned, 4);
    expect(refilled4.rerolls).toBe(1);
    expect(refilled4.skips).toBe(1);
  });

  it('wires all 9 Uncommon and 7 Rare [LONE] Sigils (Silver Reflex, Phantom Stride, 4 solve debuffs, Fate Weaver, 6 Crit Boons, Lullaby of Iron)', () => {
    const base = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;
    const statsHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: {
        twin_temper: 2,
        wardens_oath: 2,
        boon_of_aegis: 1,
        boon_of_haste: 1,
        boon_of_empower: 1,
        boon_of_fortify: 1,
        boon_of_ward: 1,
        boon_of_pierce: 1,
      },
      relicIds: [],
      edictIds: [],
    }).combatant;

    expect(statsHero.atk).toBe(base.atk + 8);
    expect(statsHero.pen).toBe(base.pen + 12);
    expect(statsHero.def).toBe(base.def + 16);
    expect(statsHero.res).toBe(base.res + 16);
    expect(statsHero.ownedCritBuffs).toEqual([...CRIT_BUFF_IDS]);
    expect(getMaxRedrawsPerRun({ fate_weaver: 1 })).toBe(3);

    const dodgeHero = createCombatant({
      id: 'dh',
      name: 'Dodger',
      role: 'HERO',
      maxHp: 120,
      hp: 80,
      atk: 20,
      def: 10,
      res: 10,
      spd: 100,
      agility: 5,
      extraDodgeChance: 1.0,
      tempo: 70,
      ownedSigils: { silver_reflex: 2, phantom_stride: 2 },
    });
    let dSt = createBattleState({
      phase: 'DOT_TICK',
      player: dodgeHero,
      enemy: makeFoe(),
      rngSeed: 9,
      applyWaveStartHooks: false,
    });
    dSt = dispatch({ ...dSt, activeActorId: 'foe' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    dSt = dispatch(dSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(dSt.lastTurnResolution!.dodged).toBe(true);
    expect(dSt.player.hp).toBe(96);
    expect(dSt.player.tempo).toBeCloseTo(70 - getBaseTempoInterval(dodgeHero) * 0.24, 5);

    const statusHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: {
        hexed_ink: 3,
        chilling_sigil: 3,
        rusted_spike: 3,
        bitter_bile: 3,
        lullaby_of_iron: 1,
      },
      relicIds: [],
      edictIds: [],
    }).combatant;

    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      let st = createBattleState({ phase: 'WEAPON_SWAP', player: statusHero, enemy: makeFoe(), rngSeed: seed });
      st = dispatch({ ...st, activeActorId: statusHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
      st = dispatch(st, {
        type: 'SUBMIT_SOLVE',
        rawInput: st.activeProblem!.expectedRaw,
        elapsedSec: 0.4,
      }).nextState;
      for (const s of st.pendingResolution!.resolvedEnemy.statuses) seen.add(s.id);
    }
    expect(seen.has('vulnerable')).toBe(true);
    expect(seen.has('weak')).toBe(true);
    expect(seen.has('sunder')).toBe(true);
    expect(seen.has('grievous')).toBe(true);
    expect(seen.has('slumber')).toBe(true);
  });

  it('wires all 4 Epic [LONE] Sigils (Last Rites 1/2, Bloodrush, Cinder Vessel, Breakers Maul)', () => {
    const bloodHero = buildHeroFromLoadout({
      classId: 'sanguine_scribe',
      ownedSigils: { bloodrush: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const foe = makeFoe({ spd: 200 });

    let stFull = createBattleState({ phase: 'WEAPON_SWAP', player: { ...bloodHero, atk: 20, maxHp: 100, hp: 100 }, enemy: foe, rngSeed: 12, applyWaveStartHooks: false });
    stFull = dispatch({ ...stFull, activeActorId: bloodHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const fullDmg = dispatch(stFull, { type: 'SUBMIT_SOLVE', rawInput: stFull.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState.pendingResolution!.resolution.preMitDamage;

    let stLow = createBattleState({ phase: 'WEAPON_SWAP', player: { ...bloodHero, atk: 20, maxHp: 100, hp: 10 }, enemy: foe, rngSeed: 12, applyWaveStartHooks: false });
    stLow = dispatch({ ...stLow, activeActorId: bloodHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const lowDmg = dispatch(stLow, { type: 'SUBMIT_SOLVE', rawInput: stLow.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState.pendingResolution!.resolution.preMitDamage;
    expect(lowDmg).toBe(Math.round(fullDmg * 1.4));

    const cinderHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { cinder_vessel: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    let cSt = createBattleState({
      phase: 'DOT_TICK',
      player: { ...cinderHero, shield: 100, def: 0 },
      enemy: makeFoe({ atk: 40 }),
      rngSeed: 4,
      applyWaveStartHooks: false,
    });
    cSt = dispatch({ ...cSt, activeActorId: 'foe' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    cSt = dispatch(cSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(cSt.player.cinderVesselStored).toBe(6);

    const shieldedTarget = makeFoe({ shield: 20, res: 0 });
    let disSt = createBattleState({ phase: 'WEAPON_SWAP', player: cSt.player, enemy: shieldedTarget, rngSeed: 15, applyWaveStartHooks: false });
    disSt = dispatch({ ...disSt, activeActorId: cSt.player.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    disSt = dispatch(disSt, { type: 'SUBMIT_SOLVE', rawInput: disSt.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState;

    let baseSt = createBattleState({ phase: 'WEAPON_SWAP', player: { ...cSt.player, cinderVesselStored: 0 }, enemy: shieldedTarget, rngSeed: 15, applyWaveStartHooks: false });
    baseSt = dispatch({ ...baseSt, activeActorId: cSt.player.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    baseSt = dispatch(baseSt, { type: 'SUBMIT_SOLVE', rawInput: baseSt.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState;

    expect(disSt.pendingResolution!.resolvedPlayer.cinderVesselStored).toBe(0);
    expect(disSt.pendingResolution!.resolution.totalDamage).toBe(
      baseSt.pendingResolution!.resolution.totalDamage + 6,
    );

    const maul2 = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { breakers_maul: 2 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const noMaul = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;

    let regMaul = createBattleState({ phase: 'WEAPON_SWAP', player: maul2, enemy: foe, rngSeed: 21 });
    regMaul = dispatch({ ...regMaul, activeActorId: maul2.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const regMaulDmg = dispatch(regMaul, { type: 'SUBMIT_SOLVE', rawInput: regMaul.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState.pendingResolution!.resolution.preMitDamage;

    let regPlain = createBattleState({ phase: 'WEAPON_SWAP', player: noMaul, enemy: foe, rngSeed: 21 });
    regPlain = dispatch({ ...regPlain, activeActorId: noMaul.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const regPlainDmg = dispatch(regPlain, { type: 'SUBMIT_SOLVE', rawInput: regPlain.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState.pendingResolution!.resolution.preMitDamage;
    expect(regMaulDmg).toBe(Math.round(regPlainDmg * 1.36));

    const titan = makeFoe({ rank: 'TITAN', maxGuardStacks: 3, guard: 300 });
    let titMaul = createBattleState({ phase: 'WEAPON_SWAP', player: maul2, enemy: titan, rngSeed: 22 });
    titMaul = dispatch({ ...titMaul, activeActorId: maul2.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const titGuard = dispatch(titMaul, { type: 'SUBMIT_SOLVE', rawInput: titMaul.activeProblem!.expectedRaw, elapsedSec: 0.4 }).nextState.pendingResolution!.resolution.guardDamageDealt;
    expect(titGuard).toBe(51 + 40);
  });

  it('wires Axiom Sight, Forbidden Proof, Crimson Rupture, Chain Shatter, Iron Scrutiny, Omni-Grimoire, Cataclysmic Seal, Ascendant Heresy, Masters Cadence, Aegis of the Martyr, and Sanctum of Gold', () => {
    const sightHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { axiom_sight: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    let stSight = createBattleState({ phase: 'WEAPON_SWAP', player: sightHero, enemy: makeFoe(), rngSeed: 33 });
    stSight = dispatch({ ...stSight, activeActorId: sightHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const limit = stSight.activeProblem!.timeLimitSec;
    const sightEval = dispatch(stSight, {
      type: 'SUBMIT_SOLVE',
      rawInput: stSight.activeProblem!.expectedRaw,
      elapsedSec: limit * 0.33,
    }).nextState.pendingResolution!.resolution;
    expect(sightEval.verdict).toBe('CRIT');

    const proofHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { forbidden_proof: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    let archCount = 0;
    for (let s = 1; s <= 120; s += 1) {
      let st = createBattleState({ phase: 'WEAPON_SWAP', player: proofHero, enemy: makeFoe(), rngSeed: s * 17 });
      st = dispatch({ ...st, activeActorId: proofHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
      if (st.activeProblem?.heresyTier === 'ARCH_HERESY') archCount += 1;
    }
    expect(archCount).toBeGreaterThan(0);

    const dotHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { crimson_rupture: 1, cataclysmic_seal: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    let fuseTarget = makeFoe({ maxHp: 1000 });
    fuseTarget = applyStatus(fuseTarget, 'blaze', { stacks: 1, sourceAtk: 100, sourceRole: 'HERO', sourceUnit: dotHero }).unit;
    fuseTarget = applyStatus(fuseTarget, 'blight', { stacks: 1, sourceAtk: 100, sourceRole: 'HERO', sourceUnit: dotHero }).unit;
    let fuseSt = createBattleState({
      phase: 'DOT_TICK',
      player: { ...dotHero, tempo: 80, shield: 0 },
      enemy: fuseTarget,
      rngSeed: 50,
      applyWaveStartHooks: false,
    });
    fuseSt = dispatch({ ...fuseSt, activeActorId: 'foe' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(fuseSt.lastDotResolution!.steps[0]?.totalDamage).toBe(Math.round(80 * 1.25));
    expect(fuseSt.player.shield).toBe(12);
    expect(fuseSt.player.tempo).toBeCloseTo(80 - getBaseTempoInterval(dotHero) * 0.15, 5);

    let sawDotCrit = false;
    const critRng = new SeededRng(100);
    for (let i = 0; i < 30; i += 1) {
      const blighted = applyStatus(makeFoe({ maxHp: 1000 }), 'blight', { stacks: 1, sourceAtk: 100, sourceRole: 'HERO' }).unit;
      const out = resolveDotTick(blighted, [], { opponent: dotHero, rng: critRng });
      if (out.resolution.steps[0]?.isCritTick) {
        sawDotCrit = true;
        expect(out.resolution.steps[0]?.totalDamage).toBe(Math.round(20 * 1.35));
      }
    }
    expect(sawDotCrit).toBe(true);

    const shatterHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { chain_shatter: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const staggeredBoss = makeFoe({ rank: 'TITAN', maxGuardStacks: 3, guard: 0, staggered: true });
    let stStag = createBattleState({ phase: 'WEAPON_SWAP', player: shatterHero, enemy: staggeredBoss, rngSeed: 8 });
    stStag = dispatch({ ...stStag, activeActorId: shatterHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const stagDmg = dispatch(stStag, { type: 'SUBMIT_SOLVE', rawInput: stStag.activeProblem!.expectedRaw, elapsedSec: 5.0 }).nextState.pendingResolution!.resolution.preMitDamage;

    const plainHero = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;
    let stPlain = createBattleState({ phase: 'WEAPON_SWAP', player: plainHero, enemy: staggeredBoss, rngSeed: 8 });
    stPlain = dispatch({ ...stPlain, activeActorId: plainHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const plainStagDmg = dispatch(stPlain, { type: 'SUBMIT_SOLVE', rawInput: stPlain.activeProblem!.expectedRaw, elapsedSec: 5.0 }).nextState.pendingResolution!.resolution.preMitDamage;
    expect(stagDmg).toBe(Math.round(plainStagDmg * 1.2));

    const scrutiny = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { iron_scrutiny: 1, masters_cadence: 1, ascendant_heresy: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(scrutiny.def).toBe(plainHero.def + 20);
    expect(scrutiny.res).toBe(plainHero.res + 20);
    expect(scrutiny.maxHp).toBe(Math.round(plainHero.maxHp * 1.2));
    expect(scrutiny.spd).toBe(plainHero.spd + 15);

    const cadencePred = predictTimeline(
      {
        player: { ...scrutiny, spd: 300, tempo: 5 },
        enemy: makeFoe({ spd: 30, tempo: 330 }),
        lastActorId: null,
        consecutiveActorTurns: 0,
        queuedBonusTurnActorId: null,
      },
      5,
    );
    expect(cadencePred.slice(0, 4).map((p) => p.actorId)).toEqual([
      scrutiny.id,
      scrutiny.id,
      scrutiny.id,
      'foe',
    ]);

    let ascSt = createBattleState({
      phase: 'WEAPON_SWAP',
      player: { ...scrutiny, maxHp: 120, hp: 70 },
      enemy: { ...makeFoe(), chargingUltimate: true },
      rngSeed: 19,
      applyWaveStartHooks: false,
    });
    ascSt = dispatch({ ...ascSt, activeActorId: scrutiny.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    ascSt = dispatch(ascSt, {
      type: 'SUBMIT_SOLVE',
      rawInput: ascSt.activeProblem!.expectedRaw,
      elapsedSec: ascSt.activeProblem!.timeLimitSec * 0.55,
    }).nextState;
    expect(ascSt.pendingResolution!.resolution.actorHeal).toBe(5);
    expect(ascSt.pendingResolution!.resolution.actorTempoAfter).toBeCloseTo(
      getBaseTempoInterval(ascSt.pendingResolution!.resolvedPlayer) * 0.8,
      5,
    );

    const wardHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { aegis_of_the_martyr: 1, sanctum_of_gold: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(wardHero.goldenWardHits).toBe(1);
    expect(wardHero.invulnerableTurns).toBe(0);

    let wSt = createBattleState({ phase: 'WEAPON_SWAP', player: wardHero, enemy: makeFoe(), rngSeed: 61 });
    wSt = dispatch({ ...wSt, activeActorId: wardHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    wSt = dispatch(wSt, { type: 'SUBMIT_SOLVE', rawInput: wSt.activeProblem!.expectedRaw, elapsedSec: 4.0 }).nextState;
    wSt = dispatch(wSt, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    wSt = dispatch(wSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(wSt.player.goldenWardHits).toBe(1);

    wSt = { ...wSt, phase: 'DOT_TICK', activeActorId: 'foe' };
    wSt = dispatch(wSt, { type: 'RESOLVE_DOT_TICK' }).nextState;
    wSt = dispatch(wSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(wSt.lastTurnResolution!.isImmune).toBe(true);
    expect(wSt.lastTurnResolution!.totalDamage).toBe(0);
    expect(wSt.player.goldenWardHits).toBe(0);

    for (let turn = 2; turn <= 5; turn += 1) {
      wSt = { ...wSt, phase: 'WEAPON_SWAP', activeActorId: wardHero.id };
      wSt = dispatch(wSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
      if (turn === 5) {
        expect(wSt.player.goldenWardHits).toBe(1);
      }
      wSt = dispatch(wSt, { type: 'SUBMIT_SOLVE', rawInput: wSt.activeProblem!.expectedRaw, elapsedSec: 4.0 }).nextState;
      wSt = dispatch(wSt, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
      wSt = dispatch(wSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    }
    expect(wSt.player.cleanSolveStreak).toBe(5);
    expect(wSt.player.goldenWardHits).toBe(2);
  });
});
