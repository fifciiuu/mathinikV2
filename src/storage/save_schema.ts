import {
  ALL_STATUS_IDS,
  BASE_CLASS_IDS,
  type CombatantRole,
  type DifficultyId,
  type RealmId,
  type StatusId,
} from '../core/types.ts';

export { BASE_CLASS_IDS, type DifficultyId, type RealmId };

export const DB_NAME = 'mathinik_v2_db';
export const SCHEMA_VERSION = 1 as const;
export const PROFILE_STORE = 'profile' as const;
export const ACTIVE_RUN_STORE = 'activeRun' as const;
export const CURRENT_RECORD_KEY = 'current' as const;

export type StoreName = typeof PROFILE_STORE | typeof ACTIVE_RUN_STORE;
export type RunCheckpointKind =
  | 'WAVE_VICTORY'
  | 'CORRIDOR_ENTRY'
  | 'TURN_BOUNDARY';

export interface LoadoutSnapshot {
  classId: string;
  realm: RealmId;
  difficulty: DifficultyId;
  edictIds: string[];
}

export interface UserSettings {
  master: number;
  music: number;
  sfx: number;
  masterMuted: boolean;
  musicMuted: boolean;
  sfxMuted: boolean;
  screenShake: boolean;
  impactFlash: boolean;
  particles: boolean;
}

export interface RealmLedgerStats {
  runsStarted: number;
  runsEscaped: number;
  highestWave: number;
  totalSolved: number;
  totalCrits: number;
  totalNormals: number;
  totalGrazes: number;
  totalWhiffs: number;
  totalBacklashes: number;
  bestCombo: number;
  totalDamageDealt: number;
  totalRunicGoldEarned: number;
}

export interface LifetimeStats {
  overworld: RealmLedgerStats;
  nethercore: RealmLedgerStats;
}

export interface ProfileRecord {
  schemaVersion: typeof SCHEMA_VERSION;
  username: string;
  runicGold: number;
  unlockedClassIds: string[];
  seenIntroOverworld: boolean;
  seenIntroNethercore: boolean;
  seenBossIntros: Record<string, boolean>;
  encounteredEnemies: string[];
  vanquishedEnemies: string[];
  lastLoadout: LoadoutSnapshot;
  settings: UserSettings;
  stats: LifetimeStats;
}

export interface SerializedStatusEntry {
  id: StatusId;
  stacks: number;
  remainingTurns: number;
  sourceAtk: number;
  sourceRole: CombatantRole;
  flatDamagePerStack: number;
  hasCovenant: boolean;
}

export interface SerializedCombatantSnapshot {
  id: string;
  hp: number;
  maxHp: number;
  shield: number;
  tempo: number;
  guard: number;
  guardStacks: number;
  maxGuardStacks: number;
  staggered: boolean;
  pendingGuardRefill: boolean;
  agility: number;
  combo: number;
  cleanSolveCount: number;
  activeWeaponSlot: 0 | 1;
  previousWeaponSlot: 0 | 1;
  consecutiveWeaponTurns: number;
  switchedWeaponThisTurn: boolean;
  hardCcCooldownTurns: number;
  momentumStacks: number;
  bulwarkPrimed: boolean;
  temperedMarrowBonus: number;
  axiomTriangles: number;
  invulnerableTurns: number;
  lastMoveId: string | null;
  ultimateCounter: number;
  chargingUltimate: boolean;
  crownUsed: boolean;
  haltingSealUsed: boolean;
  lastRitesCharges: number;
  lastRitesSpent: boolean;
  crucibleUsed: boolean;
  ownedSigils: Record<string, number>;
  battleStartShield: number;
  battleStartAgility: number;
  shieldGainPct: number;
  dodgeCapBonus: number;
  critLifestealRatio: number;
  extraCritWindow: number;
  extraHeresyChance: number;
  archHeresyChance: number;
  cleanSolveStreak: number;
  playerTurnCount: number;
  cinderVesselStored: number;
  quicksilverNextSolveBonus: boolean;
  rerolledThisTurn: boolean;
  crucibleDmgTurns: number;
  waveStartHooksApplied: boolean;
  goldenWardHits: number;
  statuses: SerializedStatusEntry[];
}

export interface PendingDraftSnapshot {
  sigilIds: string[];
  remainingRedraws: number;
  pendingRelicIds: string[] | null;
}

