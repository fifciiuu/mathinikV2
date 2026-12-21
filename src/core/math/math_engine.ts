import type { SeededRng } from '../rng.ts';
import type {
  DifficultyId,
  EdictId,
  HeresyTier,
  InputMode,
  MathOp,
  MathProblem,
  NethercoreOp,
  ProblemDisplayBadge,
  ProblemRequest,
  ProblemTags,
} from '../types.ts';

export const PROBLEM_HISTORY_LIMIT = 24;
export const MAX_DEDUP_CANDIDATES = 20;

export const OVERWORLD_BASE_TIME_SEC = 15;
export const OVERWORLD_HERESY_TIME_SEC = 20;
export const FRACTURED_SCALES_BONUS_SEC = 10;
export const NETHERCORE_BASE_TIME_SEC = 25;
export const NETHERCORE_HERESY_TIME_SEC = 30;

export const DEEP_CONGRUENCE_MODULI = [12, 14, 15, 16, 18, 21, 24, 25, 26, 27, 28] as const;

const BINARY_INPUT_MAX_LEN = 16;
const DEFAULT_INPUT_MAX_LEN = 12;

export function appendProblemHistory(history: readonly string[], dedupKey: string): string[] {
  const next = [...history, dedupKey];
  return next.length > PROBLEM_HISTORY_LIMIT ? next.slice(next.length - PROBLEM_HISTORY_LIMIT) : next;
}

export function isRepdigit(n: number): boolean {
  if (!Number.isInteger(n) || n < 11) return false;
  const s = String(n);
  for (let i = 1; i < s.length; i += 1) {
    if (s[i] !== s[0]) return false;
  }
  return true;
}

export function isTrivialOverworldInt(n: number): boolean {
  return !Number.isInteger(n) || n <= 1 || n % 10 === 0 || isRepdigit(n);
}

function buildValidInts(min: number, max: number): number[] {
  const out: number[] = [];
  for (let n = min; n <= max; n += 1) {
    if (!isTrivialOverworldInt(n)) out.push(n);
  }
  return out;
}

const OW = {
  EASY_BASE: buildValidInts(2, 9),
  EASY_ADD: buildValidInts(2, 14),
  MED_BASE: buildValidInts(2, 15),
  MED_MUL: buildValidInts(2, 9),
  HARD_BASE: buildValidInts(3, 19),
  HARD_MUL: buildValidInts(2, 12),
  HARD_MOD: buildValidInts(3, 9),
  NM_BASE: buildValidInts(3, 24),
  NM_MUL: buildValidInts(3, 12),
  NM_MOD: buildValidInts(4, 13),
} as const;

const NC_4BIT = Array.from({ length: 13 }, (_, i) => i + 2);
const NC_8BIT = Array.from({ length: 0xfe - 0x12 + 1 }, (_, i) => i + 0x12);
const NC_HEX2 = Array.from({ length: 0xff - 0x10 + 1 }, (_, i) => i + 0x10);

interface GenCtx {
  readonly difficulty: DifficultyId;
  readonly heresyTier: HeresyTier;
  readonly isUltimate: boolean;
  readonly isRunicVeil: boolean;
}

interface OwDraft {
  readonly op: MathOp;
  readonly prompt: string;
  readonly expectedValue: number;
  readonly expectedRaw?: string;
  readonly inputMode?: InputMode;
  readonly dedupKey: string;
  readonly operands: readonly number[];
  readonly intermediateSteps: readonly number[];
  readonly termCount: number;
  readonly tags?: Partial<ProblemTags>;
}

interface NcDraft {
  readonly op: NethercoreOp;
  readonly prompt: string;
  readonly badge: Exclude<ProblemDisplayBadge, null>;
  readonly bitWidth: 4 | 8 | null;
  readonly inputMode: InputMode;
  readonly expectedValue: number;
  readonly dedupKey: string;
  readonly operands: readonly number[];
  readonly intermediateSteps: readonly number[];
  readonly termCount: number;
  readonly tags?: Partial<ProblemTags>;
}

function formatHundredths(h: number): string {
  const whole = Math.floor(h / 100);
  const frac = h % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0').replace(/0+$/, '')}`;
}

function formatBinary(val: number, bits: 4 | 8, hideSpace: boolean): string {
  const padded = (val >>> 0).toString(2).padStart(bits, '0');
  return bits === 8 && !hideSpace ? `${padded.slice(0, 4)} ${padded.slice(4)}` : padded;
}

function formatHex(val: number, minDigits: 1 | 2): string {
  return `0x${(val >>> 0).toString(16).toUpperCase().padStart(minDigits, '0')}`;
}

function sortedNums(nums: readonly number[]): string {
  return [...nums].sort((a, b) => a - b).join(',');
}

