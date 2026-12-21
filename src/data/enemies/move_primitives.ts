import type { EnemyMove } from '../../core/combat/combat_types.ts';
import {
  ENEMY_BACKLASH_ACTION_SCRIPT,
  FALLBACK_ENEMY_ACTION_SCRIPT,
  ULTIMATE_CHARGE_ACTION_SCRIPT,
} from '../../core/combat/enemy_ai.ts';
import {
  createActionRegistry,
  type ActionScript,
} from '../../core/timing/action_schema.ts';

const ENEMY_SLASH_SCRIPT: ActionScript = {
  id: 'enemy_slash',
  windupMs: 140,
  dashMs: 130,
  activeMs: 120,
  recoveryMs: 150,
  isContinuousRanged: false,
  hits: [
    {
      t: 45,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'slash_horizontal',
      sfxId: 'sword_slash',
    },
  ],
};

const ENEMY_HEAVY_CLEAVE_SCRIPT: ActionScript = {
  id: 'enemy_heavy_cleave',
  windupMs: 190,
  dashMs: 140,
  activeMs: 150,
  recoveryMs: 180,
  isContinuousRanged: false,
  hits: [
    {
      t: 70,
      freezeMs: 75,
      shakePx: 4,
      impactFlash: true,
      dmgWeight: 1.0,
      vfxId: 'axe_cleave',
      sfxId: 'axe_cleave',
    },
  ],
};

const ENEMY_FLURRY_SCRIPT: ActionScript = {
  id: 'enemy_flurry',
  windupMs: 120,
  dashMs: 120,
  activeMs: 280,
  recoveryMs: 160,
  isContinuousRanged: false,
  hits: [
    {
      t: 40,
      freezeMs: 30,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.45,
      vfxId: 'slash_horizontal',
      sfxId: 'impact_light',
    },
    {
      t: 210,
      freezeMs: 60,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.55,
      vfxId: 'slash_chain',
      sfxId: 'impact_heavy',
    },
  ],
};

const ENEMY_ARCANE_BOLT_SCRIPT: ActionScript = {
  id: 'enemy_arcane_bolt',
  windupMs: 150,
  dashMs: 0,
  activeMs: 210,
  recoveryMs: 145,
  isContinuousRanged: false,
  hits: [
    {
      t: 165,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'wand_bolt',
      sfxId: 'wand_cast',
    },
  ],
};

const ENEMY_HEX_VOLLEY_SCRIPT: ActionScript = {
  id: 'enemy_hex_volley',
  windupMs: 165,
  dashMs: 0,
  activeMs: 300,
  recoveryMs: 160,
  isContinuousRanged: true,
  hits: [
    {
      t: 110,
      freezeMs: 30,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.4,
      vfxId: 'tome_seal',
      sfxId: 'tome_chime',
    },
    {
      t: 240,
      freezeMs: 55,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.6,
      vfxId: 'tome_volley',
      sfxId: 'tome_volley',
    },
  ],
};

const ENEMY_WARD_STRIKE_SCRIPT: ActionScript = {
  id: 'enemy_ward_strike',
  windupMs: 160,
  dashMs: 110,
  activeMs: 130,
  recoveryMs: 160,
  isContinuousRanged: false,
  hits: [
    {
      t: 55,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'impact_physical',
      sfxId: 'shield_clang',
    },
  ],
};

const CHAMPION_ULTIMATE_SCRIPT: ActionScript = {
  id: 'champion_ultimate_barrage',
  windupMs: 260,
  dashMs: 140,
  activeMs: 460,
  recoveryMs: 220,
  isContinuousRanged: false,
  hits: [
    {
      t: 70,
      freezeMs: 35,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.2,
      vfxId: 'boss_ultimate_strike',
      sfxId: 'impact_heavy',
    },
    {
      t: 195,
      freezeMs: 45,
      shakePx: 4,
      impactFlash: false,
      dmgWeight: 0.25,
      vfxId: 'boss_ultimate_strike',
      sfxId: 'impact_heavy',
    },
    {
      t: 410,
      freezeMs: 120,
      shakePx: 6,
      impactFlash: true,
      dmgWeight: 0.55,
      vfxId: 'boss_ultimate_strike',
      sfxId: 'boss_ultimate_blast',
    },
  ],
};

