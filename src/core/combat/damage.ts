import type { EdictId } from '../types.ts';
import type {
  Combatant,
  CombatantRole,
  DamageType,
  StatusId,
} from './combat_types.ts';
import { applySingleHitDamage } from './hit_gates.ts';
import {
  hasCompletedCovenant,
  hasSigil,
} from './sigil_hooks.ts';

export {
  HERETICS_BRAND_RECOIL_MULT,
  PLAYER_BACKLASH_HP_RATIO,
  PLAYER_BACKLASH_MIN,
  applySingleHitDamage,
  computeBasePlayerBacklash,
  computeSurviveToReflectDamage,
  foldExtraHitIntoLastGate,
  resolveMultiHitGates,
  resolvePlayerBacklash,
  splitDamageIntoHits,
  type HitGatesResolution,
  type PlayerBacklashResult,
  type SingleHitOutcome,
} from './hit_gates.ts';

export const SHIELD_CAP_MULTIPLIER = 2.0;
export const HERO_MITIGATION_FLOOR = 0.25;
export const PURSUER_MITIGATION_FLOOR = 0.05;

export const COMBO_BASE_CAP = 0.6;
export const COMBO_ASYMPTOTE_CAP = 0.9;
export const WEAK_PER_STACK = 0.15;
export const WEAK_MIN_MULT = 0.4;
export const VULN_PER_STACK = 0.15;

export const SUNDER_FLAT_PER_STACK = 15;
export const GANGRENE_FLAT_REDUCTION = 10;
export const BRANDED_PCT_PER_STACK = 0.15;
export const SUNDERED_WARD_DEF_MULT = 0.8;
export const SUNDERED_WARD_PEN_BONUS = 15;

export const FORTIFY_DEF_BONUS = 20;
export const WARD_RES_BONUS = 20;
export const PIERCE_PEN_BONUS = 20;
export const AEGIS_INCOMING_MULT = 0.85;
export const FLEET_FOOTWORK_GAIN_MULT = 0.65;
export const BLAZE_SHIELD_MULT = 1.75;
export const INFERNO_BLAZE_SHIELD_MULT = 2.25;
export const CRUCIBLE_LOW_HP_INCOMING_MULT = 0.9;
export const AUTOMATONS_HEART_DEF_RES_BONUS = 15;
export const TEMPERED_MARROW_CAP = 24;
export const RUNEFIST_SHIELDED_FLAT_REDUCTION = 5;

function getStacksOnUnit(unit: Combatant, id: StatusId): number {
  return unit.statuses.find((entry) => entry.id === id)?.stacks ?? 0;
}

function hasStatusOnUnit(unit: Combatant, id: StatusId): boolean {
  return getStacksOnUnit(unit, id) > 0;
}

export function getShieldCap(maxHp: number): number {
  return Math.max(0, Math.round(Math.max(1, maxHp) * SHIELD_CAP_MULTIPLIER));
}

export function clampShield(shield: number, maxHp: number): number {
  if (!Number.isFinite(shield)) return 0;
  return Math.min(getShieldCap(maxHp), Math.max(0, Math.round(shield)));
}

export function computeShieldGain(
  unit: Combatant,
  rawGain: number,
  edictIds: readonly EdictId[] = [],
): number {
  if (!Number.isFinite(rawGain) || rawGain <= 0) return 0;
  let adjusted = rawGain;
  if (unit.shieldGainPct > 0) adjusted *= 1 + unit.shieldGainPct;
  if (unit.role === 'HERO' && edictIds.includes('fleet_footwork')) {
    adjusted *= FLEET_FOOTWORK_GAIN_MULT;
  }
  const nextShield = clampShield(unit.shield + Math.round(adjusted), unit.maxHp);
  return Math.max(0, nextShield - unit.shield);
}

