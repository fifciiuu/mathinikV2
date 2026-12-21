import { evaluateAnswer } from '../math/evaluator.ts';
import type { SeededRng } from '../rng.ts';
import type { ActionScript } from '../timing/action_schema.ts';
import type { EdictId, EvalResult, MathProblem } from '../types.ts';
import type {
  Combatant,
  DamageType,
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
  resolvePlayerBacklash,
} from './damage.ts';
import { FALLBACK_ENEMY_ACTION_SCRIPT } from './enemy_ai.ts';
import {
  DEFAULT_DODGE_CAP,
  EMPTY_CRIT_ROLL,
  MAX_AGILITY_PIPS,
  QUICKSILVER_SPUR_DODGE_CAP,
  applyMilestoneGuardDamage,
  buildTurnResolution,
  checkCrownOfStolenHours,
  clampAgilityPips,
  computeDodgeChance,
  precomputeEnemyTurn,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
  type GuardDamageOutcome,
  type WeaponSwapOutcome,
} from './enemy_resolver.ts';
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
  willUnitActNextAfterCurrentTurn,
  type TempoStepInput,
} from './tempo.ts';

export {
  DEFAULT_DODGE_CAP,
  MAX_AGILITY_PIPS,
  QUICKSILVER_SPUR_DODGE_CAP,
  applyMilestoneGuardDamage,
  checkCrownOfStolenHours,
  clampAgilityPips,
  computeDodgeChance,
  precomputeEnemyTurn,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
  type GuardDamageOutcome,
  type WeaponSwapOutcome,
};

const PLAYER_WHIFF_SCRIPT_ID = 'player_whiff';
const PLAYER_BACKLASH_SCRIPT_ID = 'player_backlash_recoil';

function getActiveWeaponConfig(actor: Combatant): {
  readonly weaponId: string;
  readonly damageType: DamageType;
  readonly actionScript: ActionScript;
  readonly critActionScript?: ActionScript | undefined;
} {
  return (
    actor.weapons[actor.activeWeaponSlot] ??
    actor.weapons[0] ?? {
      weaponId: 'sword',
      damageType: 'PHYSICAL',
      actionScript: FALLBACK_ENEMY_ACTION_SCRIPT,
    }
  );
}

