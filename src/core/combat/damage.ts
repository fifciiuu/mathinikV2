import type { EdictId } from '../types.ts';
import type {
  Combatant,
  CombatantRole,
  DamageType,
  ResolvedHitGate,
  StatusId,
} from './combat_types.ts';

export const SHIELD_CAP_MULTIPLIER = 2.0;
export const HERO_MITIGATION_FLOOR = 0.25;
export const PURSUER_MITIGATION_FLOOR = 0.05;

export const PLAYER_BACKLASH_MIN = 8;
export const PLAYER_BACKLASH_HP_RATIO = 0.12;
export const HERETICS_BRAND_RECOIL_MULT = 1.5;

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
  const adjusted =
    unit.role === 'HERO' && edictIds.includes('fleet_footwork')
      ? Math.round(rawGain * FLEET_FOOTWORK_GAIN_MULT)
      : Math.round(rawGain);
  const nextShield = clampShield(unit.shield + adjusted, unit.maxHp);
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
    return { unit, healed: 0, grievousSelfDamage: 0, triggeredLastRites: false };
  }

  const hasGrievous = hasStatusOnUnit(unit, 'grievous');
  if (unit.role === 'PURSUER') {
    if (hasGrievous) {
      if (options?.isSiphon === true) {
        const selfDmg = Math.max(1, Math.round(rawHeal * 0.5));
        const hit = applySingleHitDamage(unit, selfDmg, 'TRUE');
        return {
          unit: hit.unit,
          healed: 0,
          grievousSelfDamage: selfDmg,
          triggeredLastRites: hit.triggeredLastRites,
        };
      }
      return { unit, healed: 0, grievousSelfDamage: 0, triggeredLastRites: false };
    }
    const actual = Math.min(unit.maxHp - unit.hp, Math.max(0, Math.round(rawHeal)));
    return {
      unit: actual > 0 ? { ...unit, hp: unit.hp + actual } : unit,
      healed: actual,
      grievousSelfDamage: 0,
      triggeredLastRites: false,
    };
  }

  let adjusted = rawHeal;
  if (options?.edictIds?.includes('fleet_footwork')) adjusted *= FLEET_FOOTWORK_GAIN_MULT;
  if (hasGrievous) adjusted *= 0.5;
  const actual = Math.min(unit.maxHp - unit.hp, Math.max(0, Math.round(adjusted)));
  return {
    unit: actual > 0 ? { ...unit, hp: unit.hp + actual } : unit,
    healed: actual,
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

  let mitigated = Math.max(1, Math.round(preMitDamage * mitigationMult * aegisMult));
  if (input.defender.classId === 'runefist_ascetic' && input.defender.shield > 0) {
    mitigated = Math.max(1, mitigated - RUNEFIST_SHIELDED_FLAT_REDUCTION * Math.max(1, input.hitCount));
  }

  let bulwarkShieldConverted = 0;
  if (input.defender.bulwarkPrimed) {
    bulwarkShieldConverted = Math.floor(mitigated * 0.5);
    mitigated = Math.max(1, mitigated - bulwarkShieldConverted);
  }

  return {
    isImmune: false,
    preMitDamage,
    effectiveStat,
    effectivePen,
    mitigationMult,
    totalDamage: mitigated,
    bulwarkShieldConverted,
  };
}

export function splitDamageIntoHits(totalDamage: number, weights: readonly number[]): number[] {
  const cleanTotal = Math.max(0, Math.round(totalDamage));
  const n = weights.length;
  if (n === 0) return cleanTotal > 0 ? [cleanTotal] : [];
  if (n === 1) return [cleanTotal];
  if (cleanTotal === 0) return weights.map(() => 0);
  if (cleanTotal < n) return weights.map((_, idx) => (idx >= n - cleanTotal ? 1 : 0));

  const hits: number[] = [];
  let allocated = 0;
  for (let i = 0; i < n - 1; i += 1) {
    const maxAllowed = cleanTotal - allocated - (n - 1 - i);
    const weighted = Math.max(1, Math.floor(cleanTotal * (weights[i] ?? 0)));
    const hitDmg = Math.max(1, Math.min(maxAllowed, weighted));
    hits.push(hitDmg);
    allocated += hitDmg;
  }
  hits.push(cleanTotal - allocated);
  return hits;
}

