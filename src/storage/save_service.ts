export const DB_NAME = 'mathinik_v2_db';
export const SCHEMA_VERSION = 1 as const;
export const PROFILE_STORE = 'profile' as const;
export const ACTIVE_RUN_STORE = 'activeRun' as const;
export const CURRENT_RECORD_KEY = 'current' as const;

export type StoreName = typeof PROFILE_STORE | typeof ACTIVE_RUN_STORE;
export type RealmId = 'OVERWORLD' | 'NETHERCORE';
export type DifficultyId = 'EASY' | 'MEDIUM' | 'HARD' | 'NIGHTMARE';
export type RunCheckpointKind =
  | 'WAVE_VICTORY'
  | 'CORRIDOR_ENTRY'
  | 'TURN_BOUNDARY';

export const BASE_CLASS_IDS = [
  'vagrant_bladesman',
  'flagellant_reaver',
  'bastion_warden',
  'aether_lancer',
  'runefist_ascetic',
  'cinder_apostate',
  'sanguine_scribe',
  'gallows_marksman',
  'nightblade_calculist',
  'blight_astrologer',
] as const;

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
  id: string;
  stacks: number;
  remainingTurns: number;
}

export interface SerializedCombatantSnapshot {
  id: string;
  hp: number;
  maxHp: number;
  shield: number;
  tempo: number;
  guard: number;
  guardStacks: number;
  staggered: boolean;
  agility: number;
  combo: number;
  activeWeaponSlot: 0 | 1;
  consecutiveWeaponTurns: number;
  ultimateCounter: number;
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
  relicIds: string[];
  remainingRedraws: number;
  activeVerbs: {
    rerolls: number;
    skips: number;
  };
  lockedProblemSeed: number | null;
  problemHistoryKeys: string[];
  hero: SerializedCombatantSnapshot;
  enemy: SerializedCombatantSnapshot | null;
  pendingDraft: PendingDraftSnapshot | null;
}

export interface CorruptionBackupEnvelope {
  backedUpAtMs: number;
  storeName: StoreName;
  reason: string;
  raw: unknown;
}

export interface StorageStatus {
  mode: 'indexeddb' | 'memory';
  fallbackReason: string | null;
  lastBackupKeys: string[];
}

export interface SaveServiceOptions {
  idbFactory?: IDBFactory | null;
  now?: () => number;
}

const VALID_REALMS = new Set<string>(['OVERWORLD', 'NETHERCORE']);
const VALID_DIFFICULTIES = new Set<string>(['EASY', 'MEDIUM', 'HARD', 'NIGHTMARE']);
const VALID_CHECKPOINTS = new Set<string>([
  'WAVE_VICTORY',
  'CORRIDOR_ENTRY',
  'TURN_BOUNDARY',
]);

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

function isPlainObject(v: unknown): v is Record<string, unknown> {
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

function isBooleanRecord(v: unknown): v is Record<string, boolean> {
  if (!isPlainObject(v)) return false;
  return Object.values(v).every((item) => typeof item === 'boolean');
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
    v['id'].length > 0 &&
    isNonNegativeInt(v['stacks']) &&
    isNonNegativeInt(v['remainingTurns'])
  );
}

function isSerializedCombatantSnapshot(v: unknown): v is SerializedCombatantSnapshot {
  if (!isPlainObject(v)) return false;
  if (typeof v['id'] !== 'string' || v['id'].length === 0) return false;
  if (!isNonNegativeInt(v['hp'])) return false;
  if (!isNonNegativeInt(v['maxHp']) || v['maxHp'] < 1) return false;
  if (!isNonNegativeInt(v['shield'])) return false;
  if (!isFiniteNonNegative(v['tempo'])) return false;
  if (!isNonNegativeInt(v['guard'])) return false;
  if (!isNonNegativeInt(v['guardStacks'])) return false;
  if (typeof v['staggered'] !== 'boolean') return false;
  if (!isNonNegativeInt(v['agility'])) return false;
  if (!isNonNegativeInt(v['combo'])) return false;
  if (v['activeWeaponSlot'] !== 0 && v['activeWeaponSlot'] !== 1) return false;
  if (!isNonNegativeInt(v['consecutiveWeaponTurns'])) return false;
  if (!isNonNegativeInt(v['ultimateCounter'])) return false;
  if (!Array.isArray(v['statuses']) || !v['statuses'].every(isSerializedStatusEntry)) {
    return false;
  }
  return true;
}

function isPendingDraftSnapshot(v: unknown): v is PendingDraftSnapshot {
  if (!isPlainObject(v)) return false;
  if (!isStringArray(v['sigilIds'])) return false;
  if (!isNonNegativeInt(v['remainingRedraws'])) return false;
  const relics = v['pendingRelicIds'];
  if (relics !== null && !isStringArray(relics)) return false;
  return true;
}

