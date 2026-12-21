import { describe, expect, it } from 'vitest';
import {
  ALL_CLASS_IDS,
  ALL_STATUS_IDS,
  RELIC_IDS,
  WEAPON_IDS,
} from '../src/core/combat/combat_types.ts';
import { FUSION_PRIORITY_RECIPE } from '../src/core/combat/dot_tick.ts';
import { STATUS_DEFINITIONS } from '../src/core/combat/statuses.ts';
import { SeededRng } from '../src/core/rng.ts';
import { validateActionRegistry } from '../src/core/timing/action_schema.ts';
import { ALL_EDICT_IDS } from '../src/core/types.ts';
import {
  ARENA_FLOOR_Y,
  BIOMES,
  getBiomeForWave,
  getStairVectorForRealm,
} from '../src/data/biomes.ts';
import {
  ALL_CLASSES,
  BASE_CLASSES,
  CLASSES_BY_ID,
  HYBRID_CLASSES,
  buildClassWeaponSlots,
} from '../src/data/classes.ts';
import { EDICTS, EDICTS_BY_ID } from '../src/data/edicts.ts';
import {
  ALL_MOVE_PRIMITIVES,
  ENEMY_MOVE_ACTION_REGISTRY,
  ENEMY_MOVE_SCRIPTS,
} from '../src/data/enemies/move_primitives.ts';
import {
  computeRawCanonicalCurveStats,
  computeWaveCurveStats,
  createWaveEnemyStub,
  getEnemyRankForWave,
  getGuardStacksForWave,
} from '../src/data/enemies/scaling_curves.ts';
import { RELICS, RELICS_BY_ID } from '../src/data/relics.ts';
import {
  ALL_SIGILS,
  COVENANT_SETS,
  COVENANT_SIGILS,
  LEGENDARY_SIGILS,
  LONE_NON_LEGENDARY_SIGILS,
} from '../src/data/sigils.ts';
import { DOT_FUSION_CATALOG, STATUS_CATALOG } from '../src/data/statuses.ts';
import {
  WEAPONS,
  WEAPON_ACTION_REGISTRY,
  WEAPON_ACTION_SCRIPTS,
} from '../src/data/weapons.ts';

