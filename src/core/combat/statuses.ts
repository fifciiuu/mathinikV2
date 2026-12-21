import type { SeededRng } from '../rng.ts';
import type { EdictId } from '../types.ts';
import {
  ALL_STATUS_IDS,
  CRIT_BUFF_IDS,
  type Combatant,
  type CombatantRole,
  type CritBuffId,
  type CritBuffRollResult,
  type HardCcId,
  type StatusId,
  type StatusInstance,
} from './combat_types.ts';
import { applyShieldGain } from './damage.ts';
import {
  DOT_TICK_EXECUTION_ORDER,
  FUSION_PRIORITY_RECIPE,
  resolveDotTick,
  type DotTickOutcome,
} from './dot_tick.ts';

export {
  DOT_TICK_EXECUTION_ORDER,
  FUSION_PRIORITY_RECIPE,
  resolveDotTick,
  type DotTickOutcome,
};

export type StatusCategory = 'BASE_DOT' | 'FUSION' | 'HARD_CC' | 'DEBUFF' | 'CRIT_BUFF';
export type StatusDecayPhase = 'DOT_TICK' | 'TURN_END' | 'ON_SKIP' | 'INSTANT';

export interface StatusDefinition {
  readonly id: StatusId;
  readonly name: string;
  readonly category: StatusCategory;
  readonly defaultDurationTurns: number;
  readonly baseMaxStacks: number;
  readonly covenantMaxStacks: number;
  readonly decayPhase: StatusDecayPhase;
}

function defineStatus(
  id: StatusId,
  name: string,
  category: StatusCategory,
  defaultDurationTurns: number,
  baseMaxStacks: number,
  covenantMaxStacks: number,
  decayPhase: StatusDecayPhase,
): StatusDefinition {
  return {
    id,
    name,
    category,
    defaultDurationTurns,
    baseMaxStacks,
    covenantMaxStacks,
    decayPhase,
  };
}

export const STATUS_DEFINITIONS: Readonly<Record<StatusId, StatusDefinition>> = {
  blaze: defineStatus('blaze', 'Blaze', 'BASE_DOT', 3, 3, 5, 'DOT_TICK'),
  bleed: defineStatus('bleed', 'Bleed', 'BASE_DOT', 3, 3, 5, 'DOT_TICK'),
  poison: defineStatus('poison', 'Poison', 'BASE_DOT', 3, 3, 5, 'DOT_TICK'),
  blight: defineStatus('blight', 'Blight', 'BASE_DOT', 3, 3, 5, 'DOT_TICK'),
  hellfire: defineStatus('hellfire', 'Hellfire', 'FUSION', 0, 0, 0, 'INSTANT'),
  plagueburst: defineStatus('plagueburst', 'Plagueburst', 'FUSION', 2, 3, 5, 'DOT_TICK'),
  cauterize: defineStatus('cauterize', 'Cauterize', 'FUSION', 0, 0, 0, 'INSTANT'),
  brimstone: defineStatus('brimstone', 'Brimstone', 'FUSION', 0, 0, 0, 'INSTANT'),
  gangrene: defineStatus('gangrene', 'Gangrene', 'FUSION', 3, 1, 1, 'DOT_TICK'),
  venomblood: defineStatus('venomblood', 'Venomblood', 'FUSION', 3, 3, 5, 'DOT_TICK'),
  stun: defineStatus('stun', 'Stun', 'HARD_CC', 1, 1, 1, 'ON_SKIP'),
  slumber: defineStatus('slumber', 'Slumber', 'HARD_CC', 1, 1, 1, 'ON_SKIP'),
  torpor: defineStatus('torpor', 'Torpor', 'HARD_CC', 1, 1, 1, 'ON_SKIP'),
  branded: defineStatus('branded', 'Branded', 'DEBUFF', 3, 3, 3, 'TURN_END'),
  slow: defineStatus('slow', 'Slow', 'DEBUFF', 3, 3, 3, 'TURN_END'),
  weak: defineStatus('weak', 'Weak', 'DEBUFF', 3, 3, 3, 'TURN_END'),
  sunder: defineStatus('sunder', 'Sunder', 'DEBUFF', 3, 3, 3, 'TURN_END'),
  vulnerable: defineStatus('vulnerable', 'Vulnerable', 'DEBUFF', 3, 3, 3, 'TURN_END'),
  grievous: defineStatus('grievous', 'Grievous', 'DEBUFF', 3, 3, 3, 'TURN_END'),
  aegis: defineStatus('aegis', 'Aegis', 'CRIT_BUFF', 5, 1, 1, 'TURN_END'),
  haste: defineStatus('haste', 'Haste', 'CRIT_BUFF', 5, 1, 1, 'TURN_END'),
  empower: defineStatus('empower', 'Empower', 'CRIT_BUFF', 5, 1, 1, 'TURN_END'),
  fortify: defineStatus('fortify', 'Fortify', 'CRIT_BUFF', 5, 1, 1, 'TURN_END'),
  ward: defineStatus('ward', 'Ward', 'CRIT_BUFF', 5, 1, 1, 'TURN_END'),
  pierce: defineStatus('pierce', 'Pierce', 'CRIT_BUFF', 5, 1, 1, 'TURN_END'),
};

