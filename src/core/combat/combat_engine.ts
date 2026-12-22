import { evaluateAnswer } from '../math/evaluator.ts';
import { appendProblemHistory, generateProblem } from '../math/math_engine.ts';
import { SeededRng } from '../rng.ts';
import type { MathProblem } from '../types.ts';
import {
  buildSkipEvalResult,
  prepareCombatantsForWave,
  type SkipResolutionMode,
} from './combat_factory.ts';
import type {
  BattleOutcome,
  BattlePhase,
  BattleState,
  CombatCommand,
  CombatEvent,
  Combatant,
  DispatchResult,
} from './combat_types.ts';
import { resolveDotTick } from './dot_tick.ts';
import { assertTransition } from './fsm.ts';
import { commitHitGateOnState, emitRemainingCinematicEvents } from './hit_gates.ts';
import { hasCompletedCovenant, hasSigil } from './sigil_hooks.ts';
import {
  consumeTurnSkipHardCc,
  decayTurnEndStatuses,
  hasStatus,
} from './statuses.ts';
import {
  computePostTurnTempo,
  stepTempoTimeline,
  syncUnitTempoForLiveSpd,
} from './tempo.ts';
import {
  checkCrownOfStolenHours,
  checkCrucibleCovenant,
  clampAgilityPips,
  precomputeEnemyTurn,
  precomputePlayerTurn,
  resolveHybridWeaponSwap,
} from './turn_resolver.ts';

export {
  applyHeroWaveStartHooks,
  createBattleState,
  createCombatant,
  prepareCombatantsForWave,
  regenerateLockedProblem,
  type CreateBattleStateOptions,
  type CreateCombatantOptions,
  type LockedProblemSeedInput,
} from './combat_factory.ts';
export {
  DEFAULT_DODGE_CAP,
  MAX_AGILITY_PIPS,
  QUICKSILVER_SPUR_DODGE_CAP,
  applyMilestoneGuardDamage,
  clampAgilityPips,
  computeDodgeChance,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
} from './turn_resolver.ts';

function transitionPhase(
  from: BattlePhase,
  to: BattlePhase,
  events: CombatEvent[],
): BattlePhase {
  const verified = assertTransition(from, to);
  events.push({ type: 'PHASE_CHANGED', from, to: verified });
  return verified;
}

function rollTurnProblem(
  state: BattleState,
  rng: SeededRng,
  actor: Combatant,
  opponentChargingUltimate: boolean,
  historyOverride?: readonly string[],
): { readonly problem: MathProblem; readonly lockedProblemSeed: number } {
  const lockedProblemSeed = rng.getState();
  const problem = generateProblem({
    realm: state.realm,
    difficulty: state.difficulty,
    rng,
    edictIds: state.edictIds,
    historyBuffer: historyOverride ?? state.problemHistory,
    previousTurnWasHeresy: state.previousTurnWasHeresy,
    forceUltimateHeresy: opponentChargingUltimate,
    extraHeresyChance: actor.extraHeresyChance,
    archHeresyChance: actor.archHeresyChance,
  });
  return { problem, lockedProblemSeed };
}

function assignUnits(
  isPlayerSlot: boolean,
  activeUnit: Combatant,
  passiveUnit: Combatant,
): { readonly player: Combatant; readonly enemy: Combatant } {
  return isPlayerSlot
    ? { player: activeUnit, enemy: passiveUnit }
    : { player: passiveUnit, enemy: activeUnit };
}

function applyNextWaveTransition(
  state: BattleState,
  nextPhase: BattlePhase,
  nextEnemy?: Combatant,
): BattleState {
  if (!nextEnemy) return { ...state, phase: nextPhase };
  const prepared = prepareCombatantsForWave(state.player, nextEnemy, state.edictIds, {
    resetWaveShield: true,
  });
  const nextWave = state.wave + 1;
  return {
    ...state,
    phase: nextPhase,
    wave: nextWave,
    isEndless: state.isEndless || nextWave > 30,
    player: prepared.player,
    enemy: prepared.enemy,
    activeActorId: null,
    lastActorId: null,
    consecutiveActorTurns: 0,
    queuedBonusTurnActorId: null,
    activeProblem: null,
    lockedProblemSeed: null,
    pendingResolution: null,
    lastTurnResolution: null,
    lastDotResolution: null,
    outcome: 'ONGOING',
  };
}

