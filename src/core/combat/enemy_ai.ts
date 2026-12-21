import type { SeededRng } from '../rng.ts';
import type { ActionScript } from '../timing/action_schema.ts';
import type { Combatant, EnemyMove } from './combat_types.ts';
import { getEffectiveAtk } from './damage.ts';
import { isInDesperation } from './statuses.ts';

export const DESPERATION_HP_RATIO = 0.3;
export const DESPERATION_DMG_BONUS = 0.2;
export const DESPERATION_LIFESTEAL_RATIO = 0.15;

export const ULTIMATE_CHARGE_CADENCE_NORMAL = 4;
export const ULTIMATE_CHARGE_CADENCE_DESPERATION = 3;

export const ENEMY_BACKLASH_CHANCE = 0.05;
export const ENEMY_BACKLASH_MIN_DMG = 5;
export const ENEMY_BACKLASH_ATK_RATIO = 0.5;
export const ENEMY_BACKLASH_TEMPO_MULT = 1.25;

export const FALLBACK_ENEMY_ACTION_SCRIPT: ActionScript = {
  id: 'fallback_enemy_strike',
  windupMs: 120,
  dashMs: 100,
  activeMs: 120,
  recoveryMs: 160,
  isContinuousRanged: false,
  hits: [
    {
      t: 60,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: true,
      dmgWeight: 1.0,
      vfxId: 'impact_physical',
      sfxId: 'impact_light',
    },
  ],
};

export const ULTIMATE_CHARGE_ACTION_SCRIPT: ActionScript = {
  id: 'enemy_ultimate_charge',
  windupMs: 180,
  dashMs: 0,
  activeMs: 260,
  recoveryMs: 140,
  isContinuousRanged: false,
  hits: [],
};

export const ENEMY_BACKLASH_ACTION_SCRIPT: ActionScript = {
  id: 'enemy_backlash_recoil',
  windupMs: 100,
  dashMs: 0,
  activeMs: 140,
  recoveryMs: 160,
  isContinuousRanged: false,
  hits: [
    {
      t: 60,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: true,
      dmgWeight: 1.0,
      vfxId: 'backlash_recoil',
      sfxId: 'backlash_crack',
    },
  ],
};

const FALLBACK_ENEMY_MOVE: EnemyMove = {
  id: 'fallback_strike',
  name: 'Inquisitor Strike',
  damageType: 'PHYSICAL',
  powerMult: 1.0,
  actionScript: FALLBACK_ENEMY_ACTION_SCRIPT,
};

export function canEnemyChargeUltimate(enemy: Combatant): boolean {
  return (
    (enemy.rank === 'CHAMPION' || enemy.rank === 'PINNACLE') &&
    enemy.ultimateMove !== null
  );
}

export function getUltimateChargeCadence(enemy: Combatant): number {
  return isInDesperation(enemy)
    ? ULTIMATE_CHARGE_CADENCE_DESPERATION
    : ULTIMATE_CHARGE_CADENCE_NORMAL;
}

export function computeEnemyBacklashDamage(enemy: Combatant): number {
  return Math.max(
    ENEMY_BACKLASH_MIN_DMG,
    Math.round(getEffectiveAtk(enemy) * ENEMY_BACKLASH_ATK_RATIO),
  );
}

export function selectNonRepeatingEnemyMove(
  enemy: Combatant,
  rng: SeededRng,
): EnemyMove {
  if (enemy.movePool.length === 0) {
    return FALLBACK_ENEMY_MOVE;
  }
  if (enemy.movePool.length === 1 || enemy.lastMoveId === null) {
    return rng.pick(enemy.movePool);
  }
  const filtered = enemy.movePool.filter((m) => m.id !== enemy.lastMoveId);
  return rng.pick(filtered.length > 0 ? filtered : enemy.movePool);
}

export type EnemyTurnPlanKind =
  | 'FIRE_ULTIMATE'
  | 'BEGIN_ULTIMATE_CHARGE'
  | 'ENEMY_BACKLASH'
  | 'EXECUTE_MOVE';

export interface EnemyTurnPlan {
  readonly kind: EnemyTurnPlanKind;
  readonly move: EnemyMove | null;
  readonly actionScript: ActionScript;
  readonly backlashSelfDamage: number;
  readonly nextUltimateCounter: number;
  readonly nextChargingUltimate: boolean;
  readonly nextLastMoveId: string | null;
}

export function planEnemyTurn(
  enemy: Combatant,
  rng: SeededRng,
): EnemyTurnPlan {
  if (enemy.chargingUltimate && enemy.ultimateMove !== null) {
    const ultMove: EnemyMove = {
      ...enemy.ultimateMove,
      isUltimate: true,
    };
    return {
      kind: 'FIRE_ULTIMATE',
      move: ultMove,
      actionScript: ultMove.actionScript,
      backlashSelfDamage: 0,
      nextUltimateCounter: 0,
      nextChargingUltimate: false,
      nextLastMoveId: enemy.lastMoveId,
    };
  }

  const supportsUlt = canEnemyChargeUltimate(enemy);
  const nextCounter = supportsUlt ? enemy.ultimateCounter + 1 : 0;
  if (supportsUlt && nextCounter >= getUltimateChargeCadence(enemy)) {
    return {
      kind: 'BEGIN_ULTIMATE_CHARGE',
      move: null,
      actionScript: ULTIMATE_CHARGE_ACTION_SCRIPT,
      backlashSelfDamage: 0,
      nextUltimateCounter: nextCounter,
      nextChargingUltimate: true,
      nextLastMoveId: enemy.lastMoveId,
    };
  }

  const chosen = selectNonRepeatingEnemyMove(enemy, rng);
  const isUlt = chosen.isUltimate === true;
  const triggersBacklash = !isUlt && rng.chance(ENEMY_BACKLASH_CHANCE);

  if (triggersBacklash) {
    return {
      kind: 'ENEMY_BACKLASH',
      move: chosen,
      actionScript: ENEMY_BACKLASH_ACTION_SCRIPT,
      backlashSelfDamage: computeEnemyBacklashDamage(enemy),
      nextUltimateCounter: nextCounter,
      nextChargingUltimate: false,
      nextLastMoveId: chosen.id,
    };
  }

  return {
    kind: 'EXECUTE_MOVE',
    move: chosen,
    actionScript: chosen.actionScript,
    backlashSelfDamage: 0,
    nextUltimateCounter: nextCounter,
    nextChargingUltimate: false,
    nextLastMoveId: chosen.id,
  };
}

export function resetUltimateOnGuardBreak(enemy: Combatant): Combatant {
  return {
    ...enemy,
    chargingUltimate: false,
    ultimateCounter: 0,
  };
}