export const PLAYER_HARD_CC_COOLDOWN_TURNS = 3;
export const AEGIS_PROC_SHIELD = 10;

const CRIT_BUFF_SET: ReadonlySet<string> = new Set<string>(CRIT_BUFF_IDS);

export function getStatusInstance(unit: Combatant, id: StatusId): StatusInstance | undefined {
  return unit.statuses.find((s) => s.id === id);
}

export function getStatusStacks(unit: Combatant, id: StatusId): number {
  return getStatusInstance(unit, id)?.stacks ?? 0;
}

export function hasStatus(unit: Combatant, id: StatusId): boolean {
  return getStatusStacks(unit, id) > 0;
}

export function isInDesperation(unit: Combatant): boolean {
  return unit.role === 'PURSUER' && unit.hp > 0 && unit.hp <= unit.maxHp * 0.3;
}

function upsertStatusEntry(
  statuses: readonly StatusInstance[],
  nextEntry: StatusInstance,
  maxStacks: number,
): StatusInstance[] {
  const clampedStacks = Math.min(maxStacks, Math.max(1, nextEntry.stacks));
  const idx = statuses.findIndex((s) => s.id === nextEntry.id);
  if (idx === -1) {
    return [...statuses, { ...nextEntry, stacks: clampedStacks }];
  }
  const existing = statuses[idx]!;
  const copy = [...statuses];
  copy[idx] = {
    id: existing.id,
    stacks: Math.min(maxStacks, existing.stacks + nextEntry.stacks),
    remainingTurns: Math.max(existing.remainingTurns, nextEntry.remainingTurns),
    sourceAtk: Math.max(existing.sourceAtk, nextEntry.sourceAtk),
    sourceRole: nextEntry.sourceRole,
    flatDamagePerStack:
      nextEntry.flatDamagePerStack > 0 ? nextEntry.flatDamagePerStack : existing.flatDamagePerStack,
    hasCovenant: existing.hasCovenant || nextEntry.hasCovenant,
  };
  return copy;
}

export interface StatusApplyOptions {
  readonly stacks?: number | undefined;
  readonly durationTurns?: number | undefined;
  readonly sourceAtk?: number | undefined;
  readonly sourceRole?: CombatantRole | undefined;
  readonly flatDamagePerStack?: number | undefined;
  readonly hasCovenant?: boolean | undefined;
  readonly edictIds?: readonly EdictId[] | undefined;
}

export interface StatusApplyResult {
  readonly unit: Combatant;
  readonly appliedStatus: StatusId | null;
  readonly blockedByCooldown: boolean;
  readonly convertedByDesperation: boolean;
  readonly tempoDelayApplied: number;
  readonly shieldShredded: number;
}

function makeApplyResult(
  unit: Combatant,
  appliedStatus: StatusId | null,
  overrides?: Partial<StatusApplyResult>,
): StatusApplyResult {
  return {
    unit,
    appliedStatus,
    blockedByCooldown: false,
    convertedByDesperation: false,
    tempoDelayApplied: 0,
    shieldShredded: 0,
    ...overrides,
  };
}

