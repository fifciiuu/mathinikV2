import { createCombatant } from '../../core/combat/combat_factory.ts';
import type {
  Combatant,
  CombatantRank,
  EnemyMove,
} from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import type { RealmId } from '../../core/types.ts';
import { MOVE_PRIMITIVES, scaleMoveForWave } from './move_primitives.ts';

export type EnemyRank = Exclude<CombatantRank, 'HERO'>;

export interface CurveRankTuning {
  readonly hpMult: number;
  readonly atkMult: number;
  readonly defMult: number;
  readonly resMult: number;
}

export const CURVE_TUNING: Readonly<Record<EnemyRank, CurveRankTuning>> = {
  REGULAR: { hpMult: 0.44, atkMult: 0.2, defMult: 0.62, resMult: 0.62 },
  TITAN: { hpMult: 0.35, atkMult: 0.19, defMult: 0.62, resMult: 0.62 },
  CHAMPION: { hpMult: 0.33, atkMult: 0.18, defMult: 0.62, resMult: 0.62 },
  PINNACLE: { hpMult: 0.38, atkMult: 0.18, defMult: 0.62, resMult: 0.62 },
};

export interface ScaledEnemyStats {
  readonly wave: number;
  readonly subRound: number;
  readonly cycle: number;
  readonly rank: EnemyRank;
  readonly maxHp: number;
  readonly atk: number;
  readonly def: number;
  readonly res: number;
  readonly spd: number;
  readonly guardStacks: number;
}

export type EnemyArchetypeId =
  | 'bruiser'
  | 'bulwark'
  | 'skirmisher'
  | 'hexer'
  | 'arcanist'
  | 'titan_warden'
  | 'champion_inquisitor'
  | 'pinnacle_sovereign';

export interface EnemyArchetypeStub {
  readonly id: EnemyArchetypeId;
  readonly label: string;
  readonly rank: EnemyRank;
  readonly hpBias: number;
  readonly atkBias: number;
  readonly defBias: number;
  readonly resBias: number;
  readonly baseSpd: number;
  readonly moves: readonly EnemyMove[];
  readonly ultimateMove: EnemyMove | null;
}

export const REGULAR_ARCHETYPE_STUBS: readonly EnemyArchetypeStub[] = [
  {
    id: 'bruiser',
    label: 'Gaol Bruiser',
    rank: 'REGULAR',
    hpBias: 1.06,
    atkBias: 1.05,
    defBias: 1.0,
    resBias: 0.9,
    baseSpd: 88,
    moves: [
      MOVE_PRIMITIVES.ironSlash,
      MOVE_PRIMITIVES.rendingCleave,
      MOVE_PRIMITIVES.sunderBlow,
    ],
    ultimateMove: null,
  },
  {
    id: 'bulwark',
    label: 'Iron Sentinel',
    rank: 'REGULAR',
    hpBias: 1.12,
    atkBias: 0.94,
    defBias: 1.18,
    resBias: 1.05,
    baseSpd: 82,
    moves: [
      MOVE_PRIMITIVES.ironSlash,
      MOVE_PRIMITIVES.bulwarkBash,
      MOVE_PRIMITIVES.grievousScourge,
    ],
    ultimateMove: null,
  },
  {
    id: 'skirmisher',
    label: 'Hound Catcher',
    rank: 'REGULAR',
    hpBias: 0.92,
    atkBias: 1.04,
    defBias: 0.88,
    resBias: 0.92,
    baseSpd: 104,
    moves: [
      MOVE_PRIMITIVES.twinLash,
      MOVE_PRIMITIVES.rendingCleave,
      MOVE_PRIMITIVES.ironSlash,
    ],
    ultimateMove: null,
  },
  {
    id: 'hexer',
    label: 'Ashen Cantor',
    rank: 'REGULAR',
    hpBias: 0.96,
    atkBias: 0.98,
    defBias: 0.9,
    resBias: 1.15,
    baseSpd: 96,
    moves: [
      MOVE_PRIMITIVES.cinderHex,
      MOVE_PRIMITIVES.venomBolt,
      MOVE_PRIMITIVES.weakeningToll,
      MOVE_PRIMITIVES.shacklingWord,
    ],
    ultimateMove: null,
  },
  {
    id: 'arcanist',
    label: 'Spire Acolyte',
    rank: 'REGULAR',
    hpBias: 0.98,
    atkBias: 1.02,
    defBias: 0.88,
    resBias: 1.18,
    baseSpd: 98,
    moves: [
      MOVE_PRIMITIVES.blightSigil,
      MOVE_PRIMITIVES.brandOfGuilt,
      MOVE_PRIMITIVES.crimsonSiphon,
    ],
    ultimateMove: null,
  },
];

export const MILESTONE_ARCHETYPE_STUBS: Readonly<
  Record<Exclude<EnemyRank, 'REGULAR'>, EnemyArchetypeStub>