export function applyShieldGain(
  unit: Combatant,
  rawGain: number,
  edictIds: readonly EdictId[] = [],
): { readonly unit: Combatant; readonly gained: number } {
  const gained = computeShieldGain(unit, rawGain, edictIds);
  if (gained <= 0) return { unit, gained: 0 };
  return {
    unit: { ...unit, shield: clampShield(unit.shield + gained, unit.maxHp) },
    gained,
  };
}

export interface HealOutcome {
  readonly unit: Combatant;
  readonly healed: number;
  readonly overhealShieldGained: number;
  readonly grievousSelfDamage: number;
  readonly triggeredLastRites: boolean;
}

export function applyHealingOrSiphon(
  unit: Combatant,
  rawHeal: number,
  options?: {
    readonly isSiphon?: boolean | undefined;
    readonly edictIds?: readonly EdictId[] | undefined;
  },
): HealOutcome {
  if (!Number.isFinite(rawHeal) || rawHeal <= 0 || unit.hp <= 0) {
    return {
      unit,
      healed: 0,
      overhealShieldGained: 0,
      grievousSelfDamage: 0,
      triggeredLastRites: false,
    };
  }

  const hasGrievous = hasStatusOnUnit(unit, 'grievous');
  if (unit.role === 'PURSUER') {
    if (hasGrievous) {
      if (options?.isSiphon === true) {
        const selfDmg = Math.max(1, Math.round(rawHeal * 0.5));
        const hit = applySingleHitDamage(unit, selfDmg, 'TRUE', 1.0, { ignoreGoldenWard: true });
        return {
          unit: hit.unit,
          healed: 0,
          overhealShieldGained: 0,
          grievousSelfDamage: selfDmg,
          triggeredLastRites: hit.triggeredLastRites,
        };
      }
      return {
        unit,
        healed: 0,
        overhealShieldGained: 0,
        grievousSelfDamage: 0,
        triggeredLastRites: false,
      };
    }
    const actual = Math.min(unit.maxHp - unit.hp, Math.max(0, Math.round(rawHeal)));
    return {
      unit: actual > 0 ? { ...unit, hp: unit.hp + actual } : unit,
      healed: actual,
      overhealShieldGained: 0,
      grievousSelfDamage: 0,
      triggeredLastRites: false,
    };
  }

  let adjusted = rawHeal;
  if (options?.edictIds?.includes('fleet_footwork')) adjusted *= FLEET_FOOTWORK_GAIN_MULT;
  if (hasGrievous) adjusted *= 0.5;
  const roundedHeal = Math.max(0, Math.round(adjusted));
  const missingHp = Math.max(0, unit.maxHp - unit.hp);
  const actual = Math.min(missingHp, roundedHeal);
  let nextUnit: Combatant = actual > 0 ? { ...unit, hp: unit.hp + actual } : unit;
  let overhealShieldGained = 0;
  const overheal = Math.max(0, roundedHeal - actual);

  if (overheal > 0 && hasCompletedCovenant(nextUnit, 'leech')) {
    const shieldAdd =
      nextUnit.shieldGainPct > 0 ? Math.round(overheal * (1 + nextUnit.shieldGainPct)) : overheal;
    const nextShield = clampShield(nextUnit.shield + shieldAdd, nextUnit.maxHp);
    overhealShieldGained = Math.max(0, nextShield - nextUnit.shield);
    if (overhealShieldGained > 0) {
      nextUnit = { ...nextUnit, shield: nextShield };
    }
  }

  return {
    unit: nextUnit,
    healed: actual,
    overhealShieldGained,
    grievousSelfDamage: 0,
    triggeredLastRites: false,
  };
}

export function getEffectiveAtk(unit: Combatant): number {
  const momentumBonus = unit.classId === 'vagrant_bladesman' ? unit.momentumStacks * 2 : 0;
  return Math.max(0, unit.atk + momentumBonus);
}

export function computeComboMultiplier(combo: number, hasAsymptote = false): number {
  const cap = hasAsymptote ? COMBO_ASYMPTOTE_CAP : COMBO_BASE_CAP;
  const bonus = Math.min(cap, Math.round(Math.sqrt(Math.max(0, combo - 1)) * 20) / 100);
  return 1 + bonus;
}

