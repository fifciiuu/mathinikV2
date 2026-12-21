import type { RealmId } from '../core/types.ts';

export const LOGICAL_ARENA_WIDTH = 480;
export const LOGICAL_ARENA_HEIGHT = 270;
export const ARENA_FLOOR_Y = 216;

export type BiomeStage = 1 | 2 | 3 | 'ENDLESS';
export type StairVector = 'UP' | 'DOWN';

export const BIOME_IDS = [
  'overworld_prison_cells',
  'overworld_castle_keep',
  'overworld_inquisition_sanctum',
  'overworld_spruce_forest',
  'nethercore_high_spire',
  'nethercore_mid_tower',
  'nethercore_tower_base',
  'nethercore_volcanic_mountains',
] as const;

export type BiomeId = (typeof BIOME_IDS)[number];

export interface BiomePalette {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly farWall: string;
  readonly midArch: string;
  readonly floorBase: string;
  readonly floorAccent: string;
  readonly rimLight: string;
  readonly torchGlow: string;
  readonly fogTint: string;
}

export interface ParallaxLayerConfig {
  readonly id: string;
  readonly speedFactor: number;
  readonly repeatWidthPx: number;
}

export interface BiomeDefinition {
  readonly id: BiomeId;
  readonly name: string;
  readonly realm: RealmId;
  readonly stage: BiomeStage;
  readonly waveRange: readonly [number, number] | null;
  readonly stairVector: StairVector;
  readonly outroLandmarkName: string;
  readonly floorY: number;
  readonly palette: BiomePalette;
  readonly parallaxLayers: readonly ParallaxLayerConfig[];
  readonly ambientParticleKind: 'dust' | 'ember' | 'ash' | 'rune_mote' | 'pine_mist';
}

