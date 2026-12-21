import type {
  BaseClassId,
  ClassId,
  DamageType,
  HybridClassId,
  WeaponId,
  WeaponSlotConfig,
} from '../core/combat/combat_types.ts';
import { getWeaponById } from './weapons.ts';

export type ClassTier = 'BASE' | 'HYBRID';

export interface ClassWeaponSpec {
  readonly weaponId: WeaponId;
  readonly damageType: DamageType;
  readonly critConvertsToTrue?: boolean | undefined;
  readonly thirdSolveConvertsToTrue?: boolean | undefined;
}

export interface ClassStats {
  readonly hp: number;
  readonly atk: number;
  readonly spd: number;
  readonly def: number;
  readonly res: number;
  readonly pen: number;
}

export interface ClassDefinition {
  readonly id: ClassId;
  readonly name: string;
  readonly tier: ClassTier;
  readonly costRg: number;
  readonly weapons: readonly ClassWeaponSpec[];
  readonly damageTypes: readonly DamageType[];
  readonly stats: ClassStats;
  readonly passiveName: string;
  readonly passiveDescription: string;
  readonly reflectRatio: number;
  readonly extraCritWindow: number;
}

export const BASE_CLASSES: readonly (ClassDefinition & {
  readonly id: BaseClassId;
  readonly tier: 'BASE';
})[] = [
  {
    id: 'vagrant_bladesman',
    name: 'Vagrant Bladesman',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'sword', damageType: 'PHYSICAL' }],
    damageTypes: ['PHYSICAL'],
    stats: { hp: 105, atk: 22, spd: 108, def: 10, res: 8, pen: 12 },
    passiveName: 'Momentum Edge',
    passiveDescription:
      'Clean solves grant 1 Momentum stack up to 5 for 2 ATK and 3 SPD per stack; persists all battle, drops 2 stacks on Whiff or Backlash. Crits delay enemy by 15 Tempo.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'flagellant_reaver',
    name: 'Flagellant Reaver',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'axe_2h', damageType: 'PHYSICAL' }],
    damageTypes: ['PHYSICAL'],
    stats: { hp: 118, atk: 26, spd: 96, def: 12, res: 8, pen: 12 },
    passiveName: 'Bloodied Ferocity',
    passiveDescription:
      'Deal 30% additive damage while at or below 35% HP. Crits shred 10 enemy Shield before damage lands.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'bastion_warden',
    name: 'Bastion Warden',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'greatsword', damageType: 'PHYSICAL' }],
    damageTypes: ['PHYSICAL'],
    stats: { hp: 135, atk: 25, spd: 90, def: 18, res: 12, pen: 10 },
    passiveName: 'Iron Bulwark',
    passiveDescription:
      'Clean solves grant 5 Shield. Crits prime Bulwark, converting 50% of the next incoming hit into Shield.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'aether_lancer',
    name: 'Aether Lancer',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'spear', damageType: 'MAGIC' }],
    damageTypes: ['MAGIC'],
    stats: { hp: 104, atk: 22, spd: 106, def: 8, res: 12, pen: 12 },
    passiveName: 'Runic Intercept',
    passiveDescription:
      'Deal 25% additive damage against enemies acting next on the Timeline or charging an Ultimate. Crits inflict Weak for 3 turns.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'runefist_ascetic',
    name: 'Runefist Ascetic',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'gauntlets', damageType: 'MAGIC' }],
    damageTypes: ['MAGIC'],
    stats: { hp: 110, atk: 21, spd: 110, def: 12, res: 12, pen: 10 },
    passiveName: 'Pressure Points',
    passiveDescription:
      'Clean solves inflict Vulnerable for 3 turns. While Shielded, take 5 less flat damage per hit.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'cinder_apostate',
    name: 'Cinder Apostate',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'wand', damageType: 'MAGIC' }],
    damageTypes: ['MAGIC'],
    stats: { hp: 94, atk: 25, spd: 108, def: 6, res: 14, pen: 12 },
    passiveName: 'Kindled Formula',
    passiveDescription:
      'Clean solves apply 1 stack of Blaze. Crits deal 25% additive damage against enemies burning with Blaze.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'sanguine_scribe',
    name: 'Sanguine Scribe',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'tome', damageType: 'MAGIC' }],
    damageTypes: ['MAGIC'],
    stats: { hp: 106, atk: 19, spd: 102, def: 8, res: 14, pen: 10 },
    passiveName: 'Vitality Ledger',
    passiveDescription:
      'Clean solves heal 6 HP. Crits heal 12 HP and cleanse 1 debuff.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'gallows_marksman',
    name: 'Gallows Marksman',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'bow', damageType: 'PHYSICAL' }],
    damageTypes: ['PHYSICAL'],
    stats: { hp: 96, atk: 24, spd: 106, def: 8, res: 8, pen: 14 },
    passiveName: 'Siege Volley',
    passiveDescription:
      'Deal 25% additive damage against Milestones or Shielded foes, stripping 8 Shield on hit.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'nightblade_calculist',
    name: 'Nightblade Calculist',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'throwing_daggers', damageType: 'PHYSICAL' }],
    damageTypes: ['PHYSICAL'],
    stats: { hp: 90, atk: 23, spd: 116, def: 6, res: 8, pen: 12 },
    passiveName: 'Split-Second Tempo',
    passiveDescription:
      'Widen the Crit window by 3% and gain 15% extra Tempo advance on Crits for 45% total.',
    reflectRatio: 0,
    extraCritWindow: 0.03,
  },
  {
    id: 'blight_astrologer',
    name: 'Blight Astrologer',
    tier: 'BASE',
    costRg: 0,
    weapons: [{ weaponId: 'astral_orb', damageType: 'MAGIC' }],
    damageTypes: ['MAGIC'],
    stats: { hp: 98, atk: 23, spd: 104, def: 6, res: 14, pen: 12 },
    passiveName: 'Septic Alignment',
    passiveDescription:
      'Clean solves apply 1 stack of Blight. Crits detonate 50% of remaining Blight damage immediately and refresh duration to 3 turns.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
];