export interface ActiveRunRecord {
  schemaVersion: typeof SCHEMA_VERSION;
  checkpointKind: RunCheckpointKind;
  savedAtMs: number;
  realm: RealmId;
  difficulty: DifficultyId;
  classId: string;
  edictIds: string[];
  wave: number;
  isEndless: boolean;
  turnNumber: number;
  rngState: number;
  runicGoldEarned: number;
  sigilIds: string[];
  ownedSigils: Record<string, number>;
  relicIds: string[];
  remainingRedraws: number;
  activeVerbs: {
    rerolls: number;
    skips: number;
  };
  maxRerolls: number;
  maxSkips: number;
  activeActorId: string | null;
  lastActorId: string | null;
  consecutiveActorTurns: number;
  queuedBonusTurnActorId: string | null;
  previousTurnWasHeresy: boolean;
  lockedProblemSeed: number | null;
  problemHistoryKeys: string[];
  hero: SerializedCombatantSnapshot;
  enemy: SerializedCombatantSnapshot | null;
  pendingDraft: PendingDraftSnapshot | null;
}

const VALID_REALMS = new Set<string>(['OVERWORLD', 'NETHERCORE']);
const VALID_DIFFICULTIES = new Set<string>(['EASY', 'MEDIUM', 'HARD', 'NIGHTMARE']);
const VALID_CHECKPOINTS = new Set<string>([
  'WAVE_VICTORY',
  'CORRIDOR_ENTRY',
  'TURN_BOUNDARY',
]);
const VALID_ROLES = new Set<string>(['HERO', 'PURSUER']);
const VALID_STATUS_IDS = new Set<string>(ALL_STATUS_IDS);

export function createEmptyRealmStats(): RealmLedgerStats {
  return {
    runsStarted: 0,
    runsEscaped: 0,
    highestWave: 0,
    totalSolved: 0,
    totalCrits: 0,
    totalNormals: 0,
    totalGrazes: 0,
    totalWhiffs: 0,
    totalBacklashes: 0,
    bestCombo: 0,
    totalDamageDealt: 0,
    totalRunicGoldEarned: 0,
  };
}

