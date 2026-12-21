import { evaluateAnswer } from '../math/evaluator.ts';
import type { SeededRng } from '../rng.ts';
import type { EdictId, EvalResult, MathProblem } from '../types.ts';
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
  computeHeroAdditiveBonus,
  getActiveWeaponScripts,
  resolveDodgeReactions,
  resolveHybridWeaponSwap,
  resolvePlayerFailureTurn,
  rollAgilityDodge,
  type GuardDamageOutcome,
  type WeaponSwapOutcome,
} from './combat_reactions.ts';
import type {
  Combatant,
  DamageType,
  PendingTurnEnvelope,
  ResolvedHitGate,
  StatusId,
} from './combat_types.ts';
import {
  applyHealingOrSiphon,
  applyShieldGain,
  applySingleHitDamage,
  computeEffectiveDefensiveStat,
  computeEffectivePen,
  computeHyperbolicMitigation,
  computeStrikeDamage,
  computeSurviveToReflectDamage,
  foldExtraHitIntoLastGate,
  getEffectiveAtk,
  resolveMultiHitGates,
} from './damage.ts';
import { precomputeEnemyTurn } from './enemy_resolver.ts';
import {
  computeBaseDotPotencyMult,
  computeSigilBonusGuardDamage,
  computeSigilCritTempoDelay,
  hasCompletedCovenant,
  hasSigil,
  recordCinderVesselIntake,
  rollSigilStrikeStatuses,
} from './sigil_hooks.ts';
import {
  applyStatus,
  cleanseDebuffs,
  decayTurnEndStatuses,
  getStatusInstance,
  getStatusStacks,
  hasStatus,
  rollPreHitCritBuffs,
} from './statuses.ts';
import {
  CRIT_TEMPO_ADVANCE,
  computePostTurnTempo,
  syncUnitTempoForLiveSpd,
  type TempoStepInput,
} from './tempo.ts';

export {
  DEFAULT_DODGE_CAP,
  MAX_AGILITY_PIPS,
  QUICKSILVER_SPUR_DODGE_CAP,
  applyMilestoneGuardDamage,
  checkCrownOfStolenHours,
  checkCrucibleCovenant,
  clampAgilityPips,
  computeDodgeChance,
  precomputeEnemyTurn,
  resolveDodgeReactions,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
  type GuardDamageOutcome,
  type WeaponSwapOutcome,
};

export interface PlayerSolvePrecomputeInput {
  readonly actor: Combatant;
  readonly target: Combatant;
  readonly problem: MathProblem;
  readonly rawInput: string;
  readonly elapsedSec: number;
  readonly timedOut: boolean;
  readonly edictIds: readonly EdictId[];
  readonly rng: SeededRng;
  readonly timelineCtx: TempoStepInput;
  readonly actorIsPlayerSlot: boolean;
  readonly evalResultOverride?: EvalResult | undefined;
}