export const HYBRID_CLASSES: readonly (ClassDefinition & {
  readonly id: HybridClassId;
  readonly tier: 'HYBRID';
})[] = [
  {
    id: 'spellblade_heretic',
    name: 'Spellblade Heretic',
    tier: 'HYBRID',
    costRg: 350,
    weapons: [
      { weaponId: 'sword', damageType: 'PHYSICAL' },
      { weaponId: 'tome', damageType: 'MAGIC' },
    ],
    damageTypes: ['PHYSICAL', 'MAGIC'],
    stats: { hp: 106, atk: 22, spd: 106, def: 10, res: 10, pen: 8 },
    passiveName: 'Stance Synthesis',
    passiveDescription:
      'Switching weapons grants 15% additive damage on that strike plus 4 Shield moving from Sword to Tome or 4 HP heal moving from Tome to Sword.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'gilded_cutthroat',
    name: 'Gilded Cutthroat',
    tier: 'HYBRID',
    costRg: 600,
    weapons: [
      { weaponId: 'throwing_daggers', damageType: 'PHYSICAL' },
      { weaponId: 'wand', damageType: 'MAGIC' },
    ],
    damageTypes: ['PHYSICAL', 'MAGIC'],
    stats: { hp: 96, atk: 24, spd: 112, def: 8, res: 10, pen: 8 },
    passiveName: 'Equilibrium Flow',
    passiveDescription:
      'Switching weapons grants 10% Tempo advance. Crits apply 1 Bleed with Throwing Daggers or 1 Blaze with Wand.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'bloodforged_ravager',
    name: 'Bloodforged Ravager',
    tier: 'HYBRID',
    costRg: 900,
    weapons: [
      { weaponId: 'axe_2h', damageType: 'PHYSICAL', critConvertsToTrue: true },
      { weaponId: 'gauntlets', damageType: 'PHYSICAL', critConvertsToTrue: true },
    ],
    damageTypes: ['PHYSICAL', 'TRUE'],
    stats: { hp: 122, atk: 25, spd: 98, def: 14, res: 12, pen: 6 },
    passiveName: 'Tempered Marrow',
    passiveDescription:
      'Clean solves grant 2 DEF and 2 RES for the battle up to 24. Crits convert strike damage to TRUE with 0 PEN and inflict Slow for 3 turns.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
  {
    id: 'vengeful_justiciar',
    name: 'Vengeful Justiciar',
    tier: 'HYBRID',
    costRg: 1200,
    weapons: [
      { weaponId: 'greatsword', damageType: 'PHYSICAL', critConvertsToTrue: true },
      { weaponId: 'bow', damageType: 'PHYSICAL', critConvertsToTrue: true },
    ],
    damageTypes: ['PHYSICAL', 'TRUE'],
    stats: { hp: 128, atk: 24, spd: 100, def: 14, res: 12, pen: 6 },
    passiveName: 'Blood Retribution',
    passiveDescription:
      'Surviving any enemy hit reflects 30% of post-mitigation damage taken as TRUE, never on lethal hits or Player Backlash. Crits convert strike damage to TRUE with 0 PEN.',
    reflectRatio: 0.3,
    extraCritWindow: 0,
  },
  {
    id: 'void_architect',
    name: 'Void Architect',
    tier: 'HYBRID',
    costRg: 1500,
    weapons: [
      { weaponId: 'spear', damageType: 'MAGIC', thirdSolveConvertsToTrue: true },
      { weaponId: 'astral_orb', damageType: 'MAGIC', thirdSolveConvertsToTrue: true },
    ],
    damageTypes: ['MAGIC', 'TRUE'],
    stats: { hp: 102, atk: 23, spd: 106, def: 10, res: 12, pen: 6 },
    passiveName: 'Axiom Collapse',
    passiveDescription:
      'Clean solves charge 1 brass triangle up to 3, persisting through Whiff and resetting on Backlash. The 3rd solve converts strike damage to TRUE with 0 PEN and inflicts Sunder for 3 turns. Crits refund 15% Tempo.',
    reflectRatio: 0,
    extraCritWindow: 0,
  },
];

export const ALL_CLASSES: readonly ClassDefinition[] = [
  ...BASE_CLASSES,
  ...HYBRID_CLASSES,
];

export const CLASSES_BY_ID: Readonly<Record<ClassId, ClassDefinition>> =
  ALL_CLASSES.reduce<Record<ClassId, ClassDefinition>>(
    (acc, cls) => {
      acc[cls.id] = cls;
      return acc;
    },
    {} as Record<ClassId, ClassDefinition>,
  );

export function getClassById(id: ClassId): ClassDefinition {
  return CLASSES_BY_ID[id];
}

export function buildClassWeaponSlots(classDef: ClassDefinition): readonly WeaponSlotConfig[] {
  return classDef.weapons.map((spec) => {
    const weapon = getWeaponById(spec.weaponId);
    return {
      weaponId: spec.weaponId,
      damageType: spec.damageType,
      actionScript: weapon.normalScript,
      critActionScript: weapon.critScript,
      grazeActionScript: weapon.grazeScript,
      whiffActionScript: weapon.whiffScript,
      backlashActionScript: weapon.backlashScript,
    };
  });
}
