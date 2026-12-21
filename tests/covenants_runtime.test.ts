import { describe, expect, it } from 'vitest';
import {
  computeDodgeChance,
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import type { BattleState, Combatant } from '../src/core/combat/combat_types.ts';
import { applyHealingOrSiphon, applyShieldGain, getShieldCap } from '../src/core/combat/damage.ts';
import { resolveDotTick } from '../src/core/combat/dot_tick.ts';
import { applyStatus, getStatusStacks, hasStatus } from '../src/core/combat/statuses.ts';
import { getBaseTempoInterval } from '../src/core/combat/tempo.ts';
import {
  applySigilPick,
  applyWaveClearVerbRefills,
  buildHeroFromLoadout,
  createInitialRunVerbs,
  type OwnedSigilMap,
} from '../src/core/progression/sigil_draft.ts';
import { SeededRng } from '../src/core/rng.ts';
import { WEAPONS } from '../src/data/weapons.ts';

function makeFoe(overrides?: Partial<Parameters<typeof createCombatant>[0]>): Combatant {
  return createCombatant({
    id: 'foe',
    name: 'Pursuer',
    role: 'PURSUER',
    rank: 'REGULAR',
    maxHp: 600,
    atk: 30,
    def: 0,
    res: 0,
    spd: 100,
    movePool: [
      { id: 'hit', name: 'Strike', damageType: 'PHYSICAL', powerMult: 1.0, actionScript: WEAPONS[0]!.normalScript },
    ],
    ...overrides,
  });
}

function solveTurn(
  player: Combatant,
  enemy: Combatant,
  mode: 'CRIT' | 'NORMAL' | 'WHIFF',
  forceHeresy = false,
): BattleState {
  let st = createBattleState({
    phase: 'WEAPON_SWAP',
    player,
    enemy: forceHeresy ? { ...enemy, chargingUltimate: true } : enemy,
    rngSeed: 42,
    applyWaveStartHooks: false,
  });
  st = dispatch({ ...st, activeActorId: player.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
  if (forceHeresy) {
    st = { ...st, enemy: { ...st.enemy, chargingUltimate: enemy.chargingUltimate } };
  }
  const prob = st.activeProblem!;
  const rawInput = mode === 'WHIFF' ? '99999' : prob.expectedRaw;
  const elapsedSec = mode === 'CRIT' ? 0.5 : prob.timeLimitSec * 0.55;
  st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput, elapsedSec }).nextState;
  st = dispatch(st, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
  return dispatch(st, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
}

describe('All 12 Covenants (36 Pieces & 12 3-Piece Set Bonuses) Runtime Execution', () => {
  it('wires Lantern (1, 2, 3, 3pc): +10 start Shield, +6 Crit Shield, +15% all Shield gains, +15% DMG ONLY while Shielded, cleanse 1 debuff on full-hit Shield absorb', () => {
    const p1 = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_lantern_1: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(p1.shield).toBe(10);

    const p13 = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_lantern_1: 1, covenant_lantern_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(p13.shield).toBe(Math.round(10 * 1.15));
    expect(applyShieldGain(p13, 20).gained).toBe(23);

    const fullLantern = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_lantern_1: 1, covenant_lantern_2: 1, covenant_lantern_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(fullLantern.bonusAdditiveDmg).toBe(0);

    const foe = makeFoe();
    const unshieldedStrike = solveTurn({ ...fullLantern, shield: 0 }, foe, 'NORMAL');
    const shieldedStrike = solveTurn({ ...fullLantern, shield: 20 }, foe, 'NORMAL');
    expect(shieldedStrike.lastTurnResolution!.preMitDamage).toBeGreaterThan(
      unshieldedStrike.lastTurnResolution!.preMitDamage,
    );

    const critStrike = solveTurn({ ...fullLantern, shield: 0 }, foe, 'CRIT');
    expect(critStrike.player.shield).toBe(Math.round(6 * 1.15));

    const debuffedLantern = applyStatus({ ...fullLantern, shield: 50 }, 'weak', { stacks: 2 }).unit;
    let defSt = createBattleState({
      phase: 'DOT_TICK',
      player: debuffedLantern,
      enemy: makeFoe({ atk: 20 }),
      rngSeed: 10,
      applyWaveStartHooks: false,
    });
    defSt = dispatch({ ...defSt, activeActorId: 'foe' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(defSt.pendingResolution?.resolution.kind).toBe('ENEMY_STRIKE');
    defSt = dispatch(defSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(defSt.lastTurnResolution!.hits[0]?.silverBlock).toBe(true);
    expect(hasStatus(defSt.player, 'weak')).toBe(false);
  });

  it('wires Quicksilver (1, 2, 3, 3pc): +8 SPD, +1 Crit Agility, +5% Dodge cap (0.55->0.60, zero flat dodge) & +10 Tempo delay, 3pc Dodge +15% Tempo advance + next solve +25% DMG', () => {
    const base = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;
    const fullQs = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_quicksilver_1: 1, covenant_quicksilver_2: 1, covenant_quicksilver_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;

    expect(fullQs.spd).toBe(base.spd + 8);
    expect(fullQs.extraDodgeChance).toBe(0);
    expect(computeDodgeChance({ ...fullQs, agility: 5 })).toBeCloseTo(0.2, 6);
    expect(computeDodgeChance({ ...fullQs, agility: 10, extraDodgeChance: 0.4 })).toBeCloseTo(0.6, 6);

    const critOut = solveTurn({ ...fullQs, agility: 2 }, makeFoe(), 'CRIT');
    expect(critOut.player.agility).toBe(3);

    const dodgingHero = { ...fullQs, agility: 5, extraDodgeChance: 1.0, tempo: 80 };
    const attacker = makeFoe({ spd: 100 });
    let dodgeSt = createBattleState({
      phase: 'DOT_TICK',
      player: dodgingHero,
      enemy: attacker,
      rngSeed: 5,
      applyWaveStartHooks: false,
    });
    dodgeSt = dispatch({ ...dodgeSt, activeActorId: attacker.id }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    dodgeSt = dispatch(dodgeSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;

    expect(dodgeSt.lastTurnResolution!.dodged).toBe(true);
    expect(dodgeSt.enemy.tempo).toBeCloseTo(getBaseTempoInterval(attacker) + 10, 6);
    expect(dodgeSt.player.tempo).toBeCloseTo(80 - getBaseTempoInterval(dodgingHero) * 0.15, 6);
    expect(dodgeSt.player.quicksilverNextSolveBonus).toBe(true);

    const boostedSolve = solveTurn(dodgeSt.player, makeFoe(), 'CRIT');
    const plainSolve = solveTurn({ ...dodgeSt.player, quicksilverNextSolveBonus: false }, makeFoe(), 'CRIT');
    expect(boostedSolve.lastTurnResolution!.preMitDamage).toBe(
      Math.round(plainSolve.lastTurnResolution!.preMitDamage * 1.25),
    );
    expect(boostedSolve.player.quicksilverNextSolveBonus).toBe(false);
  });

  it('wires Leech (1, 2, 3, 3pc): +5% clean lifesteal, +12 Max HP & +6 wave-clear heal, +8% Crit lifesteal, 3pc 100% overheal -> Shield up to cap', () => {
    const base = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] });
    const fullLeech = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_leech_1: 1, covenant_leech_2: 1, covenant_leech_3: 1 },
      relicIds: [],
      edictIds: [],
    });

    expect(fullLeech.combatant.maxHp).toBe(base.combatant.maxHp + 12);
    expect(fullLeech.waveClearBonusHeal).toBe(6);
    expect(fullLeech.combatant.lifestealRatio).toBeCloseTo(0.05, 6);
    expect(fullLeech.combatant.critLifestealRatio).toBeCloseTo(0.08, 6);

    const hurtHero = { ...fullLeech.combatant, atk: 100, hp: 40 };
    const normalSolve = solveTurn(hurtHero, makeFoe(), 'NORMAL');
    expect(normalSolve.lastTurnResolution!.actorHeal).toBe(
      Math.round(normalSolve.lastTurnResolution!.totalDamage * 0.05),
    );

    const critSolve = solveTurn(hurtHero, makeFoe(), 'CRIT');
    expect(critSolve.lastTurnResolution!.actorHeal).toBe(
      Math.round(critSolve.lastTurnResolution!.totalDamage * 0.13),
    );

    const fullHpHero = { ...fullLeech.combatant, hp: fullLeech.combatant.maxHp, shield: 0 };
    const overhealed = applyHealingOrSiphon(fullHpHero, 50);
    expect(overhealed.healed).toBe(0);
    expect(overhealed.overhealShieldGained).toBe(50);
    expect(overhealed.unit.shield).toBe(50);

    const capped = applyHealingOrSiphon(fullHpHero, 5000);
    expect(capped.unit.shield).toBe(getShieldCap(fullHpHero.maxHp));
  });

  it('wires Axiom (1, 2, 3, 3pc) and Crucible (1, 2, 3, 3pc) with exact streak & HP thresholds', () => {
    const base = buildHeroFromLoadout({ classId: 'vagrant_bladesman', ownedSigils: {}, relicIds: [], edictIds: [] }).combatant;
    const fullAxiom = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_axiom_1: 1, covenant_axiom_2: 1, covenant_axiom_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;

    expect(fullAxiom.atk).toBe(base.atk + 4);
    expect(fullAxiom.bonusCritAdditiveDmg).toBeCloseTo(0.1, 6);
    expect(fullAxiom.pen).toBe(base.pen + 8);
    expect(fullAxiom.bonusAdditiveDmg).toBe(0);

    const titan = makeFoe({ rank: 'TITAN', maxGuardStacks: 4, guard: 400 });
    const s1 = solveTurn({ ...fullAxiom, cleanSolveStreak: 0 }, titan, 'NORMAL');
    const s3 = solveTurn({ ...fullAxiom, cleanSolveStreak: 2 }, titan, 'NORMAL');
    expect(s1.lastTurnResolution!.guardDamageDealt).toBe(34);
    expect(s3.lastTurnResolution!.guardDamageDealt).toBe(59);
    expect(s3.lastTurnResolution!.preMitDamage).toBeGreaterThan(s1.lastTurnResolution!.preMitDamage);

    const afterWhiff = solveTurn(s3.player, titan, 'WHIFF');
    expect(afterWhiff.player.cleanSolveStreak).toBe(0);

    const fullCrucible = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_crucible_1: 1, covenant_crucible_2: 1, covenant_crucible_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(fullCrucible.def).toBe(base.def + 8);
    expect(fullCrucible.res).toBe(base.res + 8);
    expect(fullCrucible.maxHp).toBe(base.maxHp + 18);

    const highHpHit = createBattleState({
      phase: 'DOT_TICK',
      player: { ...fullCrucible, maxHp: 100, hp: 90, def: 0 },
      enemy: makeFoe({ atk: 30 }),
      rngSeed: 2,
      applyWaveStartHooks: false,
    });
    const highRes = dispatch({ ...highHpHit, activeActorId: 'foe' }, { type: 'RESOLVE_DOT_TICK' }).nextState.pendingResolution!.resolution;

    let lowSt = createBattleState({
      phase: 'DOT_TICK',
      player: { ...fullCrucible, maxHp: 100, hp: 45, def: 0 },
      enemy: makeFoe({ atk: 30 }),
      rngSeed: 2,
      applyWaveStartHooks: false,
    });
    lowSt = dispatch({ ...lowSt, activeActorId: 'foe' }, { type: 'RESOLVE_DOT_TICK' }).nextState;
    expect(lowSt.pendingResolution!.resolution.totalDamage).toBe(Math.round(highRes.totalDamage * 0.9));
    lowSt = dispatch(lowSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(lowSt.player.crucibleUsed).toBe(true);
    expect(lowSt.player.shield).toBe(25);
    expect(lowSt.player.crucibleDmgTurns).toBe(3);

    const t1 = solveTurn(lowSt.player, makeFoe(), 'NORMAL');
    expect(t1.player.crucibleDmgTurns).toBe(2);
    const t2 = solveTurn(t1.player, makeFoe(), 'NORMAL');
    expect(t2.player.crucibleDmgTurns).toBe(1);
    const t3 = solveTurn(t2.player, makeFoe(), 'NORMAL');
    expect(t3.player.crucibleDmgTurns).toBe(0);
  });

  it('wires Eclipse (1, 2, 3, 3pc) and Grimoire (1, 2, 3, 3pc) completely', () => {
    const fullEclipse = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_eclipse_1: 1, covenant_eclipse_2: 1, covenant_eclipse_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    expect(fullEclipse.bonusAdditiveDmg).toBe(0);

    const cleanFoe = makeFoe();
    const debuffedFoe = applyStatus(cleanFoe, 'slow', { stacks: 1 }).unit;
    const vsClean = solveTurn(fullEclipse, cleanFoe, 'NORMAL');
    const vsDebuffed = solveTurn(fullEclipse, debuffedFoe, 'NORMAL');
    expect(vsDebuffed.lastTurnResolution!.preMitDamage).toBe(
      Math.round(vsClean.lastTurnResolution!.preMitDamage * 1.15),
    );

    const critEclipse = solveTurn(fullEclipse, cleanFoe, 'CRIT');
    expect(hasStatus(critEclipse.enemy, 'branded')).toBe(true);

    const heresyEclipse = solveTurn(fullEclipse, cleanFoe, 'NORMAL', true);
    expect(hasStatus(heresyEclipse.enemy, 'weak')).toBe(true);
    expect(hasStatus(heresyEclipse.enemy, 'vulnerable')).toBe(true);

    let verbs = createInitialRunVerbs();
    let owned: OwnedSigilMap = {};
    const g1 = applySigilPick(owned, 'covenant_grimoire_1', 2, verbs);
    owned = g1.owned;
    verbs = g1.verbs;
    const g2 = applySigilPick(owned, 'covenant_grimoire_2', 2, verbs);
    owned = g2.owned;
    verbs = g2.verbs;
    const g3 = applySigilPick(owned, 'covenant_grimoire_3', 2, verbs);
    owned = g3.owned;
    verbs = g3.verbs;
    expect(verbs).toEqual({ rerolls: 2, skips: 2, maxRerolls: 2, maxSkips: 2 });
    expect(g3.completedCovenant).toBe('grimoire');

    const refilled = applyWaveClearVerbRefills({ ...verbs, rerolls: 0, skips: 0 }, owned, 3);
    expect(refilled.rerolls).toBe(1);
    expect(refilled.skips).toBe(1);

    const grimoireHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: owned,
      relicIds: [],
      edictIds: [],
    }).combatant;

    let stReroll = createBattleState({
      phase: 'WEAPON_SWAP',
      player: grimoireHero,
      enemy: cleanFoe,
      activeVerbs: { rerolls: 2, skips: 2 },
      rngSeed: 31,
    });
    stReroll = dispatch({ ...stReroll, activeActorId: grimoireHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    stReroll = dispatch(stReroll, { type: 'USE_REROLL' }).nextState;
    expect(stReroll.player.rerolledThisTurn).toBe(true);
    const skipCritRes = dispatch(stReroll, { type: 'USE_SKIP' }).nextState.pendingResolution!.resolution;
    expect(skipCritRes.verdict).toBe('CRIT');
    expect(skipCritRes.isCrit).toBe(true);

    let stNoReroll = createBattleState({
      phase: 'WEAPON_SWAP',
      player: grimoireHero,
      enemy: cleanFoe,
      activeVerbs: { rerolls: 2, skips: 2 },
      rngSeed: 31,
    });
    stNoReroll = dispatch({ ...stNoReroll, activeActorId: grimoireHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const plainSkipCrit = dispatch(stNoReroll, { type: 'USE_SKIP' }).nextState.pendingResolution!.resolution;
    expect(skipCritRes.preMitDamage).toBeGreaterThan(plainSkipCrit.preMitDamage);
  });

  it('wires separate per-DoT Covenant masteries (Inferno, Flayer, Apothecary, Plaguebearer) without leaking stack caps across DoTs', () => {
    const infernoHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_inferno_1: 1, covenant_inferno_2: 1, covenant_inferno_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;

    let foe = makeFoe({ maxHp: 1000, shield: 200 });
    for (let i = 0; i < 5; i += 1) {
      foe = applyStatus(foe, 'blaze', { stacks: 1, sourceAtk: 200, sourceRole: 'HERO', sourceUnit: infernoHero }).unit;
      foe = applyStatus(foe, 'bleed', { stacks: 1, sourceAtk: 200, sourceRole: 'HERO', sourceUnit: infernoHero }).unit;
    }
    expect(getStatusStacks(foe, 'blaze')).toBe(5);
    expect(getStatusStacks(foe, 'bleed')).toBe(3);

    foe = { ...foe, statuses: foe.statuses.filter((s) => s.id === 'blaze') };
    const infTick = resolveDotTick(foe, [], { opponent: infernoHero });
    const expectedBlaze = Math.round(Math.round(1000 * 0.035 * 5) * 1.2);
    expect(infTick.resolution.steps[0]?.totalDamage).toBe(expectedBlaze);
    expect(infTick.resolution.steps[0]?.shieldAbsorbed).toBe(Math.min(200, Math.round(expectedBlaze * 2.25)));

    const critInf = solveTurn(infernoHero, makeFoe(), 'CRIT');
    expect(hasStatus(critInf.enemy, 'blaze')).toBe(true);

    const flayerPhys = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_flayer_1: 1, covenant_flayer_2: 1, covenant_flayer_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const flayerMagic = buildHeroFromLoadout({
      classId: 'aether_lancer',
      ownedSigils: { covenant_flayer_1: 1, covenant_flayer_2: 1, covenant_flayer_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const cleanTarget = makeFoe({ spd: 200 });
    const bleedingTarget = applyStatus(cleanTarget, 'bleed', { stacks: 1, sourceAtk: 30, sourceRole: 'HERO', sourceUnit: flayerPhys }).unit;
    expect(solveTurn(flayerPhys, bleedingTarget, 'NORMAL').lastTurnResolution!.preMitDamage).toBe(
      Math.round(solveTurn(flayerPhys, cleanTarget, 'NORMAL').lastTurnResolution!.preMitDamage * 1.15),
    );
    expect(solveTurn(flayerMagic, bleedingTarget, 'NORMAL').lastTurnResolution!.preMitDamage).toBe(
      solveTurn(flayerMagic, cleanTarget, 'NORMAL').lastTurnResolution!.preMitDamage,
    );

    const apothHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_apothecary_1: 1, covenant_apothecary_2: 1, covenant_apothecary_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const poisonedFoe = applyStatus(makeFoe(), 'poison', { stacks: 1, sourceAtk: 40, sourceRole: 'HERO', sourceUnit: apothHero }).unit;
    const apothTick = resolveDotTick(poisonedFoe, [], { opponent: apothHero });
    expect(hasStatus(apothTick.unit, 'weak')).toBe(true);
    expect(apothTick.unit.statuses.find((s) => s.id === 'weak')?.remainingTurns).toBe(2);

    const plagueHero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_plaguebearer_1: 1, covenant_plaguebearer_2: 1, covenant_plaguebearer_3: 1 },
      relicIds: [],
      edictIds: [],
    }).combatant;
    const blightedTitan = applyStatus(
      makeFoe({ rank: 'TITAN', maxGuardStacks: 3, guard: 200 }),
      'blight',
      { stacks: 1, sourceAtk: 40, sourceRole: 'HERO', sourceUnit: plagueHero },
    ).unit;
    const plagueTick = resolveDotTick(blightedTitan, [], { opponent: plagueHero });
    expect(plagueTick.unit.guard).toBe(188);
  });

  it('wires Hourglass (1, 2, 3, 3pc): 30% Crit Slow, +10 Crit Tempo delay, 25% Heresy Stun, +20% DMG vs Slow, +25% Tempo advance on Guard Break or Torpor', () => {
    const hgHero = buildHeroFromLoadout({
      classId: 'sanguine_scribe',
      ownedSigils: {
        covenant_hourglass_1: 1,
        covenant_hourglass_2: 1,
        covenant_hourglass_3: 1,
        lullaby_of_iron: 1,
      },
      relicIds: [],
      edictIds: [],
    }).combatant;

    const baseFoe = makeFoe({ tempo: 50, spd: 200 });
    const slowFoe = applyStatus(baseFoe, 'slow', { stacks: 1 }).unit;
    const hitClean = solveTurn({ ...hgHero, atk: 20 }, baseFoe, 'CRIT');
    const hitSlow = solveTurn({ ...hgHero, atk: 20 }, slowFoe, 'CRIT');
    expect(hitSlow.lastTurnResolution!.preMitDamage).toBe(
      Math.round(hitClean.lastTurnResolution!.preMitDamage * 1.2),
    );

    const critOut = solveTurn(hgHero, baseFoe, 'CRIT');
    expect(critOut.enemy.tempo).toBeGreaterThanOrEqual(60);

    const fragileGuardTitan = makeFoe({ rank: 'TITAN', maxGuardStacks: 1, guard: 20, spd: 200 });
    const brokeGuard = solveTurn(hgHero, fragileGuardTitan, 'NORMAL');
    expect(brokeGuard.lastTurnResolution!.guardBroken).toBe(true);
    expect(brokeGuard.player.tempo).toBeCloseTo(getBaseTempoInterval(hgHero) * 0.75, 5);

    let sawHeresyStunTorpor = false;
    const probeRng = new SeededRng(99);
    for (let s = 1; s <= 40 && !sawHeresyStunTorpor; s += 1) {
      const slumberFoe = applyStatus(makeFoe({ spd: 200 }), 'slumber').unit;
      let st = createBattleState({
        phase: 'WEAPON_SWAP',
        player: hgHero,
        enemy: { ...slumberFoe, chargingUltimate: true },
        rngSeed: probeRng.nextInt(1, 999999),
        applyWaveStartHooks: false,
      });
      st = dispatch({ ...st, activeActorId: hgHero.id }, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
      st = { ...st, enemy: { ...st.enemy, chargingUltimate: false } };
      st = dispatch(st, {
        type: 'SUBMIT_SOLVE',
        rawInput: st.activeProblem!.expectedRaw,
        elapsedSec: st.activeProblem!.timeLimitSec * 0.5,
      }).nextState;
      if (hasStatus(st.pendingResolution!.resolvedEnemy, 'torpor')) {
        sawHeresyStunTorpor = true;
        expect(st.pendingResolution!.resolution.actorTempoAfter).toBeCloseTo(
          getBaseTempoInterval(hgHero) * 0.75,
          5,
        );
      }
    }
    expect(sawHeresyStunTorpor).toBe(true);
  });

  it('persists cleanSolveStreak across waves (Axiom 3pc & Sanctum of Gold), breaks on WHIFF, and clears invulnerableTurns & stale resolutions on wave transition', () => {
    const hero = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: {
        covenant_axiom_1: 1,
        covenant_axiom_2: 1,
        covenant_axiom_3: 1,
        sanctum_of_gold: 1,
      },
      relicIds: [],
      edictIds: [],
    }).combatant;

    let st = solveTurn(hero, makeFoe({ hp: 500 }), 'NORMAL');
    st = solveTurn(st.player, st.enemy, 'NORMAL');
    expect(st.player.cleanSolveStreak).toBe(2);

    const wave1Victory: BattleState = {
      ...st,
      phase: 'REWARD_MODAL',
      outcome: 'VICTORY',
      player: { ...st.player, invulnerableTurns: 2 },
      lastDotResolution: resolveDotTick(st.enemy, [], { opponent: st.player }).resolution,
    };
    expect(wave1Victory.lastTurnResolution).not.toBeNull();
    expect(wave1Victory.lastDotResolution).not.toBeNull();

    const wave2 = dispatch(wave1Victory, {
      type: 'COMPLETE_REWARD_MODAL',
      nextEnemy: makeFoe({ id: 'w2_titan', rank: 'TITAN', maxGuardStacks: 4, guard: 400 }),
    }).nextState;

    expect(wave2.wave).toBe(2);
    expect(wave2.player.cleanSolveStreak).toBe(2);
    expect(wave2.player.invulnerableTurns).toBe(0);
    expect(wave2.lastTurnResolution).toBeNull();
    expect(wave2.lastDotResolution).toBeNull();

    const w2Solve3 = solveTurn(wave2.player, wave2.enemy, 'NORMAL');
    expect(w2Solve3.player.cleanSolveStreak).toBe(3);
    expect(w2Solve3.lastTurnResolution!.guardDamageDealt).toBe(59);

    const w2Solve4 = solveTurn(w2Solve3.player, w2Solve3.enemy, 'NORMAL');
    const w2Solve5 = solveTurn(w2Solve4.player, w2Solve4.enemy, 'NORMAL');
    expect(w2Solve5.player.cleanSolveStreak).toBe(5);
    expect(w2Solve5.player.goldenWardHits).toBe(1);

    const afterWhiff = solveTurn(w2Solve5.player, w2Solve5.enemy, 'WHIFF');
    expect(afterWhiff.player.cleanSolveStreak).toBe(0);
  });
});
