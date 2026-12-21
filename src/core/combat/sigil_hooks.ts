import {
  ALL_SIGILS,
  COVENANT_IDS,
  COVENANT_SETS_BY_ID,
  type CovenantId,
  type SigilDefinition,
} from '../../data/sigils.ts';
import type { SeededRng } from '../rng.ts';
import type { EdictId } from '../types.ts';
import type {
  BaseDotId,
  Combatant,
  CritBuffId,
  DamageType,
  DotFusionId,
  StatusId,
} from './combat_types.ts';

export type SigilCountMap = Readonly<Record<string, number>>;

export interface StatusProcSpec {
  readonly sigilId: string;
  readonly stacksOwned: number;
  readonly statusId: StatusId;
  readonly chance: number;
}

export interface AggregatedSigilDeltas {
  readonly maxHp: number;
  readonly maxHpPct: number;
  readonly healOnPickup: number;
  readonly healOnWaveClear: number;
  readonly atk: number;
  readonly def: number;
  readonly res: number;
  readonly pen: number;
  readonly spd: number;
  readonly battleStartShield: number;
  readonly battleStartAgility: number;
  readonly additiveDmg: number;
  readonly critAdditiveDmg: number;
  readonly regularAdditiveDmg: number;
  readonly lifestealRatio: number;
  readonly critLifestealRatio: number;
  readonly shieldGainPct: number;
  readonly dodgeCapBonus: number;
  readonly extraCritWindow: number;
  readonly maxRerollBonus: number;
  readonly maxSkipBonus: number;
  readonly rerollNow: number;
  readonly skipNow: number;
  readonly extraRedraws: number;
  readonly critGuardBonus: number;
  readonly critTempoDelay: number;
  readonly extraHeresyChance: number;
  readonly archHeresyChance: number;
  readonly ownedCritBuffs: readonly CritBuffId[];
  readonly onSolveProcs: readonly StatusProcSpec[];
  readonly onCritProcs: readonly StatusProcSpec[];
  readonly onHeresyProcs: readonly StatusProcSpec[];
  readonly rerollRefillCadences: readonly { readonly everyBattles: number; readonly stacks: number }[];
  readonly skipRefillCadences: readonly { readonly everyBattles: number; readonly stacks: number }[];
}

const DOT_TO_COVENANT: Readonly<Record<BaseDotId, CovenantId>> = {
  blaze: 'inferno',
  bleed: 'flayer',
  poison: 'apothecary',
  blight: 'plaguebearer',
};

const DOT_TO_PIECE2_SIGIL: Readonly<Record<BaseDotId, string>> = {
  blaze: 'covenant_inferno_2',
  bleed: 'covenant_flayer_2',
  poison: 'covenant_apothecary_2',
  blight: 'covenant_plaguebearer_2',
};

const FUSION_PRIMERS: Readonly<Record<DotFusionId, readonly [BaseDotId, BaseDotId]>> = {
  hellfire: ['blaze', 'blight'],
  plagueburst: ['poison', 'blight'],
  cauterize: ['blaze', 'bleed'],
  brimstone: ['blaze', 'poison'],
  gangrene: ['bleed', 'blight'],
  venomblood: ['bleed', 'poison'],
};

const NON_DEBUFF_BUFF_IDS: ReadonlySet<StatusId> = new Set<StatusId>([
  'aegis',
  'haste',
  'empower',
  'fortify',
  'ward',
  'pierce',
]);