> = {
  TITAN: {
    id: 'titan_warden',
    label: 'Sanctum Titan',
    rank: 'TITAN',
    hpBias: 1.0,
    atkBias: 1.0,
    defBias: 1.0,
    resBias: 1.0,
    baseSpd: 90,
    moves: [
      MOVE_PRIMITIVES.rendingCleave,
      MOVE_PRIMITIVES.bulwarkBash,
      MOVE_PRIMITIVES.sunderBlow,
      MOVE_PRIMITIVES.cinderHex,
    ],
    ultimateMove: null,
  },
  CHAMPION: {
    id: 'champion_inquisitor',
    label: 'High Champion',
    rank: 'CHAMPION',
    hpBias: 1.0,
    atkBias: 1.0,
    defBias: 1.0,
    resBias: 1.0,
    baseSpd: 94,
    moves: [
      MOVE_PRIMITIVES.twinLash,
      MOVE_PRIMITIVES.brandOfGuilt,
      MOVE_PRIMITIVES.crimsonSiphon,
      MOVE_PRIMITIVES.grievousScourge,
    ],
    ultimateMove: MOVE_PRIMITIVES.championJudgment,
  },
  PINNACLE: {
    id: 'pinnacle_sovereign',
    label: 'Grand Sovereign',
    rank: 'PINNACLE',
    hpBias: 1.0,
    atkBias: 1.0,
    defBias: 1.0,
    resBias: 1.0,
    baseSpd: 102,
    moves: [
      MOVE_PRIMITIVES.sunderBlow,
      MOVE_PRIMITIVES.blightSigil,
      MOVE_PRIMITIVES.cinderHex,
      MOVE_PRIMITIVES.crimsonSiphon,
    ],
    ultimateMove: MOVE_PRIMITIVES.pinnacleSingularity,
  },
};

export function getSubRound(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return ((safeWave - 1) % 30) + 1;
}

export function getEndlessCycle(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.floor((safeWave - 1) / 30);
}

export function getEnemyRankForWave(wave: number): EnemyRank {
  const sub = getSubRound(wave);
  if (sub === 30) return 'PINNACLE';
  if (sub === 10 || sub === 20) return 'CHAMPION';
  if (sub === 5 || sub === 15 || sub === 25) return 'TITAN';
  return 'REGULAR';
}

export function getGuardStacksForWave(wave: number, rank = getEnemyRankForWave(wave)): number {
  const sub = getSubRound(wave);
  if (rank === 'REGULAR') return 0;
  if (rank === 'TITAN') return sub === 5 ? 3 : 4;
  if (rank === 'CHAMPION') return sub === 10 ? 6 : 8;
  return 10;
}

export function getStandardBaseSpeedForRank(
  rank: EnemyRank,
  subRound: number,
): number {
  if (rank === 'PINNACLE') return 102;
  if (rank === 'CHAMPION') return subRound <= 10 ? 88 : 96;
  if (rank === 'TITAN') {
    if (subRound <= 5) return 84;
    if (subRound <= 15) return 90;
    return 95;
  }
  return Math.min(106, Math.max(80, Math.round(82 + (subRound / 29) * 20)));
}

export function computeRawCanonicalCurveStats(
  round: number,
  rankOverride?: EnemyRank,
): ScaledEnemyStats {
  const r = Math.max(1, Math.min(30, Math.floor(round)));
  const rank = rankOverride ?? getEnemyRankForWave(r);
  const guardStacks = getGuardStacksForWave(r, rank);
  const spd = getStandardBaseSpeedForRank(rank, r);

  if (rank === 'PINNACLE') {
    return {
      wave: r,
      subRound: r,
      cycle: 0,
      rank,
      maxHp: 4400,
      atk: 68,
      def: 62,
      res: 62,
      spd,
      guardStacks,
    };
  }

  if (rank === 'CHAMPION') {
    return {
      wave: r,
      subRound: r,
      cycle: 0,
      rank,
      maxHp: Math.round((320 + r * 54 + r * r * 1.95) * 1.9),
      atk: Math.round(21 + r * 1.55),
      def: Math.round(16 + r * 1.65),
      res: Math.round(16 + r * 1.65),
      spd,
      guardStacks,
    };
  }

  if (rank === 'TITAN') {
    return {
      wave: r,
      subRound: r,
      cycle: 0,
      rank,
      maxHp: Math.round((260 + r * 44 + r * r * 1.65) * 1.55),
      atk: Math.round(18 + r * 1.45),
      def: Math.round(12 + r * 1.55),
      res: Math.round(12 + r * 1.55),
      spd,
      guardStacks,
    };
  }

  return {
    wave: r,
    subRound: r,
    cycle: 0,
    rank,
    maxHp: Math.round(145 + r * 26 + r * r * 1.15),
    atk: Math.round(14 + r * 1.25),
    def: Math.round(6 + r * 1.35),
    res: Math.round(6 + r * 1.35),
    spd,
    guardStacks,
  };
}

export function computeStandardCurveStats(
  round: number,
  rankOverride?: EnemyRank,
): ScaledEnemyStats {
  const raw = computeRawCanonicalCurveStats(round, rankOverride);
  const tune = CURVE_TUNING[raw.rank];
  return {
    ...raw,
    maxHp: Math.max(1, Math.round(raw.maxHp * tune.hpMult)),
    atk: Math.max(1, Math.round(raw.atk * tune.atkMult)),
    def: Math.max(0, Math.round(raw.def * tune.defMult)),
    res: Math.max(0, Math.round(raw.res * tune.resMult)),
  };
}

