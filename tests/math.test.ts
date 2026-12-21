import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { SeededRng } from '../src/core/rng.ts';
import type {
  DifficultyId,
  EdictId,
  MathProblem,
  RealmId,
} from '../src/core/types.ts';
import {
  sanitizeInput,
  sanitizeLiveKeystrokes,
} from '../src/core/math/sanitizer.ts';
import {
  CRIT_TEMPO_ADVANCE_RATIO,
  DECIMAL_EPSILON,
  GUARD_DMG_CRIT,
  GUARD_DMG_GRAZE,
  GUARD_DMG_HERESY_BONUS,
  GUARD_DMG_NORMAL,
  HUMAN_GRACE_SEC,
  computeEffectiveCritThreshold,
  evaluateAnswer,
  getHeresyMultiplier,
} from '../src/core/math/evaluator.ts';
import {
  DEEP_CONGRUENCE_MODULI,
  FRACTURED_SCALES_BONUS_SEC,
  NETHERCORE_BASE_TIME_SEC,
  NETHERCORE_HERESY_TIME_SEC,
  OVERWORLD_BASE_TIME_SEC,
  OVERWORLD_HERESY_TIME_SEC,
  PROBLEM_HISTORY_LIMIT,
  appendProblemHistory,
  generateProblem,
  isRepdigit,
  isTrivialOverworldInt,
} from '../src/core/math/math_engine.ts';

const DIFFICULTIES: readonly DifficultyId[] = [
  'EASY',
  'MEDIUM',
  'HARD',
  'NIGHTMARE',
];

const OVERWORLD_EDICT_COMBOS: readonly (readonly EdictId[])[] = [
  [],
  ['trial_of_chains'],
  ['fractured_scales'],
  ['ciphered_ledger'],
  ['fractured_scales', 'ciphered_ledger'],
  ['fractured_scales', 'trial_of_chains'],
  ['ciphered_ledger', 'trial_of_chains'],
  ['fractured_scales', 'ciphered_ledger', 'trial_of_chains'],
  ['iron_inquisitor', 'measured_tempo'],
];

const NETHERCORE_EDICT_COMBOS: readonly (readonly EdictId[])[] = [
  [],
  ['trial_of_chains'],
  ['runic_veil'],
  ['deep_congruence'],
  ['runic_veil', 'deep_congruence'],
  ['runic_veil', 'trial_of_chains', 'deep_congruence'],
];

function evalOverworldPrompt(problem: MathProblem): number {
  const { prompt, op } = problem;
  if (op === 'CIPHER_ALGEBRA') {
    const [lhs, rhsStr] = prompt.split(' = ');
    const rhs = Number(rhsStr);
    if (!lhs || !Number.isFinite(rhs)) {
      throw new Error(`Malformed cipher prompt: ${prompt}`);
    }
    const tokens = lhs.split(' ');
    const a = tokens[0] as string;
    const sym = tokens[1] as string;
    const b = tokens[2] as string;
    if (a === '?' && sym === '÷') return rhs * Number(b);
    if (b === '?' && sym === '+') return rhs - Number(a);
    if (b === '?' && sym === '-') return Number(a) - rhs;
    if (b === '?' && sym === '×') return rhs / Number(a);
    throw new Error(`Unsupported cipher prompt: ${prompt}`);
  }

  const tokens = prompt.split(' ');
  let acc = Number(tokens[0]);
  for (let i = 1; i < tokens.length; i += 2) {
    const sym = tokens[i] as string;
    const rhs = Number(tokens[i + 1]);
    if (sym === '+') acc += rhs;
    else if (sym === '-') acc -= rhs;
    else if (sym === '×') acc *= rhs;
    else if (sym === '÷') acc /= rhs;
    else if (sym === '%') acc %= rhs;
    else throw new Error(`Unknown Overworld operator ${sym} in ${prompt}`);
  }
  return acc;
}

function parseBinToken(tok: string): number {
  return Number.parseInt(tok.replace(/\s+/g, ''), 2);
}

