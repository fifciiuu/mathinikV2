import { createBattleState } from '../core/combat/combat_factory.ts';
import type { OwnedSigilMap } from '../core/progression/sigil_draft.ts';
import type {
  BattlePhase,
  BattleState,
  Combatant,
  EdictId,
  StatusInstance,
} from '../core/types.ts';
import {
  SCHEMA_VERSION,
  isPlainObject,
  type ActiveRunRecord,
  type PendingDraftSnapshot,
  type RunCheckpointKind,
  type SerializedCombatantSnapshot,
  type SerializedStatusEntry,
} from './save_schema.ts';

export function serializeOwnedSigils(owned: OwnedSigilMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of Object.keys(owned).sort()) {
    const raw = owned[key];
    if (typeof raw === 'number' && Number.isFinite(raw) && Math.floor(raw) > 0) {
      out[key] = Math.floor(raw);
    }
  }
  return out;
}

export function deserializeOwnedSigils(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key.length > 0 && typeof val === 'number' && Number.isFinite(val) && Math.floor(val) > 0) {
      out[key] = Math.floor(val);
    }
  }
  return out;
}

export function serializeStatusEntry(entry: StatusInstance): SerializedStatusEntry {
  return {
    id: entry.id,
    stacks: entry.stacks,
    remainingTurns: entry.remainingTurns,
    sourceAtk: entry.sourceAtk,
    sourceRole: entry.sourceRole,
    flatDamagePerStack: entry.flatDamagePerStack,
    hasCovenant: entry.hasCovenant,
  };
}

export function deserializeStatusEntry(entry: SerializedStatusEntry): StatusInstance {
  return {
    id: entry.id,
    stacks: entry.stacks,
    remainingTurns: entry.remainingTurns,
    sourceAtk: entry.sourceAtk,
    sourceRole: entry.sourceRole,
    flatDamagePerStack: entry.flatDamagePerStack,
    hasCovenant: entry.hasCovenant,
  };
}

export function serializeCombatantSnapshot(unit: Combatant): SerializedCombatantSnapshot {
  return {
    id: unit.id,
    hp: unit.hp,
    maxHp: unit.maxHp,
    shield: unit.shield,
    tempo: unit.tempo,
    guard: unit.guard,
    guardStacks: unit.guardStacks,
    maxGuardStacks: unit.maxGuardStacks,
    staggered: unit.staggered,
    pendingGuardRefill: unit.pendingGuardRefill,
    agility: unit.agility,
    combo: unit.combo,
    cleanSolveCount: unit.cleanSolveCount,
    activeWeaponSlot: unit.activeWeaponSlot,
    previousWeaponSlot: unit.previousWeaponSlot,
    consecutiveWeaponTurns: unit.consecutiveWeaponTurns,
    switchedWeaponThisTurn: unit.switchedWeaponThisTurn,
    hardCcCooldownTurns: unit.hardCcCooldownTurns,
    momentumStacks: unit.momentumStacks,
    bulwarkPrimed: unit.bulwarkPrimed,
    temperedMarrowBonus: unit.temperedMarrowBonus,
    axiomTriangles: unit.axiomTriangles,
    invulnerableTurns: unit.invulnerableTurns,
    lastMoveId: unit.lastMoveId,
    ultimateCounter: unit.ultimateCounter,
    chargingUltimate: unit.chargingUltimate,
    crownUsed: unit.crownUsed,
    haltingSealUsed: unit.haltingSealUsed,
    lastRitesCharges: unit.lastRitesCharges,
    lastRitesSpent: unit.lastRitesSpent,
    crucibleUsed: unit.crucibleUsed,
    ownedSigils: serializeOwnedSigils(unit.ownedSigils),
    battleStartShield: unit.battleStartShield,
    battleStartAgility: unit.battleStartAgility,
    shieldGainPct: unit.shieldGainPct,
    dodgeCapBonus: unit.dodgeCapBonus,
    critLifestealRatio: unit.critLifestealRatio,
    extraCritWindow: unit.extraCritWindow,
    extraHeresyChance: unit.extraHeresyChance,
    archHeresyChance: unit.archHeresyChance,
    cleanSolveStreak: unit.cleanSolveStreak,
    playerTurnCount: unit.playerTurnCount,
    cinderVesselStored: unit.cinderVesselStored,
    quicksilverNextSolveBonus: unit.quicksilverNextSolveBonus,
    rerolledThisTurn: unit.rerolledThisTurn,
    crucibleDmgTurns: unit.crucibleDmgTurns,
    waveStartHooksApplied: unit.waveStartHooksApplied,
    goldenWardHits: unit.goldenWardHits,
    statuses: unit.statuses.map(serializeStatusEntry),
  };
}

