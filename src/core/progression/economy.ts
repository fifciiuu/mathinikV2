import { CLASSES_BY_ID } from '../../data/classes.ts';
import {
  BLOOD_TITHE_EXTRA_RG_BONUS,
  EDICT_BASE_RG_BONUS,
} from '../../data/edicts.ts';
import {
  R30_REGULAR_EQUIVALENT,
  computeWaveCurveStats,
  getEndlessCycle,
  getEnemyRankForWave,
  getSubRound,
  type EnemyRank,
  type ScaledEnemyStats,
} from '../../data/enemies/scaling_curves.ts';
import { getRelicForMilestone, type RelicDefinition } from '../../data/relics.ts';
import type { ClassId, RelicId } from '../combat/combat_types.ts';
import type { DifficultyId, EdictId, RealmId } from '../types.ts';

export const DIFFICULTY_RG_MULTIPLIERS: Readonly<Record<DifficultyId, number>> = {
  EASY: 0.75,
  MEDIUM: 1.0,
  HARD: 1.3,
  NIGHTMARE: 1.6,
};

export const STAGE_BASE_RG: Readonly<Record<1 | 2 | 3, number>> = {
  1: 8,
  2: 12,
  3: 16,
};

export const MILESTONE_BONUS_RG: Readonly<Record<EnemyRank, number>> = {
  REGULAR: 0,
  TITAN: 40,
  CHAMPION: 80,
  PINNACLE: 150,
};

export const ENDLESS_DUPLICATE_RELIC_RG = 100;

export const ROUND_CLEAR_HEAL_RATIOS: Readonly<Record<EnemyRank, number>> = {
  REGULAR: 0.25,
  TITAN: 0.6,
  CHAMPION: 0.85,
  PINNACLE: 1.0,
};

export const ENDLESS_SAWTOOTH_ANCHOR_RATIO = 0.7;
export const ENDLESS_CYCLE_HP_MULT = 1.35;
export const ENDLESS_CYCLE_ATK_MULT = 1.22;
export const ENDLESS_CYCLE_SPD_MULT = 1.08;

export interface RunicGoldPayoutBreakdown {
  readonly baseWaveRg: number;
  readonly milestoneBonusRg: number;
  readonly difficultyMult: number;
  readonly edictMult: number;
  readonly totalRg: number;
}

export function getStageBaseRg(wave: number): number {
  const sub = getSubRound(wave);
  if (sub <= 10) return STAGE_BASE_RG[1];
  if (sub <= 20) return STAGE_BASE_RG[2];
  return STAGE_BASE_RG[3];
}

export function computeEdictRgMultiplier(edictIds: readonly EdictId[]): number {
  const uniqueEdicts = new Set(edictIds);
  const hasBloodTithe = uniqueEdicts.has('blood_tithe');
  return (
    1 +
    EDICT_BASE_RG_BONUS * uniqueEdicts.size +
    (hasBloodTithe ? BLOOD_TITHE_EXTRA_RG_BONUS : 0)
  );
}

export function computeWaveRunicGoldPayout(input: {
  readonly wave: number;
  readonly difficulty: DifficultyId;
  readonly edictIds: readonly EdictId[];
  readonly rankOverride?: EnemyRank | undefined;
}): RunicGoldPayoutBreakdown {
  const rank = input.rankOverride ?? getEnemyRankForWave(input.wave);
  const baseWaveRg = getStageBaseRg(input.wave);
  const milestoneBonusRg = MILESTONE_BONUS_RG[rank];
  const difficultyMult = DIFFICULTY_RG_MULTIPLIERS[input.difficulty];
  const edictMult = computeEdictRgMultiplier(input.edictIds);
  const totalRg = Math.round((baseWaveRg + milestoneBonusRg) * difficultyMult * edictMult);

  return {
    baseWaveRg,
    milestoneBonusRg,
    difficultyMult,
    edictMult,
    totalRg,
  };
}

export type ShopPurchaseStatus =
  | 'PURCHASED'
  | 'ALREADY_UNLOCKED'
  | 'NOT_A_SHOP_HYBRID'
  | 'INSUFFICIENT_GOLD';

export interface ShopPurchaseResult {
  readonly status: ShopPurchaseStatus;
  readonly classId: ClassId;
  readonly costRg: number;
  readonly remainingGold: number;
  readonly unlockedClassIds: readonly ClassId[];
}