export const BIOMES: readonly BiomeDefinition[] = [
  {
    id: 'overworld_prison_cells',
    name: 'Prison Cells',
    realm: 'OVERWORLD',
    stage: 1,
    waveRange: [1, 10],
    stairVector: 'UP',
    outroLandmarkName: 'Citadel Gates',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#0d0c14',
      skyBottom: '#1a1826',
      farWall: '#222030',
      midArch: '#2f2c3f',
      floorBase: '#27232c',
      floorAccent: '#3d3745',
      rimLight: '#d9a45b',
      torchGlow: '#ff9b42',
      fogTint: '#14121d',
    },
    parallaxLayers: [
      { id: 'far_bars', speedFactor: 0.25, repeatWidthPx: 160 },
      { id: 'mid_cells', speedFactor: 0.55, repeatWidthPx: 240 },
      { id: 'floor_stones', speedFactor: 1.0, repeatWidthPx: 96 },
    ],
    ambientParticleKind: 'dust',
  },
  {
    id: 'overworld_castle_keep',
    name: 'Castle Keep',
    realm: 'OVERWORLD',
    stage: 2,
    waveRange: [11, 20],
    stairVector: 'UP',
    outroLandmarkName: 'Citadel Gates',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#12111d',
      skyBottom: '#241e30',
      farWall: '#2e273a',
      midArch: '#40364f',
      floorBase: '#2d2835',
      floorAccent: '#484056',
      rimLight: '#e3b868',
      torchGlow: '#ffad52',
      fogTint: '#1b1624',
    },
    parallaxLayers: [
      { id: 'far_banners', speedFactor: 0.25, repeatWidthPx: 192 },
      { id: 'mid_pillars', speedFactor: 0.55, repeatWidthPx: 240 },
      { id: 'floor_flagstone', speedFactor: 1.0, repeatWidthPx: 96 },
    ],
    ambientParticleKind: 'ember',
  },
  {
    id: 'overworld_inquisition_sanctum',
    name: 'Grand Inquisition Sanctum',
    realm: 'OVERWORLD',
    stage: 3,
    waveRange: [21, 30],
    stairVector: 'UP',
    outroLandmarkName: 'Citadel Gates',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#170d14',
      skyBottom: '#2c1621',
      farWall: '#3b1d2b',
      midArch: '#522938',
      floorBase: '#2b1e27',
      floorAccent: '#5c3c48',
      rimLight: '#f4c974',
      torchGlow: '#ff7d3b',
      fogTint: '#201019',
    },
    parallaxLayers: [
      { id: 'far_stained_glass', speedFactor: 0.2, repeatWidthPx: 240 },
      { id: 'mid_cathedral_ribs', speedFactor: 0.55, repeatWidthPx: 240 },
      { id: 'floor_sanctum_marble', speedFactor: 1.0, repeatWidthPx: 120 },
    ],
    ambientParticleKind: 'ember',
  },
  {
    id: 'overworld_spruce_forest',
    name: 'Spruce Forest',
    realm: 'OVERWORLD',
    stage: 'ENDLESS',
    waveRange: null,
    stairVector: 'UP',
    outroLandmarkName: 'Citadel Gates',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#091119',
      skyBottom: '#152630',
      farWall: '#192f2d',
      midArch: '#233d36',
      floorBase: '#1d261f',
      floorAccent: '#334232',
      rimLight: '#9ec4d4',
      torchGlow: '#e8b964',
      fogTint: '#111e24',
    },
    parallaxLayers: [
      { id: 'far_spruce_ridge', speedFactor: 0.2, repeatWidthPx: 240 },
      { id: 'mid_spruce_trunks', speedFactor: 0.5, repeatWidthPx: 192 },
      { id: 'floor_forest_road', speedFactor: 1.0, repeatWidthPx: 96 },
    ],
    ambientParticleKind: 'pine_mist',
  },
  {
    id: 'nethercore_high_spire',
    name: 'High Spire',
    realm: 'NETHERCORE',
    stage: 1,
    waveRange: [1, 10],
    stairVector: 'DOWN',
    outroLandmarkName: 'Tower Doors',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#070b18',
      skyBottom: '#101d38',
      farWall: '#16284a',
      midArch: '#1f3661',
      floorBase: '#17233b',
      floorAccent: '#2b4470',
      rimLight: '#66c7f4',
      torchGlow: '#4ea8de',
      fogTint: '#0b1429',
    },
    parallaxLayers: [
      { id: 'far_spire_runes', speedFactor: 0.25, repeatWidthPx: 192 },
      { id: 'mid_obsidian_arches', speedFactor: 0.55, repeatWidthPx: 240 },
      { id: 'floor_slate_tile', speedFactor: 1.0, repeatWidthPx: 96 },
    ],
    ambientParticleKind: 'rune_mote',
  },
  {
    id: 'nethercore_mid_tower',
    name: 'Mid Tower',
    realm: 'NETHERCORE',
    stage: 2,
    waveRange: [11, 20],
    stairVector: 'DOWN',
    outroLandmarkName: 'Tower Doors',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#14080d',
      skyBottom: '#2d111a',
      farWall: '#3f1722',
      midArch: '#57202e',
      floorBase: '#2a141b',
      floorAccent: '#4f2430',
      rimLight: '#ff758f',
      torchGlow: '#f94144',
      fogTint: '#1f0b12',
    },
    parallaxLayers: [
      { id: 'far_crimson_conduits', speedFactor: 0.25, repeatWidthPx: 192 },
      { id: 'mid_brass_buttress', speedFactor: 0.55, repeatWidthPx: 240 },
      { id: 'floor_iron_grate', speedFactor: 1.0, repeatWidthPx: 96 },
    ],
    ambientParticleKind: 'ember',
  },
  {
    id: 'nethercore_tower_base',
    name: 'Tower Base',
    realm: 'NETHERCORE',
    stage: 3,
    waveRange: [21, 30],
    stairVector: 'DOWN',
    outroLandmarkName: 'Tower Doors',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#0e0717',
      skyBottom: '#211136',
      farWall: '#30194d',
      midArch: '#43236b',
      floorBase: '#20132e',
      floorAccent: '#3d2559',
      rimLight: '#c77dff',
      torchGlow: '#9d4edd',
      fogTint: '#170b26',
    },
    parallaxLayers: [
      { id: 'far_void_monoliths', speedFactor: 0.2, repeatWidthPx: 240 },
      { id: 'mid_amethyst_vaults', speedFactor: 0.55, repeatWidthPx: 240 },
      { id: 'floor_runed_basalt', speedFactor: 1.0, repeatWidthPx: 120 },
    ],
    ambientParticleKind: 'rune_mote',
  },
  {
    id: 'nethercore_volcanic_mountains',
    name: 'Volcanic Mountains',
    realm: 'NETHERCORE',
    stage: 'ENDLESS',
    waveRange: null,
    stairVector: 'DOWN',
    outroLandmarkName: 'Tower Doors',
    floorY: ARENA_FLOOR_Y,
    palette: {
      skyTop: '#14090a',
      skyBottom: '#2e1312',
      farWall: '#3d1b18',
      midArch: '#52251f',
      floorBase: '#241817',
      floorAccent: '#4a2b25',
      rimLight: '#ff9f43',
      torchGlow: '#ff5722',
      fogTint: '#1c0d0c',
    },
    parallaxLayers: [
      { id: 'far_caldera_peaks', speedFactor: 0.2, repeatWidthPx: 240 },
      { id: 'mid_basalt_crags', speedFactor: 0.5, repeatWidthPx: 192 },
      { id: 'floor_cinder_trail', speedFactor: 1.0, repeatWidthPx: 96 },
    ],
    ambientParticleKind: 'ash',
  },
];

export const BIOMES_BY_ID: Readonly<Record<BiomeId, BiomeDefinition>> =
  BIOMES.reduce<Record<BiomeId, BiomeDefinition>>(
    (acc, biome) => {
      acc[biome.id] = biome;
      return acc;
    },
    {} as Record<BiomeId, BiomeDefinition>,
  );

export function getBiomeForWave(
  realm: RealmId,
  wave: number,
  isEndless = wave > 30,
): BiomeDefinition {
  if (isEndless || wave > 30) {
    return realm === 'OVERWORLD'
      ? BIOMES_BY_ID.overworld_spruce_forest
      : BIOMES_BY_ID.nethercore_volcanic_mountains;
  }
  const stage: 1 | 2 | 3 = wave <= 10 ? 1 : wave <= 20 ? 2 : 3;
  if (realm === 'OVERWORLD') {
    if (stage === 1) return BIOMES_BY_ID.overworld_prison_cells;
    if (stage === 2) return BIOMES_BY_ID.overworld_castle_keep;
    return BIOMES_BY_ID.overworld_inquisition_sanctum;
  }
  if (stage === 1) return BIOMES_BY_ID.nethercore_high_spire;
  if (stage === 2) return BIOMES_BY_ID.nethercore_mid_tower;
  return BIOMES_BY_ID.nethercore_tower_base;
}

export function getStairVectorForRealm(realm: RealmId): StairVector {
  return realm === 'OVERWORLD' ? 'UP' : 'DOWN';
}