export function dispatch(state: BattleState, cmd: CombatCommand): DispatchResult {
  const events: CombatEvent[] = [];

  switch (cmd.type) {
    case 'ADVANCE_INTRO': {
      if (state.phase !== 'INTRO') return { nextState: state, events };
      return { nextState: { ...state, phase: transitionPhase(state.phase, 'CORRIDOR', events) }, events };
    }

    case 'COMPLETE_CORRIDOR': {
      if (state.phase !== 'CORRIDOR') return { nextState: state, events };
      return { nextState: { ...state, phase: transitionPhase(state.phase, 'NAMEPLATE', events) }, events };
    }

    case 'COMPLETE_NAMEPLATE': {
      if (state.phase !== 'NAMEPLATE') return { nextState: state, events };
      const targetPhase: BattlePhase = cmd.skipEnemyIntro ? 'TURN_STEP' : 'ENEMY_INTRO';
      return { nextState: { ...state, phase: transitionPhase(state.phase, targetPhase, events) }, events };
    }

    case 'COMPLETE_ENEMY_INTRO': {
      if (state.phase !== 'ENEMY_INTRO') return { nextState: state, events };
      return { nextState: { ...state, phase: transitionPhase(state.phase, 'TURN_STEP', events) }, events };
    }

    case 'STEP_TURN': {
      if (state.phase !== 'TURN_STEP') return { nextState: state, events };
      const step = stepTempoTimeline({
        player: state.player,
        enemy: state.enemy,
        lastActorId: state.lastActorId,
        consecutiveActorTurns: state.consecutiveActorTurns,
        queuedBonusTurnActorId: state.queuedBonusTurnActorId,
      });
      events.push({
        type: 'TURN_ACTIVE',
        actorId: step.activeActorId,
        elapsedTempo: step.elapsedTempo,
        bypassedSoftCap: step.bypassedSoftCap,
        softCapTriggered: step.softCapTriggered,
      });
      const nextPhase = transitionPhase(state.phase, 'DOT_TICK', events);
      return {
        nextState: {
          ...state,
          phase: nextPhase,
          player: step.player,
          enemy: step.enemy,
          activeActorId: step.activeActorId,
          lastActorId: step.lastActorId,
          consecutiveActorTurns: step.consecutiveActorTurns,
          queuedBonusTurnActorId: step.queuedBonusTurnActorId,
        },
        events,
      };
    }

    case 'RESOLVE_DOT_TICK': {
      if (state.phase !== 'DOT_TICK') return { nextState: state, events };
      const rng = new SeededRng(state.rngState);
      const isPlayerTurn = state.activeActorId !== state.enemy.id;
      const activeBefore = isPlayerTurn ? state.player : state.enemy;
      const passiveBefore = isPlayerTurn ? state.enemy : state.player;

      const dotOut = resolveDotTick(activeBefore, state.edictIds, { opponent: passiveBefore, rng });
      let activeAfter = syncUnitTempoForLiveSpd(activeBefore, dotOut.unit);
      const passiveAfter = dotOut.opponent
        ? syncUnitTempoForLiveSpd(passiveBefore, dotOut.opponent)
        : passiveBefore;
      events.push({ type: 'DOT_TICK_RESOLVED', resolution: dotOut.resolution });

      for (const step of dotOut.resolution.steps) {
        if (step.triggeredLastRites) {
          events.push({
            type: 'LAST_RITES_TRIGGERED',
            unitId: activeAfter.id,
            revivedHp: step.targetHpAfter,
            remainingCharges: activeAfter.lastRitesCharges,
          });
        }
      }
      if (dotOut.guardBrokenByBlight) {
        events.push({
          type: 'GUARD_BROKEN',
          targetId: activeAfter.id,
          titansBurstDamage: dotOut.blightGuardBreakBurst ?? 0,
        });
      }
      if (dotOut.guardRecoveredOnExpiry) {
        events.push({
          type: 'GUARD_RECOVERED',
          unitId: activeAfter.id,
          guard: activeAfter.guard,
          guardStacks: activeAfter.guardStacks,
        });
      }

      const finishDotPhase = (
        targetPhase: BattlePhase,
        activeUnit: Combatant,
        extra?: Partial<BattleState>,
      ): DispatchResult => ({
        nextState: {
          ...state,
          ...assignUnits(isPlayerTurn, activeUnit, passiveAfter),
          phase: transitionPhase(state.phase, targetPhase, events),
          rngState: rng.getState(),
          lastDotResolution: dotOut.resolution,
          ...extra,
        },
        events,
      });

      if (activeAfter.hp <= 0) {
        const outcome: BattleOutcome = activeAfter.role === 'HERO' ? 'DEFEAT' : 'VICTORY';
        events.push({ type: 'COMBATANT_DEFEATED', unitId: activeAfter.id, outcome });
        return finishDotPhase('DEATH_COLLAPSE', activeAfter, { outcome });
      }

      activeAfter = checkCrucibleCovenant(activeAfter, state.edictIds).unit;
      let queuedBonus = state.queuedBonusTurnActorId;
      const crown = checkCrownOfStolenHours(activeAfter, state.edictIds);
      activeAfter = crown.unit;
      if (crown.triggered) {
        queuedBonus = activeAfter.id;
        events.push({
          type: 'CROWN_BONUS_TURN_GRANTED',
          unitId: activeAfter.id,
          healedAmount: crown.healedAmount,
        });
      }

      if (activeAfter.staggered) {
        const frozenByGangrene = hasStatus(activeAfter, 'gangrene');
        const recoveredGuard = frozenByGangrene ? 0 : activeAfter.maxGuardStacks * 100;
        const recoveredStacks = frozenByGangrene ? 0 : activeAfter.maxGuardStacks;
        activeAfter = decayTurnEndStatuses({
          ...activeAfter,
          staggered: false,
          guard: recoveredGuard,
          guardStacks: recoveredStacks,
          pendingGuardRefill: frozenByGangrene && activeAfter.maxGuardStacks > 0,
        });
        activeAfter = { ...activeAfter, tempo: computePostTurnTempo(activeAfter, 0) };

        events.push({ type: 'TURN_SKIPPED', actorId: activeAfter.id, reason: 'STAGGERED' });
        if (!frozenByGangrene && activeAfter.maxGuardStacks > 0) {
          events.push({
            type: 'GUARD_RECOVERED',
            unitId: activeAfter.id,
            guard: recoveredGuard,
            guardStacks: recoveredStacks,
          });
        }
        return finishDotPhase('TURN_STEP', activeAfter, {
          turnNumber: state.turnNumber + 1,
          queuedBonusTurnActorId: queuedBonus,
        });
      }

      const ccSkip = consumeTurnSkipHardCc(activeAfter);
      if (ccSkip.skippedBy !== null) {
        activeAfter = decayTurnEndStatuses(ccSkip.unit, { skippedByHardCc: true });
        activeAfter = { ...activeAfter, tempo: computePostTurnTempo(activeAfter, 0) };
        const reason =
          ccSkip.skippedBy === 'torpor' ? 'TORPOR' : ccSkip.skippedBy === 'slumber' ? 'SLUMBER' : 'STUN';
        events.push({ type: 'TURN_SKIPPED', actorId: activeAfter.id, reason });
        return finishDotPhase('TURN_STEP', activeAfter, {
          turnNumber: state.turnNumber + 1,
          queuedBonusTurnActorId: queuedBonus,
        });
      }

      if (activeAfter.role === 'HERO') {
        return finishDotPhase('WEAPON_SWAP', activeAfter, { queuedBonusTurnActorId: queuedBonus });
      }

      const pending = precomputeEnemyTurn({
        enemy: activeAfter,
        player: passiveAfter,
        edictIds: state.edictIds,
        rng,
        queuedBonusTurnActorId: queuedBonus,
      });
      let enemyEnteringCinematic = activeAfter;
      if (pending.resolution.kind === 'ENEMY_ULTIMATE_CHARGE') {
        enemyEnteringCinematic = {
          ...activeAfter,
          chargingUltimate: true,
          ultimateCounter: pending.resolvedEnemy.ultimateCounter,
        };
        events.push({
          type: 'ULTIMATE_CHARGE_STARTED',
          actorId: activeAfter.id,
          ultimateMoveId: activeAfter.ultimateMove?.id ?? null,
          ultimateMoveName: activeAfter.ultimateMove?.name ?? null,
        });
      }
      events.push({ type: 'TURN_PRECOMPUTED', resolution: pending.resolution });
      return finishDotPhase('ACTION_CINEMATIC', enemyEnteringCinematic, {
        queuedBonusTurnActorId: queuedBonus,
        pendingResolution: pending,
      });
    }

    case 'RESOLVE_WEAPON_SWAP': {
      if (state.phase !== 'WEAPON_SWAP') return { nextState: state, events };
      const rng = new SeededRng(state.rngState);
      const isPlayerSlot = state.activeActorId !== state.enemy.id;
      const actorBefore = isPlayerSlot ? state.player : state.enemy;
      const opponent = isPlayerSlot ? state.enemy : state.player;

      const swap = resolveHybridWeaponSwap(actorBefore, rng, state.edictIds);
      const nextTurnIdx = swap.actor.playerTurnCount + 1;
      const martyrProc =
        hasSigil(swap.actor, 'aegis_of_the_martyr') && nextTurnIdx % 5 === 0 ? 1 : 0;
      let actorAfter: Combatant = {
        ...swap.actor,
        playerTurnCount: nextTurnIdx,
        goldenWardHits: swap.actor.goldenWardHits + martyrProc,
        rerolledThisTurn: false,
      };
      events.push({
        type: 'WEAPON_SWAPPED',
        actorId: actorAfter.id,
        fromSlot: swap.fromSlot,
        toSlot: swap.toSlot,
        switched: swap.switched,
        consecutiveTurns: swap.consecutiveTurns,
      });

      if (actorAfter.relicIds.includes('quicksilver_spur')) {
        actorAfter = { ...actorAfter, agility: clampAgilityPips(actorAfter.agility + 1) };
      }
      if (state.edictIds.includes('soul_bleed') && actorAfter.hp > 1) {
        const drain = Math.max(1, Math.round(actorAfter.maxHp * 0.04));
        const nextHp = Math.max(1, actorAfter.hp - drain);
        const lost = actorAfter.hp - nextHp;
        actorAfter = { ...actorAfter, hp: nextHp };
        if (lost > 0) {
          events.push({ type: 'SOUL_BLEED_TICK', actorId: actorAfter.id, hpLost: lost, hpAfter: nextHp });
        }
      }
      actorAfter = checkCrucibleCovenant(actorAfter, state.edictIds).unit;

      const rolled = rollTurnProblem(state, rng, actorAfter, opponent.chargingUltimate);
      events.push({ type: 'PROBLEM_GENERATED', actorId: actorAfter.id, problem: rolled.problem });
      const nextPhase = transitionPhase(state.phase, 'PLAYER_TURN', events);
      return {
        nextState: {
          ...state,
          ...assignUnits(isPlayerSlot, actorAfter, opponent),
          phase: nextPhase,
          rngState: rng.getState(),
          activeProblem: rolled.problem,
          lockedProblemSeed: rolled.lockedProblemSeed,
        },
        events,
      };
    }

    case 'USE_REROLL': {
      if (state.phase !== 'PLAYER_TURN' || state.activeVerbs.rerolls <= 0) {
        return { nextState: state, events };
      }
      const rng = new SeededRng(state.rngState);
      const isPlayerSlot = state.activeActorId !== state.enemy.id;
      const actor = { ...(isPlayerSlot ? state.player : state.enemy), rerolledThisTurn: true };
      const opponent = isPlayerSlot ? state.enemy : state.player;
      const nextHistory = state.activeProblem
        ? appendProblemHistory(state.problemHistory, state.activeProblem.dedupKey)
        : state.problemHistory;
      const rolled = rollTurnProblem(state, rng, actor, opponent.chargingUltimate, nextHistory);
      const remainingRerolls = state.activeVerbs.rerolls - 1;
      events.push({ type: 'REROLL_USED', actorId: actor.id, remainingRerolls, problem: rolled.problem });
      return {
        nextState: {
          ...state,
          ...assignUnits(isPlayerSlot, actor, opponent),
          rngState: rng.getState(),
          activeProblem: rolled.problem,
          lockedProblemSeed: rolled.lockedProblemSeed,
          problemHistory: nextHistory,
          activeVerbs: { ...state.activeVerbs, rerolls: remainingRerolls },
        },
        events,
      };
    }

    case 'USE_SKIP':
    case 'SUBMIT_SOLVE': {
      if (state.phase !== 'PLAYER_TURN') return { nextState: state, events };
      if (cmd.type === 'USE_SKIP' && state.activeVerbs.skips <= 0) {
        return { nextState: state, events };
      }
      const rng = new SeededRng(state.rngState);
      const isPlayerSlot =
        cmd.actorId !== undefined ? cmd.actorId === state.player.id : state.activeActorId !== state.enemy.id;
      const actor = isPlayerSlot ? state.player : state.enemy;
      const target = isPlayerSlot ? state.enemy : state.player;

      let problem = state.activeProblem;
      let history = state.problemHistory;
      if (!problem) {
        const rolled = rollTurnProblem(state, rng, actor, target.chargingUltimate);
        problem = rolled.problem;
      }

      const extraCritWindow = actor.extraCritWindow;
      let skipMode: SkipResolutionMode | null = null;
      let rawInput = problem.expectedRaw;
      let elapsedSec = problem.timeLimitSec * 0.5;
      let timedOut = false;

      if (cmd.type === 'USE_SKIP') {
        skipMode = cmd.autoOnTimeout
          ? 'TIMEOUT_AUTO_GRAZE'
          : hasCompletedCovenant(actor, 'grimoire')
            ? 'MANUAL_GRIMOIRE_CRIT'
            : 'MANUAL_NORMAL';
        if (cmd.autoOnTimeout) elapsedSec = problem.timeLimitSec;
      } else {
        rawInput = cmd.rawInput;
        elapsedSec = cmd.elapsedSec;
        timedOut = cmd.timedOut ?? false;
        const previewEval = evaluateAnswer({
          problem,
          rawInput,
          elapsedSec,
          timedOut,
          edictIds: state.edictIds,
          extraCritWindow,
        });

        if (
          !previewEval.isCorrect &&
          actor.relicIds.includes('oracles_halting_seal') &&
          !actor.haltingSealUsed
        ) {
          const actorSealed: Combatant = { ...actor, haltingSealUsed: true };
          const nextHistory = appendProblemHistory(history, problem.dedupKey);
          const fresh = rollTurnProblem(state, rng, actorSealed, target.chargingUltimate, nextHistory);
          events.push({ type: 'HALTING_SEAL_TRIGGERED', actorId: actor.id, problem: fresh.problem });
          return {
            nextState: {
              ...state,
              ...assignUnits(isPlayerSlot, actorSealed, target),
              rngState: rng.getState(),
              activeProblem: fresh.problem,
              lockedProblemSeed: fresh.lockedProblemSeed,
              problemHistory: nextHistory,
            },
            events,
          };
        }

        if (
          timedOut &&
          !previewEval.isCorrect &&
          rawInput.trim() === '' &&
          previewEval.sanitized.isEmpty &&
          state.activeVerbs.skips > 0
        ) {
          skipMode = 'TIMEOUT_AUTO_GRAZE';
        }
      }

      const remainingSkips = skipMode ? state.activeVerbs.skips - 1 : state.activeVerbs.skips;
      const evalOverride = skipMode
        ? buildSkipEvalResult(problem, skipMode, state.edictIds, extraCritWindow)
        : undefined;

      const pending = precomputePlayerTurn({
        actor,
        target,
        problem,
        rawInput,
        elapsedSec,
        timedOut,
        edictIds: state.edictIds,
        rng,
        timelineCtx: {
          player: state.player,
          enemy: state.enemy,
          lastActorId: state.lastActorId,
          consecutiveActorTurns: state.consecutiveActorTurns,
          queuedBonusTurnActorId: state.queuedBonusTurnActorId,
        },
        actorIsPlayerSlot: isPlayerSlot,
        evalResultOverride: evalOverride,
      });

      if (skipMode) {
        events.push({ type: 'SKIP_USED', actorId: actor.id, remainingSkips, mode: skipMode });
      }
      events.push({ type: 'TURN_PRECOMPUTED', resolution: pending.resolution });
      const nextPhase = transitionPhase(state.phase, 'VERDICT_HOLD', events);
      return {
        nextState: {
          ...state,
          phase: nextPhase,
          rngState: rng.getState(),
          activeProblem: problem,
          lockedProblemSeed: null,
          problemHistory: appendProblemHistory(history, problem.dedupKey),
          previousTurnWasHeresy: problem.heresyTier !== 'NONE',
          activeVerbs: { ...state.activeVerbs, skips: remainingSkips },
          pendingResolution: pending,
        },
        events,
      };
    }

    case 'COMPLETE_VERDICT_HOLD': {
      if (state.phase !== 'VERDICT_HOLD') return { nextState: state, events };
      return {
        nextState: { ...state, phase: transitionPhase(state.phase, 'ACTION_CINEMATIC', events) },
        events,
      };
    }

    case 'COMMIT_HIT_GATE': {
      if (state.phase !== 'ACTION_CINEMATIC' || state.pendingResolution === null) {
        return { nextState: state, events };
      }
      return {
        nextState: commitHitGateOnState(state, state.pendingResolution, cmd.hitIndex, events),
        events,
      };
    }

    case 'COMPLETE_ACTION_CINEMATIC': {
      if (state.phase !== 'ACTION_CINEMATIC') return { nextState: state, events };
      const pending = state.pendingResolution;
      if (!pending) {
        const nextPhase = transitionPhase(state.phase, 'TURN_STEP', events);
        return { nextState: { ...state, phase: nextPhase, turnNumber: state.turnNumber + 1 }, events };
      }

      const { resolution, resolvedPlayer, resolvedEnemy } = pending;
      emitRemainingCinematicEvents(pending, events);

      if (resolvedPlayer.hp <= 0 || resolvedEnemy.hp <= 0) {
        const playerFallen = resolvedPlayer.hp <= 0;
        const outcome: BattleOutcome = playerFallen ? 'DEFEAT' : 'VICTORY';
        events.push({ type: 'COMBATANT_DEFEATED', unitId: playerFallen ? resolvedPlayer.id : resolvedEnemy.id, outcome });
        const nextPhase = transitionPhase(state.phase, 'DEATH_COLLAPSE', events);
        return {
          nextState: {
            ...state,
            phase: nextPhase,
            player: resolvedPlayer,
            enemy: resolvedEnemy,
            queuedBonusTurnActorId: pending.queuedBonusTurnActorId,
            activeProblem: null,
            pendingResolution: null,
            lastTurnResolution: resolution,
            outcome,
          },
          events,
        };
      }

      const nextPhase = transitionPhase(state.phase, 'TURN_STEP', events);
      return {
        nextState: {
          ...state,
          phase: nextPhase,
          turnNumber: state.turnNumber + 1,
          player: resolvedPlayer,
          enemy: resolvedEnemy,
          queuedBonusTurnActorId: pending.queuedBonusTurnActorId,
          activeProblem: null,
          pendingResolution: null,
          lastTurnResolution: resolution,
        },
        events,
      };
    }

    case 'COMPLETE_DEATH_COLLAPSE': {
      if (state.phase !== 'DEATH_COLLAPSE') return { nextState: state, events };
      const targetPhase: BattlePhase = state.outcome === 'DEFEAT' ? 'OUTRO' : 'VICTORY_FLOURISH';
      return { nextState: { ...state, phase: transitionPhase(state.phase, targetPhase, events) }, events };
    }

    case 'COMPLETE_VICTORY_FLOURISH': {
      if (state.phase !== 'VICTORY_FLOURISH') return { nextState: state, events };
      const targetPhase: BattlePhase = cmd.directVictoryOutro === true ? 'OUTRO' : 'REWARD_MODAL';
      return { nextState: { ...state, phase: transitionPhase(state.phase, targetPhase, events) }, events };
    }

    case 'COMPLETE_REWARD_MODAL': {
      if (state.phase !== 'REWARD_MODAL') return { nextState: state, events };
      if (cmd.concludeRun) return { nextState: { ...state, phase: transitionPhase(state.phase, 'OUTRO', events) }, events };
      const nextPhase = transitionPhase(state.phase, cmd.useStairs ? 'STAIRS' : 'CORRIDOR', events);
      return { nextState: applyNextWaveTransition(state, nextPhase, cmd.nextEnemy), events };
    }

    case 'COMPLETE_STAIRS': {
      if (state.phase !== 'STAIRS') return { nextState: state, events };
      if (cmd.concludeRun) return { nextState: { ...state, phase: transitionPhase(state.phase, 'OUTRO', events) }, events };
      const nextPhase = transitionPhase(state.phase, 'CORRIDOR', events);
      return { nextState: applyNextWaveTransition(state, nextPhase, cmd.nextEnemy), events };
    }
  }
}