function makeTags(ctx: GenCtx, p?: Partial<ProblemTags>): ProblemTags {
  return {
    isChained: p?.isChained ?? false,
    isDecimal: p?.isDecimal ?? false,
    isCipher: p?.isCipher ?? false,
    isMod: p?.isMod ?? false,
    isHeresy: ctx.heresyTier !== 'NONE',
    isArchHeresy: ctx.heresyTier === 'ARCH_HERESY',
    isRunicVeil: ctx.isRunicVeil,
    isUltimateChargeHeresy: ctx.isUltimate,
  };
}

function makeOw(ctx: GenCtx, d: OwDraft): MathProblem {
  const baseTime = ctx.heresyTier !== 'NONE' ? OVERWORLD_HERESY_TIME_SEC : OVERWORLD_BASE_TIME_SEC;
  return {
    realm: 'OVERWORLD',
    difficulty: ctx.difficulty,
    op: d.op,
    prompt: d.prompt,
    displayBadge: null,
    bitWidth: null,
    inputMode: d.inputMode ?? 'INTEGER',
    maxInputLength: DEFAULT_INPUT_MAX_LEN,
    expectedRaw: d.expectedRaw ?? String(d.expectedValue),
    expectedValue: d.expectedValue,
    timeLimitSec: d.tags?.isDecimal === true ? baseTime + FRACTURED_SCALES_BONUS_SEC : baseTime,
    heresyTier: ctx.heresyTier,
    dedupKey: d.dedupKey,
    operands: d.operands,
    intermediateSteps: d.intermediateSteps,
    termCount: d.termCount,
    tags: makeTags({ ...ctx, isRunicVeil: false }, d.tags),
  };
}

function makeNc(ctx: GenCtx, d: NcDraft): MathProblem {
  const u = d.expectedValue >>> 0;
  const expectedRaw =
    d.inputMode === 'BINARY' ? u.toString(2) : d.inputMode === 'HEX' ? u.toString(16).toUpperCase() : String(u);
  return {
    realm: 'NETHERCORE',
    difficulty: ctx.difficulty,
    op: d.op,
    prompt: d.prompt,
    displayBadge: ctx.isRunicVeil ? null : d.badge,
    bitWidth: d.bitWidth,
    inputMode: d.inputMode,
    maxInputLength: d.inputMode === 'BINARY' ? BINARY_INPUT_MAX_LEN : DEFAULT_INPUT_MAX_LEN,
    expectedRaw,
    expectedValue: u,
    timeLimitSec: ctx.heresyTier !== 'NONE' ? NETHERCORE_HERESY_TIME_SEC : NETHERCORE_BASE_TIME_SEC,
    heresyTier: ctx.heresyTier,
    dedupKey: d.dedupKey,
    operands: d.operands,
    intermediateSteps: d.intermediateSteps,
    termCount: d.termCount,
    tags: makeTags(ctx, d.tags),
  };
}

function rollHeresy(req: ProblemRequest): { tier: HeresyTier; isUltimate: boolean } {
  let isHeresy = false;
  let isUltimate = false;
  if (req.forceUltimateHeresy === true) {
    isHeresy = true;
    isUltimate = true;
  } else if (req.previousTurnWasHeresy !== true) {
    const base = req.difficulty === 'EASY' ? 0.08 : 0.12;
    isHeresy = req.rng.chance(Math.min(1, base + (req.extraHeresyChance ?? 0)));
  }
  if (!isHeresy) return { tier: 'NONE', isUltimate: false };
  const archChance = req.archHeresyChance ?? 0;
  return {
    tier: archChance > 0 && req.rng.chance(archChance) ? 'ARCH_HERESY' : 'HERESY',
    isUltimate,
  };
}

type OverworldTwist = 'STANDARD' | 'CIPHER' | 'DECIMAL' | 'CHAINS';

function rollOverworldTwist(rng: SeededRng, edicts: readonly EdictId[]): OverworldTwist {
  const hasCipher = edicts.includes('ciphered_ledger');
  const hasDec = edicts.includes('fractured_scales');
  const hasChains = edicts.includes('trial_of_chains');
  if (hasCipher && hasDec && hasChains) {
    const r = rng.next();
    return r < 0.2 ? 'CIPHER' : r < 0.6 ? 'DECIMAL' : 'CHAINS';
  }
  if (hasCipher && hasDec) return rng.chance(0.2) ? 'CIPHER' : 'DECIMAL';
  if (hasCipher && hasChains) return rng.chance(0.2) ? 'CIPHER' : 'CHAINS';
  if (hasDec && hasChains) return rng.chance(0.4) ? 'DECIMAL' : 'CHAINS';
  if (hasCipher) return rng.chance(0.2) ? 'CIPHER' : 'STANDARD';
  if (hasDec) return 'DECIMAL';
  if (hasChains) return 'CHAINS';
  return 'STANDARD';
}

