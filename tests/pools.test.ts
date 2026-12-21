import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  AMBIENT_POOL_CAPACITY,
  COMBAT_FX_POOL_CAPACITY,
  FLOATER_POOL_CAPACITY,
  MAX_POOL_LIFE_MS,
  MIN_POOL_LIFE_MS,
  POOL_PRIORITY,
  type PoolPriority,
  createRenderPools,
  sanitizePoolLifetimeMs,
} from '../src/presentation/render/pools.ts';

describe('Priority-tiered render pools', () => {
  it('enforces exact 128 ambient, 384 combatFx, and 32 floater capacities', () => {
    const pools = createRenderPools();
    const initial = pools.getTelemetry();
    expect(initial.ambient.capacity).toBe(AMBIENT_POOL_CAPACITY);
    expect(initial.combatFx.capacity).toBe(COMBAT_FX_POOL_CAPACITY);
    expect(initial.floater.capacity).toBe(FLOATER_POOL_CAPACITY);

    for (let i = 0; i < 200; i += 1) {
      pools.spawnAmbient({
        kind: 'ember',
        maxLifeMs: 500,
        x: i,
        y: 120,
        vx: 4,
        vy: -8,
        colorHex: '#ff9b42',
      });
    }
    for (let i = 0; i < 500; i += 1) {
      pools.spawnCombatFx({
        maxLifeMs: 400,
        x: 240,
        y: 180,
        vx: 12,
        vy: -20,
        colorHex: '#f2c14e',
      });
    }
    for (let i = 0; i < 64; i += 1) {
      pools.spawnFloater({
        maxLifeMs: 600,
        x: 240,
        y: 140,
        text: `${i}`,
        colorHex: '#e9e2d0',
      });
    }

    const full = pools.getTelemetry();
    expect(full.ambient.activeCount).toBe(128);
    expect(full.ambient.freeCount).toBe(0);
    expect(full.combatFx.activeCount).toBe(384);
    expect(full.combatFx.freeCount).toBe(0);
    expect(full.floater.activeCount).toBe(32);
    expect(full.floater.freeCount).toBe(0);
  });

  it('protects CORE_BURST spell bursts so they never drop and are never evicted by lower tiers', () => {
    const pools = createRenderPools();

    for (let i = 0; i < COMBAT_FX_POOL_CAPACITY; i += 1) {
      const priority: PoolPriority =
        i < 160
          ? POOL_PRIORITY.LOW
          : i < 300
            ? POOL_PRIORITY.NORMAL
            : POOL_PRIORITY.HIGH;
      const slot = pools.spawnCombatFx({
        priority,
        maxLifeMs: 1000,
        x: 200,
        y: 160,
        vx: 0,
        vy: 0,
        colorHex: '#9b93a8',
      });
      expect(slot).not.toBeNull();
    }
    pools.stepAll(120);

    const coreSeqs: number[] = [];
    for (let i = 0; i < 96; i += 1) {
      const burst = pools.spawnCombatFx({
        priority: POOL_PRIORITY.CORE_BURST,
        maxLifeMs: 900,
        x: 240,
        y: 150,
        vx: 10,
        vy: -10,
        colorHex: '#3fd2e8',
        lightColorHex: '#3fd2e8',
        lightRadiusPx: 12,
        lightIntensity: 0.7,
      });
      expect(burst).not.toBeNull();
      if (burst) coreSeqs.push(burst.spawnSeq);
    }

    const afterCoreSpawn = pools.getTelemetry().combatFx;
    expect(afterCoreSpawn.droppedCoreBursts).toBe(0);
    expect(afterCoreSpawn.coreBurstActiveCount).toBe(96);

    for (let i = 0; i < 600; i += 1) {
      const tier: PoolPriority =
        i % 3 === 0
          ? POOL_PRIORITY.LOW
          : i % 3 === 1
            ? POOL_PRIORITY.NORMAL
            : POOL_PRIORITY.HIGH;
      pools.spawnCombatFx({
        priority: tier,
        maxLifeMs: 800,
        x: 100,
        y: 100,
        vx: 0,
        vy: 0,
        colorHex: '#d93b48',
      });
    }

    const survivingCoreSeqs = new Set<number>();
    pools.combatFxPool.forEachActive((fx) => {
      if (fx.priority === POOL_PRIORITY.CORE_BURST) {
        survivingCoreSeqs.add(fx.spawnSeq);
      }
    });
    expect(survivingCoreSeqs.size).toBe(96);
    for (const seq of coreSeqs) {
      expect(survivingCoreSeqs.has(seq)).toBe(true);
    }
  });

  it('disallows infinite/persistent lifetimes (zero persistent floor decals) and expires cleanly to 0', () => {
    expect(sanitizePoolLifetimeMs(Number.POSITIVE_INFINITY)).toBe(MAX_POOL_LIFE_MS);
    expect(sanitizePoolLifetimeMs(-50)).toBe(MIN_POOL_LIFE_MS);

    const pools = createRenderPools();
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.CORE_BURST,
      maxLifeMs: Number.POSITIVE_INFINITY,
      x: 240,
      y: 216,
      vx: 0,
      vy: 0,
      colorHex: '#e2b144',
    });

    expect(pools.getTelemetry().combatFx.activeCount).toBe(1);
    pools.stepAll(MAX_POOL_LIFE_MS + 1);
    expect(pools.getTelemetry().combatFx.activeCount).toBe(0);
    expect(pools.getTelemetry().combatFx.freeCount).toBe(COMBAT_FX_POOL_CAPACITY);
  });

  it('maintains activeCount + freeCount === capacity with zero slot leaks under fast-check fuzzing', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            op: fc.constantFrom('spawn', 'step', 'release', 'clear'),
            priority: fc.constantFrom(
              POOL_PRIORITY.LOW,
              POOL_PRIORITY.NORMAL,
              POOL_PRIORITY.HIGH,
              POOL_PRIORITY.CORE_BURST,
            ),
            lifeMs: fc.integer({ min: 10, max: 1200 }),
            dtMs: fc.integer({ min: 1, max: 250 }),
            slotIdx: fc.integer({ min: 0, max: COMBAT_FX_POOL_CAPACITY - 1 }),
          }),
          { minLength: 40, maxLength: 260 },
        ),
        (actions) => {
          const pools = createRenderPools();
          for (const action of actions) {
            if (action.op === 'spawn') {
              pools.spawnCombatFx({
                priority: action.priority,
                maxLifeMs: action.lifeMs,
                x: 240,
                y: 150,
                vx: 5,
                vy: -5,
                colorHex: '#e9e2d0',
              });
            } else if (action.op === 'step') {
              pools.stepAll(action.dtMs);
            } else if (action.op === 'release') {
              pools.combatFxPool.release(action.slotIdx);
            } else {
              pools.clearAll();
            }

            const stats = pools.getTelemetry().combatFx;
            expect(stats.activeCount + stats.freeCount).toBe(COMBAT_FX_POOL_CAPACITY);
            expect(stats.droppedCoreBursts).toBe(0);
          }

          pools.stepAll(MAX_POOL_LIFE_MS + 10);
          const end = pools.getTelemetry().combatFx;
          expect(end.activeCount).toBe(0);
          expect(end.freeCount).toBe(COMBAT_FX_POOL_CAPACITY);
        },
      ),
      { numRuns: 100 },
    );
  });
});
