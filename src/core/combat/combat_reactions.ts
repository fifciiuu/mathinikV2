import { getWeaponById } from '../../data/weapons.ts';
import type { SeededRng } from '../rng.ts';
import type { ActionScript } from '../timing/action_schema.ts';
import type { EdictId, EvalResult, MathProblem } from '../types.ts';
import type {
  Combatant,
  CritBuffRollResult,
  DamageType,
  PendingTurnEnvelope,
  ResolvedHitGate,
  TurnResolution,
  TurnResolutionKind,
  WeaponId,
} from './combat_types.ts';
import {
  applyHealingOrSiphon,
  applyShieldGain,
  applySingleHitDamage,
  getEffectiveAtk,
  resolvePlayerBacklash,
  type SingleHitOutcome,
} from './damage.ts';
import { resetUltimateOnGuardBreak } from './enemy_ai.ts';
import {
  computeSigilDynamicAdditiveBonus,
  getSigilStacks,
  hasCompletedCovenant,
  hasSigil,
  recordCinderVesselIntake,
} from './sigil_hooks.ts';
import { decayTurnEndStatuses, hasStatus } from './statuses.ts';
import {
  applyImmediateTempoAdvance,
  computePostTurnTempo,
  getBaseTempoInterval,
  willUnitActNextAfterCurrentTurn,
  type TempoStepInput,
} from './tempo.ts';

export const EMPTY_CRIT_ROLL: CritBuffRollResult = {
  attempted: false,
  chance: 0,
  succeeded: false,
  appliedBuffs: [],
};

export const MAX_AGILITY_PIPS = 10;
export const DEFAULT_DODGE_CAP = 0.55;
export const QUICKSILVER_SPUR_DODGE_CAP = 0.65;

export function clampAgilityPips(pips: number): number {
  if (!Number.isFinite(pips)) return 0;
  return Math.max(0, Math.min(MAX_AGILITY_PIPS, Math.floor(pips)));
}

export function computeDodgeChance(defender: Combatant): number {
  const pips = clampAgilityPips(defender.agility);
  const tier1 = Math.min(5, pips) * 0.04;
  const tier2 = Math.max(0, pips - 5) * 0.02;
  const baseCap = defender.relicIds.includes('quicksilver_spur')
    ? QUICKSILVER_SPUR_DODGE_CAP
    : DEFAULT_DODGE_CAP;
  const cap = Math.min(0.95, baseCap + Math.max(0, defender.dodgeCapBonus));
  return Math.max(0, Math.min(cap, tier1 + tier2 + Math.max(0, defender.extraDodgeChance)));
}

export function rollAgilityDodge(
  defender: Combatant,
  isUltimate: boolean,
  rng: SeededRng,
): { readonly dodged: boolean; readonly defenderAfter: Combatant } {
  if (isUltimate) return { dodged: false, defenderAfter: defender };
  const chance = computeDodgeChance(defender);
  if (chance <= 0 || !rng.chance(chance)) {
    return { dodged: false, defenderAfter: defender };
  }
  return {
    dodged: true,
    defenderAfter: {
      ...defender,
      agility: Math.max(0, clampAgilityPips(defender.agility) - 1),
    },
  };
}

export interface DodgeReactionOutcome {
  readonly defender: Combatant;
  readonly defenderHealed: number;
  readonly defenderShieldGained: number;
  readonly attackerTempoDelay: number;
}

export function resolveDodgeReactions(
  defender: Combatant,
  edictIds: readonly EdictId[],
): DodgeReactionOutcome {
  let updated = defender;
  let defenderHealed = 0;
  let defenderShieldGained = 0;
  let attackerTempoDelay = 0;

  const reflexStacks = getSigilStacks(updated, 'silver_reflex');
  if (reflexStacks > 0) {
    const h = applyHealingOrSiphon(updated, 8 * reflexStacks, { edictIds });
    updated = h.unit;
    defenderHealed += h.healed;
    defenderShieldGained += h.overhealShieldGained;
  }

  const strideStacks = getSigilStacks(updated, 'phantom_stride');
  let advanceRatio = strideStacks > 0 ? 0.12 * strideStacks : 0;

  if (hasSigil(updated, 'covenant_quicksilver_3')) attackerTempoDelay += 10;
  if (hasCompletedCovenant(updated, 'quicksilver')) {
    advanceRatio += 0.15;
    updated = { ...updated, quicksilverNextSolveBonus: true };
  }
  if (advanceRatio > 0) {
    updated = applyImmediateTempoAdvance(updated, advanceRatio);
  }

  return { defender: updated, defenderHealed, defenderShieldGained, attackerTempoDelay };
}

