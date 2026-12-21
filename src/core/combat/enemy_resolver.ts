import type { SeededRng } from '../rng.ts';
import type { EdictId } from '../types.ts';
import type {
  Combatant,
  CritBuffRollResult,
  PendingTurnEnvelope,
  StatusId,
  TurnResolution,
  TurnResolutionKind,
} from './combat_types.ts';
import {
  applyHealingOrSiphon,
  applyShieldGain,
  applySingleHitDamage,
  computeStrikeDamage,
  computeSurviveToReflectDamage,
  getEffectiveAtk,
  resolveMultiHitGates,
} from './damage.ts';
import {
  DESPERATION_DMG_BONUS,
  DESPERATION_LIFESTEAL_RATIO,
  ENEMY_BACKLASH_TEMPO_MULT,
  planEnemyTurn,
  resetUltimateOnGuardBreak,
} from './enemy_ai.ts';
import {
  applyStatus,
  decayTurnEndStatuses,
  getStatusStacks,
  hasStatus,
  isInDesperation,
} from './statuses.ts';
import {
  computePostTurnTempo,
  getBaseTempoInterval,
  syncUnitTempoForLiveSpd,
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
  const cap = defender.relicIds.includes('quicksilver_spur')
    ? QUICKSILVER_SPUR_DODGE_CAP
    : DEFAULT_DODGE_CAP;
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

export function checkCrownOfStolenHours(
  unit: Combatant,
  edictIds: readonly EdictId[],
): { readonly unit: Combatant; readonly triggered: boolean; readonly healedAmount: number } {
  if (
    !unit.relicIds.includes('crown_of_stolen_hours') ||
    unit.crownUsed ||
    unit.hp <= 0 ||
    unit.hp > unit.maxHp * 0.25
  ) {
    return { unit, triggered: false, healedAmount: 0 };
  }
  const heal = applyHealingOrSiphon(unit, Math.round(unit.maxHp * 0.25), { edictIds });
  return {
    unit: { ...heal.unit, crownUsed: true },
    triggered: true,
    healedAmount: heal.healed,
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

  let titansBurstDamage = 0;
  let triggeredLastRites = false;
  if (edictIds.includes('edict_of_titans') && broken.hp > 0) {
    const cap = Math.max(1, Math.round(getEffectiveAtk(attacker) * 3));
    titansBurstDamage = Math.min(cap, Math.max(1, Math.round(broken.maxHp * 0.1)));
    const hit = applySingleHitDamage(broken, titansBurstDamage, 'TRUE');
    broken = hit.unit;
    triggeredLastRites = hit.triggeredLastRites;
  }

  return {
    target: broken,
    guardDamageDealt: dealt,
    guardBroken: true,
    titansBurstDamage,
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

export interface EnemyTurnPrecomputeInput {
  readonly enemy: Combatant;
  readonly player: Combatant;
  readonly edictIds: readonly EdictId[];
  readonly rng: SeededRng;
  readonly queuedBonusTurnActorId: string | null;
}

export function precomputeEnemyTurn(input: EnemyTurnPrecomputeInput): PendingTurnEnvelope {
  const { edictIds, rng } = input;
  const enemyBefore = input.enemy;
  const playerBefore = input.player;
  const plan = planEnemyTurn(enemyBefore, rng);

  let workingEnemy: Combatant = {
    ...enemyBefore,
    ultimateCounter: plan.nextUltimateCounter,
    chargingUltimate: plan.nextChargingUltimate,
    lastMoveId: plan.nextLastMoveId,
  };
  let workingPlayer: Combatant = playerBefore;
  let queuedBonus = input.queuedBonusTurnActorId;

  if (plan.kind === 'BEGIN_ULTIMATE_CHARGE') {
    workingEnemy = decayTurnEndStatuses(workingEnemy);
    const tempoAfter = computePostTurnTempo(workingEnemy, 0);
    workingEnemy = { ...workingEnemy, tempo: tempoAfter };

    return {
      resolution: buildTurnResolution({
        actorId: workingEnemy.id,
        targetId: workingPlayer.id,
        kind: 'ENEMY_ULTIMATE_CHARGE',
        actionScriptId: plan.actionScript.id,
        damageType: 'TRUE',
        actorTempoAfter: tempoAfter,
        targetTempoAfter: workingPlayer.tempo,
      }),
      committedHitCount: 0,
      resolvedPlayer: workingPlayer,
      resolvedEnemy: workingEnemy,
      queuedBonusTurnActorId: queuedBonus,
    };
  }

  if (plan.kind === 'ENEMY_BACKLASH') {
    const hit = applySingleHitDamage(workingEnemy, plan.backlashSelfDamage, 'TRUE');
    workingEnemy = decayTurnEndStatuses(hit.unit);
    const tempoAfter = computePostTurnTempo(workingEnemy, 0, ENEMY_BACKLASH_TEMPO_MULT);
    workingEnemy = { ...workingEnemy, tempo: tempoAfter };

    const recoilGate = {
      hitIndex: 0,
      t: 60,
      damage: plan.backlashSelfDamage,
      shieldAbsorbed: 0,
      hpDamage: hit.hpDamage,
      silverBlock: false,
      shieldBroken: false,
      isImmune: false,
      triggeredLastRites: hit.triggeredLastRites,
      targetHpAfter: workingEnemy.hp,
      targetShieldAfter: workingEnemy.shield,
      isLethalHit: workingEnemy.hp <= 0,
    };

    return {
      resolution: buildTurnResolution({
        actorId: workingEnemy.id,
        targetId: workingEnemy.id,
        kind: 'ENEMY_BACKLASH',
        moveId: plan.move?.id ?? null,
        actionScriptId: plan.actionScript.id,
        damageType: 'TRUE',
        preMitDamage: plan.backlashSelfDamage,
        totalDamage: plan.backlashSelfDamage,
        hits: [recoilGate],
        actorSelfDamage: hit.hpDamage,
        triggeredLastRitesOnTarget: hit.triggeredLastRites,
        triggeredLastRitesOnActor: hit.triggeredLastRites,
        actorTempoAfter: tempoAfter,
        targetTempoAfter: workingPlayer.tempo,
        lethalTargetId: workingEnemy.hp <= 0 ? workingEnemy.id : null,
      }),
      committedHitCount: 0,
      resolvedPlayer: workingPlayer,
      resolvedEnemy: workingEnemy,
      queuedBonusTurnActorId: queuedBonus,
    };
  }

  const move = plan.move!;
  const isUltimate = move.isUltimate === true || plan.kind === 'FIRE_ULTIMATE';
  const desperation = isInDesperation(workingEnemy);
  const autoCrit = hasStatus(workingPlayer, 'torpor');
  const statusesToPlayer: StatusId[] = [];
  const statusesToEnemy: StatusId[] = [];

  let dodged = false;
  let isImmune = false;
  let preMitDamage = 0;
  let effectiveStat = 0;
  let mitigationMult = 1;
  let totalDamage = 0;
  let hits: readonly ReturnType<typeof resolveMultiHitGates>['gates'][number][] = [];
  let triggeredLastRitesOnPlayer = false;
  let triggeredLastRitesOnEnemy = false;
  let reflectedDamage = 0;
  let enemyHeal = 0;
  let enemyShieldGain = 0;
  let grievousSelfDamage = 0;
  let triggeredCrown = false;

  if (move.powerMult > 0) {
    const dodgeRes = rollAgilityDodge(workingPlayer, isUltimate, rng);
    dodged = dodgeRes.dodged;
    workingPlayer = dodgeRes.defenderAfter;

    if (!dodged) {
      let additiveBonus = workingEnemy.bonusAdditiveDmg;
      if (desperation) additiveBonus += DESPERATION_DMG_BONUS;
      if (hasStatus(workingEnemy, 'empower')) additiveBonus += 0.25;

      const strike = computeStrikeDamage({
        attacker: workingEnemy,
        defender: workingPlayer,
        damageType: move.damageType,
        hitCount: Math.max(1, move.actionScript.hits.length),
        atk: getEffectiveAtk(workingEnemy),
        solveMult: move.powerMult * (autoCrit ? 1.5 : 1.0),
        heresyMult: 1.0,
        combo: 0,
        additiveBonusSum: additiveBonus,
        attackerWeakStacks: getStatusStacks(workingEnemy, 'weak'),
        defenderVulnStacks: getStatusStacks(workingPlayer, 'vulnerable'),
        edictIds,
      });

      isImmune = strike.isImmune;
      preMitDamage = strike.preMitDamage;
      effectiveStat = strike.effectiveStat;
      mitigationMult = strike.mitigationMult;
      totalDamage = strike.totalDamage;

      if (strike.bulwarkShieldConverted > 0) {
        workingPlayer = applyShieldGain(
          { ...workingPlayer, bulwarkPrimed: false },
          strike.bulwarkShieldConverted,
          edictIds,
        ).unit;
      }

      const hitRes = resolveMultiHitGates(
        workingPlayer,
        totalDamage,
        move.damageType,
        move.actionScript.hits,
        isImmune,
      );
      workingPlayer = hitRes.targetAfter;
      hits = hitRes.gates;
      totalDamage = hitRes.gates.reduce((sum, g) => sum + g.damage, 0);
      triggeredLastRitesOnPlayer = hitRes.triggeredLastRites;

      const totalSiphonRatio =
        (move.effects?.siphonRatio ?? 0) +
        workingEnemy.lifestealRatio +
        (desperation ? DESPERATION_LIFESTEAL_RATIO : 0);
      if (totalSiphonRatio > 0 && totalDamage > 0 && !isImmune) {
        const siphon = applyHealingOrSiphon(
          workingEnemy,
          Math.round(totalDamage * totalSiphonRatio),
          { isSiphon: true, edictIds },
        );
        workingEnemy = siphon.unit;
        enemyHeal += siphon.healed;
        grievousSelfDamage += siphon.grievousSelfDamage;
        if (siphon.triggeredLastRites) triggeredLastRitesOnEnemy = true;
      }

      reflectedDamage = computeSurviveToReflectDamage(
        workingPlayer,
        hitRes.nonLethalPostMitTaken,
        hitRes.isLethal || triggeredLastRitesOnPlayer,
        false,
      );
      if (reflectedDamage > 0 && workingEnemy.hp > 0) {
        const refHit = applySingleHitDamage(workingEnemy, reflectedDamage, 'TRUE');
        workingEnemy = refHit.unit;
        if (refHit.triggeredLastRites) triggeredLastRitesOnEnemy = true;
      }

      const crown = checkCrownOfStolenHours(workingPlayer, edictIds);
      workingPlayer = crown.unit;
      if (crown.triggered) {
        triggeredCrown = true;
        queuedBonus = workingPlayer.id;
      }
    }
  }

  if (!dodged && !isImmune && move.effects) {
    if (move.effects.applyToTarget && workingPlayer.hp > 0) {
      for (const spec of move.effects.applyToTarget) {
        const res = applyStatus(workingPlayer, spec.id, {
          stacks: spec.stacks,
          durationTurns: spec.durationTurns,
          sourceAtk: getEffectiveAtk(workingEnemy),
          sourceRole: workingEnemy.role,
          flatDamagePerStack: spec.flatDamagePerStack ?? 6,
          edictIds,
        });
        workingPlayer = res.unit;
        if (res.appliedStatus) statusesToPlayer.push(res.appliedStatus);
      }
    }

    if (workingEnemy.hp > 0) {
      if (move.effects.selfShield && move.effects.selfShield > 0) {
        const sh = applyShieldGain(workingEnemy, move.effects.selfShield, edictIds);
        workingEnemy = sh.unit;
        enemyShieldGain += sh.gained;
      }
      if (move.effects.selfHeal && move.effects.selfHeal > 0) {
        const h = applyHealingOrSiphon(workingEnemy, move.effects.selfHeal, {
          isSiphon: false,
          edictIds,
        });
        workingEnemy = h.unit;
        enemyHeal += h.healed;
      }
      if (move.effects.applyToSelf) {
        for (const spec of move.effects.applyToSelf) {
          const res = applyStatus(workingEnemy, spec.id, {
            stacks: spec.stacks,
            durationTurns: spec.durationTurns,
            sourceAtk: getEffectiveAtk(workingEnemy),
            sourceRole: workingEnemy.role,
            edictIds,
          });
          workingEnemy = res.unit;
          if (res.appliedStatus) statusesToEnemy.push(res.appliedStatus);
        }
      }
    }
  }

  workingPlayer = syncUnitTempoForLiveSpd(playerBefore, workingPlayer);
  workingEnemy = decayTurnEndStatuses(workingEnemy);
  const enemyTempoAfter = computePostTurnTempo(workingEnemy, 0);
  workingEnemy = { ...workingEnemy, tempo: enemyTempoAfter };

  const lethalTargetId =
    workingPlayer.hp <= 0
      ? workingPlayer.id
      : workingEnemy.hp <= 0
        ? workingEnemy.id
        : null;

  return {
    resolution: buildTurnResolution({
      actorId: workingEnemy.id,
      targetId: workingPlayer.id,
      kind: 'ENEMY_STRIKE',
      moveId: move.id,
      actionScriptId: move.actionScript.id,
      damageType: move.damageType,
      isCrit: autoCrit,
      isUltimate,
      dodged,
      isImmune,
      preMitDamage,
      effectiveDefOrRes: effectiveStat,
      mitigationMult,
      totalDamage,
      hits,
      reflectedDamage,
      actorHeal: enemyHeal,
      actorShieldGain: enemyShieldGain,
      actorSelfDamage: reflectedDamage + grievousSelfDamage,
      grievousSelfDamage,
      triggeredLastRitesOnTarget: triggeredLastRitesOnPlayer,
      triggeredLastRitesOnActor: triggeredLastRitesOnEnemy,
      triggeredCrownOfStolenHours: triggeredCrown,
      statusesAppliedToTarget: statusesToPlayer,
      statusesAppliedToActor: statusesToEnemy,
      actorTempoAfter: enemyTempoAfter,
      targetTempoAfter: workingPlayer.tempo,
      lethalTargetId,
    }),
    committedHitCount: 0,
    resolvedPlayer: workingPlayer,
    resolvedEnemy: workingEnemy,
    queuedBonusTurnActorId: queuedBonus,
  };
}