export function isValidActiveRunRecord(v: unknown): v is ActiveRunRecord {
  if (!isPlainObject(v)) return false;
  if (v['schemaVersion'] !== SCHEMA_VERSION) return false;
  if (
    typeof v['checkpointKind'] !== 'string' ||
    !VALID_CHECKPOINTS.has(v['checkpointKind'])
  ) {
    return false;
  }
  if (!isFiniteNonNegative(v['savedAtMs'])) return false;
  if (typeof v['realm'] !== 'string' || !VALID_REALMS.has(v['realm'])) return false;
  if (
    typeof v['difficulty'] !== 'string' ||
    !VALID_DIFFICULTIES.has(v['difficulty'])
  ) {
    return false;
  }
  if (typeof v['classId'] !== 'string' || v['classId'].length === 0) return false;
  if (!isStringArray(v['edictIds'])) return false;
  if (!isNonNegativeInt(v['wave']) || v['wave'] < 1) return false;
  if (typeof v['isEndless'] !== 'boolean') return false;
  if (!isNonNegativeInt(v['turnNumber'])) return false;
  if (typeof v['rngState'] !== 'number' || !Number.isFinite(v['rngState'])) return false;
  if (!isNonNegativeInt(v['runicGoldEarned'])) return false;
  if (!isStringArray(v['sigilIds'])) return false;
  if (!isStringArray(v['relicIds'])) return false;
  if (!isNonNegativeInt(v['remainingRedraws'])) return false;

  const verbs = v['activeVerbs'];
  if (!isPlainObject(verbs)) return false;
  if (!isNonNegativeInt(verbs['rerolls']) || !isNonNegativeInt(verbs['skips'])) {
    return false;
  }

  const seed = v['lockedProblemSeed'];
  if (seed !== null && (typeof seed !== 'number' || !Number.isFinite(seed))) {
    return false;
  }
  if (!isStringArray(v['problemHistoryKeys'])) return false;
  if (!isSerializedCombatantSnapshot(v['hero'])) return false;
  if (v['enemy'] !== null && !isSerializedCombatantSnapshot(v['enemy'])) return false;
  if (v['pendingDraft'] !== null && !isPendingDraftSnapshot(v['pendingDraft'])) {
    return false;
  }
  return true;
}