export function checkCrownOfStolenHours(
  unit: Combatant,
  edictIds: readonly EdictId[],
): {
  readonly unit: Combatant;
  readonly triggered: boolean;
  readonly healedAmount: number;
  readonly overhealShieldGained: number;
} {
  if (
    !unit.relicIds.includes('crown_of_stolen_hours') ||
    unit.crownUsed ||
    unit.hp <= 0 ||
    unit.hp > unit.maxHp * 0.25
  ) {
    return { unit, triggered: false, healedAmount: 0, overhealShieldGained: 0 };
  }
  const heal = applyHealingOrSiphon(unit, Math.round(unit.maxHp * 0.25), { edictIds });
  return {
    unit: { ...heal.unit, crownUsed: true },
    triggered: true,
    healedAmount: heal.healed,
    overhealShieldGained: heal.overhealShieldGained,
  };
}

export function checkCrucibleCovenant(
  unit: Combatant,
  edictIds: readonly EdictId[],
): { readonly unit: Combatant; readonly triggered: boolean; readonly shieldGained: number } {
  if (
    !hasCompletedCovenant(unit, 'crucible') ||
    unit.crucibleUsed ||
    unit.hp <= 0 ||
    unit.hp > unit.maxHp * 0.4
  ) {
    return { unit, triggered: false, shieldGained: 0 };
  }
  const sh = applyShieldGain(unit, Math.round(unit.maxHp * 0.25), edictIds);
  return {
    unit: {
      ...sh.unit,
      crucibleUsed: true,
      crucibleDmgTurns: Math.max(sh.unit.crucibleDmgTurns, 3),
    },
    triggered: true,
    shieldGained: sh.gained,
  };
}

export interface WeaponSwapOutcome {
  readonly actor: Combatant;
  readonly fromSlot: 0 | 1;
  readonly toSlot: 0 | 1;
  readonly switched: boolean;
  readonly consecutiveTurns: number;
}

export function resolveHybridWeaponSwap(
  actor: Combatant,
  rng: SeededRng,
  edictIds: readonly EdictId[] = [],
): WeaponSwapOutcome {
  const fromSlot = actor.activeWeaponSlot;
  if (actor.weapons.length < 2) {
    const consecutiveTurns = actor.consecutiveWeaponTurns + 1;
    return {
      actor: {
        ...actor,
        activeWeaponSlot: 0,
        previousWeaponSlot: 0,
        consecutiveWeaponTurns: consecutiveTurns,
        switchedWeaponThisTurn: false,
      },
      fromSlot: 0,
      toSlot: 0,
      switched: false,
      consecutiveTurns,
    };
  }

  let toSlot: 0 | 1 = fromSlot;
  let consecutiveTurns = 1;
  let switched = false;

  if (actor.consecutiveWeaponTurns === 0) {
    toSlot = 0;
  } else if (actor.consecutiveWeaponTurns >= 2 || rng.chance(0.5)) {
    toSlot = fromSlot === 0 ? 1 : 0;
    switched = true;
  } else {
    consecutiveTurns = 2;
  }

  let updated: Combatant = {
    ...actor,
    activeWeaponSlot: toSlot,
    previousWeaponSlot: fromSlot,
    consecutiveWeaponTurns: consecutiveTurns,
    switchedWeaponThisTurn: switched,
  };

  if (switched && updated.classId === 'spellblade_heretic') {
    updated =
      fromSlot === 0 && toSlot === 1
        ? applyShieldGain(updated, 4, edictIds).unit
        : applyHealingOrSiphon(updated, 4, { edictIds }).unit;
  }

  return { actor: updated, fromSlot, toSlot, switched, consecutiveTurns };
}

export interface GuardDamageOutcome {
  readonly target: Combatant;
  readonly guardDamageDealt: number;
  readonly guardBroken: boolean;
  readonly titansBurstDamage: number;
  readonly burstOutcome: SingleHitOutcome | null;
  readonly triggeredLastRites: boolean;
}

