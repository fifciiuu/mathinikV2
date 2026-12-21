import type { SeededRng } from '../rng.ts';
import type { EdictId } from '../types.ts';
import {
  DEFAULT_DODGE_CAP,
  EMPTY_CRIT_ROLL,
  MAX_AGILITY_PIPS,
  QUICKSILVER_SPUR_DODGE_CAP,
  applyMilestoneGuardDamage,
  buildTurnResolution,
  checkCrownOfStolenHours,
  checkCrucibleCovenant,
  clampAgilityPips,
  computeDodgeChance,
  resolveDodgeReactions,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
  type DodgeReactionOutcome,
  type GuardDamageOutcome,
  type WeaponSwapOutcome,
} from './combat_reactions.ts';
import type {
  Combatant,
  PendingTurnEnvelope,
  StatusId,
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
} from './enemy_ai.ts';
import { recordCinderVesselIntake } from './sigil_hooks.ts';
import {
  applyStatus,
  decayTurnEndStatuses,
  getStatusStacks,
  hasStatus,
  isInDesperation,
} from './statuses.ts';
import {
  computePostTurnTempo,
  syncUnitTempoForLiveSpd,
} from './tempo.ts';

export {
  DEFAULT_DODGE_CAP,
  EMPTY_CRIT_ROLL,
  MAX_AGILITY_PIPS,
  QUICKSILVER_SPUR_DODGE_CAP,
  applyMilestoneGuardDamage,
  buildTurnResolution,
  checkCrownOfStolenHours,
  checkCrucibleCovenant,
  clampAgilityPips,
  computeDodgeChance,
  resolveDodgeReactions,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
  type DodgeReactionOutcome,
  type GuardDamageOutcome,
  type WeaponSwapOutcome,
};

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
      isImmune: hit.isImmune,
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
        totalDamage: hit.isImmune ? 0 : plan.backlashSelfDamage,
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
  let dodgeAttackerTempoDelay = 0;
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

    if (dodged) {
      const react = resolveDodgeReactions(workingPlayer, edictIds);
      workingPlayer = react.defender;
      dodgeAttackerTempoDelay = react.attackerTempoDelay;
    } else {
      let additiveBonus = workingEnemy.bonusAdditiveDmg;
      if (desperation) additiveBonus += DESPERATION_DMG_BONUS;
      if (hasStatus(workingEnemy, 'empower')) additiveBonus += 0.25;

      const hitCount = Math.max(1, move.actionScript.hits.length);
      const allWarded =
        workingPlayer.invulnerableTurns > 0 || workingPlayer.goldenWardHits >= hitCount;
      const defenderForStrike =
        allWarded && workingPlayer.bulwarkPrimed
          ? { ...workingPlayer, bulwarkPrimed: false }
          : workingPlayer;

      const strike = computeStrikeDamage({
        attacker: workingEnemy,
        defender: defenderForStrike,
        damageType: move.damageType,
        hitCount,
        isUltimate,
        atk: getEffectiveAtk(workingEnemy),
        solveMult: move.powerMult * (autoCrit ? 1.5 : 1.0),
        heresyMult: 1.0,
        combo: 0,
        additiveBonusSum: additiveBonus,
        attackerWeakStacks: getStatusStacks(workingEnemy, 'weak'),
        defenderVulnStacks: getStatusStacks(workingPlayer, 'vulnerable'),
        edictIds,
      });

      preMitDamage = strike.preMitDamage;
      effectiveStat = strike.effectiveStat;
      mitigationMult = strike.mitigationMult;
      totalDamage = strike.totalDamage;

      if (strike.bulwarkConsumed) {
        workingPlayer = { ...workingPlayer, bulwarkPrimed: false };
      }

      const hitRes = resolveMultiHitGates(
        workingPlayer,
        totalDamage,
        move.damageType,
        move.actionScript.hits,
        strike.isImmune,
      );
      workingPlayer = hitRes.targetAfter;
      hits = hitRes.gates;
      isImmune = strike.isImmune || (hits.length > 0 && hits.every((g) => g.isImmune));
      totalDamage = hits.reduce((sum, g) => sum + g.damage, 0);
      triggeredLastRitesOnPlayer = hitRes.triggeredLastRites;

      const preShieldTaken = hits.reduce((sum, g) => sum + (g.isImmune ? 0 : g.damage), 0);
      if (preShieldTaken > 0) {
        workingPlayer = recordCinderVesselIntake(workingPlayer, preShieldTaken);
      }

      if (strike.bulwarkConsumed && strike.bulwarkShieldConverted > 0 && workingPlayer.hp > 0) {
        workingPlayer = applyShieldGain(workingPlayer, strike.bulwarkShieldConverted, edictIds).unit;
      }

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
        if (refHit.isImmune) reflectedDamage = 0;
        if (refHit.triggeredLastRites) triggeredLastRitesOnEnemy = true;
      }

      workingPlayer = checkCrucibleCovenant(workingPlayer, edictIds).unit;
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
          sourceUnit: workingEnemy,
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
            sourceUnit: workingEnemy,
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
  const enemyTempoAfter = computePostTurnTempo(workingEnemy, 0) + dodgeAttackerTempoDelay;
  workingEnemy = { ...workingEnemy, tempo: enemyTempoAfter };

  const lethalTargetId =
    workingPlayer.hp <= 0 ? workingPlayer.id : workingEnemy.hp <= 0 ? workingEnemy.id : null;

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
