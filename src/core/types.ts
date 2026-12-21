import type { SeededRng } from './rng.ts';

export type RealmId = 'OVERWORLD' | 'NETHERCORE';
export type DifficultyId = 'EASY' | 'MEDIUM' | 'HARD' | 'NIGHTMARE';
export type EdictScope = 'GENERAL' | 'OVERWORLD' | 'NETHERCORE';

export const GENERAL_EDICT_IDS = [
  'vigil_of_the_sleepless',
  'trial_of_chains',
  'heretics_brand',
  'edict_of_titans',
  'blood_tithe',
] as const;

export const OVERWORLD_EDICT_IDS = [
  'fractured_scales',
  'iron_inquisitor',
  'measured_tempo',
  'ciphered_ledger',
  'fleet_footwork',
] as const;

export const NETHERCORE_EDICT_IDS = [
  'runic_veil',
  'soul_bleed',
  'deep_congruence',
  'fading_ink',
  'sundered_ward',
] as const;

export const ALL_EDICT_IDS = [
  ...GENERAL_EDICT_IDS,
  ...OVERWORLD_EDICT_IDS,
  ...NETHERCORE_EDICT_IDS,
] as const;

export type GeneralEdictId = (typeof GENERAL_EDICT_IDS)[number];
export type OverworldEdictId = (typeof OVERWORLD_EDICT_IDS)[number];
export type NethercoreEdictId = (typeof NETHERCORE_EDICT_IDS)[number];
export type EdictId = (typeof ALL_EDICT_IDS)[number];

export type HeresyTier = 'NONE' | 'HERESY' | 'ARCH_HERESY';
export type InputMode = 'INTEGER' | 'DECIMAL' | 'BINARY' | 'HEX';
export type ProblemDisplayBadge = '4-BIT' | '8-BIT' | 'HEX' | 'DEC' | null;
export type SolveVerdict = 'CRIT' | 'NORMAL' | 'GRAZE' | 'WHIFF' | 'BACKLASH';

export type OverworldOp =
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'MOD'
  | 'HARD_CHAIN_ADD'
  | 'HARD_CHAIN_SUB'
  | 'CHAIN_MIXED'
  | 'NIGHTMARE_CHAIN'
  | 'DECIMAL_ARITH'
  | 'CIPHER_ALGEBRA';

export type NethercoreOp =
  | 'BIN2DEC'
  | 'DEC2BIN'
  | 'HEX2DEC'
  | 'HEX2BIN'
  | 'BIN2HEX'
  | 'BIT_AND'
  | 'BIT_OR'
  | 'BIT_XOR'
  | 'BIT_NOT'
  | 'BIT_SHIFT'
  | 'MOD'
  | 'COMPOUND_LOGIC';

export type MathOp = OverworldOp | NethercoreOp;

export interface ProblemTags {
  readonly isChained: boolean;
  readonly isDecimal: boolean;
  readonly isCipher: boolean;
  readonly isMod: boolean;
  readonly isHeresy: boolean;
  readonly isArchHeresy: boolean;
  readonly isRunicVeil: boolean;
  readonly isUltimateChargeHeresy: boolean;
}

export interface MathProblem {
  readonly realm: RealmId;
  readonly difficulty: DifficultyId;
  readonly op: MathOp;
  readonly prompt: string;
  readonly displayBadge: ProblemDisplayBadge;
  readonly bitWidth: 4 | 8 | null;
  readonly inputMode: InputMode;
  readonly maxInputLength: number;
  readonly expectedRaw: string;
  readonly expectedValue: number;
  readonly timeLimitSec: number;
  readonly heresyTier: HeresyTier;
  readonly dedupKey: string;
  readonly operands: readonly number[];
  readonly intermediateSteps: readonly number[];
  readonly termCount: number;
  readonly tags: ProblemTags;
}

export interface ProblemRequest {
  readonly realm: RealmId;
  readonly difficulty: DifficultyId;
  readonly rng: SeededRng;
  readonly edictIds?: readonly EdictId[];
  readonly historyBuffer?: readonly string[];
  readonly previousTurnWasHeresy?: boolean;
  readonly forceUltimateHeresy?: boolean;
  readonly extraHeresyChance?: number;
  readonly archHeresyChance?: number;
}

export interface SanitizeResult {
  readonly cleaned: string;
  readonly isEmpty: boolean;
  readonly isValid: boolean;
  readonly parsedValue: number | null;
}

export interface EvalRequest {
  readonly problem: MathProblem;
  readonly rawInput: string;
  readonly elapsedSec: number;
  readonly timedOut?: boolean;
  readonly edictIds?: readonly EdictId[];
  readonly extraCritWindow?: number;
}

export interface EvalResult {
  readonly verdict: SolveVerdict;
  readonly isCorrect: boolean;
  readonly isCleanSolve: boolean;
  readonly inGraceWindow: boolean;
  readonly inSparksWindow: boolean;
  readonly inDangerZone: boolean;
  readonly remainingRatio: number;
  readonly effectiveCritThreshold: number;
  readonly solveMult: number;
  readonly heresyMult: number;
  readonly tempoAdvanceRatio: number;
  readonly guardDamage: number;
  readonly heresyGuardBonus: number;
  readonly sanitized: SanitizeResult;
}

export * from './combat/combat_types.ts';