export interface SingleHitOutcome {
  readonly unit: Combatant;
  readonly shieldAbsorbed: number;
  readonly hpDamage: number;
  readonly silverBlock: boolean;
  readonly shieldBroken: boolean;
  readonly triggeredLastRites: boolean;
  readonly isLethalHit: boolean;
}

export function applySingleHitDamage(
  target: Combatant,
  hitDamage: number,
  damageType: DamageType,
  shieldDamageMultiplier = 1.0,
): SingleHitOutcome {
  const cleanDmg = Math.max(0, Math.round(hitDamage));
  if (cleanDmg === 0 || target.hp <= 0) {
    return {
      unit: target,
      shieldAbsorbed: 0,
      hpDamage: 0,
      silverBlock: false,
      shieldBroken: false,
      triggeredLastRites: false,
      isLethalHit: false,
    };
  }

  let shieldAbsorbed = 0;
  let hpDamage = cleanDmg;
  let nextShield = target.shield;

  if (damageType !== 'TRUE' && target.shield > 0) {
    if (shieldDamageMultiplier === 1.0) {
      shieldAbsorbed = Math.min(target.shield, cleanDmg);
      hpDamage = cleanDmg - shieldAbsorbed;
      nextShield = target.shield - shieldAbsorbed;
    } else {
      const scaledShieldDmg = Math.round(cleanDmg * shieldDamageMultiplier);
      if (scaledShieldDmg <= target.shield) {
        shieldAbsorbed = scaledShieldDmg;
        hpDamage = 0;
        nextShield = target.shield - shieldAbsorbed;
      } else {
        shieldAbsorbed = target.shield;
        hpDamage = Math.max(0, Math.round(cleanDmg - target.shield / shieldDamageMultiplier));
        nextShield = 0;
      }
    }
  }

  const silverBlock = cleanDmg > 0 && hpDamage === 0 && shieldAbsorbed > 0;
  const shieldBroken = target.shield > 0 && nextShield === 0;
  const rawNextHp = Math.max(0, target.hp - hpDamage);
  const droppedToZero = target.hp > 0 && rawNextHp === 0;

  if (droppedToZero && target.lastRitesCharges > 0) {
    const revivedHp = Math.min(
      target.maxHp,
      Math.max(1, Math.round(target.maxHp * target.lastRitesHealRatio)),
    );
    return {
      unit: {
        ...target,
        hp: revivedHp,
        shield: nextShield,
        lastRitesCharges: target.lastRitesCharges - 1,
      },
      shieldAbsorbed,
      hpDamage,
      silverBlock,
      shieldBroken,
      triggeredLastRites: true,
      isLethalHit: false,
    };
  }

  return {
    unit: { ...target, hp: rawNextHp, shield: nextShield },
    shieldAbsorbed,
    hpDamage,
    silverBlock,
    shieldBroken,
    triggeredLastRites: false,
    isLethalHit: droppedToZero,
  };
}

export interface HitGatesResolution {
  readonly targetAfter: Combatant;
  readonly gates: readonly ResolvedHitGate[];
  readonly totalHpDamage: number;
  readonly totalShieldAbsorbed: number;
  readonly nonLethalPostMitTaken: number;
  readonly triggeredLastRites: boolean;
  readonly isLethal: boolean;
}

