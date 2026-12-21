import type {
  MathOp,
  NethercoreOp,
  OverworldOp,
  RealmId,
  SolveVerdict,
} from '../types.ts';

export const OVERWORLD_OPS: readonly OverworldOp[] = [
  'ADD',
  'SUB',
  'MUL',
  'DIV',
  'MOD',
  'HARD_CHAIN_ADD',
  'HARD_CHAIN_SUB',
  'CHAIN_MIXED',
  'NIGHTMARE_CHAIN',
  'DECIMAL_ARITH',
  'CIPHER_ALGEBRA',
];

export const NETHERCORE_OPS: readonly NethercoreOp[] = [
  'BIN2DEC',
  'DEC2BIN',
  'HEX2DEC',
  'HEX2BIN',
  'BIN2HEX',
  'BIT_AND',
  'BIT_OR',
  'BIT_XOR',
  'BIT_NOT',
  'BIT_SHIFT',
  'MOD',
  'COMPOUND_LOGIC',
];

export interface TrialAttemptInput {
  readonly realm: RealmId;
  readonly wave: number;
  readonly op: MathOp;
  readonly prompt: string;
  readonly expectedRaw: string;
  readonly submittedRaw: string;
  readonly verdict: SolveVerdict;
  readonly elapsedSec: number;
  readonly timeLimitSec: number;
  readonly isHeresy?: boolean | undefined;
}

export interface TrialIncidentEntry {
  readonly realm: RealmId;
  readonly wave: number;
  readonly op: MathOp;
  readonly prompt: string;
  readonly expectedRaw: string;
  readonly submittedRaw: string;
  readonly verdict: 'WHIFF' | 'BACKLASH' | 'GRAZE';
  readonly elapsedSec: number;
  readonly timeLimitSec: number;
}

export interface OpTrialBucket {
  readonly op: MathOp;
  readonly attempts: number;
  readonly correct: number;
  readonly crits: number;
  readonly normals: number;
  readonly grazes: number;
  readonly whiffs: number;
  readonly backlashes: number;
  readonly solveTimesSec: readonly number[];
}

export interface RealmTrialLedger {
  readonly realm: RealmId;
  readonly attempts: number;
  readonly correct: number;
  readonly crits: number;
  readonly normals: number;
  readonly grazes: number;
  readonly whiffs: number;
  readonly backlashes: number;
  readonly heresyAttempts: number;
  readonly heresyCorrect: number;
  readonly byOp: Readonly<Record<string, OpTrialBucket>>;
  readonly incidents: readonly TrialIncidentEntry[];
}

export interface DualRealmTrialLedger {
  readonly overworld: RealmTrialLedger;
  readonly nethercore: RealmTrialLedger;
}

export interface OpTrialSummary {
  readonly op: MathOp;
  readonly attempts: number;
  readonly correct: number;
  readonly accuracyPct: number;
  readonly medianSolveSec: number | null;
  readonly crits: number;
  readonly normals: number;
  readonly grazes: number;
  readonly whiffs: number;
  readonly backlashes: number;
}

export interface RealmTrialSummary {
  readonly realm: RealmId;
  readonly attempts: number;
  readonly correct: number;
  readonly accuracyPct: number;
  readonly medianSolveSec: number | null;
  readonly crits: number;
  readonly normals: number;
  readonly grazes: number;
  readonly whiffs: number;
  readonly backlashes: number;
  readonly heresyAccuracyPct: number;
  readonly ops: readonly OpTrialSummary[];
  readonly incidents: readonly TrialIncidentEntry[];
}

export interface DualRealmTrialSummary {
  readonly overworld: RealmTrialSummary;
  readonly nethercore: RealmTrialSummary;
  readonly totalAttempts: number;
  readonly totalCorrect: number;
  readonly overallAccuracyPct: number;
}