function evalNethercorePrompt(problem: MathProblem): number {
  const { prompt, op, bitWidth } = problem;
  const mask = bitWidth === 4 ? 0xf : 0xff;

  if (op === 'MOD') {
    const [x, m] = prompt.split(' % ').map(Number);
    return (x as number) % (m as number);
  }
  if (op === 'BIN2DEC') {
    const bin = prompt.replace(' -> DEC', '');
    return parseBinToken(bin);
  }
  if (op === 'DEC2BIN') {
    return Number(prompt.replace(' -> BIN', ''));
  }
  if (op === 'HEX2DEC') {
    return Number.parseInt(prompt.replace(' -> DEC', '').replace(/^0x/i, ''), 16);
  }
  if (op === 'HEX2BIN') {
    return Number.parseInt(prompt.replace(' -> BIN', '').replace(/^0x/i, ''), 16);
  }
  if (op === 'BIN2HEX') {
    return parseBinToken(prompt.replace(' -> HEX', ''));
  }
  if (op === 'BIT_NOT') {
    return (~parseBinToken(prompt.slice(1))) & mask;
  }
  if (op === 'BIT_SHIFT') {
    const match = /^([01 ]+)\s+(<<|>>)\s+(\d+)$/.exec(prompt);
    if (!match) throw new Error(`Malformed shift prompt: ${prompt}`);
    const a = parseBinToken(match[1] as string);
    const dir = match[2] as string;
    const shift = Number(match[3]);
    return dir === '<<' ? (a << shift) & mask : a >>> shift;
  }
  if (op === 'COMPOUND_LOGIC') {
    const match = /^\(([01 ]+)\s+([&|^])\s+([01 ]+)\)\s+([&|^])\s+([01 ]+)$/.exec(prompt);
    if (!match) throw new Error(`Malformed compound prompt: ${prompt}`);
    const a = parseBinToken(match[1] as string);
    const op1 = match[2] as string;
    const b = parseBinToken(match[3] as string);
    const op2 = match[4] as string;
    const c = parseBinToken(match[5] as string);
    const step1 = (op1 === '&' ? a & b : op1 === '|' ? a | b : a ^ b) & mask;
    return (op2 === '&' ? step1 & c : op2 === '|' ? step1 | c : step1 ^ c) & mask;
  }
  const match = /^([01 ]+)\s+([&|^])\s+([01 ]+)$/.exec(prompt);
  if (!match) throw new Error(`Malformed bitwise prompt: ${prompt}`);
  const a = parseBinToken(match[1] as string);
  const sym = match[2] as string;
  const b = parseBinToken(match[3] as string);
  return (sym === '&' ? a & b : sym === '|' ? a | b : a ^ b) & mask;
}

