import type { WeaponId } from '../core/combat/combat_types.ts';
import {
  createActionRegistry,
  type ActionScript,
} from '../core/timing/action_schema.ts';

export type WeaponCategory = 'MELEE' | 'RANGED';
export type WeaponHandedness = 'ONE_HAND' | 'TWO_HAND' | 'PAIRED' | 'FLOATING';

export interface WeaponDefinition {
  readonly id: WeaponId;
  readonly name: string;
  readonly category: WeaponCategory;
  readonly handedness: WeaponHandedness;
  readonly reachPx: number;
  readonly grazeTipOffsetPx: number;
  readonly hasCritOutline2px: boolean;
  readonly normalScript: ActionScript;
  readonly critScript: ActionScript;
  readonly grazeScript: ActionScript;
  readonly whiffScript: ActionScript;
  readonly backlashScript: ActionScript;
}

const SWORD_NORMAL: ActionScript = {
  id: 'sword_normal',
  windupMs: 260,
  dashMs: 220,
  activeMs: 300,
  recoveryMs: 560,
  isContinuousRanged: false,
  hits: [
    {
      t: 110,
      freezeMs: 100,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'slash_horizontal',
      sfxId: 'sword_slash',
    },
  ],
};

const SWORD_CRIT: ActionScript = {
  id: 'sword_crit',
  windupMs: 240,
  dashMs: 220,
  activeMs: 1160,
  recoveryMs: 600,
  isContinuousRanged: false,
  hits: [
    {
      t: 110,
      freezeMs: 90,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.25,
      vfxId: 'slash_horizontal',
      sfxId: 'sword_slash',
    },
    {
      t: 380,
      freezeMs: 90,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.3,
      vfxId: 'slash_chain',
      sfxId: 'sword_slash',
    },
    {
      t: 880,
      freezeMs: 220,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.45,
      vfxId: 'slash_chain',
      sfxId: 'sword_crit',
    },
  ],
};

