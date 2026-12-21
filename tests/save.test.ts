import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  ACTIVE_RUN_STORE,
  BASE_CLASS_IDS,
  CURRENT_RECORD_KEY,
  DB_NAME,
  PROFILE_STORE,
  SCHEMA_VERSION,
  SaveService,
  createDefaultProfile,
  isValidActiveRunRecord,
  isValidProfileRecord,
  type ActiveRunRecord,
} from '../src/storage/save_service.ts';

interface MockStoreBackend {
  records: Map<string, unknown>;
}

interface MockDbBackend {
  version: number;
  stores: Map<string, MockStoreBackend>;
}

function createMockIdbFactory(): {
  factory: IDBFactory;
  databases: Map<string, MockDbBackend>;
} {
  const databases = new Map<string, MockDbBackend>();

  function makeRequest<T>(executor: () => T): IDBRequest<T> {
    const req = {
      result: undefined as unknown as T,
      error: null as DOMException | null,
      onsuccess: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
      onerror: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.call(req as unknown as IDBRequest<T>, new Event('success'));
      } catch (err) {
        req.error = (err instanceof DOMException ? err : new DOMException(String(err))) as DOMException;
        req.onerror?.call(req as unknown as IDBRequest<T>, new Event('error'));
      }
    });
    return req as unknown as IDBRequest<T>;
  }

  function makeDbHandle(backend: MockDbBackend): IDBDatabase {
    const objectStoreNames = {
      contains: (name: string) => backend.stores.has(name),
      get length() {
        return backend.stores.size;
      },
    } as unknown as DOMStringList;

    return {
      name: DB_NAME,
      get version() {
        return backend.version;
      },
      objectStoreNames,
      createObjectStore: (name: string) => {
        if (!backend.stores.has(name)) {
          backend.stores.set(name, { records: new Map<string, unknown>() });
        }
        return {} as IDBObjectStore;
      },
      transaction: (storeNames: string | string[]) => {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        for (const n of names) {
          if (!backend.stores.has(n)) {
            throw new DOMException(`Object store "${n}" not found`, 'NotFoundError');
          }
        }
        const tx = {
          error: null as DOMException | null,
          oncomplete: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
          onerror: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
          onabort: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
          objectStore: (name: string) => {
            const storeBackend = backend.stores.get(name);
            if (!storeBackend) {
              throw new DOMException(`Object store "${name}" not found`, 'NotFoundError');
            }
            const scheduleComplete = () => {
              queueMicrotask(() => {
                queueMicrotask(() => {
                  tx.oncomplete?.call(tx as unknown as IDBTransaction, new Event('complete'));
                });
              });
            };
            return {
              get: (key: IDBValidKey) => {
                const req = makeRequest(() => {
                  const found = storeBackend.records.get(String(key));
                  return found === undefined ? undefined : structuredClone(found);
                });
                scheduleComplete();
                return req;
              },
              put: (value: unknown, key?: IDBValidKey) => {
                const req = makeRequest(() => {
                  storeBackend.records.set(String(key), structuredClone(value));
                  return key;
                });
                scheduleComplete();
                return req;
              },
              delete: (key: IDBValidKey) => {
                const req = makeRequest(() => {
                  storeBackend.records.delete(String(key));
                  return undefined;
                });
                scheduleComplete();
                return req;
              },
              getAllKeys: () => {
                const req = makeRequest(() => [...storeBackend.records.keys()]);
                scheduleComplete();
                return req;
              },
            } as unknown as IDBObjectStore;
          },
        };
        return tx as unknown as IDBTransaction;
      },
      close: () => {},
    } as unknown as IDBDatabase;
  }

  const factory = {
    open: (name: string, version = 1) => {
      const req = {
        result: undefined as unknown as IDBDatabase,
        error: null as DOMException | null,
        onupgradeneeded: null as ((this: IDBOpenDBRequest, ev: IDBVersionChangeEvent) => unknown) | null,
        onsuccess: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
        onerror: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
        onblocked: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
      };
      queueMicrotask(() => {
        let backend = databases.get(name);
        const needsUpgrade = !backend || backend.version < version;
        if (!backend) {
          backend = { version, stores: new Map<string, MockStoreBackend>() };
          databases.set(name, backend);
        } else if (needsUpgrade) {
          backend.version = version;
        }
        const handle = makeDbHandle(backend);
        req.result = handle;
        if (needsUpgrade) {
          req.onupgradeneeded?.call(
            req as unknown as IDBOpenDBRequest,
            new Event('upgradeneeded') as IDBVersionChangeEvent,
          );
        }
        req.onsuccess?.call(req as unknown as IDBOpenDBRequest, new Event('success'));
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return { factory, databases };
}

function createSampleActiveRun(
  overrides?: Partial<ActiveRunRecord>,
): ActiveRunRecord {
  return {
    schemaVersion: SCHEMA_VERSION,
    checkpointKind: 'TURN_BOUNDARY',
    savedAtMs: 1_700_000_000_000,
    realm: 'OVERWORLD',
    difficulty: 'MEDIUM',
    classId: 'vagrant_bladesman',
    edictIds: ['trial_of_chains'],
    wave: 5,
    isEndless: false,
    turnNumber: 4,
    rngState: 987_654_321,
    runicGoldEarned: 120,
    sigilIds: ['covenant_inferno_1', 'covenant_inferno_2'],
    ownedSigils: { covenant_inferno_1: 1, covenant_inferno_2: 1 },
    relicIds: [],
    remainingRedraws: 2,
    activeVerbs: { rerolls: 1, skips: 1 },
    maxRerolls: 1,
    maxSkips: 1,
    activeActorId: 'vagrant_bladesman',
    lastActorId: 'warden_malakor',
    consecutiveActorTurns: 1,
    queuedBonusTurnActorId: null,
    previousTurnWasHeresy: false,
    lockedProblemSeed: 42_042,
    problemHistoryKeys: ['ADD:3:7', 'MUL:4:8'],
    hero: {
      id: 'vagrant_bladesman',
      hp: 88,
      maxHp: 105,
      shield: 12,
      tempo: 0,
      guard: 0,
      guardStacks: 0,
      maxGuardStacks: 0,
      staggered: false,
      pendingGuardRefill: false,
      agility: 4,
      combo: 6,
      cleanSolveCount: 6,
      activeWeaponSlot: 0,
      previousWeaponSlot: 0,
      consecutiveWeaponTurns: 1,
      switchedWeaponThisTurn: false,
      hardCcCooldownTurns: 0,
      momentumStacks: 3,
      bulwarkPrimed: false,
      temperedMarrowBonus: 0,
      axiomTriangles: 0,
      invulnerableTurns: 0,
      lastMoveId: null,
      ultimateCounter: 0,
      chargingUltimate: false,
      crownUsed: false,
      haltingSealUsed: false,
      lastRitesCharges: 0,
      lastRitesSpent: false,
      crucibleUsed: false,
      ownedSigils: { covenant_inferno_1: 1, covenant_inferno_2: 1 },
      battleStartShield: 0,
      battleStartAgility: 0,
      shieldGainPct: 0,
      dodgeCapBonus: 0,
      critLifestealRatio: 0,
      extraCritWindow: 0,
      extraHeresyChance: 0,
      archHeresyChance: 0,
      cleanSolveStreak: 4,
      playerTurnCount: 3,
      cinderVesselStored: 0,
      quicksilverNextSolveBonus: false,
      rerolledThisTurn: false,
      crucibleDmgTurns: 0,
      waveStartHooksApplied: true,
      goldenWardHits: 0,
      statuses: [
        {
          id: 'haste',
          stacks: 1,
          remainingTurns: 4,
          sourceAtk: 22,
          sourceRole: 'HERO',
          flatDamagePerStack: 0,
          hasCovenant: false,
        },
      ],
    },
    enemy: {
      id: 'warden_malakor',
      hp: 210,
      maxHp: 320,
      shield: 20,
      tempo: 42.5,
      guard: 66,
      guardStacks: 3,
      maxGuardStacks: 3,
      staggered: false,
      pendingGuardRefill: false,
      agility: 0,
      combo: 0,
      cleanSolveCount: 0,
      activeWeaponSlot: 0,
      previousWeaponSlot: 0,
      consecutiveWeaponTurns: 0,
      switchedWeaponThisTurn: false,
      hardCcCooldownTurns: 0,
      momentumStacks: 0,
      bulwarkPrimed: false,
      temperedMarrowBonus: 0,
      axiomTriangles: 0,
      invulnerableTurns: 0,
      lastMoveId: 'prim_iron_slash',
      ultimateCounter: 2,
      chargingUltimate: false,
      crownUsed: false,
      haltingSealUsed: false,
      lastRitesCharges: 0,
      lastRitesSpent: false,
      crucibleUsed: false,
      ownedSigils: {},
      battleStartShield: 0,
      battleStartAgility: 0,
      shieldGainPct: 0,
      dodgeCapBonus: 0,
      critLifestealRatio: 0,
      extraCritWindow: 0,
      extraHeresyChance: 0,
      archHeresyChance: 0,
      cleanSolveStreak: 0,
      playerTurnCount: 0,
      cinderVesselStored: 0,
      quicksilverNextSolveBonus: false,
      rerolledThisTurn: false,
      crucibleDmgTurns: 0,
      waveStartHooksApplied: false,
      goldenWardHits: 0,
      statuses: [
        {
          id: 'blaze',
          stacks: 2,
          remainingTurns: 3,
          sourceAtk: 28,
          sourceRole: 'HERO',
          flatDamagePerStack: 0,
          hasCovenant: true,
        },
      ],
    },
    pendingDraft: null,
    ...overrides,
  };
}

describe('SaveService — IndexedDB Schema, Corruption Backup & Memory Fallback', () => {
  it('initializes mathinik_v2_db v1 with sibling profile and activeRun stores and exact defaults', async () => {
    const { factory, databases } = createMockIdbFactory();
    const service = new SaveService({ idbFactory: factory });

    const profile = await service.loadProfile();
    const status = service.getStatus();

    expect(status.mode).toBe('indexeddb');
    expect(status.fallbackReason).toBeNull();
    expect(status.lastBackupKeys).toEqual([]);

    const db = databases.get(DB_NAME);
    expect(db).toBeDefined();
    expect(db?.version).toBe(SCHEMA_VERSION);
    expect([...(db?.stores.keys() ?? [])].sort()).toEqual([
      ACTIVE_RUN_STORE,
      PROFILE_STORE,
    ]);

    expect(profile.schemaVersion).toBe(1);
    expect(profile.username).toBe('Heretic');
    expect(profile.runicGold).toBe(0);
    expect(profile.unlockedClassIds).toEqual([...BASE_CLASS_IDS]);
    expect(profile.unlockedClassIds).toHaveLength(10);
    expect(profile.seenIntroOverworld).toBe(false);
    expect(profile.seenIntroNethercore).toBe(false);
    expect(profile.seenBossIntros).toEqual({});
    expect(profile.encounteredEnemies).toEqual([]);
    expect(profile.vanquishedEnemies).toEqual([]);
    expect(profile.lastLoadout).toEqual({
      classId: 'vagrant_bladesman',
      realm: 'OVERWORLD',
      difficulty: 'MEDIUM',
      edictIds: [],
    });
    expect(profile.settings.screenShake).toBe(true);
    expect(profile.settings.impactFlash).toBe(true);
    expect(profile.settings.particles).toBe(true);

    service.close();
  });

  it('persists profile updates and atomic activeRun checkpoints across service restarts', async () => {
    const { factory } = createMockIdbFactory();
    const serviceA = new SaveService({ idbFactory: factory });

    const profile = await serviceA.loadProfile();
    profile.runicGold = 640;
    profile.unlockedClassIds.push('spellblade_heretic');
    profile.seenIntroOverworld = true;
    profile.seenBossIntros['warden_malakor'] = true;
    profile.encounteredEnemies.push('warden_malakor');
    profile.vanquishedEnemies.push('warden_malakor');
    profile.settings.screenShake = false;
    await serviceA.saveProfile(profile);

    const waveDraftRun = createSampleActiveRun({
      checkpointKind: 'WAVE_VICTORY',
      pendingDraft: {
        sigilIds: ['sigil_a', 'sigil_b', 'sigil_c'],
        remainingRedraws: 1,
        pendingRelicIds: ['oracles_halting_seal', 'asymptote'],
      },
    });
    await serviceA.saveActiveRun(waveDraftRun);
    serviceA.close();

    const serviceB = new SaveService({ idbFactory: factory });
    const reloadedProfile = await serviceB.loadProfile();
    const reloadedRun = await serviceB.loadActiveRun();

    expect(reloadedProfile.runicGold).toBe(640);
    expect(reloadedProfile.unlockedClassIds).toContain('spellblade_heretic');
    expect(reloadedProfile.settings.screenShake).toBe(false);
    expect(reloadedRun).toEqual(waveDraftRun);

    await serviceB.clearActiveRun();
    expect(await serviceB.loadActiveRun()).toBeNull();
    serviceB.close();
  });

  it('backs up corrupt profile record under a timestamped key and restores clean defaults', async () => {
    const { factory, databases } = createMockIdbFactory();
    const fixedNow = 1_750_123_456_789;
    const service = new SaveService({
      idbFactory: factory,
      now: () => fixedNow,
    });
    await service.init();

    const corruptPayload = {
      schemaVersion: 1,
      username: 'Heretic',
      runicGold: -999,
      settings: { screenShake: 'reduced' },
    };
    databases
      .get(DB_NAME)
      ?.stores.get(PROFILE_STORE)
      ?.records.set(CURRENT_RECORD_KEY, corruptPayload);

    const recovered = await service.loadProfile();
    expect(recovered).toEqual(createDefaultProfile());

    const backupKeys = await service.listBackupKeys(PROFILE_STORE);
    expect(backupKeys).toHaveLength(1);
    expect(backupKeys[0]).toContain(`corrupt_backup_${PROFILE_STORE}_${fixedNow}`);
    expect(service.getStatus().lastBackupKeys).toEqual(backupKeys);

    const envelope = await service.getBackupRecord(PROFILE_STORE, backupKeys[0]!);
    expect(envelope?.backedUpAtMs).toBe(fixedNow);
    expect(envelope?.storeName).toBe(PROFILE_STORE);
    expect(envelope?.raw).toEqual(corruptPayload);
    service.close();
  });

  it('backs up corrupt activeRun record under a timestamped key and clears current run cleanly', async () => {
    const { factory, databases } = createMockIdbFactory();
    const fixedNow = 1_750_999_000_111;
    const service = new SaveService({
      idbFactory: factory,
      now: () => fixedNow,
    });
    await service.init();

    const corruptRun = { schemaVersion: 99, wave: 'broken', rngState: Number.NaN };
    databases
      .get(DB_NAME)
      ?.stores.get(ACTIVE_RUN_STORE)
      ?.records.set(CURRENT_RECORD_KEY, corruptRun);

    const loaded = await service.loadActiveRun();
    expect(loaded).toBeNull();

    const backupKeys = await service.listBackupKeys(ACTIVE_RUN_STORE);
    expect(backupKeys).toHaveLength(1);
    expect(backupKeys[0]).toContain(`corrupt_backup_${ACTIVE_RUN_STORE}_${fixedNow}`);

    const envelope = await service.getBackupRecord(ACTIVE_RUN_STORE, backupKeys[0]!);
    expect(envelope?.raw).toEqual(corruptRun);
    expect(await service.loadActiveRun()).toBeNull();
    service.close();
  });

  it('falls back to in-memory session store with non-blocking status when IndexedDB is unavailable or throws SecurityError', async () => {
    const unavailableService = new SaveService({ idbFactory: null });
    const defaultProfile = await unavailableService.loadProfile();
    expect(defaultProfile.username).toBe('Heretic');
    expect(unavailableService.getStatus().mode).toBe('memory');
    expect(unavailableService.getStatus().fallbackReason).toBeTruthy();

    defaultProfile.runicGold = 350;
    await unavailableService.saveProfile(defaultProfile);
    expect((await unavailableService.loadProfile()).runicGold).toBe(350);

    const sampleRun = createSampleActiveRun();
    await unavailableService.saveActiveRun(sampleRun);
    expect(await unavailableService.loadActiveRun()).toEqual(sampleRun);
    await unavailableService.clearActiveRun();
    expect(await unavailableService.loadActiveRun()).toBeNull();

    const blockedFactory = {
      open: () => {
        throw new DOMException('Private browsing blocked IndexedDB', 'SecurityError');
      },
    } as unknown as IDBFactory;

    const blockedService = new SaveService({ idbFactory: blockedFactory });
    const status = await blockedService.init();
    expect(status.mode).toBe('memory');
    expect(status.fallbackReason).toContain('Private browsing blocked IndexedDB');

    const p = await blockedService.loadProfile();
    expect(p.unlockedClassIds).toHaveLength(10);
  });

  it('rejects invalid profile and activeRun mutations via schema validators (fast-check fuzz)', () => {
    expect(isValidProfileRecord(createDefaultProfile())).toBe(true);
    expect(isValidActiveRunRecord(createSampleActiveRun())).toBe(true);

    const badComfort = createDefaultProfile() as unknown as Record<string, unknown>;
    badComfort['settings'] = {
      ...createDefaultProfile().settings,
      screenShake: 'reduced',
    };
    expect(isValidProfileRecord(badComfort)).toBe(false);

    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.string(),
          fc.integer(),
          fc.array(fc.anything()),
          fc.record({
            schemaVersion: fc.integer({ min: 2, max: 99 }),
            username: fc.string(),
          }),
        ),
        (garbage) => {
          expect(isValidProfileRecord(garbage)).toBe(false);
          expect(isValidActiveRunRecord(garbage)).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });
});