function assertProblemInvariants(
  problem: MathProblem,
  realm: RealmId,
  difficulty: DifficultyId,
  edictIds: readonly EdictId[],
): void {
  expect(problem.realm).toBe(realm);
  expect(problem.difficulty).toBe(difficulty);
  expect(problem.maxInputLength).toBeGreaterThanOrEqual(12);
  expect(Number.isFinite(problem.expectedValue)).toBe(true);
  expect(problem.expectedValue).toBeGreaterThanOrEqual(0);
  expect(problem.operands.length).toBeGreaterThan(0);
  expect(problem.intermediateSteps.length).toBeGreaterThan(0);

  for (const opVal of problem.operands) {
    expect(Number.isFinite(opVal)).toBe(true);
    expect(opVal).toBeGreaterThan(0);
  }
  for (const step of problem.intermediateSteps) {
    expect(Number.isFinite(step)).toBe(true);
    expect(step).toBeGreaterThanOrEqual(0);
  }

  if (realm === 'OVERWORLD') {
    const expectedBase =
      problem.heresyTier !== 'NONE'
        ? OVERWORLD_HERESY_TIME_SEC
        : OVERWORLD_BASE_TIME_SEC;
    const expectedLimit = problem.tags.isDecimal
      ? expectedBase + FRACTURED_SCALES_BONUS_SEC
      : expectedBase;
    expect(problem.timeLimitSec).toBe(expectedLimit);
    expect(problem.displayBadge).toBeNull();

    const oracleVal = evalOverworldPrompt(problem);
    if (problem.inputMode === 'DECIMAL') {
      expect(Math.abs(oracleVal - problem.expectedValue)).toBeLessThan(DECIMAL_EPSILON);
      expect(Math.round(problem.expectedValue * 100)).toBeCloseTo(
        problem.expectedValue * 100,
        6,
      );
    } else {
      expect(oracleVal).toBe(problem.expectedValue);
      expect(Number.isInteger(problem.expectedValue)).toBe(true);
      expect(problem.expectedValue).toBeGreaterThanOrEqual(1);
      for (const operand of problem.operands) {
        expect(isTrivialOverworldInt(operand)).toBe(false);
      }
    }

    for (const step of problem.intermediateSteps) {
      expect(step).toBeGreaterThan(0);
    }

    if (problem.op === 'DIV') {
      expect(problem.operands[0]).not.toBe(problem.operands[1]);
      expect(problem.expectedValue).toBeGreaterThanOrEqual(2);
    }
    if (problem.op === 'SUB') {
      expect(problem.operands[0]).not.toBe(problem.operands[1]);
      expect(problem.expectedValue).toBeGreaterThanOrEqual(1);
    }
    if (problem.op === 'MOD') {
      expect(problem.expectedValue).toBeGreaterThanOrEqual(1);
    }
    if (
      problem.op === 'ADD' ||
      problem.op === 'SUB' ||
      problem.op === 'MUL' ||
      problem.op === 'HARD_CHAIN_ADD' ||
      problem.op === 'HARD_CHAIN_SUB' ||
      problem.op === 'CHAIN_MIXED' ||
      problem.op === 'NIGHTMARE_CHAIN'
    ) {
      for (const operand of problem.operands) {
        expect(operand).toBeLessThanOrEqual(24);
      }
    }
  } else {
    const expectedLimit =
      problem.heresyTier !== 'NONE'
        ? NETHERCORE_HERESY_TIME_SEC
        : NETHERCORE_BASE_TIME_SEC;
    expect(problem.timeLimitSec).toBe(expectedLimit);
    expect(Number.isInteger(problem.expectedValue)).toBe(true);

    const oracleVal = evalNethercorePrompt(problem);
    expect(oracleVal).toBe(problem.expectedValue);

    const hasVeil = edictIds.includes('runic_veil');
    if (hasVeil) {
      expect(problem.displayBadge).toBeNull();
      expect(/[01]{4} [01]{4}/.test(problem.prompt)).toBe(false);
    } else {
      expect(['4-BIT', '8-BIT', 'HEX', 'DEC']).toContain(problem.displayBadge);
      if (problem.bitWidth === 8 && /[01]{8}/.test(problem.prompt)) {
        throw new Error(`Missing nibble spacing in 8-bit prompt: ${problem.prompt}`);
      }
    }

    if (problem.bitWidth !== null) {
      const maxVal = problem.bitWidth === 4 ? 0xf : 0xff;
      expect(problem.expectedValue).toBeLessThanOrEqual(maxVal);
      for (const step of problem.intermediateSteps) {
        expect(step).toBeGreaterThanOrEqual(0);
        expect(step).toBeLessThanOrEqual(maxVal);
      }
    }

    if (problem.op === 'MOD') {
      expect(problem.expectedValue).toBeGreaterThanOrEqual(1);
      if (edictIds.includes('deep_congruence')) {
        expect(DEEP_CONGRUENCE_MODULI).toContain(problem.operands[1]);
      }
    } else if (problem.op === 'BIT_SHIFT') {
      expect(problem.operands[0]).toBeGreaterThanOrEqual(2);
      expect(problem.operands[1]).toBeGreaterThanOrEqual(1);
    } else {
      for (const operand of problem.operands) {
        expect(operand).toBeGreaterThanOrEqual(2);
      }
    }

    if (problem.inputMode === 'BINARY' && problem.expectedValue >= 2) {
      const decAttempt = evaluateAnswer({
        problem,
        rawInput: String(problem.expectedValue),
        elapsedSec: 1.0,
      });
      expect(decAttempt.isCorrect).toBe(false);
    }
  }

  const perfect = evaluateAnswer({
    problem,
    rawInput: problem.expectedRaw,
    elapsedSec: 0.5,
  });
  expect(perfect.isCorrect).toBe(true);
  expect(perfect.verdict).toBe('CRIT');
}