export function computeAccuracyPercent(correct: number, total: number): number {
  if (
    !Number.isFinite(correct) ||
    !Number.isFinite(total) ||
    total <= 0 ||
    correct <= 0
  ) {
    return 0;
  }
  const raw = (correct / total) * 100;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export function computeMedian(values: readonly number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (clean.length === 0) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const lo = sorted[mid - 1];
  const hi = sorted[mid];
  if (lo === undefined || hi === undefined) return null;
  return (lo + hi) / 2;
}

function createEmptyOpBucket(op: MathOp): OpTrialBucket {
  return {
    op,
    attempts: 0,
    correct: 0,
    crits: 0,
    normals: 0,
    grazes: 0,
    whiffs: 0,
    backlashes: 0,
    solveTimesSec: [],
  };
}

function createEmptyRealmLedger(realm: RealmId): RealmTrialLedger {
  const ops: readonly MathOp[] =
    realm === 'OVERWORLD' ? OVERWORLD_OPS : NETHERCORE_OPS;
  const byOp: Record<string, OpTrialBucket> = {};
  for (const op of ops) {
    byOp[op] = createEmptyOpBucket(op);
  }
  return {
    realm,
    attempts: 0,
    correct: 0,
    crits: 0,
    normals: 0,
    grazes: 0,
    whiffs: 0,
    backlashes: 0,
    heresyAttempts: 0,
    heresyCorrect: 0,
    byOp,
    incidents: [],
  };
}

export function createTrialLedger(): DualRealmTrialLedger {
  return {
    overworld: createEmptyRealmLedger('OVERWORLD'),
    nethercore: createEmptyRealmLedger('NETHERCORE'),
  };
}

function isCorrectVerdict(verdict: SolveVerdict): boolean {
  return verdict === 'CRIT' || verdict === 'NORMAL' || verdict === 'GRAZE';
}

function isIncidentVerdict(
  verdict: SolveVerdict,
): verdict is 'WHIFF' | 'BACKLASH' | 'GRAZE' {
  return verdict === 'WHIFF' || verdict === 'BACKLASH' || verdict === 'GRAZE';
}

function recordRealmAttempt(
  realmLedger: RealmTrialLedger,
  attempt: TrialAttemptInput,
): RealmTrialLedger {
  const correct = isCorrectVerdict(attempt.verdict);
  const safeElapsed =
    Number.isFinite(attempt.elapsedSec) && attempt.elapsedSec >= 0
      ? attempt.elapsedSec
      : 0;
  const safeLimit =
    Number.isFinite(attempt.timeLimitSec) && attempt.timeLimitSec > 0
      ? attempt.timeLimitSec
      : 0;

  const existing = realmLedger.byOp[attempt.op] ?? createEmptyOpBucket(attempt.op);
  const nextBucket: OpTrialBucket = {
    op: attempt.op,
    attempts: existing.attempts + 1,
    correct: existing.correct + (correct ? 1 : 0),
    crits: existing.crits + (attempt.verdict === 'CRIT' ? 1 : 0),
    normals: existing.normals + (attempt.verdict === 'NORMAL' ? 1 : 0),
    grazes: existing.grazes + (attempt.verdict === 'GRAZE' ? 1 : 0),
    whiffs: existing.whiffs + (attempt.verdict === 'WHIFF' ? 1 : 0),
    backlashes: existing.backlashes + (attempt.verdict === 'BACKLASH' ? 1 : 0),
    solveTimesSec: correct
      ? [...existing.solveTimesSec, safeElapsed]
      : existing.solveTimesSec,
  };

  const nextIncidents = isIncidentVerdict(attempt.verdict)
    ? [
        ...realmLedger.incidents,
        {
          realm: attempt.realm,
          wave: Math.max(1, Math.floor(attempt.wave)),
          op: attempt.op,
          prompt: attempt.prompt,
          expectedRaw: attempt.expectedRaw,
          submittedRaw: attempt.submittedRaw,
          verdict: attempt.verdict,
          elapsedSec: safeElapsed,
          timeLimitSec: safeLimit,
        },
      ]
    : realmLedger.incidents;

  return {
    ...realmLedger,
    attempts: realmLedger.attempts + 1,
    correct: realmLedger.correct + (correct ? 1 : 0),
    crits: realmLedger.crits + (attempt.verdict === 'CRIT' ? 1 : 0),
    normals: realmLedger.normals + (attempt.verdict === 'NORMAL' ? 1 : 0),
    grazes: realmLedger.grazes + (attempt.verdict === 'GRAZE' ? 1 : 0),
    whiffs: realmLedger.whiffs + (attempt.verdict === 'WHIFF' ? 1 : 0),
    backlashes: realmLedger.backlashes + (attempt.verdict === 'BACKLASH' ? 1 : 0),
    heresyAttempts: realmLedger.heresyAttempts + (attempt.isHeresy ? 1 : 0),
    heresyCorrect: realmLedger.heresyCorrect + (attempt.isHeresy && correct ? 1 : 0),
    byOp: {
      ...realmLedger.byOp,
      [attempt.op]: nextBucket,
    },
    incidents: nextIncidents,
  };
}

export function recordTrialAttempt(
  ledger: DualRealmTrialLedger,
  attempt: TrialAttemptInput,
): DualRealmTrialLedger {
  if (attempt.realm === 'OVERWORLD') {
    return {
      ...ledger,
      overworld: recordRealmAttempt(ledger.overworld, attempt),
    };
  }
  return {
    ...ledger,
    nethercore: recordRealmAttempt(ledger.nethercore, attempt),
  };
}

export function summarizeRealmLedger(
  realmLedger: RealmTrialLedger,
): RealmTrialSummary {
  const orderedOps: readonly MathOp[] =
    realmLedger.realm === 'OVERWORLD' ? OVERWORLD_OPS : NETHERCORE_OPS;
  const allTimes: number[] = [];
  const ops: OpTrialSummary[] = [];

  for (const op of orderedOps) {
    const bucket = realmLedger.byOp[op] ?? createEmptyOpBucket(op);
    allTimes.push(...bucket.solveTimesSec);
    ops.push({
      op,
      attempts: bucket.attempts,
      correct: bucket.correct,
      accuracyPct: computeAccuracyPercent(bucket.correct, bucket.attempts),
      medianSolveSec: computeMedian(bucket.solveTimesSec),
      crits: bucket.crits,
      normals: bucket.normals,
      grazes: bucket.grazes,
      whiffs: bucket.whiffs,
      backlashes: bucket.backlashes,
    });
  }

  return {
    realm: realmLedger.realm,
    attempts: realmLedger.attempts,
    correct: realmLedger.correct,
    accuracyPct: computeAccuracyPercent(realmLedger.correct, realmLedger.attempts),
    medianSolveSec: computeMedian(allTimes),
    crits: realmLedger.crits,
    normals: realmLedger.normals,
    grazes: realmLedger.grazes,
    whiffs: realmLedger.whiffs,
    backlashes: realmLedger.backlashes,
    heresyAccuracyPct: computeAccuracyPercent(
      realmLedger.heresyCorrect,
      realmLedger.heresyAttempts,
    ),
    ops,
    incidents: realmLedger.incidents,
  };
}

export function summarizeTrialLedger(
  ledger: DualRealmTrialLedger,
): DualRealmTrialSummary {
  const overworld = summarizeRealmLedger(ledger.overworld);
  const nethercore = summarizeRealmLedger(ledger.nethercore);
  const totalAttempts = overworld.attempts + nethercore.attempts;
  const totalCorrect = overworld.correct + nethercore.correct;

  return {
    overworld,
    nethercore,
    totalAttempts,
    totalCorrect,
    overallAccuracyPct: computeAccuracyPercent(totalCorrect, totalAttempts),
  };
}