export function createDefaultProfile(): ProfileRecord {
  return {
    schemaVersion: SCHEMA_VERSION,
    username: 'Heretic',
    runicGold: 0,
    unlockedClassIds: [...BASE_CLASS_IDS],
    seenIntroOverworld: false,
    seenIntroNethercore: false,
    seenBossIntros: {},
    encounteredEnemies: [],
    vanquishedEnemies: [],
    lastLoadout: {
      classId: 'vagrant_bladesman',
      realm: 'OVERWORLD',
      difficulty: 'MEDIUM',
      edictIds: [],
    },
    settings: {
      master: 0.8,
      music: 0.6,
      sfx: 0.85,
      masterMuted: false,
      musicMuted: false,
      sfxMuted: false,
      screenShake: true,
      impactFlash: true,
      particles: true,
    },
    stats: {
      overworld: createEmptyRealmStats(),
      nethercore: createEmptyRealmStats(),
    },
  };
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function isFiniteNonNegative(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isUnitFloat(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

function isNullableString(v: unknown): v is string | null {
  return v === null || (typeof v === 'string' && v.length > 0);
}

function isBooleanRecord(v: unknown): v is Record<string, boolean> {
  if (!isPlainObject(v)) return false;
  return Object.values(v).every((item) => typeof item === 'boolean');
}

function isOwnedSigilMapRecord(v: unknown): v is Record<string, number> {
  if (!isPlainObject(v)) return false;
  return Object.entries(v).every(
    ([key, val]) => key.length > 0 && isNonNegativeInt(val) && val > 0,
  );
}

function sigilIdsMatchOwnedMap(
  sigilIds: readonly string[],
  ownedSigils: Readonly<Record<string, number>>,
): boolean {
  const counts = new Map<string, number>();
  for (const id of sigilIds) {
    if (id.length === 0) return false;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const ownedEntries = Object.entries(ownedSigils);
  if (counts.size !== ownedEntries.length) return false;
  for (const [id, expectedCount] of ownedEntries) {
    if (counts.get(id) !== expectedCount) return false;
  }
  return true;
}

function isRealmLedgerStats(v: unknown): v is RealmLedgerStats {
  if (!isPlainObject(v)) return false;
  return (
    isNonNegativeInt(v['runsStarted']) &&
    isNonNegativeInt(v['runsEscaped']) &&
    isNonNegativeInt(v['highestWave']) &&
    isNonNegativeInt(v['totalSolved']) &&
    isNonNegativeInt(v['totalCrits']) &&
    isNonNegativeInt(v['totalNormals']) &&
    isNonNegativeInt(v['totalGrazes']) &&
    isNonNegativeInt(v['totalWhiffs']) &&
    isNonNegativeInt(v['totalBacklashes']) &&
    isNonNegativeInt(v['bestCombo']) &&
    isNonNegativeInt(v['totalDamageDealt']) &&
    isNonNegativeInt(v['totalRunicGoldEarned'])
  );
}

export function isValidProfileRecord(v: unknown): v is ProfileRecord {
  if (!isPlainObject(v)) return false;
  if (v['schemaVersion'] !== SCHEMA_VERSION) return false;
  if (typeof v['username'] !== 'string' || v['username'].trim().length === 0) return false;
  if (!isNonNegativeInt(v['runicGold'])) return false;
  if (!isStringArray(v['unlockedClassIds'])) return false;
  if (typeof v['seenIntroOverworld'] !== 'boolean') return false;
  if (typeof v['seenIntroNethercore'] !== 'boolean') return false;
  if (!isBooleanRecord(v['seenBossIntros'])) return false;
  if (!isStringArray(v['encounteredEnemies'])) return false;
  if (!isStringArray(v['vanquishedEnemies'])) return false;

  const loadout = v['lastLoadout'];
  if (!isPlainObject(loadout)) return false;
  if (typeof loadout['classId'] !== 'string' || loadout['classId'].length === 0) return false;
  if (typeof loadout['realm'] !== 'string' || !VALID_REALMS.has(loadout['realm'])) return false;
  if (
    typeof loadout['difficulty'] !== 'string' ||
    !VALID_DIFFICULTIES.has(loadout['difficulty'])
  ) {
    return false;
  }
  if (!isStringArray(loadout['edictIds'])) return false;

  const settings = v['settings'];
  if (!isPlainObject(settings)) return false;
  if (
    !isUnitFloat(settings['master']) ||
    !isUnitFloat(settings['music']) ||
    !isUnitFloat(settings['sfx']) ||
    typeof settings['masterMuted'] !== 'boolean' ||
    typeof settings['musicMuted'] !== 'boolean' ||
    typeof settings['sfxMuted'] !== 'boolean' ||
    typeof settings['screenShake'] !== 'boolean' ||
    typeof settings['impactFlash'] !== 'boolean' ||
    typeof settings['particles'] !== 'boolean'
  ) {
    return false;
  }

  const stats = v['stats'];
  if (!isPlainObject(stats)) return false;
  return isRealmLedgerStats(stats['overworld']) && isRealmLedgerStats(stats['nethercore']);
}

function isSerializedStatusEntry(v: unknown): v is SerializedStatusEntry {
  if (!isPlainObject(v)) return false;
  return (
    typeof v['id'] === 'string' &&
    VALID_STATUS_IDS.has(v['id']) &&
    isNonNegativeInt(v['stacks']) &&
    isNonNegativeInt(v['remainingTurns']) &&
    isFiniteNonNegative(v['sourceAtk']) &&
    typeof v['sourceRole'] === 'string' &&
    VALID_ROLES.has(v['sourceRole']) &&
    isFiniteNonNegative(v['flatDamagePerStack']) &&
    typeof v['hasCovenant'] === 'boolean'
  );
}

function isSerializedCombatantSnapshot(v: unknown): v is SerializedCombatantSnapshot {
  if (!isPlainObject(v)) return false;
  if (typeof v['id'] !== 'string' || v['id'].length === 0) return false;
  if (!isNonNegativeInt(v['hp']) || !isNonNegativeInt(v['maxHp']) || v['maxHp'] < 1) return false;
  if (!isNonNegativeInt(v['shield']) || !isFiniteNonNegative(v['tempo'])) return false;
  if (
    !isNonNegativeInt(v['guard']) ||
    !isNonNegativeInt(v['guardStacks']) ||
    !isNonNegativeInt(v['maxGuardStacks']) ||
    v['guardStacks'] > v['maxGuardStacks']
  ) {
    return false;
  }
  if (typeof v['staggered'] !== 'boolean' || typeof v['pendingGuardRefill'] !== 'boolean') {
    return false;
  }
  if (!isNonNegativeInt(v['agility']) || !isNonNegativeInt(v['combo'])) return false;
  if (!isNonNegativeInt(v['cleanSolveCount'])) return false;
  if (v['activeWeaponSlot'] !== 0 && v['activeWeaponSlot'] !== 1) return false;
  if (v['previousWeaponSlot'] !== 0 && v['previousWeaponSlot'] !== 1) return false;
  if (!isNonNegativeInt(v['consecutiveWeaponTurns'])) return false;
  if (typeof v['switchedWeaponThisTurn'] !== 'boolean') return false;
  if (!isNonNegativeInt(v['hardCcCooldownTurns'])) return false;
  if (!isNonNegativeInt(v['momentumStacks']) || typeof v['bulwarkPrimed'] !== 'boolean') {
    return false;
  }
  if (!isNonNegativeInt(v['temperedMarrowBonus']) || !isNonNegativeInt(v['axiomTriangles'])) {
    return false;
  }
  if (!isNonNegativeInt(v['invulnerableTurns']) || !isNullableString(v['lastMoveId'])) {
    return false;
  }
  if (!isNonNegativeInt(v['ultimateCounter']) || typeof v['chargingUltimate'] !== 'boolean') {
    return false;
  }
  if (
    typeof v['crownUsed'] !== 'boolean' ||
    typeof v['haltingSealUsed'] !== 'boolean' ||
    !isNonNegativeInt(v['lastRitesCharges']) ||
    typeof v['lastRitesSpent'] !== 'boolean' ||
    typeof v['crucibleUsed'] !== 'boolean'
  ) {
    return false;
  }
  if (!isOwnedSigilMapRecord(v['ownedSigils'])) return false;
  if (
    !isNonNegativeInt(v['battleStartShield']) ||
    !isNonNegativeInt(v['battleStartAgility']) ||
    !isFiniteNonNegative(v['shieldGainPct']) ||
    !isFiniteNonNegative(v['dodgeCapBonus']) ||
    !isFiniteNonNegative(v['critLifestealRatio']) ||
    !isFiniteNonNegative(v['extraCritWindow']) ||
    !isFiniteNonNegative(v['extraHeresyChance']) ||
    !isFiniteNonNegative(v['archHeresyChance']) ||
    !isNonNegativeInt(v['cleanSolveStreak']) ||
    !isNonNegativeInt(v['playerTurnCount']) ||
    !isNonNegativeInt(v['cinderVesselStored']) ||
    typeof v['quicksilverNextSolveBonus'] !== 'boolean' ||
    typeof v['rerolledThisTurn'] !== 'boolean' ||
    !isNonNegativeInt(v['crucibleDmgTurns']) ||
    typeof v['waveStartHooksApplied'] !== 'boolean' ||
    !isNonNegativeInt(v['goldenWardHits'])
  ) {
    return false;
  }
  return Array.isArray(v['statuses']) && v['statuses'].every(isSerializedStatusEntry);
}

function isPendingDraftSnapshot(v: unknown): v is PendingDraftSnapshot {
  if (!isPlainObject(v)) return false;
  if (!isStringArray(v['sigilIds']) || !isNonNegativeInt(v['remainingRedraws'])) return false;
  const relics = v['pendingRelicIds'];
  return relics === null || isStringArray(relics);
}

export function isValidActiveRunRecord(v: unknown): v is ActiveRunRecord {
  if (!isPlainObject(v)) return false;
  if (v['schemaVersion'] !== SCHEMA_VERSION) return false;
  if (typeof v['checkpointKind'] !== 'string' || !VALID_CHECKPOINTS.has(v['checkpointKind'])) {
    return false;
  }
  if (!isFiniteNonNegative(v['savedAtMs'])) return false;
  if (typeof v['realm'] !== 'string' || !VALID_REALMS.has(v['realm'])) return false;
  if (typeof v['difficulty'] !== 'string' || !VALID_DIFFICULTIES.has(v['difficulty'])) {
    return false;
  }
  if (typeof v['classId'] !== 'string' || v['classId'].length === 0) return false;
  if (!isStringArray(v['edictIds'])) return false;
  if (!isNonNegativeInt(v['wave']) || v['wave'] < 1) return false;
  if (typeof v['isEndless'] !== 'boolean' || !isNonNegativeInt(v['turnNumber'])) return false;
  if (typeof v['rngState'] !== 'number' || !Number.isFinite(v['rngState'])) return false;
  if (!isNonNegativeInt(v['runicGoldEarned'])) return false;
  if (!isStringArray(v['sigilIds']) || !isOwnedSigilMapRecord(v['ownedSigils'])) return false;
  if (!sigilIdsMatchOwnedMap(v['sigilIds'], v['ownedSigils'])) return false;
  if (!isStringArray(v['relicIds']) || !isNonNegativeInt(v['remainingRedraws'])) return false;

  const verbs = v['activeVerbs'];
  if (!isPlainObject(verbs)) return false;
  if (!isNonNegativeInt(verbs['rerolls']) || !isNonNegativeInt(verbs['skips'])) return false;
  if (!isNonNegativeInt(v['maxRerolls']) || !isNonNegativeInt(v['maxSkips'])) return false;
  if (!isNullableString(v['activeActorId']) || !isNullableString(v['lastActorId'])) return false;
  if (!isNonNegativeInt(v['consecutiveActorTurns'])) return false;
  if (!isNullableString(v['queuedBonusTurnActorId'])) return false;
  if (typeof v['previousTurnWasHeresy'] !== 'boolean') return false;

  const seed = v['lockedProblemSeed'];
  if (seed !== null && (typeof seed !== 'number' || !Number.isFinite(seed))) return false;
  if (!isStringArray(v['problemHistoryKeys'])) return false;
  if (!isSerializedCombatantSnapshot(v['hero'])) return false;
  if (v['enemy'] !== null && !isSerializedCombatantSnapshot(v['enemy'])) return false;
  if (v['pendingDraft'] !== null && !isPendingDraftSnapshot(v['pendingDraft'])) return false;
  return true;
}