describe('SeededRng (Mulberry32)', () => {
  it('reproduces identical sequences and supports exact state snapshots', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        const a = new SeededRng(seed);
        const b = new SeededRng(seed);
        for (let i = 0; i < 12; i += 1) {
          const va = a.next();
          const vb = b.next();
          expect(va).toBe(vb);
          expect(va).toBeGreaterThanOrEqual(0);
          expect(va).toBeLessThan(1);
        }
        const saved = a.getState();
        const nextA = [a.nextInt(1, 100), a.nextInt(1, 100), a.next()];
        const restored = new SeededRng(0);
        restored.setState(saved);
        const nextR = [restored.nextInt(1, 100), restored.nextInt(1, 100), restored.next()];
        expect(nextR).toEqual(nextA);
      }),
      { numRuns: 200, seed: 20260101 },
    );
  });
});

describe('Context-aware panic-mash sanitizer', () => {
  it('preserves "0" across every input mode and cleans panic-mashed input', () => {
    for (const raw of ['0', '0000', '  000  ', 'abc000xyz']) {
      const res = sanitizeInput(raw, 'INTEGER');
      expect(res).toEqual({
        cleaned: '0',
        isEmpty: false,
        isValid: true,
        parsedValue: 0,
      });
    }

    expect(sanitizeInput('007', 'INTEGER').cleaned).toBe('7');
    expect(sanitizeInput('--42abc!', 'INTEGER').parsedValue).toBe(42);
    expect(sanitizeInput('   ', 'INTEGER').isEmpty).toBe(true);

    expect(sanitizeInput('.5', 'DECIMAL')).toEqual({
      cleaned: '0.5',
      isEmpty: false,
      isValid: true,
      parsedValue: 0.5,
    });
    expect(sanitizeInput('1.50', 'DECIMAL')).toEqual({
      cleaned: '1.5',
      isEmpty: false,
      isValid: true,
      parsedValue: 1.5,
    });
    expect(sanitizeInput('000.000', 'DECIMAL')).toEqual({
      cleaned: '0',
      isEmpty: false,
      isValid: true,
      parsedValue: 0,
    });
    expect(sanitizeInput('1..2.3', 'DECIMAL')).toEqual({
      cleaned: '1.23',
      isEmpty: false,
      isValid: true,
      parsedValue: 1.23,
    });
    expect(sanitizeInput('.', 'DECIMAL')).toEqual({
      cleaned: '.',
      isEmpty: false,
      isValid: false,
      parsedValue: null,
    });

    for (const raw of ['0', '0000', '0b0', '0B0000', '  0b0000 0000 ']) {
      const res = sanitizeInput(raw, 'BINARY');
      expect(res).toEqual({
        cleaned: '0',
        isEmpty: false,
        isValid: true,
        parsedValue: 0,
      });
    }
    expect(sanitizeInput('0b0010 1101', 'BINARY')).toEqual({
      cleaned: '101101',
      isEmpty: false,
      isValid: true,
      parsedValue: 0b101101,
    });
    expect(sanitizeInput('0b', 'BINARY').isValid).toBe(false);
    expect(sanitizeInput('23456', 'BINARY').isValid).toBe(false);

    for (const raw of ['0', '0000', '0x0', '0X0000']) {
      const res = sanitizeInput(raw, 'HEX');
      expect(res).toEqual({
        cleaned: '0',
        isEmpty: false,
        isValid: true,
        parsedValue: 0,
      });
    }
    expect(sanitizeInput('0x00aF!', 'HEX')).toEqual({
      cleaned: 'AF',
      isEmpty: false,
      isValid: true,
      parsedValue: 0xaf,
    });
    expect(sanitizeInput('0x0A', 'HEX').cleaned).toBe('A');
    expect(sanitizeInput('0x', 'HEX').isValid).toBe(false);

    expect(sanitizeLiveKeystrokes('0b1011 0101 1111 0000', 'BINARY', 12)).toBe(
      '101101011111',
    );
    expect(sanitizeLiveKeystrokes('1..2.5abc', 'DECIMAL', 12)).toBe('1.25');
  });

  it('fuzzes arbitrary strings without throwing and never returns negative numbers', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.constantFrom('INTEGER', 'DECIMAL', 'BINARY', 'HEX'),
        (raw, mode) => {
          const res = sanitizeInput(raw, mode);
          if (res.isValid) {
            expect(res.parsedValue).not.toBeNull();
            expect(Number.isFinite(res.parsedValue)).toBe(true);
            expect(res.parsedValue as number).toBeGreaterThanOrEqual(0);
          } else {
            expect(res.parsedValue).toBeNull();
          }
        },
      ),
      { numRuns: 1000, seed: 20260102 },
    );
  });
});