export function readSigilStacks(owned: SigilCountMap, sigilId: string): number {
  const raw = owned[sigilId];
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

export function getSigilStacks(unit: Combatant, sigilId: string): number {
  const count = readSigilStacks(unit.ownedSigils, sigilId);
  if (sigilId === 'asymptote' && unit.hasAsymptote) {
    return Math.max(1, count);
  }
  return count;
}

export function hasSigil(unit: Combatant, sigilId: string): boolean {
  return getSigilStacks(unit, sigilId) > 0;
}

export function isCovenantCompleteInMap(owned: SigilCountMap, covenantId: CovenantId): boolean {
  const pieces = COVENANT_SETS_BY_ID[covenantId].pieceIds;
  return (
    readSigilStacks(owned, pieces[0]) > 0 &&
    readSigilStacks(owned, pieces[1]) > 0 &&
    readSigilStacks(owned, pieces[2]) > 0
  );
}

export function hasCompletedCovenant(unit: Combatant, covenantId: CovenantId): boolean {
  if (covenantId === 'grimoire' && unit.hasGrimoireCovenant) {
    return true;
  }
  return isCovenantCompleteInMap(unit.ownedSigils, covenantId);
}

export function getCompletedCovenantsFromMap(owned: SigilCountMap): readonly CovenantId[] {
  const out: CovenantId[] = [];
  for (const covId of COVENANT_IDS) {
    if (isCovenantCompleteInMap(owned, covId)) out.push(covId);
  }
  return out;
}

export function hasDotCovenantForStatus(unit: Combatant, statusId: StatusId): boolean {
  if (
    statusId === 'blaze' ||
    statusId === 'bleed' ||
    statusId === 'poison' ||
    statusId === 'blight'
  ) {
    return hasCompletedCovenant(unit, DOT_TO_COVENANT[statusId]);
  }
  return false;
}

export function aggregateOwnedSigilDeltas(owned: SigilCountMap): AggregatedSigilDeltas {
  let maxHp = 0;
  let maxHpPct = 0;
  let healOnPickup = 0;
  let healOnWaveClear = 0;
  let atk = 0;
  let def = 0;
  let res = 0;
  let pen = 0;
  let spd = 0;
  let battleStartShield = 0;
  let battleStartAgility = 0;
  let additiveDmg = 0;
  let critAdditiveDmg = 0;
  let regularAdditiveDmg = 0;
  let lifestealRatio = 0;
  let critLifestealRatio = 0;
  let shieldGainPct = 0;
  let dodgeCapBonus = 0;
  let extraCritWindow = 0;
  let maxRerollBonus = 0;
  let maxSkipBonus = 0;
  let rerollNow = 0;
  let skipNow = 0;
  let extraRedraws = 0;
  let critGuardBonus = 0;
  let critTempoDelay = 0;
  let extraHeresyChance = 0;
  let archHeresyChance = 0;
  const ownedCritBuffs: CritBuffId[] = [];
  const onSolveProcs: StatusProcSpec[] = [];
  const onCritProcs: StatusProcSpec[] = [];
  const onHeresyProcs: StatusProcSpec[] = [];
  const rerollRefillCadences: { readonly everyBattles: number; readonly stacks: number }[] = [];
  const skipRefillCadences: { readonly everyBattles: number; readonly stacks: number }[] = [];

  for (const sigil of ALL_SIGILS) {
    const stacks = Math.min(sigil.maxStacks, readSigilStacks(owned, sigil.id));
    if (stacks <= 0) continue;
    const eff = sigil.effect;

    if (eff.maxHp) maxHp += eff.maxHp * stacks;
    if (eff.maxHpPct) maxHpPct += eff.maxHpPct * stacks;
    if (eff.healOnPickup) healOnPickup += eff.healOnPickup * stacks;
    if (eff.healOnWaveClear) healOnWaveClear += eff.healOnWaveClear * stacks;
    if (eff.atk) atk += eff.atk * stacks;
    if (eff.def) def += eff.def * stacks;
    if (eff.res) res += eff.res * stacks;
    if (eff.pen) pen += eff.pen * stacks;
    if (eff.spd) spd += eff.spd * stacks;
    if (eff.battleStartShield) battleStartShield += eff.battleStartShield * stacks;
    if (eff.battleStartAgility) battleStartAgility += eff.battleStartAgility * stacks;
    if (eff.additiveDmg) additiveDmg += eff.additiveDmg * stacks;
    if (eff.critAdditiveDmg) critAdditiveDmg += eff.critAdditiveDmg * stacks;
    if (eff.regularAdditiveDmg) regularAdditiveDmg += eff.regularAdditiveDmg * stacks;
    if (eff.lifestealRatio) lifestealRatio += eff.lifestealRatio * stacks;
    if (eff.critLifestealRatio) critLifestealRatio += eff.critLifestealRatio * stacks;
    if (eff.shieldGainPct) shieldGainPct += eff.shieldGainPct * stacks;
    if (eff.dodgeCapBonus) dodgeCapBonus += eff.dodgeCapBonus * stacks;
    if (eff.extraCritWindow) extraCritWindow += eff.extraCritWindow * stacks;
    if (eff.maxRerollBonus) maxRerollBonus += eff.maxRerollBonus * stacks;
    if (eff.maxSkipBonus) maxSkipBonus += eff.maxSkipBonus * stacks;
    if (eff.rerollNow) rerollNow += eff.rerollNow * stacks;
    if (eff.skipNow) skipNow += eff.skipNow * stacks;
    if (eff.extraRedraws) extraRedraws += eff.extraRedraws * stacks;
    if (eff.critGuardBonus) critGuardBonus += eff.critGuardBonus * stacks;
    if (eff.critTempoDelay) critTempoDelay += eff.critTempoDelay * stacks;
    if (eff.extraHeresyChance) extraHeresyChance += eff.extraHeresyChance * stacks;
    if (eff.archHeresyChance) archHeresyChance += eff.archHeresyChance * stacks;

    if (eff.critBuffUnlock && !ownedCritBuffs.includes(eff.critBuffUnlock)) {
      ownedCritBuffs.push(eff.critBuffUnlock);
    }
    if (eff.onSolveStatus) {
      onSolveProcs.push({
        sigilId: sigil.id,
        stacksOwned: stacks,
        statusId: eff.onSolveStatus.id,
        chance: eff.onSolveStatus.chance,
      });
    }
    if (eff.onCritStatus) {
      onCritProcs.push({
        sigilId: sigil.id,
        stacksOwned: stacks,
        statusId: eff.onCritStatus.id,
        chance: eff.onCritStatus.chance,
      });
    }
    if (eff.onHeresyStatus) {
      onHeresyProcs.push({
        sigilId: sigil.id,
        stacksOwned: stacks,
        statusId: eff.onHeresyStatus.id,
        chance: eff.onHeresyStatus.chance,
      });
    }
    if (eff.rerollRefillEveryBattles) {
      rerollRefillCadences.push({ everyBattles: eff.rerollRefillEveryBattles, stacks });
    }
    if (eff.skipRefillEveryBattles) {
      skipRefillCadences.push({ everyBattles: eff.skipRefillEveryBattles, stacks });
    }
  }

  return {
    maxHp,
    maxHpPct,
    healOnPickup,
    healOnWaveClear,
    atk,
    def,
    res,
    pen,
    spd,
    battleStartShield,
    battleStartAgility,
    additiveDmg,
    critAdditiveDmg,
    regularAdditiveDmg,
    lifestealRatio,
    critLifestealRatio,
    shieldGainPct,
    dodgeCapBonus,
    extraCritWindow,
    maxRerollBonus,
    maxSkipBonus,
    rerollNow,
    skipNow,
    extraRedraws,
    critGuardBonus,
    critTempoDelay,
    extraHeresyChance,
    archHeresyChance,
    ownedCritBuffs,
    onSolveProcs,
    onCritProcs,
    onHeresyProcs,
    rerollRefillCadences,
    skipRefillCadences,
  };
}

export function computeSingleSigilPickupHeal(
  sigil: SigilDefinition,
  edictIds: readonly EdictId[] = [],
): number {
  const raw = sigil.effect.healOnPickup ?? 0;
  if (raw <= 0) return 0;
  const mult = edictIds.includes('fleet_footwork') ? 0.65 : 1.0;
  return Math.max(0, Math.round(raw * mult));
}

export function isUnitDebuffed(unit: Combatant): boolean {
  return unit.statuses.some((s) => s.stacks > 0 && !NON_DEBUFF_BUFF_IDS.has(s.id));
}

export function cleanseDebuffsOnUnit(
  unit: Combatant,
  count = 1,
): { readonly unit: Combatant; readonly cleansed: readonly StatusId[] } {
  if (count <= 0) return { unit, cleansed: [] };
  const cleansed: StatusId[] = [];
  const kept = [];

  for (const entry of unit.statuses) {
    if (!NON_DEBUFF_BUFF_IDS.has(entry.id) && cleansed.length < count) {
      cleansed.push(entry.id);
    } else {
      kept.push(entry);
    }
  }

  if (cleansed.length === 0) return { unit, cleansed };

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

export function computeBloodrushBonus(actor: Combatant): number {
  if (!hasSigil(actor, 'bloodrush') || actor.maxHp <= 0) return 0;
  const missingRatio = Math.max(0, (actor.maxHp - actor.hp) / actor.maxHp);
  const steps = Math.floor(missingRatio * 50 + 1e-9);
  return Math.min(0.4, Math.max(0, steps * 0.01));
}

export interface SigilAdditiveDamageContext {
  readonly actor: Combatant;
  readonly target: Combatant;
  readonly damageType: DamageType;
  readonly isHeresy: boolean;
}

export function computeSigilDynamicAdditiveBonus(ctx: SigilAdditiveDamageContext): number {
  const { actor, target, damageType, isHeresy } = ctx;
  const agg = aggregateOwnedSigilDeltas(actor.ownedSigils);
  let sum = 0;

  if (hasCompletedCovenant(actor, 'lantern') && actor.shield > 0) sum += 0.15;
  if (actor.quicksilverNextSolveBonus && hasCompletedCovenant(actor, 'quicksilver')) sum += 0.25;
  if (
    hasCompletedCovenant(actor, 'axiom') &&
    actor.cleanSolveStreak > 0 &&
    actor.cleanSolveStreak % 3 === 0
  ) {
    sum += 0.3;
  }
  if (actor.crucibleDmgTurns > 0) sum += 0.2;
  if (hasSigil(actor, 'covenant_eclipse_1') && isUnitDebuffed(target)) sum += 0.15;
  if (hasSigil(actor, 'covenant_eclipse_3') && isHeresy) sum += 0.12;
  if (actor.rerolledThisTurn && hasCompletedCovenant(actor, 'grimoire')) sum += 0.2;
  if (
    hasCompletedCovenant(actor, 'flayer') &&
    (damageType === 'PHYSICAL' || damageType === 'TRUE') &&
    target.statuses.some((s) => s.id === 'bleed' && s.stacks > 0)
  ) {
    sum += 0.15;
  }
  if (
    hasCompletedCovenant(actor, 'hourglass') &&
    target.statuses.some((s) => s.id === 'slow' && s.stacks > 0)
  ) {
    sum += 0.2;
  }
  if (target.rank === 'REGULAR' && agg.regularAdditiveDmg > 0) {
    sum += agg.regularAdditiveDmg;
  }
  if (hasSigil(actor, 'bloodrush')) {
    sum += computeBloodrushBonus(actor);
  }
  if (target.staggered && hasSigil(actor, 'chain_shatter')) {
    sum += 0.2;
  }

  return sum;
}

export function computeSigilBonusGuardDamage(
  actor: Combatant,
  target: Combatant,
  isCrit: boolean,
): number {
  const isMilestone =
    target.rank === 'TITAN' || target.rank === 'CHAMPION' || target.rank === 'PINNACLE';
  if (!isMilestone) return 0;

  let bonus = 0;
  if (
    hasCompletedCovenant(actor, 'axiom') &&
    actor.cleanSolveStreak > 0 &&
    actor.cleanSolveStreak % 3 === 0
  ) {
    bonus += 25;
  }
  if (isCrit) {
    bonus += aggregateOwnedSigilDeltas(actor.ownedSigils).critGuardBonus;
  }
  return bonus;
}

export function computeSigilCritTempoDelay(actor: Combatant): number {
  return aggregateOwnedSigilDeltas(actor.ownedSigils).critTempoDelay;
}

export interface RolledSigilStatusSpec {
  readonly id: StatusId;
  readonly stacks: number;
  readonly durationTurns?: number | undefined;
}

export function rollSigilStrikeStatuses(
  actor: Combatant,
  isCrit: boolean,
  isHeresy: boolean,
  rng: SeededRng,
): readonly RolledSigilStatusSpec[] {
  const agg = aggregateOwnedSigilDeltas(actor.ownedSigils);
  const rolled: RolledSigilStatusSpec[] = [];

  for (const proc of agg.onSolveProcs) {
    for (let i = 0; i < proc.stacksOwned; i += 1) {
      if (proc.chance >= 1 || rng.chance(proc.chance)) {
        rolled.push({ id: proc.statusId, stacks: 1 });
      }
    }
  }

  if (isCrit) {
    for (const proc of agg.onCritProcs) {
      for (let i = 0; i < proc.stacksOwned; i += 1) {
        if (proc.chance >= 1 || rng.chance(proc.chance)) {
          rolled.push({ id: proc.statusId, stacks: 1 });
        }
      }
    }
  }

  if (isHeresy) {
    for (const proc of agg.onHeresyProcs) {
      for (let i = 0; i < proc.stacksOwned; i += 1) {
        if (proc.chance >= 1 || rng.chance(proc.chance)) {
          rolled.push({ id: proc.statusId, stacks: 1 });
        }
      }
    }
    if (hasCompletedCovenant(actor, 'eclipse')) {
      rolled.push({ id: 'weak', stacks: 1, durationTurns: 3 });
      rolled.push({ id: 'vulnerable', stacks: 1, durationTurns: 3 });
    }
  }

  return rolled;
}

export function recordCinderVesselIntake(
  unit: Combatant,
  preShieldDamageTaken: number,
): Combatant {
  if (!hasSigil(unit, 'cinder_vessel') || preShieldDamageTaken <= 0) {
    return unit;
  }
  const storedDelta = Math.max(1, Math.round(preShieldDamageTaken * 0.15));
  return {
    ...unit,
    cinderVesselStored: unit.cinderVesselStored + storedDelta,
  };
}

export function computeBaseDotPotencyMult(
  sourceUnit: Combatant | undefined,
  dotId: BaseDotId,
): number {
  if (!sourceUnit) return 1.0;
  return hasSigil(sourceUnit, DOT_TO_PIECE2_SIGIL[dotId]) ? 1.2 : 1.0;
}

export function computeFusionPotencyMult(
  sourceUnit: Combatant | undefined,
  fusionId: DotFusionId,
): number {
  if (!sourceUnit) return 1.0;
  const [pA, pB] = FUSION_PRIMERS[fusionId];
  let additive = 0;
  if (hasSigil(sourceUnit, DOT_TO_PIECE2_SIGIL[pA])) additive += 0.2;
  if (hasSigil(sourceUnit, DOT_TO_PIECE2_SIGIL[pB])) additive += 0.2;
  if (hasSigil(sourceUnit, 'crimson_rupture')) additive += 0.25;
  return 1 + additive;
}