const SWORD_GRAZE: ActionScript = {
  id: 'sword_graze',
  windupMs: 210,
  dashMs: 180,
  activeMs: 240,
  recoveryMs: 520,
  isContinuousRanged: false,
  hits: [
    {
      t: 100,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const SWORD_WHIFF: ActionScript = {
  id: 'sword_whiff',
  windupMs: 200,
  dashMs: 160,
  activeMs: 260,
  recoveryMs: 520,
  isContinuousRanged: false,
  hits: [],
};

const AXE_2H_NORMAL: ActionScript = {
  id: 'axe_2h_normal',
  windupMs: 360,
  dashMs: 240,
  activeMs: 340,
  recoveryMs: 620,
  isContinuousRanged: false,
  hits: [
    {
      t: 130,
      freezeMs: 100,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'axe_chop',
      sfxId: 'axe_chop',
    },
  ],
};

const AXE_2H_CRIT: ActionScript = {
  id: 'axe_2h_crit',
  windupMs: 340,
  dashMs: 250,
  activeMs: 1040,
  recoveryMs: 680,
  isContinuousRanged: false,
  hits: [
    {
      t: 140,
      freezeMs: 90,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.35,
      vfxId: 'axe_chop',
      sfxId: 'axe_chop',
    },
    {
      t: 690,
      freezeMs: 220,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.65,
      vfxId: 'axe_cleave',
      sfxId: 'axe_cleave',
    },
  ],
};

const AXE_2H_GRAZE: ActionScript = {
  id: 'axe_2h_graze',
  windupMs: 280,
  dashMs: 190,
  activeMs: 260,
  recoveryMs: 560,
  isContinuousRanged: false,
  hits: [
    {
      t: 110,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const AXE_2H_WHIFF: ActionScript = {
  id: 'axe_2h_whiff',
  windupMs: 260,
  dashMs: 170,
  activeMs: 270,
  recoveryMs: 560,
  isContinuousRanged: false,
  hits: [],
};

const GREATSWORD_NORMAL: ActionScript = {
  id: 'greatsword_normal',
  windupMs: 420,
  dashMs: 280,
  activeMs: 380,
  recoveryMs: 660,
  isContinuousRanged: false,
  hits: [
    {
      t: 140,
      freezeMs: 100,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'greatsword_sweep',
      sfxId: 'greatsword_sweep',
    },
  ],
};

const GREATSWORD_CRIT: ActionScript = {
  id: 'greatsword_crit',
  windupMs: 380,
  dashMs: 270,
  activeMs: 1140,
  recoveryMs: 740,
  isContinuousRanged: false,
  hits: [
    {
      t: 150,
      freezeMs: 90,
      shakePx: 4,
      impactFlash: false,
      dmgWeight: 0.3,
      vfxId: 'greatsword_sweep',
      sfxId: 'greatsword_sweep',
    },
    {
      t: 730,
      freezeMs: 220,
      shakePx: 6,
      impactFlash: true,
      dmgWeight: 0.7,
      vfxId: 'greatsword_overhead',
      sfxId: 'greatsword_slam',
    },
  ],
};

const GREATSWORD_GRAZE: ActionScript = {
  id: 'greatsword_graze',
  windupMs: 320,
  dashMs: 210,
  activeMs: 280,
  recoveryMs: 580,
  isContinuousRanged: false,
  hits: [
    {
      t: 120,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const GREATSWORD_WHIFF: ActionScript = {
  id: 'greatsword_whiff',
  windupMs: 300,
  dashMs: 180,
  activeMs: 290,
  recoveryMs: 580,
  isContinuousRanged: false,
  hits: [],
};

const SPEAR_NORMAL: ActionScript = {
  id: 'spear_normal',
  windupMs: 260,
  dashMs: 220,
  activeMs: 300,
  recoveryMs: 560,
  isContinuousRanged: false,
  hits: [
    {
      t: 120,
      freezeMs: 100,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'spear_lunge',
      sfxId: 'spear_thrust',
    },
  ],
};

const SPEAR_CRIT: ActionScript = {
  id: 'spear_crit',
  windupMs: 240,
  dashMs: 220,
  activeMs: 1080,
  recoveryMs: 600,
  isContinuousRanged: false,
  hits: [
    {
      t: 120,
      freezeMs: 90,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.25,
      vfxId: 'spear_lunge',
      sfxId: 'spear_thrust',
    },
    {
      t: 280,
      freezeMs: 90,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.3,
      vfxId: 'spear_lunge',
      sfxId: 'spear_thrust',
    },
    {
      t: 760,
      freezeMs: 220,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.45,
      vfxId: 'spear_triple',
      sfxId: 'impact_crit',
    },
  ],
};

const SPEAR_GRAZE: ActionScript = {
  id: 'spear_graze',
  windupMs: 220,
  dashMs: 185,
  activeMs: 250,
  recoveryMs: 520,
  isContinuousRanged: false,
  hits: [
    {
      t: 110,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const SPEAR_WHIFF: ActionScript = {
  id: 'spear_whiff',
  windupMs: 200,
  dashMs: 165,
  activeMs: 260,
  recoveryMs: 520,
  isContinuousRanged: false,
  hits: [],
};

const GAUNTLETS_NORMAL: ActionScript = {
  id: 'gauntlets_normal',
  windupMs: 240,
  dashMs: 200,
  activeMs: 280,
  recoveryMs: 580,
  isContinuousRanged: false,
  hits: [
    {
      t: 100,
      freezeMs: 100,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'gauntlet_punch',
      sfxId: 'gauntlet_punch',
    },
  ],
};

const GAUNTLETS_CRIT: ActionScript = {
  id: 'gauntlets_crit',
  windupMs: 220,
  dashMs: 200,
  activeMs: 1320,
  recoveryMs: 640,
  isContinuousRanged: false,
  hits: [
    {
      t: 100,
      freezeMs: 90,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.18,
      vfxId: 'gauntlet_punch',
      sfxId: 'gauntlet_punch',
    },
    {
      t: 300,
      freezeMs: 90,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.18,
      vfxId: 'gauntlet_punch',
      sfxId: 'gauntlet_punch',
    },
    {
      t: 520,
      freezeMs: 90,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.24,
      vfxId: 'gauntlet_punch',
      sfxId: 'gauntlet_punch',
    },
    {
      t: 1010,
      freezeMs: 220,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.4,
      vfxId: 'gauntlet_uppercut',
      sfxId: 'impact_crit',
    },
  ],
};

const GAUNTLETS_GRAZE: ActionScript = {
  id: 'gauntlets_graze',
  windupMs: 200,
  dashMs: 170,
  activeMs: 240,
  recoveryMs: 540,
  isContinuousRanged: false,
  hits: [
    {
      t: 95,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const GAUNTLETS_WHIFF: ActionScript = {
  id: 'gauntlets_whiff',
  windupMs: 190,
  dashMs: 150,
  activeMs: 240,
  recoveryMs: 540,
  isContinuousRanged: false,
  hits: [],
};

const WAND_NORMAL: ActionScript = {
  id: 'wand_normal',
  windupMs: 130,
  dashMs: 0,
  activeMs: 210,
  recoveryMs: 135,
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

const WAND_CRIT: ActionScript = {
  id: 'wand_crit',
  windupMs: 200,
  dashMs: 0,
  activeMs: 240,
  recoveryMs: 160,
  isContinuousRanged: true,
  hits: [
    {
      t: 150,
      freezeMs: 90,
      shakePx: 4,
      impactFlash: true,
      dmgWeight: 1.0,
      vfxId: 'wand_beam',
      sfxId: 'wand_beam',
    },
  ],
};

const WAND_GRAZE: ActionScript = {
  id: 'wand_graze',
  windupMs: 120,
  dashMs: 0,
  activeMs: 200,
  recoveryMs: 125,
  isContinuousRanged: false,
  hits: [
    {
      t: 170,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const WAND_WHIFF: ActionScript = {
  id: 'wand_whiff',
  windupMs: 115,
  dashMs: 0,
  activeMs: 120,
  recoveryMs: 125,
  isContinuousRanged: false,
  hits: [],
};

const TOME_NORMAL: ActionScript = {
  id: 'tome_normal',
  windupMs: 145,
  dashMs: 0,
  activeMs: 210,
  recoveryMs: 145,
  isContinuousRanged: false,
  hits: [
    {
      t: 155,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'tome_seal',
      sfxId: 'tome_chime',
    },
  ],
};

const TOME_CRIT: ActionScript = {
  id: 'tome_crit',
  windupMs: 180,
  dashMs: 0,
  activeMs: 360,
  recoveryMs: 175,
  isContinuousRanged: true,
  hits: [
    {
      t: 90,
      freezeMs: 35,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.25,
      vfxId: 'tome_seal',
      sfxId: 'tome_chime',
    },
    {
      t: 185,
      freezeMs: 45,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.3,
      vfxId: 'tome_volley',
      sfxId: 'tome_volley',
    },
    {
      t: 350,
      freezeMs: 115,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.45,
      vfxId: 'tome_volley',
      sfxId: 'impact_crit',
    },
  ],
};

const TOME_GRAZE: ActionScript = {
  id: 'tome_graze',
  windupMs: 130,
  dashMs: 0,
  activeMs: 195,
  recoveryMs: 135,
  isContinuousRanged: false,
  hits: [
    {
      t: 165,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const TOME_WHIFF: ActionScript = {
  id: 'tome_whiff',
  windupMs: 125,
  dashMs: 0,
  activeMs: 120,
  recoveryMs: 130,
  isContinuousRanged: false,
  hits: [],
};

const BOW_NORMAL: ActionScript = {
  id: 'bow_normal',
  windupMs: 150,
  dashMs: 0,
  activeMs: 200,
  recoveryMs: 140,
  isContinuousRanged: false,
  hits: [
    {
      t: 155,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'bow_arrow',
      sfxId: 'bow_loose',
    },
  ],
};

const BOW_CRIT: ActionScript = {
  id: 'bow_crit',
  windupMs: 215,
  dashMs: 0,
  activeMs: 240,
  recoveryMs: 170,
  isContinuousRanged: false,
  hits: [
    {
      t: 180,
      freezeMs: 90,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 1.0,
      vfxId: 'bow_heavy_arrow',
      sfxId: 'bow_heavy_loose',
    },
  ],
};

const BOW_GRAZE: ActionScript = {
  id: 'bow_graze',
  windupMs: 140,
  dashMs: 0,
  activeMs: 190,
  recoveryMs: 135,
  isContinuousRanged: false,
  hits: [
    {
      t: 160,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const BOW_WHIFF: ActionScript = {
  id: 'bow_whiff',
  windupMs: 135,
  dashMs: 0,
  activeMs: 130,
  recoveryMs: 130,
  isContinuousRanged: false,
  hits: [],
};

const BOW_BACKLASH: ActionScript = {
  id: 'bow_backlash',
  windupMs: 110,
  dashMs: 0,
  activeMs: 120,
  recoveryMs: 140,
  isContinuousRanged: false,
  hits: [
    {
      t: 55,
      freezeMs: 45,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'bow_snap',
      sfxId: 'bow_snap',
    },
  ],
};

const DAGGERS_NORMAL: ActionScript = {
  id: 'throwing_daggers_normal',
  windupMs: 105,
  dashMs: 0,
  activeMs: 185,
  recoveryMs: 125,
  isContinuousRanged: false,
  hits: [
    {
      t: 140,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'dagger_throw',
      sfxId: 'dagger_throw',
    },
  ],
};

const DAGGERS_CRIT: ActionScript = {
  id: 'throwing_daggers_crit',
  windupMs: 115,
  dashMs: 0,
  activeMs: 410,
  recoveryMs: 165,
  isContinuousRanged: false,
  hits: [
    {
      t: 85,
      freezeMs: 35,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.2,
      vfxId: 'dagger_fan',
      sfxId: 'dagger_throw',
    },
    {
      t: 165,
      freezeMs: 35,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 0.25,
      vfxId: 'dagger_fan',
      sfxId: 'dagger_throw',
    },
    {
      t: 365,
      freezeMs: 115,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.55,
      vfxId: 'dagger_heavy_blade',
      sfxId: 'dagger_heavy',
    },
  ],
};

const DAGGERS_GRAZE: ActionScript = {
  id: 'throwing_daggers_graze',
  windupMs: 100,
  dashMs: 0,
  activeMs: 175,
  recoveryMs: 120,
  isContinuousRanged: false,
  hits: [
    {
      t: 145,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const DAGGERS_WHIFF: ActionScript = {
  id: 'throwing_daggers_whiff',
  windupMs: 95,
  dashMs: 0,
  activeMs: 120,
  recoveryMs: 120,
  isContinuousRanged: false,
  hits: [],
};

const DAGGERS_BACKLASH: ActionScript = {
  id: 'throwing_daggers_backlash',
  windupMs: 95,
  dashMs: 0,
  activeMs: 115,
  recoveryMs: 135,
  isContinuousRanged: false,
  hits: [
    {
      t: 50,
      freezeMs: 45,
      shakePx: 3,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'dagger_jolt',
      sfxId: 'backlash_crack',
    },
  ],
};

const ORB_NORMAL: ActionScript = {
  id: 'astral_orb_normal',
  windupMs: 145,
  dashMs: 0,
  activeMs: 225,
  recoveryMs: 145,
  isContinuousRanged: false,
  hits: [
    {
      t: 175,
      freezeMs: 45,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'orb_sphere',
      sfxId: 'orb_pulse',
    },
  ],
};

const ORB_CRIT: ActionScript = {
  id: 'astral_orb_crit',
  windupMs: 195,
  dashMs: 0,
  activeMs: 360,
  recoveryMs: 175,
  isContinuousRanged: true,
  hits: [
    {
      t: 110,
      freezeMs: 35,
      shakePx: 2,
      impactFlash: false,
      dmgWeight: 0.3,
      vfxId: 'orb_sphere',
      sfxId: 'orb_pulse',
    },
    {
      t: 315,
      freezeMs: 115,
      shakePx: 5,
      impactFlash: true,
      dmgWeight: 0.7,
      vfxId: 'orb_starburst',
      sfxId: 'orb_detonate',
    },
  ],
};

const ORB_GRAZE: ActionScript = {
  id: 'astral_orb_graze',
  windupMs: 135,
  dashMs: 0,
  activeMs: 210,
  recoveryMs: 135,
  isContinuousRanged: false,
  hits: [
    {
      t: 180,
      freezeMs: 0,
      shakePx: 1,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'graze_clip',
      sfxId: 'graze_scrape',
    },
  ],
};

const ORB_WHIFF: ActionScript = {
  id: 'astral_orb_whiff',
  windupMs: 130,
  dashMs: 0,
  activeMs: 120,
  recoveryMs: 135,
  isContinuousRanged: false,
  hits: [],
};

const SHARED_BACKLASH: ActionScript = {
  id: 'shared_weapon_backlash',
  windupMs: 160,
  dashMs: 0,
  activeMs: 260,
  recoveryMs: 360,
  isContinuousRanged: false,
  hits: [
    {
      t: 90,
      freezeMs: 100,
      shakePx: 4,
      impactFlash: false,
      dmgWeight: 1.0,
      vfxId: 'backlash_recoil',
      sfxId: 'backlash_crack',
    },
  ],
};

export const WEAPONS: readonly WeaponDefinition[] = [
  {
    id: 'sword',
    name: 'Sword',
    category: 'MELEE',
    handedness: 'ONE_HAND',
    reachPx: 34,
    grazeTipOffsetPx: 33,
    hasCritOutline2px: false,
    normalScript: SWORD_NORMAL,
    critScript: SWORD_CRIT,
    grazeScript: SWORD_GRAZE,
    whiffScript: SWORD_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'axe_2h',
    name: '2H Axe',
    category: 'MELEE',
    handedness: 'TWO_HAND',
    reachPx: 38,
    grazeTipOffsetPx: 37,
    hasCritOutline2px: false,
    normalScript: AXE_2H_NORMAL,
    critScript: AXE_2H_CRIT,
    grazeScript: AXE_2H_GRAZE,
    whiffScript: AXE_2H_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'greatsword',
    name: 'Greatsword',
    category: 'MELEE',
    handedness: 'TWO_HAND',
    reachPx: 44,
    grazeTipOffsetPx: 53,
    hasCritOutline2px: false,
    normalScript: GREATSWORD_NORMAL,
    critScript: GREATSWORD_CRIT,
    grazeScript: GREATSWORD_GRAZE,
    whiffScript: GREATSWORD_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'spear',
    name: 'Spear',
    category: 'MELEE',
    handedness: 'TWO_HAND',
    reachPx: 48,
    grazeTipOffsetPx: 62,
    hasCritOutline2px: false,
    normalScript: SPEAR_NORMAL,
    critScript: SPEAR_CRIT,
    grazeScript: SPEAR_GRAZE,
    whiffScript: SPEAR_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'gauntlets',
    name: 'Gauntlets',
    category: 'MELEE',
    handedness: 'PAIRED',
    reachPx: 26,
    grazeTipOffsetPx: 17,
    hasCritOutline2px: false,
    normalScript: GAUNTLETS_NORMAL,
    critScript: GAUNTLETS_CRIT,
    grazeScript: GAUNTLETS_GRAZE,
    whiffScript: GAUNTLETS_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'wand',
    name: 'Wand',
    category: 'RANGED',
    handedness: 'ONE_HAND',
    reachPx: 180,
    grazeTipOffsetPx: 0,
    hasCritOutline2px: false,
    normalScript: WAND_NORMAL,
    critScript: WAND_CRIT,
    grazeScript: WAND_GRAZE,
    whiffScript: WAND_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'tome',
    name: 'Tome',
    category: 'RANGED',
    handedness: 'FLOATING',
    reachPx: 180,
    grazeTipOffsetPx: 0,
    hasCritOutline2px: false,
    normalScript: TOME_NORMAL,
    critScript: TOME_CRIT,
    grazeScript: TOME_GRAZE,
    whiffScript: TOME_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
  {
    id: 'bow',
    name: 'Bow',
    category: 'RANGED',
    handedness: 'TWO_HAND',
    reachPx: 200,
    grazeTipOffsetPx: 0,
    hasCritOutline2px: true,
    normalScript: BOW_NORMAL,
    critScript: BOW_CRIT,
    grazeScript: BOW_GRAZE,
    whiffScript: BOW_WHIFF,
    backlashScript: BOW_BACKLASH,
  },
  {
    id: 'throwing_daggers',
    name: 'Throwing Daggers',
    category: 'RANGED',
    handedness: 'PAIRED',
    reachPx: 170,
    grazeTipOffsetPx: 0,
    hasCritOutline2px: true,
    normalScript: DAGGERS_NORMAL,
    critScript: DAGGERS_CRIT,
    grazeScript: DAGGERS_GRAZE,
    whiffScript: DAGGERS_WHIFF,
    backlashScript: DAGGERS_BACKLASH,
  },
  {
    id: 'astral_orb',
    name: 'Astral Orb',
    category: 'RANGED',
    handedness: 'FLOATING',
    reachPx: 190,
    grazeTipOffsetPx: 0,
    hasCritOutline2px: false,
    normalScript: ORB_NORMAL,
    critScript: ORB_CRIT,
    grazeScript: ORB_GRAZE,
    whiffScript: ORB_WHIFF,
    backlashScript: SHARED_BACKLASH,
  },
];

export const WEAPONS_BY_ID: Readonly<Record<WeaponId, WeaponDefinition>> =
  WEAPONS.reduce<Record<WeaponId, WeaponDefinition>>(
    (acc, weapon) => {
      acc[weapon.id] = weapon;
      return acc;
    },
    {} as Record<WeaponId, WeaponDefinition>,
  );

export const WEAPON_ACTION_SCRIPTS: readonly ActionScript[] = [
  ...WEAPONS.flatMap((w) => [w.normalScript, w.critScript, w.grazeScript, w.whiffScript]),
  SHARED_BACKLASH,
  BOW_BACKLASH,
  DAGGERS_BACKLASH,
];

export const WEAPON_ACTION_REGISTRY: ReadonlyMap<string, ActionScript> =
  createActionRegistry(WEAPON_ACTION_SCRIPTS);

export function getWeaponById(id: WeaponId): WeaponDefinition {
  return WEAPONS_BY_ID[id];
}
