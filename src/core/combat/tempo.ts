import type { Combatant, CombatantRole } from './combat_types.ts';
import { hasSigil } from './sigil_hooks.ts';
import { getStatusStacks, hasStatus } from './statuses.ts';

export const MIN_EFFECTIVE_SPD = 30;
export const MAX_EFFECTIVE_SPD = 300;
export const TEMPO_BASE_NUMERATOR = 10000;

export const HASTE_SPD_BONUS = 25;
export const SLOW_SPD_PER_STACK = 15;
export const VENOMBLOOD_SPD_DRAG_RATIO = 0.15;
export const CRIT_TEMPO_ADVANCE = 0.3;
export const RAW_SPEED_SOFT_CAP_TURNS = 2;
export const MASTERS_CADENCE_SOFT_CAP_TURNS = 3;

const TEMPO_TIE_EPSILON = 1e-9;

export function getEffectiveSpd(unit: Combatant): number {
  const momentumBonus =
    unit.classId === 'vagrant_bladesman' ? unit.momentumStacks * 3 : 0;
  const baseSpd = Math.max(1, unit.spd + momentumBonus);
  const hasteBonus = hasStatus(unit, 'haste') ? HASTE_SPD_BONUS : 0;
  const slowPenalty = SLOW_SPD_PER_STACK * getStatusStacks(unit, 'slow');
  const venombloodDrag = hasStatus(unit, 'venomblood')
    ? Math.round(baseSpd * VENOMBLOOD_SPD_DRAG_RATIO)
    : 0;

  const raw = baseSpd + hasteBonus - slowPenalty - venombloodDrag;
  return Math.min(MAX_EFFECTIVE_SPD, Math.max(MIN_EFFECTIVE_SPD, raw));
}

export function getBaseTempoInterval(unitOrSpd: Combatant | number): number {
  const effSpd =
    typeof unitOrSpd === 'number'
      ? Math.min(MAX_EFFECTIVE_SPD, Math.max(MIN_EFFECTIVE_SPD, unitOrSpd))
      : getEffectiveSpd(unitOrSpd);
  return TEMPO_BASE_NUMERATOR / effSpd;
}

export function syncUnitTempoForLiveSpd(
  before: Combatant,
  after: Combatant,
): Combatant {
  const oldSpd = getEffectiveSpd(before);
  const newSpd = getEffectiveSpd(after);
  if (oldSpd === newSpd) {
    return after.tempo >= 0 ? after : { ...after, tempo: 0 };
  }
  const baseTempo = Math.max(0, before.tempo);
  const flatDelta = after.tempo - before.tempo;
  const rescaled = baseTempo * (oldSpd / newSpd) + flatDelta;
  return {
    ...after,
    tempo: Math.max(0, rescaled),
  };
}

export function getRawSpeedSoftCapTurns(unit: Combatant): number {
  return hasSigil(unit, 'masters_cadence')
    ? MASTERS_CADENCE_SOFT_CAP_TURNS
    : RAW_SPEED_SOFT_CAP_TURNS;
}

export function applyImmediateTempoAdvance(
  unit: Combatant,
  advanceRatio: number,
): Combatant {
  if (!Number.isFinite(advanceRatio) || advanceRatio <= 0) return unit;
  const delta = getBaseTempoInterval(unit) * advanceRatio;
  return {
    ...unit,
    tempo: Math.max(0, unit.tempo - delta),
  };
}

export function computePostTurnTempo(
  unit: Combatant,
  advanceRatio = 0,
  delayMultiplier = 1.0,
): number {
  const baseInterval = getBaseTempoInterval(unit);
  const clampedAdvance = Math.max(0, Math.min(1, advanceRatio));
  const clampedDelayMult = Math.max(0, delayMultiplier);
  return Math.max(0, baseInterval * (1 - clampedAdvance) * clampedDelayMult);
}

export interface TempoStepInput {
  readonly player: Combatant;
  readonly enemy: Combatant;
  readonly lastActorId: string | null;
  readonly consecutiveActorTurns: number;
  readonly queuedBonusTurnActorId: string | null;
}

export interface TempoStepResult {
  readonly player: Combatant;
  readonly enemy: Combatant;
  readonly activeActorId: string;
  readonly lastActorId: string;
  readonly consecutiveActorTurns: number;
  readonly queuedBonusTurnActorId: null;
  readonly elapsedTempo: number;
  readonly bypassedSoftCap: boolean;
  readonly softCapTriggered: boolean;
}