describe('Evaluator: solve windows, +100ms grace, Measured Tempo & separate heresyMult', () => {
  const sampleBase = generateProblem({
    realm: 'OVERWORLD',
    difficulty: 'MEDIUM',
    rng: new SeededRng(42),
    previousTurnWasHeresy: true,
  });

  const sampleHeresy = generateProblem({
    realm: 'OVERWORLD',
    difficulty: 'HARD',
    rng: new SeededRng(42),
    forceUltimateHeresy: true,
  });

  const sampleArchHeresy = generateProblem({
    realm: 'OVERWORLD',
    difficulty: 'HARD',
    rng: new SeededRng(42),
    forceUltimateHeresy: true,
    archHeresyChance: 1.0,
  });

  const sampleDecimal = generateProblem({
    realm: 'OVERWORLD',
    difficulty: 'MEDIUM',
    rng: new SeededRng(101),
    edictIds: ['fractured_scales'],
    previousTurnWasHeresy: true,
  });

  it('enforces Crit, Normal, Sparks, Danger Zone Graze, +100ms human grace, Whiff and Backlash', () => {
    const limit = sampleBase.timeLimitSec;

    const crit = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: limit * 0.3,
    });
    expect(crit.verdict).toBe('CRIT');
    expect(crit.solveMult).toBe(1.5);
    expect(crit.heresyMult).toBe(1.0);
    expect(crit.tempoAdvanceRatio).toBe(CRIT_TEMPO_ADVANCE_RATIO);
    expect(crit.guardDamage).toBe(GUARD_DMG_CRIT);

    const normal = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: limit * 0.6,
    });
    expect(normal.verdict).toBe('NORMAL');
    expect(normal.solveMult).toBeCloseTo(1.0 + 0.25 * (0.3 / 0.6), 9);
    expect(normal.guardDamage).toBe(GUARD_DMG_NORMAL);
    expect(normal.inSparksWindow).toBe(false);

    const sparks = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: limit * 0.85,
    });
    expect(sparks.verdict).toBe('NORMAL');
    expect(sparks.inSparksWindow).toBe(true);
    expect(sparks.inDangerZone).toBe(false);

    const safeWrong = evaluateAnswer({
      problem: sampleBase,
      rawInput: '999999',
      elapsedSec: limit * 0.85,
    });
    expect(safeWrong.verdict).toBe('WHIFF');
    expect(safeWrong.solveMult).toBe(0);
    expect(safeWrong.guardDamage).toBe(0);

    const dangerGraze = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: limit * 0.95,
    });
    expect(dangerGraze.verdict).toBe('GRAZE');
    expect(dangerGraze.inDangerZone).toBe(true);
    expect(dangerGraze.solveMult).toBeCloseTo(0.45, 6);
    expect(dangerGraze.guardDamage).toBe(GUARD_DMG_GRAZE);

    const dangerWrong = evaluateAnswer({
      problem: sampleBase,
      rawInput: '999999',
      elapsedSec: limit * 0.92,
    });
    expect(dangerWrong.verdict).toBe('BACKLASH');

    const graceHit = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: limit + HUMAN_GRACE_SEC,
    });
    expect(graceHit.verdict).toBe('GRAZE');
    expect(graceHit.isCorrect).toBe(true);
    expect(graceHit.inGraceWindow).toBe(true);
    expect(graceHit.solveMult).toBe(0.1);
    expect(graceHit.guardDamage).toBe(GUARD_DMG_GRAZE);

    const pastGrace = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: limit + HUMAN_GRACE_SEC + 0.005,
    });
    expect(pastGrace.verdict).toBe('BACKLASH');
    expect(pastGrace.isCorrect).toBe(false);
    expect(pastGrace.solveMult).toBe(0);
  });

  it('keeps solveMult and heresyMult strictly separate under Measured Tempo, Iron Inquisitor, and Nightblade', () => {
    expect(getHeresyMultiplier('NONE')).toBe(1.0);
    expect(getHeresyMultiplier('HERESY')).toBe(1.5);
    expect(getHeresyMultiplier('ARCH_HERESY')).toBe(2.0);

    const mtHeresy = evaluateAnswer({
      problem: sampleHeresy,
      rawInput: sampleHeresy.expectedRaw,
      elapsedSec: 2.0,
      edictIds: ['measured_tempo'],
    });
    expect(mtHeresy.verdict).toBe('CRIT');
    expect(mtHeresy.solveMult).toBe(1.0);
    expect(mtHeresy.heresyMult).toBe(1.5);
    expect(mtHeresy.tempoAdvanceRatio).toBe(CRIT_TEMPO_ADVANCE_RATIO);
    expect(mtHeresy.guardDamage).toBe(GUARD_DMG_CRIT);
    expect(mtHeresy.heresyGuardBonus).toBe(GUARD_DMG_HERESY_BONUS);

    const mtArch = evaluateAnswer({
      problem: sampleArchHeresy,
      rawInput: sampleArchHeresy.expectedRaw,
      elapsedSec: 2.0,
      edictIds: ['measured_tempo'],
    });
    expect(mtArch.verdict).toBe('CRIT');
    expect(mtArch.solveMult).toBe(1.0);
    expect(mtArch.heresyMult).toBe(2.0);
    expect(mtArch.guardDamage).toBe(GUARD_DMG_CRIT);

    expect(computeEffectiveCritThreshold(['iron_inquisitor'])).toBeCloseTo(0.82, 9);
    expect(computeEffectiveCritThreshold([], 0.03)).toBeCloseTo(0.67, 9);
    expect(computeEffectiveCritThreshold([], 0.04)).toBeCloseTo(0.66, 9);

    const iqMissCrit = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: sampleBase.timeLimitSec * 0.2,
      edictIds: ['iron_inquisitor'],
    });
    expect(iqMissCrit.verdict).toBe('NORMAL');

    const nbHitCrit = evaluateAnswer({
      problem: sampleBase,
      rawInput: sampleBase.expectedRaw,
      elapsedSec: sampleBase.timeLimitSec * 0.32,
      extraCritWindow: 0.03,
    });
    expect(nbHitCrit.verdict).toBe('CRIT');
  });

  it('grades decimals with exact 1e-9 float precision', () => {
    const padded = `${sampleDecimal.expectedRaw}${sampleDecimal.expectedRaw.includes('.') ? '00' : '.00'}`;
    const ok = evaluateAnswer({
      problem: sampleDecimal,
      rawInput: padded,
      elapsedSec: 2.0,
    });
    expect(ok.isCorrect).toBe(true);
    expect(ok.verdict).toBe('CRIT');

    const off = evaluateAnswer({
      problem: sampleDecimal,
      rawInput: String(sampleDecimal.expectedValue + 0.01),
      elapsedSec: 2.0,
    });
    expect(off.isCorrect).toBe(false);
    expect(off.verdict).toBe('WHIFF');
  });
});

