import type {
  EdictId,
  EvalRequest,
  EvalResult,
  HeresyTier,
  MathProblem,
} from '../types.ts';
import { sanitizeInput } from './sanitizer.ts';

export const HUMAN_GRACE_SEC = 0.1;
export const DEFAULT_CRIT_THRESHOLD = 0.7;
export const IRON_INQUISITOR_CRIT_THRESHOLD = 0.82;
export const DANGER_ZONE_RATIO = 0.1;
export const SPARKS_WARNING_RATIO = 0.2;
export const DECIMAL_EPSILON = 1e-9;
export const CRIT_TEMPO_ADVANCE_RATIO = 0.3;

export const GUARD_DMG_GRAZE = 17;
export const GUARD_DMG_NORMAL = 34;
export const GUARD_DMG_CRIT = 51;
export const GUARD_DMG_HERESY_BONUS = 100;

const BOUNDARY_EPS = 1e-12;

export function getHeresyMultiplier(tier: HeresyTier): number {
  switch (tier) {
    case 'ARCH_HERESY':
      return 2.0;
    case 'HERESY':
      return 1.5;
    case 'NONE':
      return 1.0;
  }
}

export function computeEffectiveCritThreshold(
  edictIds: readonly EdictId[] = [],
  extraCritWindow = 0,
): number {
  const hasIronInquisitor = edictIds.includes('iron_inquisitor');
  const base = hasIronInquisitor
    ? IRON_INQUISITOR_CRIT_THRESHOLD
    : DEFAULT_CRIT_THRESHOLD;
  const widened = base - extraCritWindow;
  return Math.max(0.15, Math.min(0.95, widened));
}

export function isAnswerCorrect(
  problem: MathProblem,
  parsedValue: number | null,
  isValid: boolean,
): boolean {
  if (!isValid || parsedValue === null || !Number.isFinite(parsedValue)) {
    return false;
  }
  if (problem.inputMode === 'DECIMAL') {
    return Math.abs(parsedValue - problem.expectedValue) < DECIMAL_EPSILON;
  }
  return parsedValue === problem.expectedValue;
}

export function evaluateAnswer(req: EvalRequest): EvalResult {
  const { problem } = req;
  const edictIds = req.edictIds ?? [];
  const hasMeasuredTempo = edictIds.includes('measured_tempo');
  const sanitized = sanitizeInput(req.rawInput, problem.inputMode);
  const isCorrect = isAnswerCorrect(
    problem,
    sanitized.parsedValue,
    sanitized.isValid,
  );

  const timeLimit = Math.max(1e-6, problem.timeLimitSec);
  const rawElapsed = req.elapsedSec;
  const finiteElapsed = Number.isFinite(rawElapsed);
  const elapsed = finiteElapsed ? Math.max(0, rawElapsed) : Number.POSITIVE_INFINITY;

  const remainingRatio = finiteElapsed
    ? Math.max(0, 1 - elapsed / timeLimit)
    : 0;
  const effectiveCritThreshold = computeEffectiveCritThreshold(
    edictIds,
    req.extraCritWindow ?? 0,
  );

  const exceededGrace =
    req.timedOut === true ||
    !finiteElapsed ||
    elapsed > timeLimit + HUMAN_GRACE_SEC + DECIMAL_EPSILON;
  const inGraceWindow =
    !exceededGrace && elapsed > timeLimit + BOUNDARY_EPS;
  const inDangerZone =
    exceededGrace || inGraceWindow || remainingRatio <= DANGER_ZONE_RATIO + BOUNDARY_EPS;
  const inSparksWindow =
    !inDangerZone && remainingRatio <= SPARKS_WARNING_RATIO + BOUNDARY_EPS;

  const heresyMult = getHeresyMultiplier(problem.heresyTier);
  const heresyGuardBonus =
    problem.heresyTier !== 'NONE' ? GUARD_DMG_HERESY_BONUS : 0;

  if (exceededGrace) {
    return {
      verdict: 'BACKLASH',
      isCorrect: false,
      isCleanSolve: false,
      inGraceWindow: false,
      inSparksWindow: false,
      inDangerZone: true,
      remainingRatio: 0,
      effectiveCritThreshold,
      solveMult: 0,
      heresyMult,
      tempoAdvanceRatio: 0,
      guardDamage: 0,
      heresyGuardBonus: 0,
      sanitized,
    };
  }

  if (!isCorrect) {
    const verdict = inDangerZone ? 'BACKLASH' : 'WHIFF';
    return {
      verdict,
      isCorrect: false,
      isCleanSolve: false,
      inGraceWindow,
      inSparksWindow,
      inDangerZone,
      remainingRatio,
      effectiveCritThreshold,
      solveMult: 0,
      heresyMult,
      tempoAdvanceRatio: 0,
      guardDamage: 0,
      heresyGuardBonus: 0,
      sanitized,
    };
  }

  if (inGraceWindow) {
    return {
      verdict: 'GRAZE',
      isCorrect: true,
      isCleanSolve: true,
      inGraceWindow: true,
      inSparksWindow: false,
      inDangerZone: true,
      remainingRatio: 0,
      effectiveCritThreshold,
      solveMult: 0.1,
      heresyMult,
      tempoAdvanceRatio: 0,
      guardDamage: GUARD_DMG_GRAZE,
      heresyGuardBonus,
      sanitized,
    };
  }

  if (inDangerZone) {
    const clampedRatio = Math.max(0, Math.min(DANGER_ZONE_RATIO, remainingRatio));
    const solveMult = 0.1 + 0.7 * (clampedRatio / DANGER_ZONE_RATIO);
    return {
      verdict: 'GRAZE',
      isCorrect: true,
      isCleanSolve: true,
      inGraceWindow: false,
      inSparksWindow: false,
      inDangerZone: true,
      remainingRatio,
      effectiveCritThreshold,
      solveMult,
      heresyMult,
      tempoAdvanceRatio: 0,
      guardDamage: GUARD_DMG_GRAZE,
      heresyGuardBonus,
      sanitized,
    };
  }

  if (remainingRatio >= effectiveCritThreshold - BOUNDARY_EPS) {
    // Measured Tempo flattens only solveMult -> 1.0x while preserving heresyMult and all Crit hooks
    const solveMult = hasMeasuredTempo ? 1.0 : 1.5;
    return {
      verdict: 'CRIT',
      isCorrect: true,
      isCleanSolve: true,
      inGraceWindow: false,
      inSparksWindow: false,
      inDangerZone: false,
      remainingRatio,
      effectiveCritThreshold,
      solveMult,
      heresyMult,
      tempoAdvanceRatio: CRIT_TEMPO_ADVANCE_RATIO,
      guardDamage: GUARD_DMG_CRIT,
      heresyGuardBonus,
      sanitized,
    };
  }

  const normalProgress =
    (remainingRatio - DANGER_ZONE_RATIO) /
    (effectiveCritThreshold - DANGER_ZONE_RATIO);
  const solveMult = 1.0 + 0.25 * Math.max(0, Math.min(1, normalProgress));

  return {
    verdict: 'NORMAL',
    isCorrect: true,
    isCleanSolve: true,
    inGraceWindow: false,
    inSparksWindow: inSparksWindow,
    inDangerZone: false,
    remainingRatio,
    effectiveCritThreshold,
    solveMult,
    heresyMult,
    tempoAdvanceRatio: 0,
    guardDamage: GUARD_DMG_NORMAL,
    heresyGuardBonus,
    sanitized,
  };
}