export function computeWeakMultiplier(weakStacks: number): number {
  return Math.max(WEAK_MIN_MULT, 1 - WEAK_PER_STACK * Math.max(0, weakStacks));
}

export function computeVulnerableMultiplier(vulnStacks: number): number {
  return 1 + VULN_PER_STACK * Math.max(0, vulnStacks);
}

export function computeEffectiveDefensiveStat(
  defender: Combatant,
  damageType: DamageType,
  edictIds: readonly EdictId[] = [],
  attackerRole?: CombatantRole,
): number {
  if (damageType === 'TRUE' || defender.staggered) return 0;

  const baseStat = damageType === 'PHYSICAL' ? defender.def : defender.res;
  const buffBonus =
    damageType === 'PHYSICAL'
      ? (hasStatusOnUnit(defender, 'fortify') ? FORTIFY_DEF_BONUS : 0)
      : (hasStatusOnUnit(defender, 'ward') ? WARD_RES_BONUS : 0);
  const relicBonus = defender.relicIds.includes('automatons_heart')
    ? AUTOMATONS_HEART_DEF_RES_BONUS
    : 0;
  const marrowBonus = Math.min(TEMPERED_MARROW_CAP, Math.max(0, defender.temperedMarrowBonus));
  const totalBase = baseStat + buffBonus + relicBonus + marrowBonus;

  // Flat reductions apply before percentage modifiers and clamp >= 0 before hyperbolic mitigation
  const sunderStacks = getStacksOnUnit(defender, 'sunder');
  const gangreneFlat = hasStatusOnUnit(defender, 'gangrene') ? GANGRENE_FLAT_REDUCTION : 0;
  const afterFlat = Math.max(0, totalBase - SUNDER_FLAT_PER_STACK * sunderStacks - gangreneFlat);

  const brandedMult = Math.max(0, 1 - BRANDED_PCT_PER_STACK * getStacksOnUnit(defender, 'branded'));
  const sunderedWardApplies =
    defender.role === 'HERO' && attackerRole === 'PURSUER' && edictIds.includes('sundered_ward');
  const wardMult = sunderedWardApplies ? SUNDERED_WARD_DEF_MULT : 1.0;

  return Math.max(0, afterFlat * brandedMult * wardMult);
}

export function computeEffectivePen(
  attacker: Combatant,
  damageType: DamageType,
  edictIds: readonly EdictId[] = [],
  forceZeroPen = false,
): number {
  if (damageType === 'TRUE' || forceZeroPen) return 0;
  const pierceBonus = hasStatusOnUnit(attacker, 'pierce') ? PIERCE_PEN_BONUS : 0;
  const wardBonus =
    attacker.role === 'HERO' && edictIds.includes('sundered_ward') ? SUNDERED_WARD_PEN_BONUS : 0;
  return Math.max(0, attacker.pen + pierceBonus + wardBonus);
}

export function computeHyperbolicMitigation(
  effectiveStat: number,
  effectivePen: number,
  damageType: DamageType,
  defenderRole: CombatantRole,
): number {
  if (damageType === 'TRUE') return 1.0;
  const clampedStat = Math.max(0, effectiveStat);
  const clampedPen = Math.max(0, effectivePen);
  const statAfterPen = clampedStat * (100 / (100 + clampedPen));
  const rawMitigation = 1 - statAfterPen / (statAfterPen + 100);
  const minFloor = defenderRole === 'HERO' ? HERO_MITIGATION_FLOOR : PURSUER_MITIGATION_FLOOR;
  return Math.min(1.0, Math.max(minFloor, rawMitigation));
}

export interface DamageStackInput {
  readonly atk: number;
  readonly solveMult: number;
  readonly heresyMult: number;
  readonly combo: number;
  readonly hasAsymptote?: boolean | undefined;
  readonly additiveBonusSum: number;
  readonly attackerWeakStacks: number;
  readonly defenderVulnStacks: number;
}