export function applyMilestoneGuardDamage(
  attacker: Combatant,
  target: Combatant,
  rawGuardDamage: number,
  edictIds: readonly EdictId[] = [],
): GuardDamageOutcome {
  const isMilestone =
    target.rank === 'TITAN' || target.rank === 'CHAMPION' || target.rank === 'PINNACLE';

  if (
    !isMilestone ||
    target.maxGuardStacks <= 0 ||
    target.staggered ||
    target.guard <= 0 ||
    target.hp <= 0 ||
    rawGuardDamage <= 0
  ) {
    return {
      target,
      guardDamageDealt: 0,
      guardBroken: false,
      titansBurstDamage: 0,
      burstOutcome: null,
      triggeredLastRites: false,
    };
  }

  const dmg = Math.max(0, Math.round(rawGuardDamage));
  const nextGuard = Math.max(0, target.guard - dmg);
  const dealt = target.guard - nextGuard;

  if (nextGuard > 0) {
    return {
      target: { ...target, guard: nextGuard, guardStacks: Math.ceil(nextGuard / 100) },
      guardDamageDealt: dealt,
      guardBroken: false,
      titansBurstDamage: 0,
      burstOutcome: null,
      triggeredLastRites: false,
    };
  }

  let broken: Combatant = {
    ...resetUltimateOnGuardBreak(target),
    guard: 0,
    guardStacks: 0,
    staggered: true,
    pendingGuardRefill: false,
    tempo: Math.max(0, target.tempo + getBaseTempoInterval(target)),
  };

  const effAtk = getEffectiveAtk(attacker);
  let totalBurst = 0;
  if (edictIds.includes('edict_of_titans')) {
    totalBurst += Math.min(Math.max(1, Math.round(effAtk * 3)), Math.max(1, Math.round(broken.maxHp * 0.1)));
  }
  if (hasSigil(attacker, 'chain_shatter')) {
    totalBurst += Math.min(Math.max(1, Math.round(effAtk * 4)), Math.max(1, Math.round(broken.maxHp * 0.12)));
  }

  let burstOutcome: SingleHitOutcome | null = null;
  let triggeredLastRites = false;
  if (totalBurst > 0 && broken.hp > 0) {
    const hit = applySingleHitDamage(broken, totalBurst, 'TRUE');
    broken = hit.unit;
    burstOutcome = hit;
    triggeredLastRites = hit.triggeredLastRites;
    if (hit.isImmune) totalBurst = 0;
  }

  return {
    target: broken,
    guardDamageDealt: dealt,
    guardBroken: true,
    titansBurstDamage: totalBurst,
    burstOutcome,
    triggeredLastRites,
  };
}

export function buildTurnResolution(
  base: {
    readonly actorId: string;
    readonly targetId: string;
    readonly kind: TurnResolutionKind;
    readonly actionScriptId: string;
    readonly actorTempoAfter: number;
    readonly targetTempoAfter: number;
  } & Partial<TurnResolution>,
): TurnResolution {
  return {
    moveId: null,
    verdict: null,
    evalResult: null,
    damageType: 'PHYSICAL',
    isCrit: false,
    isUltimate: false,
    dodged: false,
    isImmune: false,
    preMitDamage: 0,
    effectiveDefOrRes: 0,
    mitigationMult: 1,
    totalDamage: 0,
    bonusTrueDamage: 0,
    preHitShieldShred: 0,
    critBuffRoll: EMPTY_CRIT_ROLL,
    hits: [],
    guardDamageDealt: 0,
    guardBroken: false,
    reflectedDamage: 0,
    actorHeal: 0,
    actorShieldGain: 0,
    actorSelfDamage: 0,
    grievousSelfDamage: 0,
    triggeredLastRitesOnTarget: false,
    triggeredLastRitesOnActor: false,
    triggeredCrownOfStolenHours: false,
    statusesAppliedToTarget: [],
    statusesAppliedToActor: [],
    lethalTargetId: null,
    ...base,
  };
}

export interface ResolvedWeaponScripts {
  readonly weaponId: WeaponId;
  readonly damageType: DamageType;
  readonly normalScript: ActionScript;
  readonly critScript: ActionScript;
  readonly grazeScript: ActionScript;
  readonly whiffScript: ActionScript;
  readonly backlashScript: ActionScript;
}