describe('Heresy guarantees, anti-trivial rules & 24-entry graceful deduplication', () => {
  it('blocks back-to-back random Heresies and guarantees 100% Ultimate Charge Heresy', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const noBackToBack = generateProblem({
        realm: seed % 2 === 0 ? 'OVERWORLD' : 'NETHERCORE',
        difficulty: DIFFICULTIES[seed % 4] as DifficultyId,
        rng: new SeededRng(seed),
        previousTurnWasHeresy: true,
        extraHeresyChance: 0.5,
      });
      expect(noBackToBack.heresyTier).toBe('NONE');

      const ultForced = generateProblem({
        realm: seed % 2 === 0 ? 'OVERWORLD' : 'NETHERCORE',
        difficulty: DIFFICULTIES[seed % 4] as DifficultyId,
        rng: new SeededRng(seed),
        previousTurnWasHeresy: true,
        forceUltimateHeresy: true,
      });
      expect(ultForced.heresyTier).toBe('HERESY');
      expect(ultForced.tags.isUltimateChargeHeresy).toBe(true);
    }
  });

  it('identifies trivial Overworld integers and repdigits accurately', () => {
    expect(isRepdigit(11)).toBe(true);
    expect(isRepdigit(22)).toBe(true);
    expect(isRepdigit(33)).toBe(true);
    expect(isRepdigit(99)).toBe(true);
    expect(isRepdigit(12)).toBe(false);
    expect(isTrivialOverworldInt(0)).toBe(true);
    expect(isTrivialOverworldInt(1)).toBe(true);
    expect(isTrivialOverworldInt(10)).toBe(true);
    expect(isTrivialOverworldInt(20)).toBe(true);
    expect(isTrivialOverworldInt(33)).toBe(true);
    expect(isTrivialOverworldInt(14)).toBe(false);
  });

  it('never repeats immediate previous turn or hangs over 500 turns and saturates gracefully', () => {
    const rng = new SeededRng(9001);
    let history: string[] = [];
    for (let turn = 0; turn < 500; turn += 1) {
      const prevKey = history.length > 0 ? history[history.length - 1] : null;
      const p = generateProblem({
        realm: turn < 250 ? 'OVERWORLD' : 'NETHERCORE',
        difficulty: 'EASY',
        rng,
        historyBuffer: history,
      });
      expect(p.dedupKey).not.toBe(prevKey);
      history = appendProblemHistory(history, p.dedupKey);
      expect(history.length).toBeLessThanOrEqual(PROBLEM_HISTORY_LIMIT);
    }

    // Force saturation: fill history with 24 real keys and verify immediatePrev is never repeated
    const probeRng = new SeededRng(777);
    const saturatedKeys: string[] = [];
    for (let i = 0; i < 24; i += 1) {
      const p = generateProblem({
        realm: 'NETHERCORE',
        difficulty: 'EASY',
        rng: probeRng,
      });
      saturatedKeys.push(p.dedupKey);
    }
    const immediatePrev = saturatedKeys[saturatedKeys.length - 1] as string;
    for (let i = 0; i < 100; i += 1) {
      const p = generateProblem({
        realm: 'NETHERCORE',
        difficulty: 'EASY',
        rng: new SeededRng(i + 1),
        historyBuffer: saturatedKeys,
      });
      expect(p.dedupKey).not.toBe(immediatePrev);
    }
  });

  it('produces commutative dedup keys for ADD, MUL, BIT_AND, BIT_OR, and BIT_XOR', () => {
    const addKeys = new Set<string>();
    const bitAndKeys = new Set<string>();
    const rng = new SeededRng(12345);
    for (let i = 0; i < 400; i += 1) {
      const ow = generateProblem({
        realm: 'OVERWORLD',
        difficulty: 'EASY',
        rng,
        previousTurnWasHeresy: true,
      });
      if (ow.op === 'ADD' || ow.op === 'MUL') {
        const sorted = [...ow.operands].sort((a, b) => a - b).join(',');
        expect(ow.dedupKey).toBe(`OW:${ow.op}:${sorted}`);
        addKeys.add(ow.dedupKey);
      }
      const nc = generateProblem({
        realm: 'NETHERCORE',
        difficulty: 'EASY',
        rng,
        previousTurnWasHeresy: true,
      });
      if (nc.op === 'BIT_AND' || nc.op === 'BIT_OR' || nc.op === 'BIT_XOR') {
        const sorted = [...nc.operands].sort((a, b) => a - b).join(',');
        expect(nc.dedupKey).toBe(`NC:4:${nc.op}:${sorted}`);
        bitAndKeys.add(nc.dedupKey);
      }
    }
    expect(addKeys.size).toBeGreaterThan(5);
    expect(bitAndKeys.size).toBeGreaterThan(5);
  });
});