function pickSubtrahend(rng: SeededRng, pool: readonly number[], upperExcl: number): number | null {
  const valid = pool.filter((v) => v < upperExcl);
  return valid.length > 0 ? rng.pick(valid) : null;
}

function owBasePool(d: DifficultyId): readonly number[] {
  return d === 'EASY' ? OW.EASY_ADD : d === 'MEDIUM' ? OW.MED_BASE : d === 'HARD' ? OW.HARD_BASE : OW.NM_BASE;
}

function owMulPool(d: DifficultyId): readonly number[] {
  return d === 'EASY' ? OW.EASY_BASE : d === 'MEDIUM' ? OW.MED_MUL : d === 'HARD' ? OW.HARD_MUL : OW.NM_MUL;
}

function genOwChain(rng: SeededRng, ctx: GenCtx, targetTerms: number): MathProblem {
  const basePool = owBasePool(ctx.difficulty);
  const mulPool = owMulPool(ctx.difficulty);
  const terms = Math.max(3, Math.min(5, targetTerms));
  const leadMul = ctx.difficulty !== 'EASY' && rng.chance(0.45);
  const operands: number[] = [];
  const steps: number[] = [];
  const parts: string[] = [];
  let acc = 0;
  let allAdds = !leadMul;
  let hasSub = false;

  if (leadMul) {
    const a = rng.pick(mulPool);
    const b = rng.pick(mulPool);
    acc = a * b;
    operands.push(a, b);
    steps.push(acc);
    parts.push(`${a} × ${b}`);
  } else {
    const a = rng.pick(basePool);
    const subB = terms >= 4 && rng.chance(0.25) ? pickSubtrahend(rng, basePool, a) : null;
    if (subB !== null) {
      acc = a - subB;
      operands.push(a, subB);
      steps.push(acc);
      parts.push(`${a} - ${subB}`);
      allAdds = false;
      hasSub = true;
    } else {
      const b = rng.pick(basePool);
      acc = a + b;
      operands.push(a, b);
      steps.push(acc);
      parts.push(`${a} + ${b}`);
    }
  }

  for (let i = 2; i < terms; i += 1) {
    const sub = rng.chance(0.5) ? pickSubtrahend(rng, basePool, acc) : null;
    if (sub !== null) {
      acc -= sub;
      operands.push(sub);
      steps.push(acc);
      parts.push(`- ${sub}`);
      allAdds = false;
      hasSub = true;
    } else {
      const addVal = rng.pick(basePool);
      acc += addVal;
      operands.push(addVal);
      steps.push(acc);
      parts.push(`+ ${addVal}`);
    }
  }

  const op: MathOp =
    terms >= 4 ? 'NIGHTMARE_CHAIN' : allAdds ? 'HARD_CHAIN_ADD' : !leadMul && hasSub ? 'HARD_CHAIN_SUB' : 'CHAIN_MIXED';
  const prompt = parts.join(' ');
  const dedupKey = allAdds ? `OW:HARD_CHAIN_ADD:${sortedNums(operands)}` : `OW:${op}:${prompt}`;
  return makeOw(ctx, { op, prompt, expectedValue: acc, dedupKey, operands, intermediateSteps: steps, termCount: terms, tags: { isChained: true } });
}