export function applyStatus(
  unit: Combatant,
  id: StatusId,
  options?: StatusApplyOptions,
): StatusApplyResult {
  const def = STATUS_DEFINITIONS[id];
  if (def.decayPhase === 'INSTANT') return makeApplyResult(unit, null);

  const stacks = Math.max(1, Math.round(options?.stacks ?? 1));
  const durationTurns = Math.max(1, Math.round(options?.durationTurns ?? def.defaultDurationTurns));
  const sourceAtk = Math.max(0, options?.sourceAtk ?? 0);
  const sourceRole = options?.sourceRole ?? 'HERO';
  const flatDamagePerStack = Math.max(0, options?.flatDamagePerStack ?? 0);
  const hasCovenant = options?.hasCovenant ?? false;

  if (def.category === 'HARD_CC') {
    if (isInDesperation(unit)) {
      const shred = Math.round(unit.shield * 0.2);
      return makeApplyResult(
        {
          ...unit,
          tempo: Math.max(0, unit.tempo + 20),
          shield: Math.max(0, unit.shield - shred),
        },
        null,
        { convertedByDesperation: true, tempoDelayApplied: 20, shieldShredded: shred },
      );
    }

    if (unit.role === 'HERO' && unit.hardCcCooldownTurns > 0) {
      return makeApplyResult(unit, null, { blockedByCooldown: true });
    }

    const synthesizesTorpor =
      id === 'torpor' ||
      (id === 'stun' && hasStatus(unit, 'slumber')) ||
      (id === 'slumber' && hasStatus(unit, 'stun'));

    if (synthesizesTorpor) {
      const shieldShredded = unit.shield;
      const purged = unit.statuses.filter(
        (s) => s.id !== 'stun' && s.id !== 'slumber' && s.id !== 'torpor' && !CRIT_BUFF_SET.has(s.id),
      );
      const torporEntry: StatusInstance = {
        id: 'torpor',
        stacks: 1,
        remainingTurns: 1,
        sourceAtk,
        sourceRole,
        flatDamagePerStack: 0,
        hasCovenant: false,
      };
      return makeApplyResult(
        {
          ...unit,
          shield: 0,
          bulwarkPrimed: false,
          tempo: Math.max(0, unit.tempo + 30),
          statuses: [...purged, torporEntry],
          hardCcCooldownTurns:
            unit.role === 'HERO' ? PLAYER_HARD_CC_COOLDOWN_TURNS : unit.hardCcCooldownTurns,
        },
        'torpor',
        { tempoDelayApplied: 30, shieldShredded },
      );
    }

    if (hasStatus(unit, 'torpor')) return makeApplyResult(unit, 'torpor');

    const ccEntry: StatusInstance = {
      id,
      stacks: 1,
      remainingTurns: 1,
      sourceAtk,
      sourceRole,
      flatDamagePerStack: 0,
      hasCovenant: false,
    };
    return makeApplyResult(
      {
        ...unit,
        statuses: upsertStatusEntry(unit.statuses, ccEntry, 1),
        hardCcCooldownTurns:
          unit.role === 'HERO' ? PLAYER_HARD_CC_COOLDOWN_TURNS : unit.hardCcCooldownTurns,
      },
      id,
    );
  }

  const maxStacks = hasCovenant ? def.covenantMaxStacks : def.baseMaxStacks;
  const entry: StatusInstance = {
    id,
    stacks,
    remainingTurns: durationTurns,
    sourceAtk,
    sourceRole,
    flatDamagePerStack,
    hasCovenant,
  };
  let updated: Combatant = {
    ...unit,
    statuses: upsertStatusEntry(unit.statuses, entry, maxStacks),
  };
  if (id === 'aegis') {
    updated = applyShieldGain(updated, AEGIS_PROC_SHIELD, options?.edictIds ?? []).unit;
  }
  return makeApplyResult(updated, id);
}

export function applyHardCcBatch(
  unit: Combatant,
  ccIds: readonly HardCcId[],
  options?: StatusApplyOptions,
): StatusApplyResult {
  if (ccIds.length === 0) return makeApplyResult(unit, null);
  const hasTorpor = ccIds.includes('torpor') || (ccIds.includes('stun') && ccIds.includes('slumber'));
  return applyStatus(unit, hasTorpor ? 'torpor' : ccIds[0]!, options);
}