describe('1,000+ seeded fast-check property tests per Overworld difficulty x Edict combo', () => {
  for (const difficulty of DIFFICULTIES) {
    for (const edictIds of OVERWORLD_EDICT_COMBOS) {
      const label = edictIds.length > 0 ? edictIds.join('+') : 'vanilla';
      it(`OVERWORLD ${difficulty} [${label}] — 1,000 seeded generations uphold all invariants`, () => {
        let sawDecimal = false;
        let sawCipher = false;
        let sawChain = false;

        fc.assert(
          fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
            const p = generateProblem({
              realm: 'OVERWORLD',
              difficulty,
              rng: new SeededRng(seed),
              edictIds,
            });
            assertProblemInvariants(p, 'OVERWORLD', difficulty, edictIds);
            if (p.tags.isDecimal) sawDecimal = true;
            if (p.tags.isCipher) sawCipher = true;
            if (p.tags.isChained) sawChain = true;
            // Mutually exclusive twist lock
            expect(p.tags.isDecimal && p.tags.isCipher).toBe(false);
          }),
          { numRuns: 1000, seed: 1000 + difficulty.length * 31 + label.length },
        );

        if (edictIds.includes('fractured_scales')) expect(sawDecimal).toBe(true);
        if (edictIds.includes('ciphered_ledger')) expect(sawCipher).toBe(true);
        if (edictIds.includes('trial_of_chains')) expect(sawChain).toBe(true);
      });
    }
  }
});