export function purchaseHybridClass(input: {
  readonly classId: ClassId;
  readonly currentGold: number;
  readonly unlockedClassIds: readonly ClassId[];
}): ShopPurchaseResult {
  const classDef = CLASSES_BY_ID[input.classId];
  const safeGold = Math.max(0, Math.floor(input.currentGold));

  if (classDef.tier !== 'HYBRID' || classDef.costRg <= 0) {
    return {
      status: 'NOT_A_SHOP_HYBRID',
      classId: input.classId,
      costRg: 0,
      remainingGold: safeGold,
      unlockedClassIds: [...input.unlockedClassIds],
    };
  }

  if (input.unlockedClassIds.includes(input.classId)) {
    return {
      status: 'ALREADY_UNLOCKED',
      classId: input.classId,
      costRg: classDef.costRg,
      remainingGold: safeGold,
      unlockedClassIds: [...input.unlockedClassIds],
    };
  }

  if (safeGold < classDef.costRg) {
    return {
      status: 'INSUFFICIENT_GOLD',
      classId: input.classId,
      costRg: classDef.costRg,
      remainingGold: safeGold,
      unlockedClassIds: [...input.unlockedClassIds],
    };
  }

  return {
    status: 'PURCHASED',
    classId: input.classId,
    costRg: classDef.costRg,
    remainingGold: safeGold - classDef.costRg,
    unlockedClassIds: [...input.unlockedClassIds, input.classId],
  };
}

export interface MilestoneRelicDropResolution {
  readonly grantedRelic: RelicDefinition | null;
  readonly duplicateGoldBonus: number;
  readonly skipRelicModal: boolean;
}

export function resolveMilestoneRelicDrop(input: {
  readonly realm: RealmId;
  readonly wave: number;
  readonly ownedRelicIds: readonly RelicId[];
  readonly keepRunningEndless?: boolean | undefined;
}): MilestoneRelicDropResolution {
  const subRound = getSubRound(input.wave);
  const relic = getRelicForMilestone(input.realm, subRound);
  if (!relic) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: 0,
      skipRelicModal: true,
    };
  }

  if (relic.requiresKeepRunning && input.wave === 30 && input.keepRunningEndless !== true) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: 0,
      skipRelicModal: true,
    };
  }

  const alreadyOwned = input.ownedRelicIds.includes(relic.id);
  if (alreadyOwned && input.wave > 30) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: ENDLESS_DUPLICATE_RELIC_RG,
      skipRelicModal: true,
    };
  }

  if (alreadyOwned) {
    return {
      grantedRelic: null,
      duplicateGoldBonus: 0,
      skipRelicModal: true,
    };
  }

  return {
    grantedRelic: relic,
    duplicateGoldBonus: 0,
    skipRelicModal: false,
  };
}

export interface RoundClearHealResult {
  readonly healAmount: number;
  readonly hpAfter: number;
  readonly ratioApplied: number;
}

export function computeRoundClearHeal(input: {
  readonly currentHp: number;
  readonly maxHp: number;
  readonly clearedRank: EnemyRank;
  readonly edictIds: readonly EdictId[];
  readonly flatBonusHeal?: number | undefined;
}): RoundClearHealResult {
  const safeMax = Math.max(1, Math.round(input.maxHp));
  const safeHp = Math.max(0, Math.min(safeMax, Math.round(input.currentHp)));

  if (input.edictIds.includes('vigil_of_the_sleepless') || safeHp <= 0) {
    return { healAmount: 0, hpAfter: safeHp, ratioApplied: 0 };
  }

  const ratio = ROUND_CLEAR_HEAL_RATIOS[input.clearedRank];
  const missingHp = Math.max(0, safeMax - safeHp);
  const baseHeal = missingHp * ratio + Math.max(0, input.flatBonusHeal ?? 0);
  const fleetMult = input.edictIds.includes('fleet_footwork') ? 0.65 : 1.0;
  const healAmount = Math.min(missingHp, Math.max(0, Math.round(baseHeal * fleetMult)));

  return {
    healAmount,
    hpAfter: safeHp + healAmount,
    ratioApplied: ratio,
  };
}

export interface EndlessSawtoothMultipliers {
  readonly wave: number;
  readonly cycle: number;
  readonly subRound: number;
  readonly anchorHp: number;
  readonly anchorAtk: number;
  readonly anchorDef: number;
  readonly hpCycleMult: number;
  readonly atkCycleMult: number;
  readonly spdCycleMult: number;
  readonly scaledStats: ScaledEnemyStats;
}

export function computeEndlessSawtoothScaling(wave: number): EndlessSawtoothMultipliers {
  const safeWave = Math.max(31, Math.floor(wave));
  const cycle = getEndlessCycle(safeWave);
  const subRound = getSubRound(safeWave);
  const cycleExp = Math.max(0, cycle - 1);

  return {
    wave: safeWave,
    cycle,
    subRound,
    anchorHp: Math.round(R30_REGULAR_EQUIVALENT.maxHp * ENDLESS_SAWTOOTH_ANCHOR_RATIO),
    anchorAtk: Math.round(R30_REGULAR_EQUIVALENT.atk * ENDLESS_SAWTOOTH_ANCHOR_RATIO),
    anchorDef: Math.round(R30_REGULAR_EQUIVALENT.def * ENDLESS_SAWTOOTH_ANCHOR_RATIO),
    hpCycleMult: Math.pow(ENDLESS_CYCLE_HP_MULT, cycleExp),
    atkCycleMult: Math.pow(ENDLESS_CYCLE_ATK_MULT, cycleExp),
    spdCycleMult: Math.pow(ENDLESS_CYCLE_SPD_MULT, cycleExp),
    scaledStats: computeWaveCurveStats(safeWave),
  };
}