describe('catalog numeric parity against docs/CATALOG_NUMBERS.md', () => {
  it('matches all 15 playable classes (10 Base + 5 Shop Hybrids) 1:1', () => {
    expect(BASE_CLASSES).toHaveLength(10);
    expect(HYBRID_CLASSES).toHaveLength(5);
    expect(ALL_CLASSES).toHaveLength(15);
    expect(ALL_CLASSES.map((c) => c.id)).toEqual([...ALL_CLASS_IDS]);

    const expectedStats: Record<
      string,
      readonly [number, number, number, number, number, number, number]
    > = {
      vagrant_bladesman: [0, 105, 22, 108, 10, 8, 12],
      flagellant_reaver: [0, 118, 26, 96, 12, 8, 12],
      bastion_warden: [0, 135, 25, 90, 18, 12, 10],
      aether_lancer: [0, 104, 22, 106, 8, 12, 12],
      runefist_ascetic: [0, 110, 21, 110, 12, 12, 10],
      cinder_apostate: [0, 94, 25, 108, 6, 14, 12],
      sanguine_scribe: [0, 106, 19, 102, 8, 14, 10],
      gallows_marksman: [0, 96, 24, 106, 8, 8, 14],
      nightblade_calculist: [0, 90, 23, 116, 6, 8, 12],
      blight_astrologer: [0, 98, 23, 104, 6, 14, 12],
      spellblade_heretic: [350, 106, 22, 106, 10, 10, 8],
      gilded_cutthroat: [600, 96, 24, 112, 8, 10, 8],
      bloodforged_ravager: [900, 122, 25, 98, 14, 12, 6],
      vengeful_justiciar: [1200, 128, 24, 100, 14, 12, 6],
      void_architect: [1500, 102, 23, 106, 10, 12, 6],
    };

    for (const cls of ALL_CLASSES) {
      const exp = expectedStats[cls.id]!;
      expect([
        cls.costRg,
        cls.stats.hp,
        cls.stats.atk,
        cls.stats.spd,
        cls.stats.def,
        cls.stats.res,
        cls.stats.pen,
      ]).toEqual([...exp]);
      expect(cls.weapons).toHaveLength(cls.tier === 'BASE' ? 1 : 2);
      expect(buildClassWeaponSlots(cls)).toHaveLength(cls.weapons.length);
    }

    expect(CLASSES_BY_ID.runefist_ascetic.weapons[0]?.weaponId).toBe('gauntlets');
    expect(CLASSES_BY_ID.bloodforged_ravager.weapons[1]?.weaponId).toBe('gauntlets');
  });

  it('validates all 10 weapons (5 Melee incl. Gauntlets + 5 Ranged) and every .act ActionScript registry', () => {
    expect(WEAPONS).toHaveLength(10);
    expect(WEAPONS.map((w) => w.id)).toEqual([...WEAPON_IDS]);
    expect(WEAPONS.filter((w) => w.category === 'MELEE')).toHaveLength(5);
    expect(WEAPONS.filter((w) => w.category === 'RANGED')).toHaveLength(5);
    expect(WEAPONS.filter((w) => w.hasCritOutline2px).map((w) => w.id)).toEqual([
      'bow',
      'throwing_daggers',
    ]);

    const weaponValidation = validateActionRegistry(WEAPON_ACTION_SCRIPTS);
    expect(weaponValidation.valid).toBe(true);
    expect(weaponValidation.issues).toEqual([]);
    expect(WEAPON_ACTION_REGISTRY.size).toBe(WEAPON_ACTION_SCRIPTS.length);

    const enemyMoveValidation = validateActionRegistry(ENEMY_MOVE_SCRIPTS);
    expect(enemyMoveValidation.valid).toBe(true);
    expect(enemyMoveValidation.issues).toEqual([]);
    expect(ENEMY_MOVE_ACTION_REGISTRY.size).toBe(ENEMY_MOVE_SCRIPTS.length);
    expect(ALL_MOVE_PRIMITIVES.length).toBeGreaterThanOrEqual(12);
  });

  it('matches 12 Covenants (36 cards) + 42 [LONE] Sigils (30 non-Legendary + 12 Legendary)', () => {
    expect(COVENANT_SETS).toHaveLength(12);
    expect(COVENANT_SIGILS).toHaveLength(36);
    expect(LONE_NON_LEGENDARY_SIGILS).toHaveLength(30);
    expect(LEGENDARY_SIGILS).toHaveLength(12);
    expect(ALL_SIGILS).toHaveLength(78);
    expect(new Set(ALL_SIGILS.map((s) => s.id)).size).toBe(78);

    expect(LONE_NON_LEGENDARY_SIGILS.filter((s) => s.rarity === 'COMMON')).toHaveLength(10);
    expect(LONE_NON_LEGENDARY_SIGILS.filter((s) => s.rarity === 'UNCOMMON')).toHaveLength(9);
    expect(LONE_NON_LEGENDARY_SIGILS.filter((s) => s.rarity === 'RARE')).toHaveLength(7);
    expect(LONE_NON_LEGENDARY_SIGILS.filter((s) => s.rarity === 'EPIC')).toHaveLength(4);

    for (const setDef of COVENANT_SETS) {
      const pieces = COVENANT_SIGILS.filter((s) => s.covenantId === setDef.id);
      expect(pieces).toHaveLength(3);
      expect(pieces.map((p) => p.rarity)).toEqual(['COMMON', 'UNCOMMON', 'RARE']);
    }
  });

  it('matches all 15 Edicts, 6 Relics, 25 Statuses + 6 Fusions, and 8 Biomes', () => {
    expect(EDICTS).toHaveLength(15);
    expect(EDICTS.map((e) => e.id)).toEqual([...ALL_EDICT_IDS]);
    expect(EDICTS.filter((e) => e.scope === 'GENERAL')).toHaveLength(5);
    expect(EDICTS.filter((e) => e.scope === 'OVERWORLD')).toHaveLength(5);
    expect(EDICTS.filter((e) => e.scope === 'NETHERCORE')).toHaveLength(5);
    expect(EDICTS_BY_ID.blood_tithe.extraRgBonus).toBe(0.3);
    expect(EDICTS_BY_ID.blood_tithe.maxHpMult).toBe(0.8);

    expect(RELICS).toHaveLength(6);
    expect(RELICS.map((r) => r.id)).toEqual([...RELIC_IDS]);
    expect(RELICS_BY_ID.crown_of_stolen_hours.requiresKeepRunning).toBe(true);
    expect(RELICS_BY_ID.oracles_halting_seal.requiresKeepRunning).toBe(true);

    expect(STATUS_CATALOG).toHaveLength(25);
    expect(STATUS_CATALOG.map((s) => s.id)).toEqual([...ALL_STATUS_IDS]);
    for (const entry of STATUS_CATALOG) {
      const coreDef = STATUS_DEFINITIONS[entry.id];
      expect(entry.category).toBe(coreDef.category);
      expect(entry.defaultDurationTurns).toBe(coreDef.defaultDurationTurns);
      expect(entry.baseMaxStacks).toBe(coreDef.baseMaxStacks);
      expect(entry.covenantMaxStacks).toBe(coreDef.covenantMaxStacks);
    }

    expect(DOT_FUSION_CATALOG).toHaveLength(6);
    expect(DOT_FUSION_CATALOG.map((f) => f.id)).toEqual(
      FUSION_PRIORITY_RECIPE.map((r) => r.id),
    );

    expect(BIOMES).toHaveLength(8);
    expect(getStairVectorForRealm('OVERWORLD')).toBe('UP');
    expect(getStairVectorForRealm('NETHERCORE')).toBe('DOWN');
    expect(getBiomeForWave('OVERWORLD', 1).id).toBe('overworld_prison_cells');
    expect(getBiomeForWave('OVERWORLD', 15).id).toBe('overworld_castle_keep');
    expect(getBiomeForWave('OVERWORLD', 30).id).toBe('overworld_inquisition_sanctum');
    expect(getBiomeForWave('OVERWORLD', 31).id).toBe('overworld_spruce_forest');
    expect(getBiomeForWave('NETHERCORE', 1).id).toBe('nethercore_high_spire');
    expect(getBiomeForWave('NETHERCORE', 15).id).toBe('nethercore_mid_tower');
    expect(getBiomeForWave('NETHERCORE', 30).id).toBe('nethercore_tower_base');
    expect(getBiomeForWave('NETHERCORE', 31).id).toBe('nethercore_volcanic_mountains');
    for (const biome of BIOMES) {
      expect(biome.floorY).toBe(ARENA_FLOOR_Y);
    }
  });

  it('matches canonical Round 1-30 curve formulas, Guard stacks, and wave enemy stubs', () => {
    expect(computeRawCanonicalCurveStats(1)).toMatchObject({
      rank: 'REGULAR',
      maxHp: 172,
      atk: 15,
      def: 7,
      res: 7,
      guardStacks: 0,
    });
    expect(computeRawCanonicalCurveStats(5)).toMatchObject({
      rank: 'TITAN',
      maxHp: 808,
      atk: 25,
      def: 20,
      res: 20,
      guardStacks: 3,
    });
    expect(computeRawCanonicalCurveStats(10)).toMatchObject({
      rank: 'CHAMPION',
      maxHp: 2005,
      atk: 37,
      def: 33,
      res: 33,
      guardStacks: 6,
    });
    expect(computeRawCanonicalCurveStats(20)).toMatchObject({
      rank: 'CHAMPION',
      maxHp: 4142,
      atk: 52,
      def: 49,
      res: 49,
      guardStacks: 8,
    });
    expect(computeRawCanonicalCurveStats(30)).toMatchObject({
      rank: 'PINNACLE',
      maxHp: 4400,
      atk: 68,
      def: 62,
      res: 62,
      spd: 102,
      guardStacks: 10,
    });

    expect(getEnemyRankForWave(15)).toBe('TITAN');
    expect(getGuardStacksForWave(15)).toBe(4);
    expect(getGuardStacksForWave(25)).toBe(4);

    const scaledPinnacle = computeWaveCurveStats(30);
    expect(scaledPinnacle.def).toBeGreaterThanOrEqual(22);
    expect(scaledPinnacle.def).toBeLessThanOrEqual(28);
    expect(scaledPinnacle.res).toBe(scaledPinnacle.def);

    const rng = new SeededRng(9090);
    for (const wave of [1, 5, 10, 20, 30, 31, 60, 90]) {
      const stub = createWaveEnemyStub(wave, 'OVERWORLD', rng);
      expect(stub.maxHp).toBeGreaterThan(0);
      expect(stub.atk).toBeGreaterThan(0);
      expect(stub.movePool.length).toBeGreaterThanOrEqual(3);
    }
  });
});
