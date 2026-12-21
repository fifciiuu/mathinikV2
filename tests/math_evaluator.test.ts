import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { SeededRng } from '../src/core/rng.ts';
import {
  sanitizeInput,
  sanitizeLiveKeystrokes,
} from '../src/core/math/sanitizer.ts';
import {
  CRIT_TEMPO_ADVANCE_RATIO,
  GUARD_DMG_CRIT,
  GUARD_DMG_GRAZE,
  GUARD_DMG_HERESY_BONUS,
  GUARD_DMG_NORMAL,
  HUMAN_GRACE_SEC,
  computeEffectiveCritThreshold,
  evaluateAnswer,
  getHeresyMultiplier,
} from '../src/core/math/evaluator.ts';
import { generateProblem } from '../src/core/math/math_engine.ts';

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