export function computePreMitigationDamage(input: DamageStackInput): number {
  const atk = Math.max(0, input.atk);
  const solveMult = Math.max(0, input.solveMult);
  const heresyMult = Math.max(0, input.heresyMult);
  const comboMult = computeComboMultiplier(input.combo, input.hasAsymptote ?? false);
  const additiveMult = Math.max(0, 1 + input.additiveBonusSum);
  const weakMult = computeWeakMultiplier(input.attackerWeakStacks);
  const vulnMult = computeVulnerableMultiplier(input.defenderVulnStacks);

  return Math.max(
    0,
    Math.round(atk * solveMult * heresyMult * comboMult * additiveMult * weakMult * vulnMult),
  );
}

export interface FullStrikeDamageInput extends DamageStackInput {
  readonly attacker: Combatant;
  readonly defender: Combatant;
  readonly damageType: DamageType;
  readonly hitCount: number;
  readonly isUltimate?: boolean | undefined;
  readonly edictIds?: readonly EdictId[] | undefined;
  readonly forceZeroPen?: boolean | undefined;
}

export interface FullStrikeDamageResult {
  readonly isImmune: boolean;
  readonly preMitDamage: number;
  readonly effectiveStat: number;
  readonly effectivePen: number;
  readonly mitigationMult: number;
  readonly totalDamage: number;
  readonly bulwarkShieldConverted: number;
  readonly bulwarkConsumed: boolean;
}

export function computeStrikeDamage(input: FullStrikeDamageInput): FullStrikeDamageResult {
  const edictIds = input.edictIds ?? [];
  if (input.defender.invulnerableTurns > 0) {
    return {
      isImmune: true,
      preMitDamage: 0,
      effectiveStat: 0,
      effectivePen: 0,
      mitigationMult: 0,
      totalDamage: 0,
      bulwarkShieldConverted: 0,
      bulwarkConsumed: false,
    };
  }

  const preMitDamage = computePreMitigationDamage(input);
  const effectiveStat = computeEffectiveDefensiveStat(
    input.defender,
    input.damageType,
    edictIds,
    input.attacker.role,
  );
  const effectivePen = computeEffectivePen(
    input.attacker,
    input.damageType,
    edictIds,
    input.forceZeroPen ?? false,
  );
  const mitigationMult = computeHyperbolicMitigation(
    effectiveStat,
    effectivePen,
    input.damageType,
    input.defender.role,
  );
  const aegisMult = hasStatusOnUnit(input.defender, 'aegis') ? AEGIS_INCOMING_MULT : 1.0;
  const crucibleMult =
    hasSigil(input.defender, 'covenant_crucible_2') &&
    input.defender.hp < input.defender.maxHp * 0.5
      ? CRUCIBLE_LOW_HP_INCOMING_MULT
      : 1.0;

  let mitigated = Math.max(1, Math.round(preMitDamage * mitigationMult * aegisMult * crucibleMult));
  if (input.defender.classId === 'runefist_ascetic' && input.defender.shield > 0) {
    const reductionHits = input.isUltimate === true ? 1 : Math.max(1, input.hitCount);
    mitigated = Math.max(1, mitigated - RUNEFIST_SHIELDED_FLAT_REDUCTION * reductionHits);
  }

  let bulwarkShieldConverted = 0;
  let bulwarkConsumed = false;
  if (input.defender.bulwarkPrimed) {
    const half = Math.floor(mitigated * 0.5);
    bulwarkShieldConverted = Math.max(1, half);
    mitigated = Math.max(1, mitigated - half);
    bulwarkConsumed = true;
  }

  return {
    isImmune: false,
    preMitDamage,
    effectiveStat,
    effectivePen,
    mitigationMult,
    totalDamage: mitigated,
    bulwarkShieldConverted,
    bulwarkConsumed,
  };
}