export const R30_REGULAR_EQUIVALENT = computeRawCanonicalCurveStats(30, 'REGULAR');

export function computeWaveCurveStats(wave: number): ScaledEnemyStats {
  const safeWave = Math.max(1, Math.floor(wave));
  if (safeWave <= 30) {
    return computeStandardCurveStats(safeWave);
  }
  const cycle = getEndlessCycle(safeWave);
  const subRound = getSubRound(safeWave);
  const rank = getEnemyRankForWave(safeWave);
  const guardStacks = getGuardStacksForWave(safeWave, rank);

  // Endless R31+ sawtooth anchored at 70% of R30 Regular equivalent, scaling across subRound 1..30
  const subProgress = (subRound - 1) / 29;
  const anchorHp = R30_REGULAR_EQUIVALENT.maxHp * 0.7;
  const anchorAtk = R30_REGULAR_EQUIVALENT.atk * 0.7;
  const anchorDef = R30_REGULAR_EQUIVALENT.def * 0.7;
  const anchorRes = R30_REGULAR_EQUIVALENT.res * 0.7;

  const subHpFactor = 1 + subProgress * 0.43;
  const subAtkFactor = 1 + subProgress * 0.43;
  const subDefFactor = 1 + subProgress * 0.43;

  const rankHpMult =
    rank === 'PINNACLE' ? 2.25 : rank === 'CHAMPION' ? 1.85 : rank === 'TITAN' ? 1.45 : 1.0;
  const rankAtkMult =
    rank === 'PINNACLE' ? 1.32 : rank === 'CHAMPION' ? 1.18 : rank === 'TITAN' ? 1.1 : 1.0;
  const rankDefMult =
    rank === 'PINNACLE' ? 1.32 : rank === 'CHAMPION' ? 1.18 : rank === 'TITAN' ? 1.1 : 1.0;

  const cyclePower = Math.max(0, cycle - 1);
  const cycleHpMult = Math.pow(1.35, cyclePower);
  const cycleAtkMult = Math.pow(1.22, cyclePower);
  const cycleSpdMult = Math.pow(1.08, cyclePower);
  const cycleDefMult = Math.pow(1.12, cyclePower);

  const tune = CURVE_TUNING[rank];
  const baseSpd = getStandardBaseSpeedForRank(rank, subRound);

  return {
    wave: safeWave,
    subRound,
    cycle,
    rank,
    maxHp: Math.round(anchorHp * subHpFactor * rankHpMult * cycleHpMult * tune.hpMult),
    atk: Math.round(anchorAtk * subAtkFactor * rankAtkMult * cycleAtkMult * tune.atkMult),
    def: Math.round(anchorDef * subDefFactor * rankDefMult * cycleDefMult * tune.defMult),
    res: Math.round(anchorRes * subDefFactor * rankDefMult * cycleDefMult * tune.resMult),
    spd: Math.min(300, Math.round(baseSpd * cycleSpdMult)),
    guardStacks,
  };
}

export function selectArchetypeStubForWave(
  wave: number,
  rng: SeededRng,
): EnemyArchetypeStub {
  const rank = getEnemyRankForWave(wave);
  if (rank !== 'REGULAR') {
    return MILESTONE_ARCHETYPE_STUBS[rank];
  }
  return rng.pick(REGULAR_ARCHETYPE_STUBS);
}

export function createWaveEnemyStub(
  wave: number,
  realm: RealmId,
  rng: SeededRng,
  archetypeOverride?: EnemyArchetypeStub,
): Combatant {
  const stats = computeWaveCurveStats(wave);
  const archetype = archetypeOverride ?? selectArchetypeStubForWave(wave, rng);
  const scaledMoves = archetype.moves.map((m) => scaleMoveForWave(m, wave));
  const scaledUlt = archetype.ultimateMove
    ? scaleMoveForWave(archetype.ultimateMove, wave)
    : null;

  const cycleSpdMult =
    stats.cycle >= 1 ? Math.pow(1.08, Math.max(0, stats.cycle - 1)) : 1;
  const effectiveBaseSpd =
    stats.rank === 'REGULAR'
      ? Math.min(300, Math.round(archetype.baseSpd * cycleSpdMult))
      : stats.spd;

  return createCombatant({
    id: `enemy_${realm.toLowerCase()}_w${wave}_${archetype.id}`,
    name: `${archetype.label} W${wave}`,
    role: 'PURSUER',
    rank: stats.rank,
    maxHp: Math.max(1, Math.round(stats.maxHp * archetype.hpBias)),
    atk: Math.max(1, Math.round(stats.atk * archetype.atkBias)),
    def: Math.max(0, Math.round(stats.def * archetype.defBias)),
    res: Math.max(0, Math.round(stats.res * archetype.resBias)),
    spd: effectiveBaseSpd,
    maxGuardStacks: stats.guardStacks,
    movePool: scaledMoves,
    ultimateMove: scaledUlt,
  });
}