export function stepTempoTimeline(input: TempoStepInput): TempoStepResult {
  const pTempo = Math.max(0, input.player.tempo);
  const eTempo = Math.max(0, input.enemy.tempo);
  const cleanPlayer: Combatant =
    input.player.tempo === pTempo
      ? input.player
      : { ...input.player, tempo: pTempo };
  const cleanEnemy: Combatant =
    input.enemy.tempo === eTempo
      ? input.enemy
      : { ...input.enemy, tempo: eTempo };

  if (
    input.queuedBonusTurnActorId === cleanPlayer.id ||
    input.queuedBonusTurnActorId === cleanEnemy.id
  ) {
    const activeId = input.queuedBonusTurnActorId;
    const nextConsecutive =
      input.lastActorId === activeId ? input.consecutiveActorTurns + 1 : 1;
    return {
      player: cleanPlayer,
      enemy: cleanEnemy,
      activeActorId: activeId,
      lastActorId: activeId,
      consecutiveActorTurns: nextConsecutive,
      queuedBonusTurnActorId: null,
      elapsedTempo: 0,
      bypassedSoftCap: true,
      softCapTriggered: false,
    };
  }

  // Ties strictly favor Player
  const playerWinsRaw = pTempo <= eTempo + TEMPO_TIE_EPSILON;
  const rawWinner = playerWinsRaw ? cleanPlayer : cleanEnemy;
  const rawLoser = playerWinsRaw ? cleanEnemy : cleanPlayer;

  const isSoftCapped =
    input.lastActorId === rawWinner.id &&
    input.consecutiveActorTurns >= getRawSpeedSoftCapTurns(rawWinner);

  if (!isSoftCapped) {
    const elapsed = Math.max(0, rawWinner.tempo);
    const nextWinner: Combatant = { ...rawWinner, tempo: 0 };
    const nextLoser: Combatant = {
      ...rawLoser,
      tempo: Math.max(0, rawLoser.tempo - elapsed),
    };
    const nextConsecutive =
      input.lastActorId === rawWinner.id
        ? input.consecutiveActorTurns + 1
        : 1;

    return {
      player: playerWinsRaw ? nextWinner : nextLoser,
      enemy: playerWinsRaw ? nextLoser : nextWinner,
      activeActorId: rawWinner.id,
      lastActorId: rawWinner.id,
      consecutiveActorTurns: nextConsecutive,
      queuedBonusTurnActorId: null,
      elapsedTempo: elapsed,
      bypassedSoftCap: false,
      softCapTriggered: false,
    };
  }

  const elapsed = Math.max(0, rawLoser.tempo);
  const promotedLoser: Combatant = { ...rawLoser, tempo: 0 };
  const heldWinner: Combatant = {
    ...rawWinner,
    tempo: Math.max(0, rawWinner.tempo - elapsed),
  };

  return {
    player: playerWinsRaw ? heldWinner : promotedLoser,
    enemy: playerWinsRaw ? promotedLoser : heldWinner,
    activeActorId: rawLoser.id,
    lastActorId: rawLoser.id,
    consecutiveActorTurns: 1,
    queuedBonusTurnActorId: null,
    elapsedTempo: elapsed,
    bypassedSoftCap: false,
    softCapTriggered: true,
  };
}

export interface TimelinePredictionSlot {
  readonly slotIndex: number;
  readonly actorId: string;
  readonly role: CombatantRole;
  readonly estimatedAvFromNow: number;
  readonly bypassedSoftCap: boolean;
  readonly softCapTriggered: boolean;
}

export function predictTimeline(
  input: TempoStepInput,
  slotCount = 6,
): readonly TimelinePredictionSlot[] {
  const count = Math.max(0, Math.floor(slotCount));
  if (count === 0) return [];

  let simPlayer = input.player;
  let simEnemy = input.enemy;
  let simLastActor = input.lastActorId;
  let simConsecutive = input.consecutiveActorTurns;
  let simQueuedBonus = input.queuedBonusTurnActorId;
  let cumulativeAv = 0;

  const predictions: TimelinePredictionSlot[] = [];

  for (let i = 0; i < count; i += 1) {
    const step = stepTempoTimeline({
      player: simPlayer,
      enemy: simEnemy,
      lastActorId: simLastActor,
      consecutiveActorTurns: simConsecutive,
      queuedBonusTurnActorId: simQueuedBonus,
    });

    cumulativeAv += step.elapsedTempo;
    const isPlayerActive = step.activeActorId === step.player.id;
    const activeUnit = isPlayerActive ? step.player : step.enemy;

    predictions.push({
      slotIndex: i,
      actorId: step.activeActorId,
      role: activeUnit.role,
      estimatedAvFromNow: cumulativeAv,
      bypassedSoftCap: step.bypassedSoftCap,
      softCapTriggered: step.softCapTriggered,
    });

    const resetInterval = getBaseTempoInterval(activeUnit);
    if (isPlayerActive) {
      simPlayer = { ...step.player, tempo: resetInterval };
      simEnemy = step.enemy;
    } else {
      simPlayer = step.player;
      simEnemy = { ...step.enemy, tempo: resetInterval };
    }
    simLastActor = step.lastActorId;
    simConsecutive = step.consecutiveActorTurns;
    simQueuedBonus = null;
  }

  return predictions;
}

export function willUnitActNextAfterCurrentTurn(
  input: TempoStepInput,
  currentActorId: string,
  candidateUnitId: string,
): boolean {
  const isCurrentPlayer = currentActorId === input.player.id;
  const projectedPlayer = isCurrentPlayer
    ? { ...input.player, tempo: getBaseTempoInterval(input.player) }
    : input.player;
  const projectedEnemy = isCurrentPlayer
    ? input.enemy
    : { ...input.enemy, tempo: getBaseTempoInterval(input.enemy) };

  const nextStep = stepTempoTimeline({
    player: projectedPlayer,
    enemy: projectedEnemy,
    lastActorId: input.lastActorId,
    consecutiveActorTurns: input.consecutiveActorTurns,
    queuedBonusTurnActorId: input.queuedBonusTurnActorId,
  });

  return nextStep.activeActorId === candidateUnitId;
}