export function cleanseDebuffs(
  unit: Combatant,
  count = 1,
): { readonly unit: Combatant; readonly cleansed: readonly StatusId[] } {
  if (count <= 0) return { unit, cleansed: [] };
  const cleansed: StatusId[] = [];
  const kept: StatusInstance[] = [];

  for (const entry of unit.statuses) {
    const cat = STATUS_DEFINITIONS[entry.id].category;
    if (cat !== 'CRIT_BUFF' && cleansed.length < count) {
      cleansed.push(entry.id);
    } else {
      kept.push(entry);
    }
  }

  let nextUnit: Combatant = { ...unit, statuses: kept };
  if (cleansed.includes('gangrene') && nextUnit.pendingGuardRefill && nextUnit.maxGuardStacks > 0) {
    nextUnit = {
      ...nextUnit,
      guard: nextUnit.maxGuardStacks * 100,
      guardStacks: nextUnit.maxGuardStacks,
      pendingGuardRefill: false,
    };
  }
  return { unit: nextUnit, cleansed };
}

export function computeCritBuffProcChance(ownedCount: number): number {
  return ownedCount <= 0 ? 0 : Math.max(0, 0.5 - 0.05 * (ownedCount - 1));
}

export function rollPreHitCritBuffs(
  actor: Combatant,
  rng: SeededRng,
  edictIds: readonly EdictId[] = [],
): {
  readonly actor: Combatant;
  readonly result: CritBuffRollResult;
  readonly shieldGained: number;
} {
  const uniqueOwned: CritBuffId[] = [];
  for (const buffId of actor.ownedCritBuffs) {
    if (!uniqueOwned.includes(buffId)) uniqueOwned.push(buffId);
  }

  if (uniqueOwned.length === 0) {
    return {
      actor,
      result: { attempted: false, chance: 0, succeeded: false, appliedBuffs: [] },
      shieldGained: 0,
    };
  }

  const chance = computeCritBuffProcChance(uniqueOwned.length);
  if (!rng.chance(chance)) {
    return {
      actor,
      result: { attempted: true, chance, succeeded: false, appliedBuffs: [] },
      shieldGained: 0,
    };
  }

  let working = actor;
  const shieldBefore = actor.shield;
  for (const buffId of uniqueOwned) {
    working = applyStatus(working, buffId, {
      stacks: 1,
      durationTurns: 5,
      sourceAtk: actor.atk,
      sourceRole: actor.role,
      edictIds,
    }).unit;
  }

  return {
    actor: working,
    result: { attempted: true, chance, succeeded: true, appliedBuffs: uniqueOwned },
    shieldGained: Math.max(0, working.shield - shieldBefore),
  };
}

export function consumeTurnSkipHardCc(
  unit: Combatant,
): { readonly unit: Combatant; readonly skippedBy: HardCcId | null } {
  const activeCc: HardCcId | null = hasStatus(unit, 'torpor')
    ? 'torpor'
    : hasStatus(unit, 'stun')
      ? 'stun'
      : hasStatus(unit, 'slumber')
        ? 'slumber'
        : null;
  if (!activeCc) return { unit, skippedBy: null };
  return {
    unit: {
      ...unit,
      statuses: unit.statuses.filter(
        (s) => s.id !== 'stun' && s.id !== 'slumber' && s.id !== 'torpor',
      ),
    },
    skippedBy: activeCc,
  };
}

export function decayTurnEndStatuses(
  unit: Combatant,
  options?: { readonly skippedByHardCc?: boolean | undefined },
): Combatant {
  const nextStatuses = unit.statuses
    .map((s) =>
      STATUS_DEFINITIONS[s.id].decayPhase === 'TURN_END'
        ? { ...s, remainingTurns: s.remainingTurns - 1 }
        : s,
    )
    .filter((s) => s.remainingTurns > 0);

  const nextCcCooldown =
    unit.role === 'HERO' && !options?.skippedByHardCc
      ? Math.max(0, unit.hardCcCooldownTurns - 1)
      : unit.hardCcCooldownTurns;

  return {
    ...unit,
    statuses: nextStatuses,
    hardCcCooldownTurns: nextCcCooldown,
    invulnerableTurns: Math.max(0, unit.invulnerableTurns - 1),
  };
}

export function getAllRegisteredStatusIds(): readonly StatusId[] {
  return ALL_STATUS_IDS;
}