export function hydrateCombatantSnapshot(
  template: Combatant,
  snap: SerializedCombatantSnapshot,
): Combatant {
  return {
    ...template,
    id: snap.id,
    hp: snap.hp,
    maxHp: snap.maxHp,
    shield: snap.shield,
    tempo: snap.tempo,
    guard: snap.guard,
    guardStacks: snap.guardStacks,
    maxGuardStacks: snap.maxGuardStacks,
    staggered: snap.staggered,
    pendingGuardRefill: snap.pendingGuardRefill,
    agility: snap.agility,
    combo: snap.combo,
    cleanSolveCount: snap.cleanSolveCount,
    activeWeaponSlot: snap.activeWeaponSlot,
    previousWeaponSlot: snap.previousWeaponSlot,
    consecutiveWeaponTurns: snap.consecutiveWeaponTurns,
    switchedWeaponThisTurn: snap.switchedWeaponThisTurn,
    hardCcCooldownTurns: snap.hardCcCooldownTurns,
    momentumStacks: snap.momentumStacks,
    bulwarkPrimed: snap.bulwarkPrimed,
    temperedMarrowBonus: snap.temperedMarrowBonus,
    axiomTriangles: snap.axiomTriangles,
    invulnerableTurns: snap.invulnerableTurns,
    lastMoveId: snap.lastMoveId,
    ultimateCounter: snap.ultimateCounter,
    chargingUltimate: snap.chargingUltimate,
    crownUsed: snap.crownUsed,
    haltingSealUsed: snap.haltingSealUsed,
    lastRitesCharges: snap.lastRitesCharges,
    lastRitesSpent: snap.lastRitesSpent,
    crucibleUsed: snap.crucibleUsed,
    ownedSigils: deserializeOwnedSigils(snap.ownedSigils),
    battleStartShield: snap.battleStartShield,
    battleStartAgility: snap.battleStartAgility,
    shieldGainPct: snap.shieldGainPct,
    dodgeCapBonus: snap.dodgeCapBonus,
    critLifestealRatio: snap.critLifestealRatio,
    extraCritWindow: snap.extraCritWindow,
    extraHeresyChance: snap.extraHeresyChance,
    archHeresyChance: snap.archHeresyChance,
    cleanSolveStreak: snap.cleanSolveStreak,
    playerTurnCount: snap.playerTurnCount,
    cinderVesselStored: snap.cinderVesselStored,
    quicksilverNextSolveBonus: snap.quicksilverNextSolveBonus,
    rerolledThisTurn: snap.rerolledThisTurn,
    crucibleDmgTurns: snap.crucibleDmgTurns,
    waveStartHooksApplied: snap.waveStartHooksApplied,
    goldenWardHits: snap.goldenWardHits,
    statuses: snap.statuses.map(deserializeStatusEntry),
  };
}

export interface SerializeActiveRunInput {
  readonly state: BattleState;
  readonly checkpointKind: RunCheckpointKind;
  readonly savedAtMs: number;
  readonly runicGoldEarned: number;
  readonly remainingRedraws: number;
  readonly maxRerolls: number;
  readonly maxSkips: number;
  readonly pendingDraft?: PendingDraftSnapshot | null | undefined;
}

export function serializeBattleStateToActiveRun(input: SerializeActiveRunInput): ActiveRunRecord {
  const { state } = input;
  const ownedSigils = serializeOwnedSigils(state.player.ownedSigils);
  const sigilIds: string[] = [];
  for (const [id, count] of Object.entries(ownedSigils)) {
    for (let i = 0; i < count; i += 1) sigilIds.push(id);
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    checkpointKind: input.checkpointKind,
    savedAtMs: input.savedAtMs,
    realm: state.realm,
    difficulty: state.difficulty,
    classId: state.player.classId ?? 'vagrant_bladesman',
    edictIds: [...state.edictIds],
    wave: state.wave,
    isEndless: state.isEndless,
    turnNumber: state.turnNumber,
    rngState: state.rngState >>> 0,
    runicGoldEarned: input.runicGoldEarned,
    sigilIds,
    ownedSigils,
    relicIds: [...state.player.relicIds],
    remainingRedraws: input.remainingRedraws,
    activeVerbs: {
      rerolls: state.activeVerbs.rerolls,
      skips: state.activeVerbs.skips,
    },
    maxRerolls: input.maxRerolls,
    maxSkips: input.maxSkips,
    activeActorId: state.activeActorId,
    lastActorId: state.lastActorId,
    consecutiveActorTurns: state.consecutiveActorTurns,
    queuedBonusTurnActorId: state.queuedBonusTurnActorId,
    previousTurnWasHeresy: state.previousTurnWasHeresy,
    lockedProblemSeed: state.lockedProblemSeed,
    problemHistoryKeys: [...state.problemHistory],
    hero: serializeCombatantSnapshot(state.player),
    enemy: input.checkpointKind === 'TURN_BOUNDARY' ? serializeCombatantSnapshot(state.enemy) : null,
    pendingDraft: input.pendingDraft ?? null,
  };
}

export function resumeBattleStateFromActiveRun(input: {
  readonly record: ActiveRunRecord;
  readonly heroTemplate: Combatant;
  readonly enemyTemplate: Combatant;
}): BattleState {
  const { record } = input;
  const player = hydrateCombatantSnapshot(input.heroTemplate, record.hero);
  const enemy = record.enemy
    ? hydrateCombatantSnapshot(input.enemyTemplate, record.enemy)
    : input.enemyTemplate;

  const phase: BattlePhase =
    record.checkpointKind === 'WAVE_VICTORY'
      ? 'REWARD_MODAL'
      : record.checkpointKind === 'CORRIDOR_ENTRY'
        ? 'CORRIDOR'
        : record.lockedProblemSeed !== null
          ? 'PLAYER_TURN'
          : 'TURN_STEP';

  return createBattleState({
    phase,
    realm: record.realm,
    difficulty: record.difficulty,
    wave: record.wave,
    isEndless: record.isEndless,
    turnNumber: record.turnNumber,
    rngSeed: record.rngState,
    edictIds: record.edictIds as EdictId[],
    player,
    enemy,
    activeActorId: record.activeActorId,
    lastActorId: record.lastActorId,
    consecutiveActorTurns: record.consecutiveActorTurns,
    queuedBonusTurnActorId: record.queuedBonusTurnActorId,
    problemHistory: [...record.problemHistoryKeys],
    previousTurnWasHeresy: record.previousTurnWasHeresy,
    lockedProblemSeed: record.lockedProblemSeed,
    activeVerbs: {
      rerolls: record.activeVerbs.rerolls,
      skips: record.activeVerbs.skips,
    },
    applyWaveStartHooks: false,
  });
}
