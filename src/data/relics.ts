import type { RelicId } from '../core/combat/combat_types.ts';
import type { RealmId } from '../core/types.ts';

export type RelicMilestoneWave = 10 | 20 | 30;

export interface RelicDefinition {
  readonly id: RelicId;
  readonly name: string;
  readonly realm: RealmId;
  readonly milestoneWave: RelicMilestoneWave;
  readonly requiresKeepRunning: boolean;
  readonly effectText: string;
  readonly flatDefBonus: number;
  readonly flatResBonus: number;
  readonly battleStartShieldMaxHpRatio: number;
  readonly dodgeCapOverride: number | null;
}

export const RELICS: readonly RelicDefinition[] = [
  {
    id: 'iron_pendulum',
    name: 'Iron Pendulum',
    realm: 'OVERWORLD',
    milestoneWave: 10,
    requiresKeepRunning: false,
    effectText: 'Every 3rd clean solve grants 20% Tempo advance and 10 Shield.',
    flatDefBonus: 0,
    flatResBonus: 0,
    battleStartShieldMaxHpRatio: 0,
    dodgeCapOverride: null,
  },
  {
    id: 'quicksilver_spur',
    name: 'Quicksilver Spur',
    realm: 'OVERWORLD',
    milestoneWave: 20,
    requiresKeepRunning: false,
    effectText: 'Raises Dodge cap to 65% and grants 1 Agility at the start of every player turn.',
    flatDefBonus: 0,
    flatResBonus: 0,
    battleStartShieldMaxHpRatio: 0,
    dodgeCapOverride: 0.65,
  },
  {
    id: 'crown_of_stolen_hours',
    name: 'Crown of Stolen Hours',
    realm: 'OVERWORLD',
    milestoneWave: 30,
    requiresKeepRunning: true,
    effectText:
      'Once per battle, surviving at or below 25% HP grants an immediate free bonus turn bypassing the 2-turn cap plus 25% HP heal.',
    flatDefBonus: 0,
    flatResBonus: 0,
    battleStartShieldMaxHpRatio: 0,
    dodgeCapOverride: null,
  },
  {
    id: 'voltaic_censer',
    name: 'Voltaic Censer',
    realm: 'NETHERCORE',
    milestoneWave: 10,
    requiresKeepRunning: false,
    effectText: 'Every 2nd clean solve discharges 18 plus 40% ATK as bonus TRUE damage.',
    flatDefBonus: 0,
    flatResBonus: 0,
    battleStartShieldMaxHpRatio: 0,
    dodgeCapOverride: null,
  },
  {
    id: 'automatons_heart',
    name: "Automaton's Heart",
    realm: 'NETHERCORE',
    milestoneWave: 20,
    requiresKeepRunning: false,
    effectText: 'Gain 15 DEF, 15 RES, and 15% Max HP as Shield at battle start.',
    flatDefBonus: 15,
    flatResBonus: 15,
    battleStartShieldMaxHpRatio: 0.15,
    dodgeCapOverride: null,
  },
  {
    id: 'oracles_halting_seal',
    name: "Oracle's Halting Seal",
    realm: 'NETHERCORE',
    milestoneWave: 30,
    requiresKeepRunning: true,
    effectText:
      'Once per battle, your first wrong answer or timeout is negated into a free instant Reroll with a fresh problem and full clock.',
    flatDefBonus: 0,
    flatResBonus: 0,
    battleStartShieldMaxHpRatio: 0,
    dodgeCapOverride: null,
  },
];

export const RELICS_BY_ID: Readonly<Record<RelicId, RelicDefinition>> =
  RELICS.reduce<Record<RelicId, RelicDefinition>>(
    (acc, relic) => {
      acc[relic.id] = relic;
      return acc;
    },
    {} as Record<RelicId, RelicDefinition>,
  );

export function getRelicById(id: RelicId): RelicDefinition {
  return RELICS_BY_ID[id];
}

export function getRelicForMilestone(
  realm: RealmId,
  subRound: number,
): RelicDefinition | null {
  return (
    RELICS.find(
      (relic) => relic.realm === realm && relic.milestoneWave === subRound,
    ) ?? null
  );
}