export function resolveMultiHitGates(
  target: Combatant,
  totalDamage: number,
  damageType: DamageType,
  hitSpecs: readonly { readonly t: number; readonly dmgWeight: number }[],
  preExistingImmune = false,
): HitGatesResolution {
  const specs = hitSpecs.length > 0 ? hitSpecs : [{ t: 0, dmgWeight: 1.0 }];
  const splitDamages = splitDamageIntoHits(totalDamage, specs.map((h) => h.dmgWeight));

  let working = target;
  const gates: ResolvedHitGate[] = [];
  let totalHpDamage = 0;
  let totalShieldAbsorbed = 0;
  let nonLethalPostMitTaken = 0;
  let anyLastRites = false;
  let lastRitesImmunityActive = preExistingImmune;

  for (let i = 0; i < specs.length; i += 1) {
    if (lastRitesImmunityActive) {
      gates.push({
        hitIndex: i,
        t: specs[i]?.t ?? 0,
        damage: 0,
        shieldAbsorbed: 0,
        hpDamage: 0,
        silverBlock: false,
        shieldBroken: false,
        isImmune: true,
        triggeredLastRites: false,
        targetHpAfter: working.hp,
        targetShieldAfter: working.shield,
        isLethalHit: false,
      });
      continue;
    }

    const dmg = splitDamages[i] ?? 0;
    const wasAlive = working.hp > 0;
    const step = applySingleHitDamage(working, dmg, damageType);
    working = step.unit;

    totalHpDamage += step.hpDamage;
    totalShieldAbsorbed += step.shieldAbsorbed;
    if (step.triggeredLastRites) {
      anyLastRites = true;
      lastRitesImmunityActive = true;
    }
    if (wasAlive && !step.isLethalHit && !step.triggeredLastRites) {
      nonLethalPostMitTaken += dmg;
    }

    gates.push({
      hitIndex: i,
      t: specs[i]?.t ?? 0,
      damage: dmg,
      shieldAbsorbed: step.shieldAbsorbed,
      hpDamage: step.hpDamage,
      silverBlock: step.silverBlock,
      shieldBroken: step.shieldBroken,
      isImmune: false,
      triggeredLastRites: step.triggeredLastRites,
      targetHpAfter: working.hp,
      targetShieldAfter: working.shield,
      isLethalHit: step.isLethalHit,
    });
  }

  return {
    targetAfter: working,
    gates,
    totalHpDamage,
    totalShieldAbsorbed,
    nonLethalPostMitTaken,
    triggeredLastRites: anyLastRites,
    isLethal: working.hp <= 0,
  };
}

export function computeSurviveToReflectDamage(
  defenderAfterHits: Combatant,
  nonLethalPostMitTaken: number,
  hadAnyLethalOrRevive: boolean,
  isPlayerBacklash: boolean,
): number {
  if (
    isPlayerBacklash ||
    defenderAfterHits.hp <= 0 ||
    hadAnyLethalOrRevive ||
    nonLethalPostMitTaken <= 0
  ) {
    return 0;
  }
  const ratio =
    defenderAfterHits.classId === 'vengeful_justiciar'
      ? Math.max(0.3, defenderAfterHits.reflectRatio)
      : defenderAfterHits.reflectRatio;
  return ratio > 0 ? Math.max(1, Math.round(nonLethalPostMitTaken * ratio)) : 0;
}

export interface PlayerBacklashResult {
  readonly playerAfter: Combatant;
  readonly recoilDamage: number;
  readonly shieldShattered: number;
  readonly shieldAbsorbed: number;
  readonly hpDamage: number;
  readonly triggeredLastRites: boolean;
  readonly isLethal: boolean;
}

export function computeBasePlayerBacklash(maxHp: number): number {
  return Math.max(PLAYER_BACKLASH_MIN, Math.round(Math.max(1, maxHp) * PLAYER_BACKLASH_HP_RATIO));
}

export function resolvePlayerBacklash(
  player: Combatant,
  edictIds: readonly EdictId[] = [],
): PlayerBacklashResult {
  const baseRecoil = computeBasePlayerBacklash(player.maxHp);
  if (edictIds.includes('heretics_brand')) {
    const recoilDamage = Math.round(baseRecoil * HERETICS_BRAND_RECOIL_MULT);
    const shieldShattered = player.shield;
    const hit = applySingleHitDamage({ ...player, shield: 0 }, recoilDamage, 'TRUE');
    return {
      playerAfter: hit.unit,
      recoilDamage,
      shieldShattered,
      shieldAbsorbed: 0,
      hpDamage: hit.hpDamage,
      triggeredLastRites: hit.triggeredLastRites,
      isLethal: hit.unit.hp <= 0,
    };
  }

  const hit = applySingleHitDamage(player, baseRecoil, 'PHYSICAL');
  return {
    playerAfter: hit.unit,
    recoilDamage: baseRecoil,
    shieldShattered: 0,
    shieldAbsorbed: hit.shieldAbsorbed,
    hpDamage: hit.hpDamage,
    triggeredLastRites: hit.triggeredLastRites,
    isLethal: hit.unit.hp <= 0,
  };
}
