import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  NETHERCORE_OPS,
  OVERWORLD_OPS,
  computeAccuracyPercent,
  computeMedian,
  createTrialLedger,
  recordTrialAttempt,
  summarizeTrialLedger,
} from '../src/core/progression/analytics.ts';
import {
  DIFFICULTY_RG_MULTIPLIERS,
  ENDLESS_DUPLICATE_RELIC_RG,
  computeEndlessSawtoothScaling,
  computeRoundClearHeal,
  computeWaveRunicGoldPayout,
  purchaseHybridClass,
  resolveMilestoneRelicDrop,
} from '../src/core/progression/economy.ts';
import {
  BASE_REDRAWS_PER_RUN,
  ENDLESS_COVENANT_CAP,
  FATE_WEAVER_REDRAWS_PER_RUN,
  LAST_RITES_STACK1_HP_RATIO,
  LAST_RITES_STACK2_HP_RATIO,
  STANDARD_COVENANT_CAP,
  applySigilPick,
  applySigilPickupToCombatant,
  applyWaveClearVerbRefills,
  buildHeroFromLoadout,
  createInitialRunVerbs,
  getCovenantCap,
  getCovenantProgress,
  getLastRitesReviveRatio,
  getMaxRedrawsPerRun,
  isSigilEligible,
  redrawSigilDraft,
  rollSigilDraft,
  syncHeroWithOwnedSigils,
  type OwnedSigilMap,
} from '../src/core/progression/sigil_draft.ts';
import { createCombatant } from '../src/core/combat/combat_factory.ts';
import { SeededRng } from '../src/core/rng.ts';
import { ALL_SIGILS, COVENANT_SETS, SIGILS_BY_ID } from '../src/data/sigils.ts';