function cloneRecord<T>(value: T): T {
  return structuredClone(value);
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export class SaveService {
  private readonly idbFactory: IDBFactory | null;
  private readonly now: () => number;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;
  private mode: 'indexeddb' | 'memory' = 'indexeddb';
  private fallbackReason: string | null = null;
  private readonly lastBackupKeys: string[] = [];
  private backupCounter = 0;

  private readonly memoryStores: Record<StoreName, Map<string, unknown>> = {
    [PROFILE_STORE]: new Map<string, unknown>(),
    [ACTIVE_RUN_STORE]: new Map<string, unknown>(),
  };

  constructor(options?: SaveServiceOptions) {
    if (options && 'idbFactory' in options) {
      this.idbFactory = options.idbFactory ?? null;
    } else {
      this.idbFactory =
        typeof globalThis !== 'undefined' && 'indexedDB' in globalThis
          ? (globalThis.indexedDB ?? null)
          : null;
    }
    this.now = options?.now ?? (() => Date.now());
  }

  getStatus(): StorageStatus {
    return {
      mode: this.mode,
      fallbackReason: this.fallbackReason,
      lastBackupKeys: [...this.lastBackupKeys],
    };
  }

  async init(): Promise<StorageStatus> {
    if (!this.initPromise) {
      this.initPromise = this.openDatabase();
    }
    await this.initPromise;
    return this.getStatus();
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.initPromise = null;
  }

  async loadProfile(): Promise<ProfileRecord> {
    await this.init();
    const raw = await this.getRaw(PROFILE_STORE, CURRENT_RECORD_KEY);
    if (raw === undefined) {
      const defaults = createDefaultProfile();
      await this.putRaw(PROFILE_STORE, CURRENT_RECORD_KEY, defaults);
      return cloneRecord(defaults);
    }
    if (!isValidProfileRecord(raw)) {
      await this.backupCorruptRecord(
        PROFILE_STORE,
        raw,
        'Stored profile record failed schema validation',
      );
      const defaults = createDefaultProfile();
      await this.putRaw(PROFILE_STORE, CURRENT_RECORD_KEY, defaults);
      return cloneRecord(defaults);
    }
    return cloneRecord(raw);
  }

  async saveProfile(profile: ProfileRecord): Promise<void> {
    if (!isValidProfileRecord(profile)) {
      throw new Error('Cannot save invalid ProfileRecord');
    }
    await this.init();
    await this.putRaw(PROFILE_STORE, CURRENT_RECORD_KEY, cloneRecord(profile));
  }

  async loadActiveRun(): Promise<ActiveRunRecord | null> {
    await this.init();
    const raw = await this.getRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
    if (raw === undefined) {
      return null;
    }
    if (!isValidActiveRunRecord(raw)) {
      await this.backupCorruptRecord(
        ACTIVE_RUN_STORE,
        raw,
        'Stored activeRun record failed schema validation',
      );
      await this.deleteRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
      return null;
    }
    return cloneRecord(raw);
  }

  async saveActiveRun(run: ActiveRunRecord): Promise<void> {
    if (!isValidActiveRunRecord(run)) {
      throw new Error('Cannot save invalid ActiveRunRecord');
    }
    await this.init();
    await this.putRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY, cloneRecord(run));
  }

  async clearActiveRun(): Promise<void> {
    await this.init();
    await this.deleteRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
  }

  async listBackupKeys(storeName: StoreName): Promise<string[]> {
    await this.init();
    const prefix = `corrupt_backup_${storeName}_`;
    if (this.mode === 'memory' || !this.db) {
      return [...this.memoryStores[storeName].keys()].filter((k) =>
        k.startsWith(prefix),
      );
    }
    const tx = this.db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const keys = await requestToPromise(store.getAllKeys());
    await transactionDone(tx);
    return keys
      .map((k) => String(k))
      .filter((k) => k.startsWith(prefix));
  }

  async getBackupRecord(
    storeName: StoreName,
    key: string,
  ): Promise<CorruptionBackupEnvelope | undefined> {
    await this.init();
    const raw = await this.getRaw(storeName, key);
    return raw as CorruptionBackupEnvelope | undefined;
  }

  private activateMemoryFallback(reason: string): void {
    this.mode = 'memory';
    this.fallbackReason = reason;
    this.db = null;
  }

  private async openDatabase(): Promise<void> {
    if (!this.idbFactory) {
      this.activateMemoryFallback('IndexedDB unavailable in this environment');
      return;
    }
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        let req: IDBOpenDBRequest;
        try {
          req = this.idbFactory!.open(DB_NAME, SCHEMA_VERSION);
        } catch (err) {
          reject(err);
          return;
        }
        req.onupgradeneeded = () => {
          const upgradeDb = req.result;
          if (!upgradeDb.objectStoreNames.contains(PROFILE_STORE)) {
            upgradeDb.createObjectStore(PROFILE_STORE);
          }
          if (!upgradeDb.objectStoreNames.contains(ACTIVE_RUN_STORE)) {
            upgradeDb.createObjectStore(ACTIVE_RUN_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to open IndexedDB'));
        req.onblocked = () => reject(new Error('IndexedDB open request blocked'));
      });
      this.db = db;
      this.mode = 'indexeddb';
      this.fallbackReason = null;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'IndexedDB access denied';
      this.activateMemoryFallback(message);
    }
  }

  private async backupCorruptRecord(
    storeName: StoreName,
    raw: unknown,
    reason: string,
  ): Promise<string> {
    this.backupCounter += 1;
    const timestamp = this.now();
    const key = `corrupt_backup_${storeName}_${timestamp}_${this.backupCounter}`;
    const envelope: CorruptionBackupEnvelope = {
      backedUpAtMs: timestamp,
      storeName,
      reason,
      raw,
    };
    await this.putRaw(storeName, key, envelope);
    this.lastBackupKeys.push(key);
    return key;
  }

  private async getRaw(storeName: StoreName, key: string): Promise<unknown> {
    if (this.mode === 'memory' || !this.db) {
      return this.memoryStores[storeName].get(key);
    }
    try {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const value = await requestToPromise(store.get(key));
      await transactionDone(tx);
      return value;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IndexedDB read failed';
      this.activateMemoryFallback(message);
      return this.memoryStores[storeName].get(key);
    }
  }

  private async putRaw(
    storeName: StoreName,
    key: string,
    value: unknown,
  ): Promise<void> {
    if (this.mode === 'memory' || !this.db) {
      this.memoryStores[storeName].set(key, cloneRecord(value));
      return;
    }
    try {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      await requestToPromise(store.put(value, key));
      await transactionDone(tx);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IndexedDB write failed';
      this.activateMemoryFallback(message);
      this.memoryStores[storeName].set(key, cloneRecord(value));
    }
  }

  private async deleteRaw(storeName: StoreName, key: string): Promise<void> {
    if (this.mode === 'memory' || !this.db) {
      this.memoryStores[storeName].delete(key);
      return;
    }
    try {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      await requestToPromise(store.delete(key));
      await transactionDone(tx);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IndexedDB delete failed';
      this.activateMemoryFallback(message);
      this.memoryStores[storeName].delete(key);
    }
  }
}