function genOwCipher(rng: SeededRng, ctx: GenCtx): MathProblem {
  const basePool = owBasePool(ctx.difficulty);
  const mulPool = owMulPool(ctx.difficulty);
  const forms = ctx.difficulty === 'EASY' ? (['ADD', 'SUB', 'MUL'] as const) : (['ADD', 'SUB', 'MUL', 'DIV'] as const);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const form = rng.pick(forms);
    if (form === 'ADD') {
      const a = rng.pick(basePool);
      const ans = rng.pick(basePool);
      const c = a + ans;
      if (!isTrivialOverworldInt(c)) return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `${a} + ? = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:ADD:${a},${c}`, operands: [a, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
    } else if (form === 'SUB') {
      const c = rng.pick(basePool);
      const ans = rng.pick(basePool);
      const a = c + ans;
      if (!isTrivialOverworldInt(a)) return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `${a} - ? = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:SUB:${a},${c}`, operands: [a, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
    } else if (form === 'MUL') {
      const a = rng.pick(mulPool);
      const ans = rng.pick(mulPool.filter((v) => !isTrivialOverworldInt(a * v)));
      const c = a * ans;
      return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `${a} × ? = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:MUL:${a},${c}`, operands: [a, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
    } else {
      const b = rng.pick(mulPool);
      const c = rng.pick(mulPool.filter((v) => !isTrivialOverworldInt(b * v)));
      const ans = b * c;
      return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `? ÷ ${b} = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:DIV:${b},${c}`, operands: [b, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
    }
  }
  return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: '3 + ? = 8', expectedValue: 5, dedupKey: 'OW:CIPHER:ADD:3,8', operands: [3, 8], intermediateSteps: [5], termCount: 2, tags: { isCipher: true } });
}

function genOwDecimal(rng: SeededRng, ctx: GenCtx): MathProblem {
  const baseTerms =
    ctx.difficulty === 'EASY' ? 2 : ctx.difficulty === 'MEDIUM' ? (rng.chance(0.5) ? 2 : 3) : ctx.difficulty === 'HARD' ? 3 : rng.chance(0.5) ? 3 : 4;
  const terms = Math.min(4, baseTerms + (ctx.heresyTier !== 'NONE' ? 1 : 0));
  const operands: number[] = [];
  const steps: number[] = [];
  const parts: string[] = [];
  let accH = 0;

  if (rng.chance(0.5)) {
    const d = rng.pick(ctx.difficulty === 'EASY' ? ([2, 5] as const) : ([2, 4, 5] as const));
    const maxN = ctx.difficulty === 'EASY' ? 19 : ctx.difficulty === 'MEDIUM' ? 23 : 29;
    const validN: number[] = [];
    for (let n = 3; n <= maxN; n += 1) {
      if (!isTrivialOverworldInt(n) && n % d !== 0 && n !== d) validN.push(n);
    }
    const n = rng.pick(validN);
    // d is strictly in {2, 4, 5}, so 100 / d is an exact integer (50, 25, 20)
    accH = n * (100 / d);
    operands.push(n, d);
    steps.push(accH / 100);
    parts.push(`${n} ÷ ${d}`);
  } else {
    const fracs = ctx.difficulty === 'EASY' ? ([20, 40, 50, 60, 80] as const) : ([20, 25, 40, 50, 60, 75, 80] as const);
    const maxW = ctx.difficulty === 'EASY' ? 8 : ctx.difficulty === 'MEDIUM' ? 12 : 16;
    const aH = rng.nextInt(2, maxW) * 100 + rng.pick(fracs);
    if (ctx.difficulty === 'HARD' || ctx.difficulty === 'NIGHTMARE') {
      const k = rng.pick(OW.MED_MUL);
      accH = aH * k;
      operands.push(aH / 100, k);
      steps.push(accH / 100);
      parts.push(`${formatHundredths(aH)} × ${k}`);
    } else {
      const bH = rng.nextInt(1, maxW - 1) * 100 + rng.pick(fracs);
      const useSub = aH > bH + 50 && rng.chance(0.45);
      accH = useSub ? aH - bH : aH + bH;
      operands.push(aH / 100, bH / 100);
      steps.push(accH / 100);
      parts.push(`${formatHundredths(aH)} ${useSub ? '-' : '+'} ${formatHundredths(bH)}`);
    }
  }

  const tailFracs = [0, 20, 50, 80] as const;
  for (let i = 2; i < terms; i += 1) {
    const stepH = rng.nextInt(2, ctx.difficulty === 'EASY' ? 6 : 12) * 100 + rng.pick(tailFracs);
    const whole = Math.floor(stepH / 100);
    const safeH = stepH % 100 === 0 && isTrivialOverworldInt(whole) ? stepH + 50 : stepH;
    if (accH > safeH + 25 && rng.chance(0.45)) {
      accH -= safeH;
      operands.push(safeH / 100);
      steps.push(accH / 100);
      parts.push(`- ${formatHundredths(safeH)}`);
    } else {
      accH += safeH;
      operands.push(safeH / 100);
      steps.push(accH / 100);
      parts.push(`+ ${formatHundredths(safeH)}`);
    }
  }

  const prompt = parts.join(' ');
  return makeOw(ctx, {
    op: 'DECIMAL_ARITH',
    prompt,
    expectedValue: accH / 100,
    expectedRaw: formatHundredths(accH),
    inputMode: 'DECIMAL',
    dedupKey: `OW:DEC:${prompt}`,
    operands,
    intermediateSteps: steps,
    termCount: terms,
    tags: { isDecimal: true, isChained: terms >= 3 },
  });
}

function genOwDiv(rng: SeededRng, ctx: GenCtx, maxDividend: number): MathProblem {
  const dPool = owMulPool(ctx.difficulty);
  const d = rng.pick(dPool);
  const qSource = ctx.difficulty === 'MEDIUM' ? OW.MED_BASE : dPool;
  const qPool = qSource.filter((q) => q <= 12 && !isTrivialOverworldInt(d * q) && d * q <= maxDividend);
  const q = qPool.length > 0 ? rng.pick(qPool) : 3;
  const dividend = d * q;
  return makeOw(ctx, { op: 'DIV', prompt: `${dividend} ÷ ${d}`, expectedValue: q, dedupKey: `OW:DIV:${dividend},${d}`, operands: [dividend, d], intermediateSteps: [q], termCount: 2 });
}

function genOwMod(rng: SeededRng, ctx: GenCtx): MathProblem {
  const m = rng.pick(ctx.difficulty === 'HARD' ? OW.HARD_MOD : OW.NM_MOD);
  const validX: number[] = [];
  for (let x = m + 1; x <= Math.min(99, m * 7 + m - 1); x += 1) {
    if (!isTrivialOverworldInt(x) && x % m !== 0) validX.push(x);
  }
  const x = rng.pick(validX);
  const ans = x % m;
  return makeOw(ctx, { op: 'MOD', prompt: `${x} % ${m}`, expectedValue: ans, dedupKey: `OW:MOD:${x},${m}`, operands: [x, m], intermediateSteps: [ans], termCount: 2, tags: { isMod: true } });
}

function generateOverworldCandidate(req: ProblemRequest, ctx: GenCtx): MathProblem {
  const { rng, difficulty } = req;
  const twist = rollOverworldTwist(rng, req.edictIds ?? []);
  if (twist === 'CIPHER') return genOwCipher(rng, ctx);
  if (twist === 'DECIMAL') return genOwDecimal(rng, ctx);

  const chainBonus = (twist === 'CHAINS' ? 1 : 0) + (ctx.heresyTier !== 'NONE' ? 1 : 0);

  if (difficulty === 'EASY' || difficulty === 'MEDIUM') {
    if (chainBonus > 0 || (difficulty === 'MEDIUM' && rng.chance(0.4))) {
      return genOwChain(rng, ctx, (chainBonus > 0 ? 2 : 3) + chainBonus);
    }
    const op = rng.pick(difficulty === 'EASY' ? (['ADD', 'SUB', 'MUL'] as const) : (['ADD', 'SUB', 'MUL', 'DIV'] as const));
    if (op === 'DIV') return genOwDiv(rng, ctx, 99);
    const pool = owBasePool(difficulty);
    if (op === 'MUL') {
      const mPool = owMulPool(difficulty);
      const a = rng.pick(mPool);
      const b = rng.pick(mPool);
      const ans = a * b;
      return makeOw(ctx, { op: 'MUL', prompt: `${a} × ${b}`, expectedValue: ans, dedupKey: `OW:MUL:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [ans], termCount: 2 });
    }
    if (op === 'SUB') {
      const a = rng.pick(pool.filter((v) => v >= 4));
      const b = pickSubtrahend(rng, pool, a) ?? 2;
      const ans = a - b;
      return makeOw(ctx, { op: 'SUB', prompt: `${a} - ${b}`, expectedValue: ans, dedupKey: `OW:SUB:${a},${b}`, operands: [a, b], intermediateSteps: [ans], termCount: 2 });
    }
    const a = rng.pick(pool);
    const b = rng.pick(pool);
    const ans = a + b;
    return makeOw(ctx, { op: 'ADD', prompt: `${a} + ${b}`, expectedValue: ans, dedupKey: `OW:ADD:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [ans], termCount: 2 });
  }

  const baseTerms = difficulty === 'HARD' ? 3 : rng.chance(0.55) ? 4 : 3;
  if (chainBonus === 0 && rng.chance(0.28)) {
    return rng.chance(0.5) ? genOwDiv(rng, ctx, 144) : genOwMod(rng, ctx);
  }
  return genOwChain(rng, ctx, baseTerms + chainBonus);
}

function genNcMod(rng: SeededRng, ctx: GenCtx, deepCongruence: boolean): MathProblem {
  const modPool = deepCongruence ? DEEP_CONGRUENCE_MODULI : ctx.difficulty === 'HARD' || ctx.difficulty === 'NIGHTMARE' ? OW.NM_MOD : OW.HARD_MOD;
  const m = rng.pick(modPool);
  const validX: number[] = [];
  for (let x = m + 2; x <= Math.min(180, m * 5 + m - 1); x += 1) {
    if (!isTrivialOverworldInt(x) && x % m !== 0) validX.push(x);
  }
  const x = rng.pick(validX);
  const ans = x % m;
  return makeNc(ctx, { op: 'MOD', prompt: `${x} % ${m}`, badge: 'DEC', bitWidth: null, inputMode: 'INTEGER', expectedValue: ans, dedupKey: `NC:MOD:${x},${m}`, operands: [x, m], intermediateSteps: [ans], termCount: 2, tags: { isMod: true } });
}

function genNcCompound(rng: SeededRng, ctx: GenCtx, bits: 4 | 8): MathProblem {
  const mask = bits === 4 ? 0xf : 0xff;
  const pool = bits === 4 ? NC_4BIT : NC_8BIT;
  const a = rng.pick(pool);
  let b = rng.pick(pool);
  if (b === a) b = pool[(pool.indexOf(a) + 3) % pool.length] as number;
  let c = rng.pick(pool);
  if (c === b) c = pool[(pool.indexOf(b) + 5) % pool.length] as number;

  const ops = ['&', '|', '^'] as const;
  const op1 = rng.pick(ops);
  const op2 = rng.pick(ops.filter((o) => o !== op1));
  const step1 = (op1 === '&' ? a & b : op1 === '|' ? a | b : a ^ b) & mask;
  const ans = (op2 === '&' ? step1 & c : op2 === '|' ? step1 | c : step1 ^ c) & mask;
  const prompt = `(${formatBinary(a, bits, ctx.isRunicVeil)} ${op1} ${formatBinary(b, bits, ctx.isRunicVeil)}) ${op2} ${formatBinary(c, bits, ctx.isRunicVeil)}`;
  return makeNc(ctx, { op: 'COMPOUND_LOGIC', prompt, badge: bits === 4 ? '4-BIT' : '8-BIT', bitWidth: bits, inputMode: 'BINARY', expectedValue: ans, dedupKey: `NC:${bits}:COMPOUND:${op1}:${op2}:${a},${b},${c}`, operands: [a, b, c], intermediateSteps: [step1, ans], termCount: 3, tags: { isChained: true } });
}

function genNcBitBinaryOp(rng: SeededRng, ctx: GenCtx, op: 'BIT_AND' | 'BIT_OR' | 'BIT_XOR', bits: 4 | 8): MathProblem {
  const mask = bits === 4 ? 0xf : 0xff;
  const pool = bits === 4 ? NC_4BIT : NC_8BIT;
  const a = rng.pick(pool);
  let b = rng.pick(pool);
  if (b === a) b = pool[(pool.indexOf(a) + 1) % pool.length] as number;
  const sym = op === 'BIT_AND' ? '&' : op === 'BIT_OR' ? '|' : '^';
  const ans = (op === 'BIT_AND' ? a & b : op === 'BIT_OR' ? a | b : a ^ b) & mask;
  return makeNc(ctx, { op, prompt: `${formatBinary(a, bits, ctx.isRunicVeil)} ${sym} ${formatBinary(b, bits, ctx.isRunicVeil)}`, badge: bits === 4 ? '4-BIT' : '8-BIT', bitWidth: bits, inputMode: 'BINARY', expectedValue: ans, dedupKey: `NC:${bits}:${op}:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [ans], termCount: 2 });
}

function generateNethercoreCandidate(req: ProblemRequest, ctx: GenCtx): MathProblem {
  const { rng, difficulty } = req;
  const edicts = req.edictIds ?? [];
  const deepCongruence = edicts.includes('deep_congruence');
  const isHeresy = ctx.heresyTier !== 'NONE';
  const bits: 4 | 8 = difficulty === 'EASY' || difficulty === 'MEDIUM' ? 4 : 8;
  const mask = bits === 4 ? 0xf : 0xff;
  const pool = bits === 4 ? NC_4BIT : NC_8BIT;
  const widthBadge: '4-BIT' | '8-BIT' = bits === 4 ? '4-BIT' : '8-BIT';

  if (deepCongruence && rng.chance(0.35)) return genNcMod(rng, ctx, true);
  const hasChains = edicts.includes('trial_of_chains');
  if (hasChains && rng.chance(0.65)) return genNcCompound(rng, ctx, bits);

  if (!hasChains && isHeresy) {
    if (difficulty === 'HARD' || difficulty === 'NIGHTMARE') return genNcCompound(rng, ctx, 8);
    if (difficulty === 'MEDIUM') {
      return rng.chance(0.55)
        ? genNcCompound(rng, ctx, 4)
        : genNcBitBinaryOp(rng, ctx, rng.pick(['BIT_AND', 'BIT_OR', 'BIT_XOR'] as const), 8);
    }
    if (rng.chance(0.6)) return genNcCompound(rng, ctx, 4);
  }

  const opsPool: readonly NethercoreOp[] = hasChains
    ? difficulty === 'EASY' || difficulty === 'MEDIUM'
      ? ['BIN2DEC', 'DEC2BIN', 'HEX2DEC']
      : ['BIN2DEC', 'DEC2BIN', 'HEX2DEC', 'HEX2BIN', 'BIN2HEX']
    : difficulty === 'EASY'
      ? isHeresy
        ? ['BIT_NOT', 'BIT_SHIFT', 'HEX2DEC']
        : ['BIN2DEC', 'DEC2BIN', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'HEX2DEC']
      : difficulty === 'MEDIUM'
        ? ['BIN2DEC', 'DEC2BIN', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'BIT_SHIFT', 'HEX2DEC', 'MOD']
        : difficulty === 'HARD'
          ? ['BIN2DEC', 'DEC2BIN', 'HEX2BIN', 'BIN2HEX', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'BIT_SHIFT', 'MOD']
          : ['BIN2DEC', 'DEC2BIN', 'HEX2BIN', 'BIN2HEX', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'BIT_SHIFT', 'MOD', 'COMPOUND_LOGIC', 'COMPOUND_LOGIC'];

  const op = rng.pick(opsPool);
  if (op === 'MOD') return genNcMod(rng, ctx, deepCongruence);
  if (op === 'COMPOUND_LOGIC') return genNcCompound(rng, ctx, bits);
  if (op === 'BIT_AND' || op === 'BIT_OR' || op === 'BIT_XOR') return genNcBitBinaryOp(rng, ctx, op, bits);
  if (op === 'BIN2DEC') {
    const v = rng.pick(pool);
    return makeNc(ctx, { op, prompt: `${formatBinary(v, bits, ctx.isRunicVeil)} -> DEC`, badge: 'DEC', bitWidth: bits, inputMode: 'INTEGER', expectedValue: v, dedupKey: `NC:${bits}:BIN2DEC:${v}`, operands: [v], intermediateSteps: [v], termCount: 1 });
  }
  if (op === 'DEC2BIN') {
    const v = rng.pick(pool);
    return makeNc(ctx, { op, prompt: `${v} -> BIN`, badge: widthBadge, bitWidth: bits, inputMode: 'BINARY', expectedValue: v, dedupKey: `NC:${bits}:DEC2BIN:${v}`, operands: [v], intermediateSteps: [v], termCount: 1 });
  }
  if (op === 'HEX2DEC') {
    const twoDigit = difficulty !== 'EASY' || isHeresy;
    const v = twoDigit ? rng.pick(NC_HEX2) : rng.pick(NC_4BIT);
    return makeNc(ctx, { op, prompt: `${formatHex(v, twoDigit ? 2 : 1)} -> DEC`, badge: 'DEC', bitWidth: twoDigit ? 8 : 4, inputMode: 'INTEGER', expectedValue: v, dedupKey: `NC:HEX2DEC:${v}`, operands: [v], intermediateSteps: [v], termCount: 1 });
  }
  if (op === 'HEX2BIN') {
    const v = rng.pick(NC_HEX2);
    return makeNc(ctx, { op, prompt: `${formatHex(v, 2)} -> BIN`, badge: '8-BIT', bitWidth: 8, inputMode: 'BINARY', expectedValue: v, dedupKey: `NC:8:HEX2BIN:${v}`, operands: [v], intermediateSteps: [v], termCount: 1 });
  }
  if (op === 'BIN2HEX') {
    const v = rng.pick(NC_8BIT);
    return makeNc(ctx, { op, prompt: `${formatBinary(v, 8, ctx.isRunicVeil)} -> HEX`, badge: 'HEX', bitWidth: 8, inputMode: 'HEX', expectedValue: v, dedupKey: `NC:8:BIN2HEX:${v}`, operands: [v], intermediateSteps: [v], termCount: 1 });
  }
  if (op === 'BIT_NOT') {
    const a = rng.pick(pool);
    const ans = (~a) & mask;
    return makeNc(ctx, { op, prompt: `~${formatBinary(a, bits, ctx.isRunicVeil)}`, badge: widthBadge, bitWidth: bits, inputMode: 'BINARY', expectedValue: ans, dedupKey: `NC:${bits}:BIT_NOT:${a}`, operands: [a], intermediateSteps: [ans], termCount: 1 });
  }
  const a = rng.pick(pool);
  const shift = rng.nextInt(1, bits === 4 ? 2 : 3);
  const isLeft = rng.chance(0.5);
  const ans = isLeft ? (a << shift) & mask : a >>> shift;
  const sym = isLeft ? '<<' : '>>';
  return makeNc(ctx, { op: 'BIT_SHIFT', prompt: `${formatBinary(a, bits, ctx.isRunicVeil)} ${sym} ${shift}`, badge: widthBadge, bitWidth: bits, inputMode: 'BINARY', expectedValue: ans, dedupKey: `NC:${bits}:BIT_SHIFT:${sym}:${a},${shift}`, operands: [a, shift], intermediateSteps: [ans], termCount: 2 });
}

function buildFallbacks(req: ProblemRequest, ctx: GenCtx): MathProblem[] {
  const edicts = req.edictIds ?? [];
  if (req.realm === 'OVERWORLD') {
    if (edicts.includes('fractured_scales')) {
      return [
        makeOw(ctx, { op: 'DECIMAL_ARITH', prompt: '7 ÷ 2 + 3', expectedValue: 6.5, expectedRaw: '6.5', inputMode: 'DECIMAL', dedupKey: 'OW:DEC:7 ÷ 2 + 3', operands: [7, 2, 3], intermediateSteps: [3.5, 6.5], termCount: 3, tags: { isDecimal: true, isChained: true } }),
        makeOw(ctx, { op: 'DECIMAL_ARITH', prompt: '9 ÷ 4 + 2', expectedValue: 4.25, expectedRaw: '4.25', inputMode: 'DECIMAL', dedupKey: 'OW:DEC:9 ÷ 4 + 2', operands: [9, 4, 2], intermediateSteps: [2.25, 4.25], termCount: 3, tags: { isDecimal: true, isChained: true } }),
      ];
    }
    return [
      makeOw(ctx, { op: 'HARD_CHAIN_ADD', prompt: '7 + 5 + 4', expectedValue: 16, dedupKey: 'OW:HARD_CHAIN_ADD:4,5,7', operands: [7, 5, 4], intermediateSteps: [12, 16], termCount: 3, tags: { isChained: true } }),
      makeOw(ctx, { op: 'HARD_CHAIN_SUB', prompt: '9 + 8 - 4', expectedValue: 13, dedupKey: 'OW:HARD_CHAIN_SUB:9 + 8 - 4', operands: [9, 8, 4], intermediateSteps: [17, 13], termCount: 3, tags: { isChained: true } }),
    ];
  }
  const bits: 4 | 8 = req.difficulty === 'EASY' || req.difficulty === 'MEDIUM' ? 4 : 8;
  const badge: '4-BIT' | '8-BIT' = bits === 4 ? '4-BIT' : '8-BIT';
  const [a1, b1] = bits === 4 ? [0b1011, 0b0110] : [0b10110101, 0b01101100];
  const [a2, b2] = bits === 4 ? [0b1101, 0b0101] : [0b11010011, 0b01011010];
  return [
    makeNc(ctx, { op: 'BIT_XOR', prompt: `${formatBinary(a1, bits, ctx.isRunicVeil)} ^ ${formatBinary(b1, bits, ctx.isRunicVeil)}`, badge, bitWidth: bits, inputMode: 'BINARY', expectedValue: a1 ^ b1, dedupKey: `NC:${bits}:BIT_XOR:${sortedNums([a1, b1])}`, operands: [a1, b1], intermediateSteps: [a1 ^ b1], termCount: 2 }),
    makeNc(ctx, { op: 'BIT_AND', prompt: `${formatBinary(a2, bits, ctx.isRunicVeil)} & ${formatBinary(b2, bits, ctx.isRunicVeil)}`, badge, bitWidth: bits, inputMode: 'BINARY', expectedValue: a2 & b2, dedupKey: `NC:${bits}:BIT_AND:${sortedNums([a2, b2])}`, operands: [a2, b2], intermediateSteps: [a2 & b2], termCount: 2 }),
  ];
}

export function generateProblem(req: ProblemRequest): MathProblem {
  const { tier, isUltimate } = rollHeresy(req);
  const ctx: GenCtx = {
    difficulty: req.difficulty,
    heresyTier: tier,
    isUltimate,
    isRunicVeil: (req.edictIds ?? []).includes('runic_veil'),
  };
  const recent = (req.historyBuffer ?? []).slice(-PROBLEM_HISTORY_LIMIT);
  const immediatePrev = recent.length > 0 ? (recent[recent.length - 1] as string) : null;
  const lastSeen = new Map<string, number>();
  for (let i = 0; i < recent.length; i += 1) {
    lastSeen.set(recent[i] as string, i);
  }

  let bestSaturated: MathProblem | null = null;
  let bestRank = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < MAX_DEDUP_CANDIDATES; attempt += 1) {
    const candidate =
      req.realm === 'OVERWORLD'
        ? generateOverworldCandidate(req, ctx)
        : generateNethercoreCandidate(req, ctx);
    const seenIdx = lastSeen.get(candidate.dedupKey);
    if (seenIdx === undefined) return candidate;
    if (candidate.dedupKey !== immediatePrev && seenIdx < bestRank) {
      bestSaturated = candidate;
      bestRank = seenIdx;
    }
  }

  if (bestSaturated !== null) return bestSaturated;
  const fallbacks = buildFallbacks(req, ctx);
  for (const fb of fallbacks) {
    if (fb.dedupKey !== immediatePrev) return fb;
  }
  return fallbacks[0] as MathProblem;
}