describe('1,000+ seeded fast-check property tests per Nethercore difficulty x Edict combo', () => {
  for (const difficulty of DIFFICULTIES) {
    for (const edictIds of NETHERCORE_EDICT_COMBOS) {
      const label = edictIds.length > 0 ? edictIds.join('+') : 'vanilla';
      it(`NETHERCORE ${difficulty} [${label}] — 1,000 seeded generations uphold all invariants`, () => {
        let sawDeepMod = false;
        let sawCompound = false;

        fc.assert(
          fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
            const p = generateProblem({
              realm: 'NETHERCORE',
              difficulty,
              rng: new SeededRng(seed),
              edictIds,
            });
            assertProblemInvariants(p, 'NETHERCORE', difficulty, edictIds);
            if (p.op === 'MOD' && DEEP_CONGRUENCE_MODULI.includes(p.operands[1] as never)) {
              sawDeepMod = true;
            }
            if (p.op === 'COMPOUND_LOGIC') sawCompound = true;
          }),
          { numRuns: 1000, seed: 5000 + difficulty.length * 37 + label.length },
        );

        if (edictIds.includes('deep_congruence')) expect(sawDeepMod).toBe(true);
        if (edictIds.includes('trial_of_chains')) expect(sawCompound).toBe(true);
      });
    }
  }
});