describe('sigil_draft progression rules', () => {
  it('deals 3 unique cards with milestone rarity locks (R5/15/25 Epics, R10/20/30 Legendaries)', () => {
    const rng = new SeededRng(424242);

    for (const wave of [5, 15, 25, 35, 45, 55]) {
      const offer = rollSigilDraft({
        wave,
        owned: {},
        remainingRedraws: BASE_REDRAWS_PER_RUN,
        rng,
      });
      expect(offer.skippedEmptyPool).toBe(false);
      expect(offer.mode).toBe('EPIC_MILESTONE');
      expect(offer.cards).toHaveLength(3);
      expect(new Set(offer.cards.map((c) => c.id)).size).toBe(3);
      for (const card of offer.cards) {
        expect(card.rarity).toBe('EPIC');
      }
    }

    for (const wave of [10, 20, 30, 40, 50, 60]) {
      const offer = rollSigilDraft({
        wave,
        owned: {},
        remainingRedraws: BASE_REDRAWS_PER_RUN,
        rng,
      });
      expect(offer.skippedEmptyPool).toBe(false);
      expect(offer.mode).toBe('LEGENDARY_MILESTONE');
      expect(offer.cards).toHaveLength(3);
      expect(new Set(offer.cards.map((c) => c.id)).size).toBe(3);
      for (const card of offer.cards) {
        expect(card.rarity).toBe('LEGENDARY');
      }
    }
  });

  it('approximates 52/28/14/6 regular rarity weights and never deals Legendaries on regular waves', () => {
    const rng = new SeededRng(133701);
    const counts = { COMMON: 0, UNCOMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 };
    const draws = 2000;

    for (let i = 0; i < draws; i += 1) {
      const offer = rollSigilDraft({
        wave: 2,
        owned: {},
        remainingRedraws: BASE_REDRAWS_PER_RUN,
        rng,
      });
      expect(offer.cards).toHaveLength(3);
      const first = offer.cards[0]!;
      counts[first.rarity] += 1;
    }

    expect(counts.LEGENDARY).toBe(0);
    expect(counts.COMMON / draws).toBeGreaterThan(0.46);
    expect(counts.COMMON / draws).toBeLessThan(0.58);
    expect(counts.UNCOMMON / draws).toBeGreaterThan(0.22);
    expect(counts.UNCOMMON / draws).toBeLessThan(0.34);
    expect(counts.RARE / draws).toBeGreaterThan(0.09);
    expect(counts.RARE / draws).toBeLessThan(0.19);
    expect(counts.EPIC / draws).toBeGreaterThan(0.03);
    expect(counts.EPIC / draws).toBeLessThan(0.1);
  });

  it('enforces 2 Redraws per run expanding to 3 with Fate Weaver', () => {
    expect(getMaxRedrawsPerRun({})).toBe(BASE_REDRAWS_PER_RUN);
    expect(getMaxRedrawsPerRun({ fate_weaver: 1 })).toBe(FATE_WEAVER_REDRAWS_PER_RUN);

    const rng = new SeededRng(8881);
    const verbs = createInitialRunVerbs();
    const afterPick = applySigilPick({}, 'fate_weaver', BASE_REDRAWS_PER_RUN, verbs);
    expect(afterPick.remainingRedraws).toBe(3);

    const initial = rollSigilDraft({
      wave: 3,
      owned: afterPick.owned,
      remainingRedraws: afterPick.remainingRedraws,
      rng,
    });
    const r1 = redrawSigilDraft(initial, afterPick.owned, rng);
    const r2 = redrawSigilDraft(r1.offer, afterPick.owned, rng);
    const r3 = redrawSigilDraft(r2.offer, afterPick.owned, rng);
    const r4 = redrawSigilDraft(r3.offer, afterPick.owned, rng);

    expect(r1.consumedRedraw).toBe(true);
    expect(r2.consumedRedraw).toBe(true);
    expect(r3.consumedRedraw).toBe(true);
    expect(r3.offer.remainingRedraws).toBe(0);
    expect(r4.consumedRedraw).toBe(false);
  });

  it('enforces Covenant cap 4 in Standard expanding to 6 in Endless (completed + started <= cap)', () => {
    expect(getCovenantCap(false)).toBe(STANDARD_COVENANT_CAP);
    expect(getCovenantCap(true)).toBe(ENDLESS_COVENANT_CAP);

    const ownedFour: OwnedSigilMap = {
      covenant_lantern_1: 1,
      covenant_lantern_2: 1,
      covenant_lantern_3: 1,
      covenant_quicksilver_1: 1,
      covenant_leech_1: 1,
      covenant_axiom_1: 1,
    };

    const progress = getCovenantProgress(ownedFour);
    expect(progress.completed).toEqual(['lantern']);
    expect(progress.started).toHaveLength(3);
    expect(progress.occupiedCount).toBe(4);

    expect(isSigilEligible(SIGILS_BY_ID['covenant_quicksilver_2']!, ownedFour, false)).toBe(true);
    expect(isSigilEligible(SIGILS_BY_ID['covenant_crucible_1']!, ownedFour, false)).toBe(false);
    expect(isSigilEligible(SIGILS_BY_ID['covenant_crucible_1']!, ownedFour, true)).toBe(true);

    const ownedSix: OwnedSigilMap = {
      ...ownedFour,
      covenant_crucible_1: 1,
      covenant_eclipse_1: 1,
    };
    expect(getCovenantProgress(ownedSix).occupiedCount).toBe(6);
    expect(isSigilEligible(SIGILS_BY_ID['covenant_inferno_1']!, ownedSix, true)).toBe(false);
    expect(isSigilEligible(SIGILS_BY_ID['covenant_eclipse_2']!, ownedSix, true)).toBe(true);
  });

  it('supports Last Rites Stack 1 (20% HP) and Stack 2 (40% HP, Max 2) eligibility', () => {
    const lastRites = SIGILS_BY_ID['last_rites']!;
    expect(lastRites.maxStacks).toBe(2);
    expect(getLastRitesReviveRatio({})).toBe(0);
    expect(isSigilEligible(lastRites, {}, false)).toBe(true);

    expect(getLastRitesReviveRatio({ last_rites: 1 })).toBe(LAST_RITES_STACK1_HP_RATIO);
    expect(isSigilEligible(lastRites, { last_rites: 1 }, false)).toBe(true);

    expect(getLastRitesReviveRatio({ last_rites: 2 })).toBe(LAST_RITES_STACK2_HP_RATIO);
    expect(isSigilEligible(lastRites, { last_rites: 2 }, false)).toBe(false);

    const heroStack2 = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { last_rites: 2 },
      relicIds: [],
      edictIds: [],
    });
    expect(heroStack2.combatant.lastRitesCharges).toBe(1);
    expect(heroStack2.combatant.lastRitesHealRatio).toBe(0.4);

    expect(isSigilEligible(lastRites, { last_rites: 1 }, false, true)).toBe(false);
    expect(isSigilEligible(lastRites, {}, false, true)).toBe(false);
    const spentRng = new SeededRng(6161);
    for (let i = 0; i < 40; i += 1) {
      const epicOffer = rollSigilDraft({
        wave: i % 2 === 0 ? 15 : 25,
        owned: { last_rites: 1 },
        remainingRedraws: 2,
        rng: spentRng,
        lastRitesSpent: true,
      });
      expect(epicOffer.cards.some((c) => c.id === 'last_rites')).toBe(false);
      const redrawn = redrawSigilDraft(epicOffer, { last_rites: 1 }, spentRng, true);
      expect(redrawn.offer.cards.some((c) => c.id === 'last_rites')).toBe(false);
    }
  });

  it('resyncs mid-run hero stats, Covenants, pickup heals, and Last Rites via canonical syncHeroWithOwnedSigils and applySigilPickupToCombatant', () => {
    const startHero = {
      ...buildHeroFromLoadout({
        classId: 'vagrant_bladesman',
        ownedSigils: {},
        relicIds: ['iron_pendulum'],
        edictIds: ['blood_tithe'],
      }).combatant,
      hp: 60,
      combo: 5,
      cleanSolveStreak: 4,
    };
    expect(startHero.maxHp).toBe(Math.round(105 * 0.8));

    const verbs = createInitialRunVerbs();
    const pickVigor = applySigilPick({}, 'vigor_draught', BASE_REDRAWS_PER_RUN, verbs);
    const afterVigor = applySigilPickupToCombatant(
      startHero,
      'vigor_draught',
      ['blood_tithe'],
      pickVigor.owned,
    );
    expect(afterVigor.hero.maxHp).toBe(Math.round((105 + 18) * 0.8));
    expect(afterVigor.healed).toBe(18);
    expect(afterVigor.hero.hp).toBe(78);
    expect(afterVigor.hero.combo).toBe(5);
    expect(afterVigor.hero.cleanSolveStreak).toBe(4);
    expect(afterVigor.hero.relicIds).toEqual(['iron_pendulum']);

    const fullOwned: OwnedSigilMap = {
      ...pickVigor.owned,
      iron_edge: 2,
      asymptote: 1,
      covenant_grimoire_1: 1,
      covenant_grimoire_2: 1,
      covenant_grimoire_3: 1,
      last_rites: 2,
    };
    const synced = syncHeroWithOwnedSigils(afterVigor.hero, fullOwned, ['blood_tithe']);
    expect(synced.atk).toBe(22 + 10);
    expect(synced.hasAsymptote).toBe(true);
    expect(synced.hasGrimoireCovenant).toBe(true);
    expect(synced.lastRitesCharges).toBe(1);
    expect(synced.lastRitesHealRatio).toBe(0.4);

    const spentSync = syncHeroWithOwnedSigils({ ...synced, lastRitesSpent: true }, fullOwned, ['blood_tithe']);
    expect(spentSync.lastRitesCharges).toBe(0);

    const customUnit = createCombatant({
      id: 'custom_hero',
      name: 'Custom',
      role: 'HERO',
      maxHp: 100,
      atk: 20,
      def: 10,
      res: 10,
      spd: 100,
    });
    const customSynced = syncHeroWithOwnedSigils(customUnit, { iron_edge: 1, whetstone: 1 }, []);
    expect(customSynced.atk).toBe(25);
    expect(customSynced.pen).toBe(8);
  });

  it('skips Draft immediately when Endless pool is exhausted', () => {
    const exhausted: Record<string, number> = {};
    for (const sigil of ALL_SIGILS) {
      exhausted[sigil.id] = sigil.maxStacks;
    }
    const rng = new SeededRng(5050);

    for (const wave of [31, 35, 40]) {
      const offer = rollSigilDraft({
        wave,
        isEndless: true,
        owned: exhausted,
        remainingRedraws: 2,
        rng,
      });
      expect(offer.skippedEmptyPool).toBe(true);
      expect(offer.cards).toHaveLength(0);
    }
  });

  it('keeps Reroll/Skip at 1/1 without auto-refill unless Sigils are owned', () => {
    const start = createInitialRunVerbs();
    expect(start).toEqual({ rerolls: 1, skips: 1, maxRerolls: 1, maxSkips: 1 });

    const spent = { ...start, rerolls: 0, skips: 0 };
    expect(applyWaveClearVerbRefills(spent, {}, 12)).toEqual(spent);

    const withQuill = applyWaveClearVerbRefills(spent, { scholars_quill: 1 }, 4);
    expect(withQuill.rerolls).toBe(1);
    expect(withQuill.skips).toBe(0);

    const withOmni = applyWaveClearVerbRefills(
      { rerolls: 0, skips: 0, maxRerolls: 2, maxSkips: 2 },
      { omni_grimoire: 1 },
      2,
    );
    expect(withOmni.rerolls).toBe(1);
    expect(withOmni.skips).toBe(1);
  });

  it('upholds draft uniqueness, eligibility, and Covenant cap under fast-check fuzzing', () => {
    const covenantIds = COVENANT_SETS.map((c) => c.pieceIds[0]);
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 90 }),
        fc.integer({ min: 1, max: 0x7fffffff }),
        fc.subarray(covenantIds, { minLength: 0, maxLength: 6 }),
        (wave, seed, startedPieces) => {
          const isEndless = wave > 30;
          const cap = getCovenantCap(isEndless);
          const trimmed = startedPieces.slice(0, cap);
          const owned: Record<string, number> = {};
          for (const id of trimmed) owned[id] = 1;

          const offer = rollSigilDraft({
            wave,
            isEndless,
            owned,
            remainingRedraws: 2,
            rng: new SeededRng(seed),
          });

          expect(offer.cards.length).toBeLessThanOrEqual(3);
          expect(new Set(offer.cards.map((c) => c.id)).size).toBe(offer.cards.length);
          for (const card of offer.cards) {
            expect(isSigilEligible(card, owned, isEndless)).toBe(true);
            if (card.covenantId !== null) {
              const afterOwned = { ...owned, [card.id]: 1 };
              expect(getCovenantProgress(afterOwned).occupiedCount).toBeLessThanOrEqual(cap);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('economy progression rules', () => {
  it('computes exact Runic Gold payouts across stages, milestones, difficulties, and Edicts (incl. Blood Tithe)', () => {
    expect(DIFFICULTY_RG_MULTIPLIERS).toEqual({
      EASY: 0.75,
      MEDIUM: 1.0,
      HARD: 1.3,
      NIGHTMARE: 1.6,
    });

    expect(
      computeWaveRunicGoldPayout({ wave: 1, difficulty: 'MEDIUM', edictIds: [] }).totalRg,
    ).toBe(8);
    expect(
      computeWaveRunicGoldPayout({ wave: 11, difficulty: 'MEDIUM', edictIds: [] }).totalRg,
    ).toBe(12);
    expect(
      computeWaveRunicGoldPayout({ wave: 21, difficulty: 'MEDIUM', edictIds: [] }).totalRg,
    ).toBe(16);

    expect(
      computeWaveRunicGoldPayout({ wave: 5, difficulty: 'MEDIUM', edictIds: [] }).totalRg,
    ).toBe(48);
    expect(
      computeWaveRunicGoldPayout({ wave: 10, difficulty: 'MEDIUM', edictIds: [] }).totalRg,
    ).toBe(88);
    expect(
      computeWaveRunicGoldPayout({ wave: 30, difficulty: 'MEDIUM', edictIds: [] }).totalRg,
    ).toBe(166);

    const nightmareTithe = computeWaveRunicGoldPayout({
      wave: 30,
      difficulty: 'NIGHTMARE',
      edictIds: ['blood_tithe', 'vigil_of_the_sleepless'],
    });
    expect(nightmareTithe.edictMult).toBeCloseTo(1 + 0.2 + 0.3, 9);
    expect(nightmareTithe.totalRg).toBe(Math.round(166 * 1.6 * 1.5));
  });

  it('handles Shop Hybrid purchases (350-1,500 RG) cleanly', () => {
    const baseReject = purchaseHybridClass({
      classId: 'vagrant_bladesman',
      currentGold: 2000,
      unlockedClassIds: ['vagrant_bladesman'],
    });
    expect(baseReject.status).toBe('NOT_A_SHOP_HYBRID');

    const poor = purchaseHybridClass({
      classId: 'void_architect',
      currentGold: 1499,
      unlockedClassIds: ['vagrant_bladesman'],
    });
    expect(poor.status).toBe('INSUFFICIENT_GOLD');
    expect(poor.remainingGold).toBe(1499);

    const bought = purchaseHybridClass({
      classId: 'void_architect',
      currentGold: 1500,
      unlockedClassIds: ['vagrant_bladesman'],
    });
    expect(bought.status).toBe('PURCHASED');
    expect(bought.costRg).toBe(1500);
    expect(bought.remainingGold).toBe(0);
    expect(bought.unlockedClassIds).toContain('void_architect');

    const dup = purchaseHybridClass({
      classId: 'void_architect',
      currentGold: 2000,
      unlockedClassIds: bought.unlockedClassIds,
    });
    expect(dup.status).toBe('ALREADY_UNLOCKED');
    expect(dup.remainingGold).toBe(2000);
  });

  it('resolves milestone Relics and Endless R31+ duplicate Relic +100 RG payout', () => {
    const r10 = resolveMilestoneRelicDrop({
      realm: 'OVERWORLD',
      wave: 10,
      ownedRelicIds: [],
    });
    expect(r10.grantedRelic?.id).toBe('iron_pendulum');
    expect(r10.skipRelicModal).toBe(false);

    const r30Escape = resolveMilestoneRelicDrop({
      realm: 'OVERWORLD',
      wave: 30,
      ownedRelicIds: ['iron_pendulum', 'quicksilver_spur'],
      keepRunningEndless: false,
    });
    expect(r30Escape.grantedRelic).toBeNull();
    expect(r30Escape.duplicateGoldBonus).toBe(0);

    const r30Keep = resolveMilestoneRelicDrop({
      realm: 'OVERWORLD',
      wave: 30,
      ownedRelicIds: ['iron_pendulum', 'quicksilver_spur'],
      keepRunningEndless: true,
    });
    expect(r30Keep.grantedRelic?.id).toBe('crown_of_stolen_hours');

    const r40Dup = resolveMilestoneRelicDrop({
      realm: 'OVERWORLD',
      wave: 40,
      ownedRelicIds: ['iron_pendulum'],
      keepRunningEndless: true,
    });
    expect(r40Dup.grantedRelic).toBeNull();
    expect(r40Dup.skipRelicModal).toBe(true);
    expect(r40Dup.duplicateGoldBonus).toBe(ENDLESS_DUPLICATE_RELIC_RG);
  });

  it('computes exact Round-Clear Heal (25/60/85/100%, 0 under Vigil of the Sleepless)', () => {
    expect(
      computeRoundClearHeal({ currentHp: 20, maxHp: 120, clearedRank: 'REGULAR', edictIds: [] })
        .healAmount,
    ).toBe(25);
    expect(
      computeRoundClearHeal({ currentHp: 20, maxHp: 120, clearedRank: 'TITAN', edictIds: [] })
        .healAmount,
    ).toBe(60);
    expect(
      computeRoundClearHeal({ currentHp: 20, maxHp: 120, clearedRank: 'CHAMPION', edictIds: [] })
        .healAmount,
    ).toBe(85);
    expect(
      computeRoundClearHeal({ currentHp: 20, maxHp: 120, clearedRank: 'PINNACLE', edictIds: [] })
        .healAmount,
    ).toBe(100);
    expect(
      computeRoundClearHeal({
        currentHp: 20,
        maxHp: 120,
        clearedRank: 'PINNACLE',
        edictIds: ['vigil_of_the_sleepless'],
      }).healAmount,
    ).toBe(0);
  });

  it('scales Endless R31+ sawtooth from 70% R30 Regular anchor with 1.35x HP, 1.22x ATK, 1.08x SPD per cycle', () => {
    const r31 = computeEndlessSawtoothScaling(31);
    const r61 = computeEndlessSawtoothScaling(61);
    const r91 = computeEndlessSawtoothScaling(91);

    expect(r31.cycle).toBe(1);
    expect(r31.subRound).toBe(1);
    expect(r31.anchorHp).toBe(1372);
    expect(r31.anchorAtk).toBe(36);
    expect(r31.anchorDef).toBe(33);
    expect(r31.hpCycleMult).toBeCloseTo(1.0, 9);

    expect(r61.cycle).toBe(2);
    expect(r61.hpCycleMult).toBeCloseTo(1.35, 9);
    expect(r61.atkCycleMult).toBeCloseTo(1.22, 9);
    expect(r61.spdCycleMult).toBeCloseTo(1.08, 9);

    expect(r91.cycle).toBe(3);
    expect(r91.hpCycleMult).toBeCloseTo(1.35 * 1.35, 9);
    expect(r91.atkCycleMult).toBeCloseTo(1.22 * 1.22, 9);
    expect(r91.spdCycleMult).toBeCloseTo(1.08 * 1.08, 9);
    expect(r61.scaledStats.maxHp).toBeGreaterThan(r31.scaledStats.maxHp);
    expect(r91.scaledStats.maxHp).toBeGreaterThan(r61.scaledStats.maxHp);
    expect(r61.scaledStats.atk).toBeGreaterThan(r31.scaledStats.atk);
    expect(r91.scaledStats.atk).toBeGreaterThan(r61.scaledStats.atk);
    expect(r61.scaledStats.spd).toBeGreaterThan(r31.scaledStats.spd);
    expect(r91.scaledStats.spd).toBeGreaterThan(r61.scaledStats.spd);
    expect(r61.scaledStats.def).toBe(r31.scaledStats.def);
    expect(r91.scaledStats.def).toBe(r31.scaledStats.def);
    expect(r61.scaledStats.res).toBe(r31.scaledStats.res);
    expect(r91.scaledStats.res).toBe(r31.scaledStats.res);
  });
});

describe('analytics dual-realm Trial Ledger', () => {
  it('guards 0% accuracy explicitly with Number.isFinite (0 / 0 = 0%, 0 / N = 0%)', () => {
    expect(computeAccuracyPercent(0, 0)).toBe(0);
    expect(computeAccuracyPercent(0, 17)).toBe(0);
    expect(computeAccuracyPercent(-5, 10)).toBe(0);
    expect(computeAccuracyPercent(Number.NaN, 10)).toBe(0);
    expect(computeAccuracyPercent(10, Number.POSITIVE_INFINITY)).toBe(0);

    fc.assert(
      fc.property(fc.double(), fc.double(), (correct, total) => {
        const pct = computeAccuracyPercent(correct, total);
        expect(Number.isFinite(pct)).toBe(true);
        expect(pct).toBeGreaterThanOrEqual(0);
        expect(pct).toBeLessThanOrEqual(100);
      }),
      { numRuns: 200 },
    );
  });

  it('tracks all Overworld + Nethercore ops, Whiff/Backlash/Graze logs, and exact per-op medians', () => {
    let ledger = createTrialLedger();
    const emptySummary = summarizeTrialLedger(ledger);
    expect(emptySummary.overallAccuracyPct).toBe(0);
    expect(emptySummary.overworld.ops).toHaveLength(OVERWORLD_OPS.length);
    expect(emptySummary.nethercore.ops).toHaveLength(NETHERCORE_OPS.length);

    ledger = recordTrialAttempt(ledger, {
      realm: 'OVERWORLD',
      wave: 1,
      op: 'ADD',
      prompt: '7 + 8',
      expectedRaw: '15',
      submittedRaw: '15',
      verdict: 'CRIT',
      elapsedSec: 2.0,
      timeLimitSec: 15,
    });
    ledger = recordTrialAttempt(ledger, {
      realm: 'OVERWORLD',
      wave: 1,
      op: 'ADD',
      prompt: '6 + 9',
      expectedRaw: '15',
      submittedRaw: '15',
      verdict: 'NORMAL',
      elapsedSec: 6.0,
      timeLimitSec: 15,
    });
    ledger = recordTrialAttempt(ledger, {
      realm: 'OVERWORLD',
      wave: 2,
      op: 'ADD',
      prompt: '9 + 4',
      expectedRaw: '13',
      submittedRaw: '13',
      verdict: 'GRAZE',
      elapsedSec: 14.0,
      timeLimitSec: 15,
    });
    ledger = recordTrialAttempt(ledger, {
      realm: 'OVERWORLD',
      wave: 2,
      op: 'MUL',
      prompt: '7 × 8',
      expectedRaw: '56',
      submittedRaw: '54',
      verdict: 'WHIFF',
      elapsedSec: 5.0,
      timeLimitSec: 15,
    });
    ledger = recordTrialAttempt(ledger, {
      realm: 'NETHERCORE',
      wave: 1,
      op: 'BIT_XOR',
      prompt: '1010 ^ 0110',
      expectedRaw: '1100',
      submittedRaw: '1110',
      verdict: 'BACKLASH',
      elapsedSec: 24.5,
      timeLimitSec: 25,
    });

    const summary = summarizeTrialLedger(ledger);
    const addOp = summary.overworld.ops.find((o) => o.op === 'ADD')!;
    const mulOp = summary.overworld.ops.find((o) => o.op === 'MUL')!;
    const xorOp = summary.nethercore.ops.find((o) => o.op === 'BIT_XOR')!;

    expect(addOp.medianSolveSec).toBe(6.0);
    expect(addOp.accuracyPct).toBe(100);
    expect(mulOp.accuracyPct).toBe(0);
    expect(mulOp.medianSolveSec).toBeNull();
    expect(xorOp.accuracyPct).toBe(0);
    expect(summary.nethercore.accuracyPct).toBe(0);

    expect(summary.overworld.incidents.map((i) => i.verdict)).toEqual(['GRAZE', 'WHIFF']);
    expect(summary.nethercore.incidents.map((i) => i.verdict)).toEqual(['BACKLASH']);
    expect(computeMedian([10, 2, 6, 4])).toBe(5);
    expect(computeMedian([])).toBeNull();
  });
});