export function precomputePlayerTurn(input: PlayerSolvePrecomputeInput): PendingTurnEnvelope {
  const { edictIds, rng, problem, actor: actorBefore, target: targetBefore } = input;
  const evalResult =
    input.evalResultOverride ??
    evaluateAnswer({
      problem,
      rawInput: input.rawInput,
      elapsedSec: input.elapsedSec,
      timedOut: input.timedOut,
      edictIds,
      extraCritWindow: actorBefore.extraCritWindow,
    });
  const weaponScripts = getActiveWeaponScripts(actorBefore);

  if (evalResult.verdict === 'WHIFF' || evalResult.verdict === 'BACKLASH') {
    return resolvePlayerFailureTurn(
      actorBefore,
      targetBefore,
      evalResult,
      weaponScripts,
      edictIds,
      input.actorIsPlayerSlot,
      input.timelineCtx.queuedBonusTurnActorId,
    );
  }

  const hadTorporBefore = hasStatus(targetBefore, 'torpor');
  const isGrazeVerdict = evalResult.verdict === 'GRAZE';
  const isCrit = evalResult.verdict === 'CRIT' || hadTorporBefore;
  const isHeresy = problem.heresyTier !== 'NONE';
  const effectiveSolveMult =
    hadTorporBefore && evalResult.verdict !== 'CRIT'
      ? (edictIds.includes('measured_tempo') ? 1.0 : 1.5)
      : evalResult.solveMult;
  const effectiveGuardBase = hadTorporBefore ? 51 : evalResult.guardDamage;

  let workingActor: Combatant = {
    ...actorBefore,
    combo: isGrazeVerdict ? actorBefore.combo : actorBefore.combo + 1,
    agility: isGrazeVerdict
      ? clampAgilityPips(Math.max(0, actorBefore.agility - 1))
      : actorBefore.agility,
    cleanSolveCount: actorBefore.cleanSolveCount + 1,
    cleanSolveStreak: actorBefore.cleanSolveStreak + 1,
    momentumStacks:
      actorBefore.classId === 'vagrant_bladesman'
        ? Math.min(5, actorBefore.momentumStacks + 1)
        : actorBefore.momentumStacks,
    temperedMarrowBonus:
      actorBefore.classId === 'bloodforged_ravager'
        ? Math.min(24, actorBefore.temperedMarrowBonus + 2)
        : actorBefore.temperedMarrowBonus,
  };
  let workingTarget: Combatant = targetBefore;
  const statusesAppliedToTarget: StatusId[] = [];
  const statusesAppliedToActor: StatusId[] = [];
  let actorHeal = 0;
  let actorShieldGain = 0;

  if (hasSigil(workingActor, 'sanctum_of_gold') && workingActor.cleanSolveStreak % 5 === 0) {
    workingActor = { ...workingActor, goldenWardHits: workingActor.goldenWardHits + 1 };
  }

  let snappedAxiomCollapse = false;
  if (workingActor.classId === 'void_architect') {
    const nextTri = workingActor.axiomTriangles + 1;
    snappedAxiomCollapse = nextTri >= 3;
    workingActor = { ...workingActor, axiomTriangles: snappedAxiomCollapse ? 0 : nextTri };
  }

  let critBuffRoll = EMPTY_CRIT_ROLL;
  if (isCrit) {
    const buffRoll = rollPreHitCritBuffs(workingActor, rng, edictIds);
    workingActor = buffRoll.actor;
    critBuffRoll = buffRoll.result;
    actorShieldGain += buffRoll.shieldGained;
    statusesAppliedToActor.push(...buffRoll.result.appliedBuffs);

    if (hasSigil(workingActor, 'covenant_lantern_2')) {
      const sh = applyShieldGain(workingActor, 6, edictIds);
      workingActor = sh.unit;
      actorShieldGain += sh.gained;
    }
    if (hasSigil(workingActor, 'covenant_quicksilver_2')) {
      workingActor = { ...workingActor, agility: clampAgilityPips(workingActor.agility + 1) };
    }
  }

  if (workingActor.classId === 'bastion_warden') {
    const sh = applyShieldGain(workingActor, 5, edictIds);
    workingActor = isCrit ? { ...sh.unit, bulwarkPrimed: true } : sh.unit;
    actorShieldGain += sh.gained;
  }
  if (workingActor.classId === 'sanguine_scribe') {
    const h = applyHealingOrSiphon(workingActor, isCrit ? 12 : 6, { edictIds });
    workingActor = isCrit ? cleanseDebuffs(h.unit, 1).unit : h.unit;
    actorHeal += h.healed;
    actorShieldGain += h.overhealShieldGained;
  }

  let tempoAdvanceRatio = isCrit
    ? Math.max(CRIT_TEMPO_ADVANCE, evalResult.tempoAdvanceRatio)
    : evalResult.tempoAdvanceRatio;
  if (isCrit && (workingActor.classId === 'nightblade_calculist' || workingActor.classId === 'void_architect')) {
    tempoAdvanceRatio += 0.15;
  }
  if (workingActor.classId === 'gilded_cutthroat' && workingActor.switchedWeaponThisTurn) {
    tempoAdvanceRatio += 0.1;
  }
  if (problem.tags.isChained && edictIds.includes('trial_of_chains')) tempoAdvanceRatio += 0.12;
  if (workingActor.relicIds.includes('iron_pendulum') && workingActor.cleanSolveCount % 3 === 0) {
    tempoAdvanceRatio += 0.2;
    const sh = applyShieldGain(workingActor, 10, edictIds);
    workingActor = sh.unit;
    actorShieldGain += sh.gained;
  }
  if (isHeresy && hasSigil(workingActor, 'ascendant_heresy')) {
    tempoAdvanceRatio += 0.2;
    const missingHp = Math.max(0, workingActor.maxHp - workingActor.hp);
    if (missingHp > 0) {
      const h = applyHealingOrSiphon(workingActor, Math.max(1, Math.round(missingHp * 0.1)), { edictIds });
      workingActor = h.unit;
      actorHeal += h.healed;
      actorShieldGain += h.overhealShieldGained;
    }
  }

  const chosenScript = isCrit
    ? weaponScripts.critScript
    : isGrazeVerdict
      ? weaponScripts.grazeScript
      : weaponScripts.normalScript;
  const convertToTrue =
    (isCrit &&
      (workingActor.classId === 'bloodforged_ravager' ||
        workingActor.classId === 'vengeful_justiciar')) ||
    snappedAxiomCollapse;
  const damageType: DamageType = convertToTrue ? 'TRUE' : weaponScripts.damageType;

  const dodge = rollAgilityDodge(workingTarget, false, rng);
  workingTarget = dodge.defenderAfter;
  let dodgeAttackerTempoDelay = 0;

  let preMitDamage = 0;
  let effectiveStat = 0;
  let mitigationMult = 1;
  let totalDamage = 0;
  let bonusTrueDamage = 0;
  let preHitShieldShred = 0;
  let guardDamageDealt = 0;
  let guardBroken = false;
  let reflectedDamage = 0;
  let triggeredLastRitesOnTarget = false;
  let triggeredLastRitesOnActor = false;
  let triggeredCrown = false;
  let queuedBonus = input.timelineCtx.queuedBonusTurnActorId;
  let hits: readonly ResolvedHitGate[] = [];
  let isImmune = false;

  if (dodge.dodged) {
    const react = resolveDodgeReactions(workingTarget, edictIds);
    workingTarget = react.defender;
    dodgeAttackerTempoDelay = react.attackerTempoDelay;
  } else {
    const additiveBonusSum = computeHeroAdditiveBonus(
      workingActor,
      workingTarget,
      damageType,
      problem,
      evalResult,
      input.elapsedSec,
      isCrit,
      edictIds,
      input.timelineCtx,
    );

    if (isCrit && workingActor.classId === 'flagellant_reaver') {
      const shred = Math.min(workingTarget.shield, 10);
      workingTarget = { ...workingTarget, shield: workingTarget.shield - shred };
      preHitShieldShred += shred;
    }
    if (workingActor.classId === 'gallows_marksman') {
      const shred = Math.min(workingTarget.shield, 8);
      workingTarget = { ...workingTarget, shield: workingTarget.shield - shred };
      preHitShieldShred += shred;
    }

    const hitCount = Math.max(1, chosenScript.hits.length);
    const allWarded =
      workingTarget.invulnerableTurns > 0 || workingTarget.goldenWardHits >= hitCount;
    const defenderForStrike =
      allWarded && workingTarget.bulwarkPrimed
        ? { ...workingTarget, bulwarkPrimed: false }
        : workingTarget;

    const strike = computeStrikeDamage({
      attacker: workingActor,
      defender: defenderForStrike,
      damageType,
      hitCount,
      atk: getEffectiveAtk(workingActor),
      solveMult: effectiveSolveMult,
      heresyMult: evalResult.heresyMult,
      combo: workingActor.combo,
      hasAsymptote: workingActor.hasAsymptote || hasSigil(workingActor, 'asymptote'),
      additiveBonusSum,
      attackerWeakStacks: getStatusStacks(workingActor, 'weak'),
      defenderVulnStacks: getStatusStacks(workingTarget, 'vulnerable'),
      edictIds,
      forceZeroPen: convertToTrue,
    });

    preMitDamage = strike.preMitDamage;
    effectiveStat = strike.effectiveStat;
    mitigationMult = strike.mitigationMult;
    totalDamage = strike.totalDamage;

    if (strike.bulwarkConsumed) workingTarget = { ...workingTarget, bulwarkPrimed: false };

    const hitRes = resolveMultiHitGates(
      workingTarget,
      totalDamage,
      damageType,
      chosenScript.hits,
      strike.isImmune,
    );
    workingTarget = hitRes.targetAfter;
    let mutableGates = [...hitRes.gates];
    isImmune = strike.isImmune || (mutableGates.length > 0 && mutableGates.every((g) => g.isImmune));
    triggeredLastRitesOnTarget = hitRes.triggeredLastRites;

    const preShieldTakenByTarget = mutableGates.reduce((sum, g) => sum + (g.isImmune ? 0 : g.damage), 0);
    if (preShieldTakenByTarget > 0) {
      workingTarget = recordCinderVesselIntake(workingTarget, preShieldTakenByTarget);
    }

    if (!isImmune && !triggeredLastRitesOnTarget && workingTarget.hp > 0) {
      if (isCrit && workingActor.cinderVesselStored > 0 && hasSigil(workingActor, 'cinder_vessel')) {
        const stored = workingActor.cinderVesselStored;
        workingActor = { ...workingActor, cinderVesselStored: 0 };
        const effRes = computeEffectiveDefensiveStat(workingTarget, 'MAGIC', edictIds, workingActor.role);
        const effPen = computeEffectivePen(workingActor, 'MAGIC', edictIds, false);
        const magMit = computeHyperbolicMitigation(effRes, effPen, 'MAGIC', workingTarget.role);
        const cinderDmg = Math.max(1, Math.round(stored * magMit));
        const cinderHit = applySingleHitDamage(workingTarget, cinderDmg, 'MAGIC');
        workingTarget = cinderHit.unit;
        mutableGates = foldExtraHitIntoLastGate(mutableGates, cinderDmg, cinderHit);
        if (cinderHit.triggeredLastRites) triggeredLastRitesOnTarget = true;
      }

      let preGuardBonusTrue = 0;
      if (edictIds.includes('soul_bleed')) preGuardBonusTrue += 15;
      if (workingActor.relicIds.includes('voltaic_censer') && workingActor.cleanSolveCount % 2 === 0) {
        preGuardBonusTrue += Math.round(18 + getEffectiveAtk(workingActor) * 0.4);
      }
      if (isCrit && workingActor.classId === 'blight_astrologer') {
        const blightEntry = getStatusInstance(workingTarget, 'blight');
        if (blightEntry && blightEntry.stacks > 0) {
          const effAtk = getEffectiveAtk(workingActor);
          const perTurnRatio =
            blightEntry.hasCovenant || hasCompletedCovenant(workingActor, 'plaguebearer') ? 0.035 : 0.02;
          const piece2Mult = computeBaseDotPotencyMult(workingActor, 'blight');
          const perTurnRaw = Math.round(
            Math.min(
              Math.round(effAtk * 3.0),
              Math.max(1, Math.round(workingTarget.maxHp * perTurnRatio * blightEntry.stacks)),
            ) * piece2Mult,
          );
          const detonateCap = Math.max(1, Math.round(effAtk * 2.5));
          const rawDetonate = Math.max(1, Math.round(perTurnRaw * blightEntry.remainingTurns * 0.5));
          preGuardBonusTrue += Math.min(detonateCap, rawDetonate);
        }
      }

      if (preGuardBonusTrue > 0 && workingTarget.hp > 0 && !triggeredLastRitesOnTarget) {
        const bonusHit = applySingleHitDamage(workingTarget, preGuardBonusTrue, 'TRUE');
        workingTarget = bonusHit.unit;
        if (!bonusHit.isImmune) bonusTrueDamage += preGuardBonusTrue;
        mutableGates = foldExtraHitIntoLastGate(mutableGates, preGuardBonusTrue, bonusHit);
        if (bonusHit.triggeredLastRites) triggeredLastRitesOnTarget = true;
      }

      if (workingTarget.hp > 0 && !triggeredLastRitesOnTarget) {
        const sigilGuardBonus = computeSigilBonusGuardDamage(workingActor, workingTarget, isCrit);
        const guardRes = applyMilestoneGuardDamage(
          workingActor,
          workingTarget,
          effectiveGuardBase + evalResult.heresyGuardBonus + sigilGuardBonus,
          edictIds,
        );
        workingTarget = guardRes.target;
        guardDamageDealt = guardRes.guardDamageDealt;
        guardBroken = guardRes.guardBroken;
        if (guardRes.burstOutcome !== null && guardRes.titansBurstDamage > 0) {
          bonusTrueDamage += guardRes.titansBurstDamage;
          mutableGates = foldExtraHitIntoLastGate(mutableGates, guardRes.titansBurstDamage, guardRes.burstOutcome);
        }
        if (guardRes.triggeredLastRites) triggeredLastRitesOnTarget = true;
      }
    }

    if (strike.bulwarkConsumed && strike.bulwarkShieldConverted > 0 && workingTarget.hp > 0) {
      workingTarget = applyShieldGain(workingTarget, strike.bulwarkShieldConverted, edictIds).unit;
    }

    hits = mutableGates;
    totalDamage = hits.reduce((sum, g) => sum + g.damage, 0);

    if (workingTarget.hp > 0 && !isImmune && !triggeredLastRitesOnTarget) {
      const srcAtk = getEffectiveAtk(workingActor);
      const applyTargetStatus = (id: StatusId, stacks = 1, durationTurns?: number) => {
        const res = applyStatus(workingTarget, id, {
          stacks,
          durationTurns,
          sourceAtk: srcAtk,
          sourceRole: workingActor.role,
          sourceUnit: workingActor,
          edictIds,
        });
        workingTarget = res.unit;
        if (res.appliedStatus) statusesAppliedToTarget.push(res.appliedStatus);
      };

      let critTempoDelay = 0;
      if (isCrit && workingActor.classId === 'vagrant_bladesman') critTempoDelay += 15;
      if (isCrit) critTempoDelay += computeSigilCritTempoDelay(workingActor);
      if (critTempoDelay > 0) {
        workingTarget = { ...workingTarget, tempo: Math.max(0, workingTarget.tempo + critTempoDelay) };
      }

      if (isCrit && workingActor.classId === 'aether_lancer') applyTargetStatus('weak', 1);
      if (workingActor.classId === 'runefist_ascetic') applyTargetStatus('vulnerable', 1);
      if (workingActor.classId === 'cinder_apostate') applyTargetStatus('blaze', 1);
      if (workingActor.classId === 'blight_astrologer') applyTargetStatus('blight', 1, 3);
      if (isCrit && workingActor.classId === 'gilded_cutthroat') {
        if (weaponScripts.weaponId === 'throwing_daggers') applyTargetStatus('bleed', 1);
        else if (weaponScripts.weaponId === 'wand') applyTargetStatus('blaze', 1);
      }
      if (isCrit && workingActor.classId === 'bloodforged_ravager') applyTargetStatus('slow', 1);
      if (snappedAxiomCollapse) applyTargetStatus('sunder', 1);

      for (const spec of rollSigilStrikeStatuses(workingActor, isCrit, isHeresy, rng)) {
        if (workingTarget.hp <= 0) break;
        applyTargetStatus(spec.id, spec.stacks, spec.durationTurns);
      }
    }

    const triggeredTorporNow = !hadTorporBefore && hasStatus(workingTarget, 'torpor');
    if (hasCompletedCovenant(workingActor, 'hourglass')) {
      if (guardBroken) tempoAdvanceRatio += 0.25;
      if (triggeredTorporNow) tempoAdvanceRatio += 0.25;
    }

    const effLifesteal = workingActor.lifestealRatio + (isCrit ? workingActor.critLifestealRatio : 0);
    if (effLifesteal > 0 && totalDamage > 0) {
      const ls = applyHealingOrSiphon(workingActor, Math.round(totalDamage * effLifesteal), {
        isSiphon: true,
        edictIds,
      });
      workingActor = ls.unit;
      actorHeal += ls.healed;
      actorShieldGain += ls.overhealShieldGained;
    }

    reflectedDamage = computeSurviveToReflectDamage(
      workingTarget,
      hitRes.nonLethalPostMitTaken,
      workingTarget.hp <= 0 || triggeredLastRitesOnTarget,
      false,
    );
    if (reflectedDamage > 0 && workingActor.hp > 0) {
      const refHit = applySingleHitDamage(workingActor, reflectedDamage, 'TRUE');
      workingActor = refHit.unit;
      if (refHit.isImmune) reflectedDamage = 0;
      else workingActor = recordCinderVesselIntake(workingActor, reflectedDamage);
      if (refHit.triggeredLastRites) triggeredLastRitesOnActor = true;
    }

    workingTarget = checkCrucibleCovenant(workingTarget, edictIds).unit;
    const crownTarget = checkCrownOfStolenHours(workingTarget, edictIds);
    workingTarget = crownTarget.unit;
    if (crownTarget.triggered) {
      triggeredCrown = true;
      queuedBonus = workingTarget.id;
    }

    const crownActor = checkCrownOfStolenHours(workingActor, edictIds);
    workingActor = crownActor.unit;
    if (crownActor.triggered) {
      triggeredCrown = true;
      actorHeal += crownActor.healedAmount;
      actorShieldGain += crownActor.overhealShieldGained;
      queuedBonus = workingActor.id;
    }
  }

  workingActor = { ...workingActor, quicksilverNextSolveBonus: false, rerolledThisTurn: false };
  workingTarget = syncUnitTempoForLiveSpd(targetBefore, workingTarget);
  workingActor = decayTurnEndStatuses(workingActor);
  const crucActor = checkCrucibleCovenant(workingActor, edictIds);
  workingActor = crucActor.unit;
  actorShieldGain += crucActor.shieldGained;

  const actorTempoAfter = computePostTurnTempo(workingActor, tempoAdvanceRatio) + dodgeAttackerTempoDelay;
  workingActor = { ...workingActor, tempo: actorTempoAfter };

  const lethalTargetId =
    workingTarget.hp <= 0 ? workingTarget.id : workingActor.hp <= 0 ? workingActor.id : null;

  return {
    resolution: buildTurnResolution({
      actorId: workingActor.id,
      targetId: workingTarget.id,
      kind: 'PLAYER_STRIKE',
      moveId: weaponScripts.weaponId,
      actionScriptId: chosenScript.id,
      verdict: evalResult.verdict,
      evalResult,
      damageType,
      isCrit,
      dodged: dodge.dodged,
      isImmune,
      preMitDamage,
      effectiveDefOrRes: effectiveStat,
      mitigationMult,
      totalDamage,
      bonusTrueDamage,
      preHitShieldShred,
      critBuffRoll,
      hits,
      guardDamageDealt,
      guardBroken,
      reflectedDamage,
      actorHeal,
      actorShieldGain,
      actorSelfDamage: reflectedDamage,
      triggeredLastRitesOnTarget,
      triggeredLastRitesOnActor,
      triggeredCrownOfStolenHours: triggeredCrown,
      statusesAppliedToTarget,
      statusesAppliedToActor,
      actorTempoAfter,
      targetTempoAfter: workingTarget.tempo,
      lethalTargetId,
    }),
    committedHitCount: 0,
    resolvedPlayer: input.actorIsPlayerSlot ? workingActor : workingTarget,
    resolvedEnemy: input.actorIsPlayerSlot ? workingTarget : workingActor,
    queuedBonusTurnActorId: queuedBonus,
  };
}