const PINNACLE_ULTIMATE_SCRIPT: ActionScript = {
  id: 'pinnacle_singularity_ten_hit',
  windupMs: 280,
  dashMs: 0,
  activeMs: 1650,
  recoveryMs: 260,
  isContinuousRanged: true,
  hits: [
    { t: 100, freezeMs: 0, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
    { t: 280, freezeMs: 0, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
    { t: 440, freezeMs: 0, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
    { t: 585, freezeMs: 0, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
    { t: 720, freezeMs: 0, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
    { t: 845, freezeMs: 0, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
    { t: 960, freezeMs: 0, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_heavy' },
    { t: 1065, freezeMs: 0, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_heavy' },
    { t: 1170, freezeMs: 0, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'pinnacle_singularity_inhale', sfxId: 'pinnacle_inhale' },
    { t: 1450, freezeMs: 150, shakePx: 7, impactFlash: true, dmgWeight: 0.55, vfxId: 'pinnacle_singularity_detonate', sfxId: 'pinnacle_detonate' },
  ],
};

export const ENEMY_MOVE_SCRIPTS: readonly ActionScript[] = [
  ENEMY_SLASH_SCRIPT,
  ENEMY_HEAVY_CLEAVE_SCRIPT,
  ENEMY_FLURRY_SCRIPT,
  ENEMY_ARCANE_BOLT_SCRIPT,
  ENEMY_HEX_VOLLEY_SCRIPT,
  ENEMY_WARD_STRIKE_SCRIPT,
  CHAMPION_ULTIMATE_SCRIPT,
  PINNACLE_ULTIMATE_SCRIPT,
  FALLBACK_ENEMY_ACTION_SCRIPT,
  ULTIMATE_CHARGE_ACTION_SCRIPT,
  ENEMY_BACKLASH_ACTION_SCRIPT,
];

export const ENEMY_MOVE_ACTION_REGISTRY: ReadonlyMap<string, ActionScript> =
  createActionRegistry(ENEMY_MOVE_SCRIPTS);

export const MOVE_PRIMITIVES = {
  ironSlash: {
    id: 'prim_iron_slash',
    name: 'Iron Slash',
    damageType: 'PHYSICAL',
    powerMult: 1.0,
    actionScript: ENEMY_SLASH_SCRIPT,
  },
  rendingCleave: {
    id: 'prim_rending_cleave',
    name: 'Rending Cleave',
    damageType: 'PHYSICAL',
    powerMult: 1.15,
    actionScript: ENEMY_HEAVY_CLEAVE_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'bleed', stacks: 1, durationTurns: 3, flatDamagePerStack: 2 }],
    },
  },
  sunderBlow: {
    id: 'prim_sunder_blow',
    name: 'Sunder Blow',
    damageType: 'PHYSICAL',
    powerMult: 1.05,
    actionScript: ENEMY_HEAVY_CLEAVE_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'sunder', stacks: 1, durationTurns: 3 }],
    },
  },
  twinLash: {
    id: 'prim_twin_lash',
    name: 'Twin Lash',
    damageType: 'PHYSICAL',
    powerMult: 1.05,
    actionScript: ENEMY_FLURRY_SCRIPT,
  },
  bulwarkBash: {
    id: 'prim_bulwark_bash',
    name: 'Bulwark Bash',
    damageType: 'PHYSICAL',
    powerMult: 0.85,
    actionScript: ENEMY_WARD_STRIKE_SCRIPT,
    effects: {
      selfShield: 18,
    },
  },
  crimsonSiphon: {
    id: 'prim_crimson_siphon',
    name: 'Crimson Siphon',
    damageType: 'MAGIC',
    powerMult: 0.95,
    actionScript: ENEMY_ARCANE_BOLT_SCRIPT,
    effects: {
      siphonRatio: 0.35,
    },
  },
  cinderHex: {
    id: 'prim_cinder_hex',
    name: 'Cinder Hex',
    damageType: 'MAGIC',
    powerMult: 0.95,
    actionScript: ENEMY_ARCANE_BOLT_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'blaze', stacks: 1, durationTurns: 3, flatDamagePerStack: 2 }],
    },
  },
  venomBolt: {
    id: 'prim_venom_bolt',
    name: 'Venom Bolt',
    damageType: 'MAGIC',
    powerMult: 0.95,
    actionScript: ENEMY_ARCANE_BOLT_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'poison', stacks: 1, durationTurns: 3, flatDamagePerStack: 2 }],
    },
  },
  blightSigil: {
    id: 'prim_blight_sigil',
    name: 'Blight Sigil',
    damageType: 'MAGIC',
    powerMult: 0.9,
    actionScript: ENEMY_HEX_VOLLEY_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'blight', stacks: 1, durationTurns: 3, flatDamagePerStack: 2 }],
    },
  },
  shacklingWord: {
    id: 'prim_shackling_word',
    name: 'Shackling Word',
    damageType: 'MAGIC',
    powerMult: 0.9,
    actionScript: ENEMY_HEX_VOLLEY_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'slow', stacks: 1, durationTurns: 3 }],
    },
  },
  brandOfGuilt: {
    id: 'prim_brand_of_guilt',
    name: 'Brand of Guilt',
    damageType: 'MAGIC',
    powerMult: 0.95,
    actionScript: ENEMY_ARCANE_BOLT_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'branded', stacks: 1, durationTurns: 3 }],
    },
  },
  weakeningToll: {
    id: 'prim_weakening_toll',
    name: 'Weakening Toll',
    damageType: 'MAGIC',
    powerMult: 0.9,
    actionScript: ENEMY_ARCANE_BOLT_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'weak', stacks: 1, durationTurns: 3 }],
    },
  },
  grievousScourge: {
    id: 'prim_grievous_scourge',
    name: 'Grievous Scourge',
    damageType: 'PHYSICAL',
    powerMult: 1.0,
    actionScript: ENEMY_SLASH_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'grievous', stacks: 1, durationTurns: 3 }],
    },
  },
  championJudgment: {
    id: 'prim_champion_judgment',
    name: 'Inquisition Judgment',
    damageType: 'PHYSICAL',
    powerMult: 1.65,
    isUltimate: true,
    actionScript: CHAMPION_ULTIMATE_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'vulnerable', stacks: 1, durationTurns: 3 }],
    },
  },
  pinnacleSingularity: {
    id: 'prim_pinnacle_singularity',
    name: 'Final Axiom Collapse',
    damageType: 'MAGIC',
    powerMult: 1.85,
    isUltimate: true,
    actionScript: PINNACLE_ULTIMATE_SCRIPT,
    effects: {
      applyToTarget: [{ id: 'branded', stacks: 1, durationTurns: 3 }],
    },
  },
} as const satisfies Record<string, EnemyMove>;

export type MovePrimitiveKey = keyof typeof MOVE_PRIMITIVES;

export const ALL_MOVE_PRIMITIVES: readonly EnemyMove[] = Object.values(MOVE_PRIMITIVES);

export function scaleMoveForWave(move: EnemyMove, wave: number): EnemyMove {
  if (!move.effects) return move;
  const waveScale = 1 + Math.max(0, wave - 1) * 0.04;
  const scaledSelfShield =
    move.effects.selfShield !== undefined
      ? Math.round(move.effects.selfShield * waveScale)
      : undefined;
  const scaledTarget = move.effects.applyToTarget?.map((spec) =>
    spec.flatDamagePerStack !== undefined
      ? { ...spec, flatDamagePerStack: Math.max(1, Math.round(spec.flatDamagePerStack * waveScale)) }
      : spec,
  );
  return {
    ...move,
    effects: {
      ...move.effects,
      selfShield: scaledSelfShield,
      applyToTarget: scaledTarget,
    },
  };
}
