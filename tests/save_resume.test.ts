import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import { resolveDotTick } from '../src/core/combat/dot_tick.ts';
import { applyStatus } from '../src/core/combat/statuses.ts';
import { buildHeroFromLoadout } from '../src/core/progression/sigil_draft.ts';
import { MOVE_PRIMITIVES } from '../src/data/enemies/move_primitives.ts';
import {
  SaveService,
  deserializeOwnedSigils,
  isValidActiveRunRecord,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  serializeOwnedSigils,
} from '../src/storage/save_service.ts';

function createBossTemplate() {
  return createCombatant({
    id: 'boss_vane',
    name: 'Executioner Vane',
    role: 'PURSUER',
    rank: 'CHAMPION',
    maxHp: 900,
    atk: 32,
    def: 18,
    res: 16,
    spd: 94,
    maxGuardStacks: 6,
    movePool: [MOVE_PRIMITIVES.ironSlash, MOVE_PRIMITIVES.rendingCleave],
    ultimateMove: MOVE_PRIMITIVES.championJudgment,
  });
}

describe('Lossless Save & Quit round-trip and lockedProblemSeed anti-exploit resume', () => {
  it('round-trips OwnedSigilMap, status DoT scaling metadata, and all Pass 1E-1 runtime combatant fields losslessly', async () => {
    const ownedSigils = {
      covenant_inferno_1: 1,
      covenant_inferno_2: 1,
      covenant_inferno_3: 1,
      covenant_crucible_1: 1,
      covenant_crucible_2: 1,
      covenant_crucible_3: 1,
      cinder_vessel: 1,
      aegis_of_the_martyr: 1,
      forbidden_proof: 1,
      last_rites: 2,
      iron_edge: 2,
    };

    const serializedMap = serializeOwnedSigils({ ...ownedSigils, zero_invalid: 0, neg_invalid: -2 });
    expect(serializedMap).toEqual(ownedSigils);
    expect(deserializeOwnedSigils(serializedMap)).toEqual(ownedSigils);
    expect(deserializeOwnedSigils('invalid')).toEqual({});

    const built = buildHeroFromLoadout({
      classId: 'void_architect',
      ownedSigils,
      relicIds: ['oracles_halting_seal', 'crown_of_stolen_hours'],
      edictIds: ['trial_of_chains', 'fractured_scales'],
    });

    const mutatedHero = {
      ...built.combatant,
      hp: 71,
      shield: 24,
      agility: 5,
      combo: 7,
      cleanSolveCount: 11,
      cleanSolveStreak: 4,
      playerTurnCount: 6,
      activeWeaponSlot: 1 as const,
      previousWeaponSlot: 0 as const,
      consecutiveWeaponTurns: 2,
      switchedWeaponThisTurn: true,
      hardCcCooldownTurns: 2,
      momentumStacks: 3,
      bulwarkPrimed: true,
      temperedMarrowBonus: 12,
      axiomTriangles: 2,
      invulnerableTurns: 1,
      crownUsed: true,
      haltingSealUsed: true,
      lastRitesCharges: 0,
      lastRitesSpent: true,
      crucibleUsed: true,
      crucibleDmgTurns: 2,
      cinderVesselStored: 19,
      quicksilverNextSolveBonus: true,
      rerolledThisTurn: true,
      goldenWardHits: 2,
    };

    let boss = createBossTemplate();
    boss = {
      ...boss,
      hp: 615,
      shield: 40,
      guard: 120,
      guardStacks: 2,
      staggered: false,
      pendingGuardRefill: true,
      lastMoveId: MOVE_PRIMITIVES.rendingCleave.id,
      ultimateCounter: 3,
      chargingUltimate: true,
    };
    boss = applyStatus(boss, 'blaze', {
      stacks: 4,
      durationTurns: 3,
      sourceAtk: 45,
      sourceRole: 'HERO',
      hasCovenant: true,
    }).unit;
    boss = applyStatus(boss, 'bleed', {
      stacks: 2,
      durationTurns: 2,
      sourceAtk: 30,
      sourceRole: 'PURSUER',
      flatDamagePerStack: 7,
      hasCovenant: false,
    }).unit;

    let state = createBattleState({
      phase: 'WEAPON_SWAP',
      realm: 'OVERWORLD',
      difficulty: 'HARD',
      wave: 10,
      isEndless: false,
      turnNumber: 9,
      rngSeed: 0x1234abcd,
      edictIds: ['trial_of_chains', 'fractured_scales'],
      player: mutatedHero,
      enemy: boss,
      activeActorId: mutatedHero.id,
      lastActorId: boss.id,
      consecutiveActorTurns: 2,
      queuedBonusTurnActorId: mutatedHero.id,
      previousTurnWasHeresy: true,
      activeVerbs: { rerolls: 1, skips: 2 },
      applyWaveStartHooks: false,
    });
    state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    expect(state.phase).toBe('PLAYER_TURN');
    expect(state.activeProblem).not.toBeNull();
    expect(state.lockedProblemSeed).not.toBeNull();

    const record = serializeBattleStateToActiveRun({
      state,
      checkpointKind: 'TURN_BOUNDARY',
      savedAtMs: 1_750_000_000_000,
      runicGoldEarned: 340,
      remainingRedraws: 1,
      maxRerolls: 2,
      maxSkips: 2,
    });
    expect(isValidActiveRunRecord(record)).toBe(true);

    const service = new SaveService({ idbFactory: null });
    await service.saveActiveRun(record);
    const reloaded = await service.loadActiveRun();
    expect(reloaded).toEqual(record);

    const resumed = resumeBattleStateFromActiveRun({
      record: reloaded!,
      heroTemplate: built.combatant,
      enemyTemplate: createBossTemplate(),
    });

    expect(resumed.phase).toBe('PLAYER_TURN');
    expect(resumed.activeProblem).toEqual(state.activeProblem);
    expect(resumed.lockedProblemSeed).toBe(state.lockedProblemSeed);
    expect(resumed.rngState).toBe(state.rngState);
    expect(resumed.activeActorId).toBe(state.activeActorId);
    expect(resumed.lastActorId).toBe(state.lastActorId);
    expect(resumed.consecutiveActorTurns).toBe(state.consecutiveActorTurns);
    expect(resumed.queuedBonusTurnActorId).toBe(state.queuedBonusTurnActorId);
    expect(resumed.previousTurnWasHeresy).toBe(state.previousTurnWasHeresy);
    expect(resumed.activeVerbs).toEqual(state.activeVerbs);

    expect(resumed.player.ownedSigils).toEqual(state.player.ownedSigils);
    expect(resumed.player.cleanSolveCount).toBe(state.player.cleanSolveCount);
    expect(resumed.player.cleanSolveStreak).toBe(state.player.cleanSolveStreak);
    expect(resumed.player.playerTurnCount).toBe(state.player.playerTurnCount);
    expect(resumed.player.previousWeaponSlot).toBe(state.player.previousWeaponSlot);
    expect(resumed.player.switchedWeaponThisTurn).toBe(state.player.switchedWeaponThisTurn);
    expect(resumed.player.hardCcCooldownTurns).toBe(state.player.hardCcCooldownTurns);
    expect(resumed.player.momentumStacks).toBe(state.player.momentumStacks);
    expect(resumed.player.bulwarkPrimed).toBe(state.player.bulwarkPrimed);
    expect(resumed.player.temperedMarrowBonus).toBe(state.player.temperedMarrowBonus);
    expect(resumed.player.axiomTriangles).toBe(state.player.axiomTriangles);
    expect(resumed.player.invulnerableTurns).toBe(state.player.invulnerableTurns);
    expect(resumed.player.crownUsed).toBe(true);
    expect(resumed.player.haltingSealUsed).toBe(true);
    expect(resumed.player.lastRitesCharges).toBe(0);
    expect(resumed.player.lastRitesSpent).toBe(true);
    expect(resumed.player.crucibleUsed).toBe(true);
    expect(resumed.player.crucibleDmgTurns).toBe(2);
    expect(resumed.player.cinderVesselStored).toBe(19);
    expect(resumed.player.quicksilverNextSolveBonus).toBe(true);
    expect(resumed.player.rerolledThisTurn).toBe(state.player.rerolledThisTurn);
    expect(resumed.player.waveStartHooksApplied).toBe(true);
    expect(resumed.player.goldenWardHits).toBe(state.player.goldenWardHits);
    expect(resumed.player.battleStartShield).toBe(state.player.battleStartShield);
    expect(resumed.player.battleStartAgility).toBe(state.player.battleStartAgility);
    expect(resumed.player.shieldGainPct).toBe(state.player.shieldGainPct);
    expect(resumed.player.dodgeCapBonus).toBe(state.player.dodgeCapBonus);
    expect(resumed.player.critLifestealRatio).toBe(state.player.critLifestealRatio);
    expect(resumed.player.extraCritWindow).toBe(state.player.extraCritWindow);
    expect(resumed.player.extraHeresyChance).toBe(state.player.extraHeresyChance);
    expect(resumed.player.archHeresyChance).toBe(state.player.archHeresyChance);

    expect(resumed.enemy.pendingGuardRefill).toBe(true);
    expect(resumed.enemy.lastMoveId).toBe(MOVE_PRIMITIVES.rendingCleave.id);
    expect(resumed.enemy.chargingUltimate).toBe(true);
    expect(resumed.enemy.statuses).toEqual(state.enemy.statuses);

    const originalDot = resolveDotTick(state.enemy, state.edictIds, { opponent: state.player });
    const resumedDot = resolveDotTick(resumed.enemy, resumed.edictIds, { opponent: resumed.player });
    expect(resumedDot.resolution).toEqual(originalDot.resolution);
    expect(resumedDot.unit.hp).toBe(originalDot.unit.hp);
    expect(resumedDot.unit.shield).toBe(originalDot.unit.shield);
  });

  it('prevents Save & Quit save-scumming across repeated reloads, Reroll, and Halting Seal while giving a fresh solve clock', async () => {
    const built = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { covenant_grimoire_1: 1 },
      relicIds: ['oracles_halting_seal'],
      edictIds: [],
    });
    const boss = createBossTemplate();
    const service = new SaveService({ idbFactory: null });

    let st = createBattleState({
      phase: 'WEAPON_SWAP',
      realm: 'NETHERCORE',
      difficulty: 'HARD',
      wave: 12,
      rngSeed: 777_888,
      player: built.combatant,
      enemy: boss,
      activeActorId: built.combatant.id,
      activeVerbs: { rerolls: 2, skips: 1 },
    });
    st = dispatch(st, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const lockedBeforeSave = st.activeProblem!;

    for (let reload = 0; reload < 4; reload += 1) {
      const snap = serializeBattleStateToActiveRun({
        state: st,
        checkpointKind: 'TURN_BOUNDARY',
        savedAtMs: 1_750_000_000_000 + reload * 1000,
        runicGoldEarned: 80,
        remainingRedraws: 2,
        maxRerolls: 2,
        maxSkips: 1,
      });
      await service.saveActiveRun(snap);
      const loaded = await service.loadActiveRun();
      st = resumeBattleStateFromActiveRun({
        record: loaded!,
        heroTemplate: built.combatant,
        enemyTemplate: createBossTemplate(),
      });
      expect(st.activeProblem).toEqual(lockedBeforeSave);
    }

    const afterSeal = dispatch(st, {
      type: 'SUBMIT_SOLVE',
      rawInput: '',
      elapsedSec: 99,
      timedOut: true,
    }).nextState;
    expect(afterSeal.player.haltingSealUsed).toBe(true);
    const sealProblem = afterSeal.activeProblem!;
    expect(sealProblem.dedupKey).not.toBe(lockedBeforeSave.dedupKey);

    const postSealSnap = serializeBattleStateToActiveRun({
      state: afterSeal,
      checkpointKind: 'TURN_BOUNDARY',
      savedAtMs: 1_750_000_010_000,
      runicGoldEarned: 80,
      remainingRedraws: 2,
      maxRerolls: 2,
      maxSkips: 1,
    });
    await service.saveActiveRun(postSealSnap);
    const resumedAfterSeal = resumeBattleStateFromActiveRun({
      record: (await service.loadActiveRun())!,
      heroTemplate: built.combatant,
      enemyTemplate: createBossTemplate(),
    });
    expect(resumedAfterSeal.activeProblem).toEqual(sealProblem);
    expect(resumedAfterSeal.player.haltingSealUsed).toBe(true);

    const freshClockCrit = dispatch(resumedAfterSeal, {
      type: 'SUBMIT_SOLVE',
      rawInput: sealProblem.expectedRaw,
      elapsedSec: 0.5,
    });
    expect(freshClockCrit.nextState.pendingResolution?.resolution.verdict).toBe('CRIT');

    const uninterruptedCrit = dispatch(afterSeal, {
      type: 'SUBMIT_SOLVE',
      rawInput: sealProblem.expectedRaw,
      elapsedSec: 0.5,
    });
    expect(freshClockCrit.nextState.pendingResolution?.resolution).toEqual(
      uninterruptedCrit.nextState.pendingResolution?.resolution,
    );
  });

  it('serializes maxGuardStacks losslessly (incl. Edict of Titans) and cross-checks sigilIds vs ownedSigils cardinality in isValidActiveRunRecord', async () => {
    const built = buildHeroFromLoadout({
      classId: 'vagrant_bladesman',
      ownedSigils: { iron_edge: 2, whetstone: 1 },
      relicIds: [],
      edictIds: ['edict_of_titans'],
    });
    const baseBoss = createBossTemplate();
    const state = createBattleState({
      phase: 'TURN_STEP',
      realm: 'OVERWORLD',
      difficulty: 'MEDIUM',
      wave: 10,
      rngSeed: 555_123,
      edictIds: ['edict_of_titans'],
      player: built.combatant,
      enemy: baseBoss,
    });
    expect(state.enemy.maxGuardStacks).toBe(8);

    const record = serializeBattleStateToActiveRun({
      state,
      checkpointKind: 'TURN_BOUNDARY',
      savedAtMs: 1_750_000_050_000,
      runicGoldEarned: 150,
      remainingRedraws: 2,
      maxRerolls: 1,
      maxSkips: 1,
    });
    expect(record.enemy?.maxGuardStacks).toBe(8);
    expect(record.sigilIds).toEqual(['iron_edge', 'iron_edge', 'whetstone']);
    expect(isValidActiveRunRecord(record)).toBe(true);

    const resumed = resumeBattleStateFromActiveRun({
      record,
      heroTemplate: built.combatant,
      enemyTemplate: createBossTemplate(),
    });
    expect(resumed.enemy.maxGuardStacks).toBe(8);

    const badGuardExceedsMax = {
      ...record,
      enemy: { ...record.enemy!, guardStacks: 9, maxGuardStacks: 8 },
    };
    expect(isValidActiveRunRecord(badGuardExceedsMax)).toBe(false);

    const missingMaxGuard = structuredClone(record) as unknown as Record<string, unknown>;
    delete (missingMaxGuard['enemy'] as Record<string, unknown>)['maxGuardStacks'];
    expect(isValidActiveRunRecord(missingMaxGuard)).toBe(false);

    expect(
      isValidActiveRunRecord({ ...record, sigilIds: ['iron_edge', 'whetstone'] }),
    ).toBe(false);
    expect(
      isValidActiveRunRecord({
        ...record,
        sigilIds: ['iron_edge', 'iron_edge', 'whetstone', 'swift_boots'],
      }),
    ).toBe(false);
    expect(
      isValidActiveRunRecord({
        ...record,
        sigilIds: ['iron_edge', 'whetstone', 'whetstone'],
      }),
    ).toBe(false);
    expect(
      isValidActiveRunRecord({
        ...record,
        sigilIds: ['whetstone', 'iron_edge', 'iron_edge'],
      }),
    ).toBe(true);
  });
});