function computeHeroAdditiveBonus(
  actor: Combatant,
  target: Combatant,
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

  return sum;
}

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
      extraCritWindow: actorBefore.classId === 'nightblade_calculist' ? 0.03 : 0,
    });

  if (evalResult.verdict === 'WHIFF') {
    let workingActor = decayTurnEndStatuses({
      ...actorBefore,
      combo: 0,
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
        actionScriptId: PLAYER_WHIFF_SCRIPT_ID,
        verdict: 'WHIFF',
        evalResult,
        damageType: getActiveWeaponConfig(workingActor).damageType,
        actorTempoAfter,
        targetTempoAfter: targetBefore.tempo,
      }),
      committedHitCount: 0,
      resolvedPlayer: input.actorIsPlayerSlot ? workingActor : targetBefore,
      resolvedEnemy: input.actorIsPlayerSlot ? targetBefore : workingActor,
      queuedBonusTurnActorId: input.timelineCtx.queuedBonusTurnActorId,
    };
  }

  if (evalResult.verdict === 'BACKLASH') {
    let workingActor: Combatant = {
      ...actorBefore,
      combo: 0,
      momentumStacks:
        actorBefore.classId === 'vagrant_bladesman'
          ? Math.max(0, actorBefore.momentumStacks - 2)
          : actorBefore.momentumStacks,
      axiomTriangles:
        actorBefore.classId === 'void_architect' ? 0 : actorBefore.axiomTriangles,
    };

    const backlash = resolvePlayerBacklash(workingActor, edictIds);
    workingActor = backlash.playerAfter;

    let queuedBonus = input.timelineCtx.queuedBonusTurnActorId;
    const crown = checkCrownOfStolenHours(workingActor, edictIds);
    workingActor = decayTurnEndStatuses(crown.unit);
    if (crown.triggered) queuedBonus = workingActor.id;

    const actorTempoAfter = computePostTurnTempo(workingActor, 0);
    workingActor = { ...workingActor, tempo: actorTempoAfter };

    const recoilGate = {
      hitIndex: 0,
      t: 60,
      damage: backlash.recoilDamage,
      shieldAbsorbed: backlash.shieldAbsorbed,
      hpDamage: backlash.hpDamage,
      silverBlock: backlash.recoilDamage > 0 && backlash.hpDamage === 0,
      shieldBroken:
        backlash.shieldShattered > 0 || (actorBefore.shield > 0 && workingActor.shield === 0),
      isImmune: false,
      triggeredLastRites: backlash.triggeredLastRites,
      targetHpAfter: backlash.playerAfter.hp,
      targetShieldAfter: backlash.playerAfter.shield,
      isLethalHit: backlash.isLethal,
    };

    return {
      resolution: buildTurnResolution({
        actorId: workingActor.id,
        targetId: workingActor.id,
        kind: 'PLAYER_BACKLASH',
        actionScriptId: PLAYER_BACKLASH_SCRIPT_ID,
        verdict: 'BACKLASH',
        evalResult,
        damageType: edictIds.includes('heretics_brand') ? 'TRUE' : 'PHYSICAL',
        preMitDamage: backlash.recoilDamage,
        totalDamage: backlash.recoilDamage,
        preHitShieldShred: backlash.shieldShattered,
        hits: [recoilGate],
        actorHeal: crown.healedAmount,
        actorSelfDamage: backlash.hpDamage,
        triggeredLastRitesOnTarget: backlash.triggeredLastRites,
        triggeredLastRitesOnActor: backlash.triggeredLastRites,
        triggeredCrownOfStolenHours: crown.triggered,
        actorTempoAfter,
        targetTempoAfter: targetBefore.tempo,
        lethalTargetId: workingActor.hp <= 0 ? workingActor.id : null,
      }),
      committedHitCount: 0,
      resolvedPlayer: input.actorIsPlayerSlot ? workingActor : targetBefore,
      resolvedEnemy: input.actorIsPlayerSlot ? targetBefore : workingActor,
      queuedBonusTurnActorId: queuedBonus,
    };
  }

  const autoCritFromTorpor = hasStatus(targetBefore, 'torpor');
  const isCrit = evalResult.verdict === 'CRIT' || autoCritFromTorpor;
  const effectiveSolveMult =
    autoCritFromTorpor && evalResult.verdict !== 'CRIT'
      ? (edictIds.includes('measured_tempo') ? 1.0 : 1.5)
      : evalResult.solveMult;
  const effectiveGuardBase = autoCritFromTorpor ? 51 : evalResult.guardDamage;

  let workingActor: Combatant = {
    ...actorBefore,
    combo: actorBefore.combo + 1,
    cleanSolveCount: actorBefore.cleanSolveCount + 1,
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

  const weaponCfg = getActiveWeaponConfig(workingActor);
  const chosenScript =
    isCrit && weaponCfg.critActionScript ? weaponCfg.critActionScript : weaponCfg.actionScript;
  const convertToTrue =
    (isCrit &&
      (workingActor.classId === 'bloodforged_ravager' ||
        workingActor.classId === 'vengeful_justiciar')) ||
    snappedAxiomCollapse;
  const damageType: DamageType = convertToTrue ? 'TRUE' : weaponCfg.damageType;

  const dodge = rollAgilityDodge(workingTarget, false, rng);
  workingTarget = dodge.defenderAfter;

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
  let hits: readonly ReturnType<typeof resolveMultiHitGates>['gates'][number][] = [];
  let isImmune = false;

  if (!dodge.dodged) {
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

    const strike = computeStrikeDamage({
      attacker: workingActor,
      defender: workingTarget,
      damageType,
      hitCount: Math.max(1, chosenScript.hits.length),
      atk: getEffectiveAtk(workingActor),
      solveMult: effectiveSolveMult,
      heresyMult: evalResult.heresyMult,
      combo: workingActor.combo,
      hasAsymptote: workingActor.hasAsymptote,
      additiveBonusSum: computeHeroAdditiveBonus(
        workingActor,
        workingTarget,
        problem,
        evalResult,
        input.elapsedSec,
        isCrit,
        edictIds,
        input.timelineCtx,
      ),
      attackerWeakStacks: getStatusStacks(workingActor, 'weak'),
      defenderVulnStacks: getStatusStacks(workingTarget, 'vulnerable'),
      edictIds,
      forceZeroPen: convertToTrue,
    });

    isImmune = strike.isImmune;
    preMitDamage = strike.preMitDamage;
    effectiveStat = strike.effectiveStat;
    mitigationMult = strike.mitigationMult;
    totalDamage = strike.totalDamage;

    if (strike.bulwarkShieldConverted > 0) {
      workingTarget = applyShieldGain(
        { ...workingTarget, bulwarkPrimed: false },
        strike.bulwarkShieldConverted,
        edictIds,
      ).unit;
    }

    const hitRes = resolveMultiHitGates(
      workingTarget,
      totalDamage,
      damageType,
      chosenScript.hits,
      isImmune,
    );
    workingTarget = hitRes.targetAfter;
    hits = hitRes.gates;
    totalDamage = hitRes.gates.reduce((sum, g) => sum + g.damage, 0);
    triggeredLastRitesOnTarget = hitRes.triggeredLastRites;

    if (!isImmune && !triggeredLastRitesOnTarget) {
      if (edictIds.includes('soul_bleed')) bonusTrueDamage += 15;
      if (workingActor.relicIds.includes('voltaic_censer') && workingActor.cleanSolveCount % 2 === 0) {
        bonusTrueDamage += Math.round(18 + getEffectiveAtk(workingActor) * 0.4);
      }
      if (isCrit && workingActor.classId === 'blight_astrologer') {
        const blightEntry = getStatusInstance(workingTarget, 'blight');
        if (blightEntry && blightEntry.stacks > 0) {
          const perTurnRatio = blightEntry.hasCovenant ? 0.035 : 0.02;
          const perTurnRaw = Math.min(
            Math.round(getEffectiveAtk(workingActor) * 3.0),
            Math.max(1, Math.round(workingTarget.maxHp * perTurnRatio * blightEntry.stacks)),
          );
          bonusTrueDamage += Math.max(1, Math.round(perTurnRaw * blightEntry.remainingTurns * 0.5));
        }
      }

      if (bonusTrueDamage > 0 && workingTarget.hp > 0) {
        const bonusHit = applySingleHitDamage(workingTarget, bonusTrueDamage, 'TRUE');
        workingTarget = bonusHit.unit;
        if (bonusHit.triggeredLastRites) triggeredLastRitesOnTarget = true;
      }

      const guardRes = applyMilestoneGuardDamage(
        workingActor,
        workingTarget,
        effectiveGuardBase + evalResult.heresyGuardBonus,
        edictIds,
      );
      workingTarget = guardRes.target;
      guardDamageDealt = guardRes.guardDamageDealt;
      guardBroken = guardRes.guardBroken;
      bonusTrueDamage += guardRes.titansBurstDamage;
      if (guardRes.triggeredLastRites) triggeredLastRitesOnTarget = true;
    }

    if (workingTarget.hp > 0 && !isImmune) {
      const srcAtk = getEffectiveAtk(workingActor);
      const applyTargetStatus = (id: StatusId, stacks = 1) => {
        const res = applyStatus(workingTarget, id, {
          stacks,
          sourceAtk: srcAtk,
          sourceRole: workingActor.role,
          hasCovenant: workingActor.hasDotCovenant,
          edictIds,
        });
        workingTarget = res.unit;
        if (res.appliedStatus) statusesAppliedToTarget.push(res.appliedStatus);
      };

      if (isCrit && workingActor.classId === 'vagrant_bladesman') {
        workingTarget = { ...workingTarget, tempo: Math.max(0, workingTarget.tempo + 15) };
      }
      if (isCrit && workingActor.classId === 'aether_lancer') applyTargetStatus('weak', 1);
      if (workingActor.classId === 'runefist_ascetic') applyTargetStatus('vulnerable', 1);
      if (workingActor.classId === 'cinder_apostate') applyTargetStatus('blaze', 1);
      if (workingActor.classId === 'blight_astrologer') applyTargetStatus('blight', 1);
      if (isCrit && workingActor.classId === 'gilded_cutthroat') {
        if (weaponCfg.weaponId === 'throwing_daggers') applyTargetStatus('bleed', 1);
        else if (weaponCfg.weaponId === 'wand') applyTargetStatus('blaze', 1);
      }
      if (isCrit && workingActor.classId === 'bloodforged_ravager') applyTargetStatus('slow', 1);
      if (snappedAxiomCollapse) applyTargetStatus('sunder', 1);
    }

    if (workingActor.lifestealRatio > 0 && totalDamage > 0) {
      const ls = applyHealingOrSiphon(
        workingActor,
        Math.round(totalDamage * workingActor.lifestealRatio),
        { isSiphon: true, edictIds },
      );
      workingActor = ls.unit;
      actorHeal += ls.healed;
    }

    reflectedDamage = computeSurviveToReflectDamage(
      workingTarget,
      hitRes.nonLethalPostMitTaken,
      hitRes.isLethal || triggeredLastRitesOnTarget,
      false,
    );
    if (reflectedDamage > 0 && workingActor.hp > 0) {
      const refHit = applySingleHitDamage(workingActor, reflectedDamage, 'TRUE');
      workingActor = refHit.unit;
      if (refHit.triggeredLastRites) triggeredLastRitesOnActor = true;
    }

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
      queuedBonus = workingActor.id;
    }
  }

  workingTarget = syncUnitTempoForLiveSpd(targetBefore, workingTarget);
  workingActor = decayTurnEndStatuses(workingActor);
  const actorTempoAfter = computePostTurnTempo(workingActor, tempoAdvanceRatio);
  workingActor = { ...workingActor, tempo: actorTempoAfter };

  const lethalTargetId =
    workingTarget.hp <= 0
      ? workingTarget.id
      : workingActor.hp <= 0
        ? workingActor.id
        : null;

  return {
    resolution: buildTurnResolution({
      actorId: workingActor.id,
      targetId: workingTarget.id,
      kind: 'PLAYER_STRIKE',
      moveId: weaponCfg.weaponId,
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