export function getActiveWeaponScripts(actor: Combatant): ResolvedWeaponScripts {
  const slot = actor.weapons[actor.activeWeaponSlot] ?? actor.weapons[0];
  const weaponId: WeaponId = slot?.weaponId ?? 'sword';
  const def = getWeaponById(weaponId);
  return {
    weaponId,
    damageType: slot?.damageType ?? 'PHYSICAL',
    normalScript: slot?.actionScript ?? def.normalScript,
    critScript: slot?.critActionScript ?? def.critScript,
    grazeScript: slot?.grazeActionScript ?? def.grazeScript,
    whiffScript: slot?.whiffActionScript ?? def.whiffScript,
    backlashScript: slot?.backlashActionScript ?? def.backlashScript,
  };
}

export function computeHeroAdditiveBonus(
  actor: Combatant,
  target: Combatant,
  damageType: DamageType,
  problem: MathProblem,
  evalResult: EvalResult,
  elapsedSec: number,
  isCrit: boolean,
  edictIds: readonly EdictId[],
  timelineCtx: TempoStepInput,
): number {
  let sum = actor.bonusAdditiveDmg + (isCrit ? actor.bonusCritAdditiveDmg : 0);
  if (hasStatus(actor, 'empower')) sum += 0.25;
  if (edictIds.includes('vigil_of_the_sleepless')) sum += 0.2;
  if (isCrit && edictIds.includes('heretics_brand')) sum += 0.25;
  if (isCrit && edictIds.includes('blood_tithe')) sum += 0.15;
  if (problem.tags.isDecimal && edictIds.includes('fractured_scales')) sum += 0.15;
  if (isCrit && edictIds.includes('iron_inquisitor')) sum += 0.35;
  if (evalResult.verdict === 'NORMAL' && edictIds.includes('measured_tempo')) sum += 0.2;
  if (problem.tags.isCipher && edictIds.includes('ciphered_ledger')) sum += 0.2;
  if (edictIds.includes('runic_veil')) sum += 0.2;
  if (problem.tags.isMod && edictIds.includes('deep_congruence')) sum += 0.25;
  if (elapsedSec <= 4.0 && edictIds.includes('fading_ink')) sum += 0.25;

  if (actor.classId === 'flagellant_reaver' && actor.hp <= actor.maxHp * 0.35) sum += 0.3;
  if (actor.classId === 'aether_lancer') {
    if (willUnitActNextAfterCurrentTurn(timelineCtx, actor.id, target.id) || target.chargingUltimate) {
      sum += 0.25;
    }
  }
  if (actor.classId === 'cinder_apostate' && isCrit && hasStatus(target, 'blaze')) sum += 0.25;
  if (
    actor.classId === 'gallows_marksman' &&
    ((target.rank !== 'REGULAR' && target.rank !== 'HERO') || target.shield > 0)
  ) {
    sum += 0.25;
  }
  if (actor.classId === 'spellblade_heretic' && actor.switchedWeaponThisTurn) sum += 0.15;

  return (
    sum +
    computeSigilDynamicAdditiveBonus({
      actor,
      target,
      damageType,
      isHeresy: problem.heresyTier !== 'NONE',
    })
  );
}

