import {
  ACTIVE_RUN_STORE,
  BASE_CLASS_IDS,
  CURRENT_RECORD_KEY,
  DB_NAME,
  PROFILE_STORE,
  SCHEMA_VERSION,
  createDefaultProfile,
  createEmptyRealmStats,
  isValidActiveRunRecord,
  isValidProfileRecord,
  type ActiveRunRecord,
  type DifficultyId,
  type LifetimeStats,
  type LoadoutSnapshot,
  type PendingDraftSnapshot,
  type ProfileRecord,
  type RealmId,
  type RealmLedgerStats,
  type RunCheckpointKind,
  type SerializedCombatantSnapshot,
  type SerializedStatusEntry,
  type StoreName,
  type UserSettings,
} from './save_schema.ts';
import {
  deserializeOwnedSigils,
  deserializeStatusEntry,
  hydrateCombatantSnapshot,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  serializeCombatantSnapshot,
  serializeOwnedSigils,
  serializeStatusEntry,
  type SerializeActiveRunInput,
} from './save_serializer.ts';

export {
  ACTIVE_RUN_STORE,
  BASE_CLASS_IDS,
  CURRENT_RECORD_KEY,
  DB_NAME,
  PROFILE_STORE,
  SCHEMA_VERSION,
  createDefaultProfile,
  createEmptyRealmStats,
  deserializeOwnedSigils,
  deserializeStatusEntry,
  hydrateCombatantSnapshot,
  isValidActiveRunRecord,
  isValidProfileRecord,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  serializeCombatantSnapshot,
  serializeOwnedSigils,
  serializeStatusEntry,
  type ActiveRunRecord,
  type DifficultyId,
  type LifetimeStats,
  type LoadoutSnapshot,
  type PendingDraftSnapshot,
  type ProfileRecord,
  type RealmId,
  type RealmLedgerStats,
  type RunCheckpointKind,
  type SerializeActiveRunInput,
  type SerializedCombatantSnapshot,
  type SerializedStatusEntry,
  type StoreName,
  type UserSettings,
};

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
