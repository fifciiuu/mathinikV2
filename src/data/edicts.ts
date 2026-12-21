import type { EdictId, EdictScope, RealmId } from '../core/types.ts';

export const EDICT_BASE_RG_BONUS = 0.1;
export const BLOOD_TITHE_EXTRA_RG_BONUS = 0.3;

export interface EdictDefinition {
  readonly id: EdictId;
  readonly name: string;
  readonly scope: EdictScope;
  readonly rgBonus: number;
  readonly extraRgBonus: number;
  readonly maxHpMult: number;
  readonly upsideText: string;
  readonly downsideText: string;
}

export const EDICTS: readonly EdictDefinition[] = [
  {
    id: 'vigil_of_the_sleepless',
    name: 'Vigil of the Sleepless',
    scope: 'GENERAL',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 20% additive damage on all clean solves.',
    downsideText: 'Recover 0 HP between rounds.',
  },
  {
    id: 'trial_of_chains',
    name: 'Trial of Chains',
    scope: 'GENERAL',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 12% Tempo advance on chained solves.',
    downsideText: 'Add 1 extra chained operand or compound bitwise step.',
  },
  {
    id: 'heretics_brand',
    name: "Heretic's Brand",
    scope: 'GENERAL',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 25% Crit additive damage.',
    downsideText: 'Backlash deals 50% more recoil and shatters your Shield first.',
  },
  {
    id: 'edict_of_titans',
    name: 'Edict of Titans',
    scope: 'GENERAL',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Breaking Guard deals 10% boss max HP as TRUE burst capped at 3 times ATK.',
    downsideText: 'Milestones gain 25% HP and 2 extra Guard stacks.',
  },
  {
    id: 'blood_tithe',
    name: 'Blood Tithe',
    scope: 'GENERAL',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: BLOOD_TITHE_EXTRA_RG_BONUS,
    maxHpMult: 0.8,
    upsideText: 'Earn 30% extra Runic Gold and 15% Crit additive damage.',
    downsideText: 'Reduce Max HP by 20%.',
  },
  {
    id: 'fractured_scales',
    name: 'Fractured Scales',
    scope: 'OVERWORLD',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 15% additive damage on decimal solves.',
    downsideText: 'Spawn terminating decimal equations with 10s added once.',
  },
  {
    id: 'iron_inquisitor',
    name: 'Iron Inquisitor',
    scope: 'OVERWORLD',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 35% Crit additive damage.',
    downsideText: 'Crit window tightens from 30% to 18% elapsed time.',
  },
  {
    id: 'measured_tempo',
    name: 'Measured Tempo',
    scope: 'OVERWORLD',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 20% additive damage on Normal solves.',
    downsideText: 'Crits flatten solve multiplier to 1.0 while keeping Heresy and Crit hooks.',
  },
  {
    id: 'ciphered_ledger',
    name: 'Ciphered Ledger',
    scope: 'OVERWORLD',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 20% additive damage on missing-number solves.',
    downsideText: '20% of equations spawn as missing-number algebra.',
  },
  {
    id: 'fleet_footwork',
    name: 'Fleet Footwork',
    scope: 'OVERWORLD',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Start every battle with 10 Agility pips.',
    downsideText: 'Reduce Healing and Shield gained by 35%.',
  },
  {
    id: 'runic_veil',
    name: 'Runic Veil',
    scope: 'NETHERCORE',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 20% additive damage on all solves.',
    downsideText: 'Hide both nibble spacing and the bit-width base badge.',
  },
  {
    id: 'soul_bleed',
    name: 'Soul Bleed',
    scope: 'NETHERCORE',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Deal 15 bonus TRUE damage on every clean solve.',
    downsideText: 'Lose 4% Max HP at the start of each player turn, clamped at 1 HP.',
  },
  {
    id: 'deep_congruence',
    name: 'Deep Congruence',
    scope: 'NETHERCORE',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 25% additive damage on MOD solves.',
    downsideText: 'Enable double-digit composite moduli across all difficulties.',
  },
  {
    id: 'fading_ink',
    name: 'Fading Ink',
    scope: 'NETHERCORE',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Solving within 4.0s grants 25% additive damage.',
    downsideText: 'Staying idle for 4.0s clears your input box.',
  },
  {
    id: 'sundered_ward',
    name: 'Sundered Ward',
    scope: 'NETHERCORE',
    rgBonus: EDICT_BASE_RG_BONUS,
    extraRgBonus: 0,
    maxHpMult: 1.0,
    upsideText: 'Gain 15 PEN on all attacks.',
    downsideText: 'Enemy attacks treat your DEF and RES as 80%.',
  },
];

export const EDICTS_BY_ID: Readonly<Record<EdictId, EdictDefinition>> =
  EDICTS.reduce<Record<EdictId, EdictDefinition>>(
    (acc, edict) => {
      acc[edict.id] = edict;
      return acc;
    },
    {} as Record<EdictId, EdictDefinition>,
  );

export function getEdictById(id: EdictId): EdictDefinition {
  return EDICTS_BY_ID[id];
}

export function getEdictsForRealm(realm: RealmId): readonly EdictDefinition[] {
  return EDICTS.filter((e) => e.scope === 'GENERAL' || e.scope === realm);
}