export function resolvePlayerFailureTurn(
  actorBefore: Combatant,
  targetBefore: Combatant,
  evalResult: EvalResult,
  weaponScripts: ResolvedWeaponScripts,
  edictIds: readonly EdictId[],
  actorIsPlayerSlot: boolean,
  initialQueuedBonus: string | null,
): PendingTurnEnvelope {
  if (evalResult.verdict === 'WHIFF') {
    const protectCombo = actorBefore.hasAsymptote || hasSigil(actorBefore, 'asymptote');
    let workingActor = decayTurnEndStatuses({
      ...actorBefore,
      combo: protectCombo ? actorBefore.combo : Math.floor(actorBefore.combo / 2),
      agility: clampAgilityPips(Math.floor(actorBefore.agility / 2)),
      cleanSolveStreak: 0,
      quicksilverNextSolveBonus: false,
      rerolledThisTurn: false,
      momentumStacks:
        actorBefore.classId === 'vagrant_bladesman'
          ? Math.max(0, actorBefore.momentumStacks - 2)
          : actorBefore.momentumStacks,
    });
    const actorTempoAfter = computePostTurnTempo(workingActor, 0);
    workingActor = { ...workingActor, tempo: actorTempoAfter };

    return {
      resolution: buildTurnResolution({
        actorId: workingActor.id,
        targetId: targetBefore.id,
        kind: 'PLAYER_WHIFF',
        moveId: weaponScripts.weaponId,
        actionScriptId: weaponScripts.whiffScript.id,
        verdict: 'WHIFF',
        evalResult,
        damageType: weaponScripts.damageType,
        actorTempoAfter,
        targetTempoAfter: targetBefore.tempo,
      }),
      committedHitCount: 0,
      resolvedPlayer: actorIsPlayerSlot ? workingActor : targetBefore,
      resolvedEnemy: actorIsPlayerSlot ? targetBefore : workingActor,
      queuedBonusTurnActorId: initialQueuedBonus,
    };
  }

  let workingActor: Combatant = {
    ...actorBefore,
    combo: 0,
    agility: clampAgilityPips(Math.floor(actorBefore.agility / 2)),
    cleanSolveStreak: 0,
    quicksilverNextSolveBonus: false,
    rerolledThisTurn: false,
    momentumStacks:
      actorBefore.classId === 'vagrant_bladesman'
        ? Math.max(0, actorBefore.momentumStacks - 2)
        : actorBefore.momentumStacks,
    axiomTriangles:
      actorBefore.classId === 'void_architect' ? 0 : actorBefore.axiomTriangles,
  };

  const backlash = resolvePlayerBacklash(workingActor, edictIds);
  workingActor = recordCinderVesselIntake(backlash.playerAfter, backlash.recoilDamage);
  const hpRightAfterRecoil = workingActor.hp;
  const shieldRightAfterRecoil = workingActor.shield;

  let queuedBonus = initialQueuedBonus;
  const crown = checkCrownOfStolenHours(workingActor, edictIds);
  workingActor = decayTurnEndStatuses(crown.unit);
  if (crown.triggered) queuedBonus = workingActor.id;

  const cruc = checkCrucibleCovenant(workingActor, edictIds);
  workingActor = cruc.unit;

  const actorTempoAfter = computePostTurnTempo(workingActor, 0);
  workingActor = { ...workingActor, tempo: actorTempoAfter };

  const backlashScript = weaponScripts.backlashScript;
  const recoilGate: ResolvedHitGate = {
    hitIndex: 0,
    t: backlashScript.hits[0]?.t ?? 55,
    damage: backlash.recoilDamage,
    shieldAbsorbed: backlash.shieldAbsorbed,
    hpDamage: backlash.hpDamage,
    silverBlock: backlash.recoilDamage > 0 && backlash.hpDamage === 0,
    shieldBroken:
      backlash.shieldShattered > 0 || (actorBefore.shield > 0 && shieldRightAfterRecoil === 0),
    isImmune: false,
    triggeredLastRites: backlash.triggeredLastRites,
    targetHpAfter: workingActor.hp,
    targetShieldAfter: workingActor.shield,
    isLethalHit: hpRightAfterRecoil <= 0,
  };

  return {
    resolution: buildTurnResolution({
      actorId: workingActor.id,
      targetId: workingActor.id,
      kind: 'PLAYER_BACKLASH',
      moveId: weaponScripts.weaponId,
      actionScriptId: backlashScript.id,
      verdict: 'BACKLASH',
      evalResult,
      damageType: edictIds.includes('heretics_brand') ? 'TRUE' : 'PHYSICAL',
      preMitDamage: backlash.recoilDamage,
      totalDamage: backlash.recoilDamage,
      preHitShieldShred: backlash.shieldShattered,
      hits: [recoilGate],
      actorHeal: crown.healedAmount,
      actorShieldGain: crown.overhealShieldGained + cruc.shieldGained,
      actorSelfDamage: backlash.hpDamage,
      triggeredLastRitesOnTarget: backlash.triggeredLastRites,
      triggeredLastRitesOnActor: backlash.triggeredLastRites,
      triggeredCrownOfStolenHours: crown.triggered,
      actorTempoAfter,
      targetTempoAfter: targetBefore.tempo,
      lethalTargetId: workingActor.hp <= 0 ? workingActor.id : null,
    }),
    committedHitCount: 0,
    resolvedPlayer: actorIsPlayerSlot ? workingActor : targetBefore,
    resolvedEnemy: actorIsPlayerSlot ? targetBefore : workingActor,
    queuedBonusTurnActorId: queuedBonus,
  };
}
