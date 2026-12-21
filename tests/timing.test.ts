import { describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import {
  DEFAULT_TURN_GRACE_MS,
  MAX_DT_MS,
  MasterClock,
  type ClockTick,
  type PauseReason,
  type TurnExpiryEvent,
} from '../src/core/timing/master_clock.ts';
import {
  ClockDriver,
  type CapacitorAppBridge,
  type CapacitorAppState,
  type CapacitorListenerHandle,
  type VisibilityDocumentLike,
} from '../src/presentation/clock_driver.ts';
import {
  ActionRegistryError,
  DMG_WEIGHT_EPSILON,
  SFX_IDS,
  VFX_IDS,
  createActionRegistry,
  getActionTotalDurationMs,
  getHitAbsoluteTimeMs,
  isSfxId,
  isVfxId,
  validateActionRegistry,
  validateActionScript,
  type ActionScript,
  type SfxId,
  type VfxId,
} from '../src/core/timing/action_schema.ts';

function createValidScript(overrides?: Partial<ActionScript>): ActionScript {
  return {
    id: 'sword_crit_3hit',
    windupMs: 120,
    dashMs: 140,
    activeMs: 420,
    recoveryMs: 180,
    isContinuousRanged: false,
    hits: [
      {
        t: 0,
        freezeMs: 35,
        shakePx: 3,
        impactFlash: false,
        dmgWeight: 0.25,
        vfxId: 'slash_chain',
        sfxId: 'sword_slash',
      },
      {
        t: 180,
        freezeMs: 35,
        shakePx: 3,
        impactFlash: false,
        dmgWeight: 0.25,
        vfxId: 'slash_chain',
        sfxId: 'sword_slash',
      },
      {
        t: 420,
        freezeMs: 115,
        shakePx: 5,
        impactFlash: true,
        dmgWeight: 0.5,
        vfxId: 'impact_crit',
        sfxId: 'sword_crit',
      },
    ],
    ...overrides,
  };
}

describe('MasterClock — dt clamping and 60 Hz vs 120 Hz parity', () => {
  it('clamps raw dt spikes to <= 50ms and guards backward timestamps', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });

    const t0 = clock.step(1000);
    expect(t0.rawDtMs).toBe(0);
    expect(t0.clampedDtMs).toBe(0);
    expect(t0.simTimeMs).toBe(0);

    const spike = clock.step(1750);
    expect(spike.rawDtMs).toBe(750);
    expect(spike.clampedDtMs).toBe(MAX_DT_MS);
    expect(spike.displayDtMs).toBe(MAX_DT_MS);
    expect(spike.simDtMs).toBe(MAX_DT_MS);
    expect(spike.simTimeMs).toBe(50);

    const backward = clock.step(1200);
    expect(backward.rawDtMs).toBe(0);
    expect(backward.clampedDtMs).toBe(0);
    expect(backward.simTimeMs).toBe(50);
  });

  it('maintains dt <= 50ms and monotonic time across arbitrary fast-check timestamps', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 100_000, noNaN: true }), {
          minLength: 2,
          maxLength: 80,
        }),
        (timestamps) => {
          const clock = new MasterClock({ initialPhase: 'CORRIDOR' });
          let prevDisplay = 0;
          let prevSim = 0;

          for (const ts of timestamps) {
            const tick = clock.step(ts);
            expect(tick.clampedDtMs).toBeGreaterThanOrEqual(0);
            expect(tick.clampedDtMs).toBeLessThanOrEqual(MAX_DT_MS);
            expect(tick.displayDtMs).toBeGreaterThanOrEqual(0);
            expect(tick.displayDtMs).toBeLessThanOrEqual(MAX_DT_MS);
            expect(tick.simDtMs).toBeGreaterThanOrEqual(0);
            expect(tick.simDtMs).toBeLessThanOrEqual(MAX_DT_MS);
            expect(tick.displayTimeMs).toBeGreaterThanOrEqual(prevDisplay);
            expect(tick.simTimeMs).toBeGreaterThanOrEqual(prevSim);
            prevDisplay = tick.displayTimeMs;
            prevSim = tick.simTimeMs;
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('achieves exact 60 Hz vs 120 Hz parity across steady playback and mid-frame hitstop exits', () => {
    const runAtRefreshRate = (hz: number) => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const script = createValidScript();
      const hitFiredAt: number[] = [];
      let nextHitIdx = 0;

      clock.step(0);

      const totalMs = 1500;
      const frames = Math.round((totalMs / 1000) * hz);
      const stepMs = 1000 / hz;

      for (let i = 1; i <= frames; i += 1) {
        const now = i * stepMs;
        clock.step(now);

        while (nextHitIdx < script.hits.length) {
          const hit = script.hits[nextHitIdx]!;
          const absTime = getHitAbsoluteTimeMs(script, nextHitIdx);
          if (clock.getSimTimeMs() + 1e-6 >= absTime) {
            hitFiredAt.push(absTime);
            clock.triggerHitstop(hit.freezeMs);
            nextHitIdx += 1;
          } else {
            break;
          }
        }
      }

      return {
        displayTimeMs: clock.getDisplayTimeMs(),
        simTimeMs: clock.getSimTimeMs(),
        hitFiredAt,
      };
    };

    const run60 = runAtRefreshRate(60);
    const run120 = runAtRefreshRate(120);

    expect(run60.hitFiredAt).toEqual([260, 440, 680]);
    expect(run120.hitFiredAt).toEqual([260, 440, 680]);
    expect(run60.displayTimeMs).toBeCloseTo(1500, 6);
    expect(run120.displayTimeMs).toBeCloseTo(1500, 6);
    // Total hitstop = 35 + 35 + 115 = 185ms; sim time = 1500 - 185 = 1315ms at both 60 Hz and 120 Hz
    expect(run60.simTimeMs).toBeCloseTo(1315, 6);
    expect(run120.simTimeMs).toBeCloseTo(1315, 6);
    expect(Math.abs(run60.simTimeMs - run120.simTimeMs)).toBeLessThan(1e-6);
  });
});

describe('MasterClock — selective hitstop, motionToken, and phase cleanup', () => {
  it('freezes simDtMs and sim tasks during hitstop while displayDtMs and display tasks keep ticking', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    clock.step(0);

    const simFired: number[] = [];
    const displayFired: number[] = [];

    clock.scheduleSim(20, (tok) => simFired.push(tok));
    clock.scheduleDisplay(30, (tok) => displayFired.push(tok));

    clock.triggerHitstop(45);

    const f1 = clock.step(16);
    expect(f1.hitstopActive).toBe(true);
    expect(f1.simDtMs).toBe(0);
    expect(f1.displayDtMs).toBe(16);
    expect(simFired).toEqual([]);
    expect(displayFired).toEqual([]);

    const f2 = clock.step(32);
    expect(f2.hitstopActive).toBe(true);
    expect(f2.simDtMs).toBe(0);
    expect(f2.displayDtMs).toBe(16);
    expect(displayFired).toEqual([clock.getMotionToken()]);
    expect(simFired).toEqual([]);

    const f3 = clock.step(48);
    expect(f3.hitstopActive).toBe(false);
    expect(f3.simDtMs).toBeCloseTo(3, 6);
    expect(f3.displayDtMs).toBe(16);
    expect(simFired).toEqual([]);

    const f4 = clock.step(68);
    expect(f4.simTimeMs).toBeCloseTo(23, 6);
    expect(simFired).toEqual([clock.getMotionToken()]);
  });

  it('uses max hitstop duration on overlap and clears hitstop on phase transition', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    clock.step(0);

    clock.triggerHitstop(35);
    clock.triggerHitstop(20);
    expect(clock.getHitstopRemainingMs()).toBe(35);

    clock.triggerHitstop(115);
    expect(clock.getHitstopRemainingMs()).toBe(115);

    clock.setPhase('DEATH_COLLAPSE');
    expect(clock.getHitstopRemainingMs()).toBe(0);
    expect(clock.isHitstopActive()).toBe(false);
  });

  it('increments motionToken monotonically, runs cleanups, cancels scoped tasks, and preserves persistent tasks', () => {
    const clock = new MasterClock({ initialPhase: 'CORRIDOR' });
    clock.step(0);

    const t1 = clock.getMotionToken();
    const cleanupA = vi.fn();
    const cleanupB = vi.fn();
    const scopedSimCb = vi.fn();
    const scopedDisplayCb = vi.fn();
    const watchdogCb = vi.fn();

    clock.onPhaseCleanup(cleanupA);
    const unsubB = clock.onPhaseCleanup(cleanupB);
    unsubB();

    clock.scheduleSim(50, scopedSimCb);
    clock.scheduleDisplay(50, scopedDisplayCb, { scopeToPhase: true });
    clock.scheduleDisplay(100, watchdogCb, { scopeToPhase: false });

    const t2 = clock.setPhase('NAMEPLATE');
    expect(t2).toBe(t1 + 1);
    expect(cleanupA).toHaveBeenCalledTimes(1);
    expect(cleanupB).toHaveBeenCalledTimes(0);

    const t3 = clock.advanceMotionToken();
    expect(t3).toBe(t2 + 1);
    expect(cleanupA).toHaveBeenCalledTimes(1);

    clock.step(40);
    clock.step(80);
    clock.step(120);

    expect(scopedSimCb).not.toHaveBeenCalled();
    expect(scopedDisplayCb).not.toHaveBeenCalled();
    expect(watchdogCb).toHaveBeenCalledTimes(1);
    expect(watchdogCb).toHaveBeenCalledWith(t3);
  });
});

describe('MasterClock — pause state machine and zero-drift resume', () => {
  it('keeps the equation timer ticking live when paused during PLAYER_TURN, preserves +100ms grace, and signals expiry on unpause', () => {
    const clock = new MasterClock({ initialPhase: 'TURN_STEP' });
    const expiredEvents: TurnExpiryEvent[] = [];
    const resumeExpiredEvents: TurnExpiryEvent[] = [];
    clock.onTurnTimeout((ev) => expiredEvents.push(ev));
    clock.onExpiredTurnResume((ev) => resumeExpiredEvents.push(ev));

    clock.startPlayerTurn(15_000);
    expect(clock.getTurnGraceMs()).toBe(DEFAULT_TURN_GRACE_MS);
    clock.step(0);
    clock.step(40);
    expect(clock.getTurnElapsedMs()).toBe(40);

    clock.setPaused(true, 40);
    expect(clock.isPaused()).toBe(true);
    expect(clock.isFrozen()).toBe(false);

    const pausedTick = clock.step(80);
    expect(pausedTick.isPaused).toBe(true);
    expect(pausedTick.isFrozen).toBe(false);
    expect(pausedTick.simDtMs).toBe(0);
    expect(pausedTick.turnDtMs).toBe(40);
    expect(pausedTick.turnElapsedMs).toBe(80);
    expect(pausedTick.turnRemainingMs).toBe(14_920);

    // Advance to 15,040ms — inside evaluator.ts +100ms human grace window (must NOT expire early)
    let now = 80;
    for (let i = 0; i < 374; i += 1) {
      now += 40;
      clock.step(now);
    }
    expect(clock.getTurnElapsedMs()).toBe(15_040);
    expect(clock.getTurnRemainingMs()).toBe(0);
    expect(clock.isTurnInGraceWindow()).toBe(true);
    expect(clock.isTurnExpired()).toBe(false);
    expect(expiredEvents.length).toBe(0);

    // Advance past 15,100ms hard deadline -> expires cleanly while paused
    clock.step(now + 40);
    expect(clock.isTurnInGraceWindow()).toBe(true);
    expect(clock.isTurnExpired()).toBe(false);

    clock.step(now + 80);
    expect(clock.getTurnElapsedMs()).toBe(15_120);
    expect(clock.isTurnInGraceWindow()).toBe(false);
    expect(clock.isTurnExpired()).toBe(true);
    expect(clock.hasPendingTurnExpiry()).toBe(true);
    expect(expiredEvents.length).toBe(1);
    expect(expiredEvents[0]).toMatchObject({
      turnElapsedMs: 15_120,
      turnLimitMs: 15_000,
      turnGraceMs: 100,
      expiredWhilePaused: true,
      expiredWhileHidden: false,
    });
    expect(clock.isFrozen()).toBe(true);

    const afterExpiry = clock.step(now + 120);
    expect(afterExpiry.isFrozen).toBe(true);
    expect(afterExpiry.turnExpired).toBe(true);
    expect(afterExpiry.turnDtMs).toBe(0);
    expect(afterExpiry.simDtMs).toBe(0);

    // Unpausing while still in PLAYER_TURN notifies resume listeners so player is never stranded at 0.00s
    clock.setPaused(false, now + 500);
    expect(resumeExpiredEvents.length).toBe(1);
    expect(resumeExpiredEvents[0]?.turnElapsedMs).toBe(15_120);
    expect(clock.consumePendingTurnExpiry()?.turnElapsedMs).toBe(15_120);
    expect(clock.hasPendingTurnExpiry()).toBe(false);
  });

  it('freezes instantly when paused outside PLAYER_TURN with zero dt jump on resume', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    clock.step(1000);
    clock.step(1020);
    expect(clock.getSimTimeMs()).toBe(20);
    expect(clock.getDisplayTimeMs()).toBe(20);

    clock.setPaused(true);
    expect(clock.isFrozen()).toBe(true);

    const frozen1 = clock.step(1050);
    const frozen2 = clock.step(8050);
    expect(frozen1.simDtMs).toBe(0);
    expect(frozen1.displayDtMs).toBe(0);
    expect(frozen2.simDtMs).toBe(0);
    expect(frozen2.displayDtMs).toBe(0);
    expect(clock.getSimTimeMs()).toBe(20);

    // Pause without stepping while paused, then unpause without explicit nowMs
    clock.setPaused(false);
    const resumeAnchor = clock.step(25_000);
    expect(resumeAnchor.rawDtMs).toBe(0);
    expect(resumeAnchor.simDtMs).toBe(0);
    expect(clock.getSimTimeMs()).toBe(20);

    const nextFrame = clock.step(25_016);
    expect(nextFrame.simDtMs).toBe(16);
    expect(clock.getSimTimeMs()).toBe(36);

    // Unpause with explicit nowMs immediately resumes on the next frame with zero drift
    clock.setPaused(true, 25_016);
    clock.setPaused(false, 40_000);
    const afterExplicitResume = clock.step(40_016);
    expect(afterExplicitResume.simDtMs).toBe(16);
    expect(clock.getSimTimeMs()).toBe(52);
  });
});

describe('MasterClock — onVisibilityChange wall-clock handoff', () => {
  it('advances PLAYER_TURN timer honestly via unclamped wall-clock delta without auto-pausing if time remains', () => {
    const clock = new MasterClock();
    clock.startPlayerTurn(15_000);
    clock.step(1000);
    clock.step(1020);
    expect(clock.getTurnElapsedMs()).toBe(20);

    const hideRes = clock.onVisibilityChange(true, 1030);
    expect(hideRes.hidden).toBe(true);
    expect(hideRes.appliedTurnDeltaMs).toBe(10);
    expect(clock.getTurnElapsedMs()).toBe(30);

    // Duplicate hide event is a no-op
    const dupHide = clock.onVisibilityChange(true, 2000);
    expect(dupHide.appliedTurnDeltaMs).toBe(0);

    const showRes = clock.onVisibilityChange(false, 6030);
    expect(showRes.hidden).toBe(false);
    expect(showRes.wallDeltaMs).toBe(5000);
    expect(showRes.appliedTurnDeltaMs).toBe(5000);
    expect(showRes.turnExpired).toBe(false);
    expect(showRes.autoPaused).toBe(false);
    expect(clock.isPaused()).toBe(false);
    expect(clock.getTurnElapsedMs()).toBe(5030);
    expect(clock.getTurnRemainingMs()).toBe(9970);

    const next = clock.step(6046);
    expect(next.rawDtMs).toBe(16);
    expect(next.turnDtMs).toBe(16);
    expect(clock.getTurnElapsedMs()).toBe(5046);
  });

  it('auto-pauses cleanly the instant PLAYER_TURN ends during background handoff', () => {
    const clock = new MasterClock();
    const timeouts: number[] = [];
    const autoPauses: PauseReason[] = [];

    clock.onTurnTimeout((ev) => {
      timeouts.push(ev.turnElapsedMs);
      expect(clock.isPaused()).toBe(true);
      expect(clock.getPauseReason()).toBe('BACKGROUND_TURN_END');
      expect(ev.expiredWhileHidden).toBe(true);
    });
    clock.onAutoPause((reason) => autoPauses.push(reason));

    clock.startPlayerTurn(15_000);
    clock.step(1000);

    clock.onVisibilityChange(true, 1000);
    const showRes = clock.onVisibilityChange(false, 22_000);

    expect(showRes.wallDeltaMs).toBe(21_000);
    expect(showRes.appliedTurnDeltaMs).toBe(21_000);
    expect(showRes.turnExpired).toBe(true);
    expect(showRes.autoPaused).toBe(true);
    expect(clock.getTurnElapsedMs()).toBe(21_000);
    expect(clock.getTurnRemainingMs()).toBe(0);
    expect(clock.isPaused()).toBe(true);
    expect(clock.getPauseReason()).toBe('BACKGROUND_TURN_END');
    expect(clock.isFrozen()).toBe(true);
    expect(timeouts).toEqual([21_000]);
    expect(autoPauses).toEqual(['BACKGROUND_TURN_END']);

    const frozenAfterReturn = clock.step(22_016);
    expect(frozenAfterReturn.isFrozen).toBe(true);
    expect(frozenAfterReturn.simDtMs).toBe(0);
    expect(frozenAfterReturn.turnDtMs).toBe(0);
  });

  it('auto-pauses cleanly when transitioning out of PLAYER_TURN while still hidden', () => {
    const clock = new MasterClock();
    const autoPauses: PauseReason[] = [];
    clock.onAutoPause((reason) => autoPauses.push(reason));

    clock.startPlayerTurn(null);
    clock.step(500);
    clock.onVisibilityChange(true, 500);

    clock.setPhase('VERDICT_HOLD');
    expect(clock.isPaused()).toBe(true);
    expect(clock.getPauseReason()).toBe('BACKGROUND_TURN_END');
    expect(autoPauses).toEqual(['BACKGROUND_TURN_END']);
  });

  it('freezes non-PLAYER_TURN phases while hidden and resumes with zero dt jump', () => {
    const clock = new MasterClock({ initialPhase: 'CORRIDOR' });
    clock.step(1000);
    clock.step(1016);
    expect(clock.getSimTimeMs()).toBe(16);

    clock.onVisibilityChange(true, 1016);
    const hiddenStep = clock.step(6000);
    expect(hiddenStep.simDtMs).toBe(0);
    expect(hiddenStep.displayDtMs).toBe(0);

    const returnRes = clock.onVisibilityChange(false, 12_000);
    expect(returnRes.autoPaused).toBe(false);
    expect(clock.isPaused()).toBe(false);
    expect(clock.getSimTimeMs()).toBe(16);

    const resumedFrame = clock.step(12_016);
    expect(resumedFrame.simDtMs).toBe(16);
    expect(clock.getSimTimeMs()).toBe(32);
  });
});

describe('ClockDriver — single rAF loop, visibilitychange, and Capacitor bridge', () => {
  it('drives MasterClock via rAF and forwards visibilitychange and Capacitor appStateChange', async () => {
    const clock = new MasterClock();
    clock.startPlayerTurn(15_000);

    let nowMs = 1000;
    let wallNowMs = 1_700_000_000_000;
    const rafQueue = new Map<number, (ts: number) => void>();
    let nextRafId = 1;
    const cancelledIds: number[] = [];

    const docListeners = new Set<() => void>();
    const fakeDoc: VisibilityDocumentLike & { hidden: boolean } = {
      hidden: false,
      addEventListener: (_type, listener) => {
        docListeners.add(listener);
      },
      removeEventListener: (_type, listener) => {
        docListeners.delete(listener);
      },
    };

    let capListener: ((state: CapacitorAppState) => void) | null = null;
    const capRemove = vi.fn();
    const fakeCapacitor: CapacitorAppBridge = {
      addListener: async (_event, fn) => {
        capListener = fn;
        return { remove: capRemove };
      },
    };

    const ticks: ClockTick[] = [];
    const driver = new ClockDriver(clock, {
      now: () => nowMs,
      wallNow: () => wallNowMs,
      requestFrame: (cb) => {
        const id = nextRafId;
        nextRafId += 1;
        rafQueue.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        cancelledIds.push(id);
        rafQueue.delete(id);
      },
      doc: fakeDoc,
      capacitorApp: fakeCapacitor,
      onTick: (t) => ticks.push(t),
    });

    driver.start();
    expect(driver.isRunning()).toBe(true);
    expect(docListeners.size).toBe(1);
    expect(rafQueue.size).toBe(1);
    expect(ticks.length).toBe(1);

    await Promise.resolve();
    expect(capListener).not.toBeNull();

    nowMs = 1016;
    wallNowMs += 16;
    const [firstId, firstCb] = [...rafQueue.entries()][0]!;
    rafQueue.delete(firstId);
    firstCb(nowMs);
    expect(clock.getTurnElapsedMs()).toBe(16);
    expect(rafQueue.size).toBe(1);

    // Simulate mobile OS sleep: performance.now() freezes at 1020 while Date.now() advances 4,000ms
    nowMs = 1020;
    wallNowMs += 4;
    fakeDoc.hidden = true;
    for (const fn of docListeners) fn();
    expect(clock.isHidden()).toBe(true);

    wallNowMs += 4000;
    fakeDoc.hidden = false;
    capListener!({ isActive: true });
    expect(clock.isHidden()).toBe(false);
    expect(clock.getTurnElapsedMs()).toBe(4020);

    driver.dispose();
    expect(driver.isRunning()).toBe(false);
    expect(driver.isDisposed()).toBe(true);
    expect(docListeners.size).toBe(0);
    expect(cancelledIds.length).toBe(1);
    expect(capRemove).toHaveBeenCalledTimes(1);
  });

  it('removes an async Capacitor listener handle without leaking when dispose() runs before Promise resolution', async () => {
    const clock = new MasterClock();
    clock.startPlayerTurn(15_000);

    let nowMs = 500;
    let wallNowMs = 1_700_000_000_000;
    const rafQueue = new Map<number, (ts: number) => void>();
    let nextRafId = 1;
    const cancelledIds: number[] = [];

    const docListeners = new Set<() => void>();
    const fakeDoc: VisibilityDocumentLike & { hidden: boolean } = {
      hidden: false,
      addEventListener: (_type, listener) => {
        docListeners.add(listener);
      },
      removeEventListener: (_type, listener) => {
        docListeners.delete(listener);
      },
    };

    let resolveHandle: ((handle: CapacitorListenerHandle) => void) | null = null;
    let capturedListener: ((state: CapacitorAppState) => void) | null = null;
    const capRemove = vi.fn();

    const fakeCapacitor: CapacitorAppBridge = {
      addListener: (_event, fn) => {
        capturedListener = fn;
        return new Promise<CapacitorListenerHandle>((resolve) => {
          resolveHandle = resolve;
        });
      },
    };

    const driver = new ClockDriver(clock, {
      now: () => nowMs,
      wallNow: () => wallNowMs,
      requestFrame: (cb) => {
        const id = nextRafId;
        nextRafId += 1;
        rafQueue.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        cancelledIds.push(id);
        rafQueue.delete(id);
      },
      doc: fakeDoc,
      capacitorApp: fakeCapacitor,
    });

    driver.start();
    expect(rafQueue.size).toBe(1);
    expect(docListeners.size).toBe(1);
    expect(capRemove).toHaveBeenCalledTimes(0);

    // Dispose BEFORE Capacitor addListener Promise resolves
    driver.dispose();
    expect(driver.isDisposed()).toBe(true);
    expect(rafQueue.size).toBe(0);
    expect(cancelledIds.length).toBe(1);
    expect(docListeners.size).toBe(0);

    // Late resolution must immediately remove the handle and ignore late events
    resolveHandle!({ remove: capRemove });
    await Promise.resolve();
    expect(capRemove).toHaveBeenCalledTimes(1);

    nowMs = 900;
    wallNowMs += 5000;
    capturedListener!({ isActive: false });
    expect(clock.isHidden()).toBe(false);
  });
});

describe('ActionScript (.act) schema and registry validator', () => {
  it('validates well-formed single-hit, multi-hit, continuous ranged, and non-damaging scripts', () => {
    const singleHit = createValidScript({
      id: 'wand_normal',
      dashMs: 0,
      activeMs: 180,
      isContinuousRanged: false,
      hits: [
        {
          t: 180,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1.0,
          vfxId: 'wand_bolt',
          sfxId: 'wand_cast',
        },
      ],
    });

    const multiHit = createValidScript();

    const pinnacle10Hit: ActionScript = {
      id: 'pinnacle_singularity',
      windupMs: 400,
      dashMs: 0,
      activeMs: 1800,
      recoveryMs: 320,
      isContinuousRanged: true,
      hits: [
        { t: 0, freezeMs: 20, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 190, freezeMs: 20, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 360, freezeMs: 20, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 510, freezeMs: 20, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 650, freezeMs: 20, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 780, freezeMs: 20, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 900, freezeMs: 20, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_heavy' },
        { t: 1010, freezeMs: 20, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_heavy' },
        { t: 1110, freezeMs: 25, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'pinnacle_singularity_inhale', sfxId: 'pinnacle_inhale' },
        { t: 1390, freezeMs: 150, shakePx: 7, impactFlash: true, dmgWeight: 0.55, vfxId: 'pinnacle_singularity_detonate', sfxId: 'pinnacle_detonate' },
      ],
    };

    const whiffScript: ActionScript = {
      id: 'sword_whiff',
      windupMs: 100,
      dashMs: 90,
      activeMs: 120,
      recoveryMs: 140,
      isContinuousRanged: false,
      hits: [],
    };

    const registry = createActionRegistry([
      singleHit,
      multiHit,
      pinnacle10Hit,
      whiffScript,
    ]);

    expect(registry.size).toBe(4);
    expect(getActionTotalDurationMs(multiHit)).toBe(860);
    expect(getHitAbsoluteTimeMs(multiHit, 2)).toBe(680);
    expect(isVfxId('slash_chain')).toBe(true);
    expect(isVfxId('made_up_vfx')).toBe(false);
    expect(isSfxId('sword_crit')).toBe(true);
    expect(isSfxId('made_up_sfx')).toBe(false);

    // Zero legacy v1 vocabulary in VFX_IDS / SFX_IDS
    const legacyPattern = /barefist|dud|fizzle|catatonia|backfire/i;
    for (const id of [...VFX_IDS, ...SFX_IDS]) {
      expect(legacyPattern.test(id)).toBe(false);
    }
  });

  it('enforces sum(dmgWeight) === 1.0 within 1e-6', () => {
    const withinEps = createValidScript({
      hits: [
        {
          t: 0,
          freezeMs: 35,
          shakePx: 3,
          impactFlash: false,
          dmgWeight: 0.3333334,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 200,
          freezeMs: 35,
          shakePx: 3,
          impactFlash: false,
          dmgWeight: 0.3333333,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 400,
          freezeMs: 115,
          shakePx: 5,
          impactFlash: true,
          dmgWeight: 0.3333333,
          vfxId: 'impact_crit',
          sfxId: 'sword_crit',
        },
      ],
    });
    expect(validateActionScript(withinEps).valid).toBe(true);

    const outsideEps = createValidScript({
      hits: [
        {
          t: 0,
          freezeMs: 35,
          shakePx: 3,
          impactFlash: false,
          dmgWeight: 0.5,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 200,
          freezeMs: 115,
          shakePx: 5,
          impactFlash: true,
          dmgWeight: 0.5 + DMG_WEIGHT_EPSILON * 5,
          vfxId: 'impact_crit',
          sfxId: 'sword_crit',
        },
      ],
    });
    const badWeight = validateActionScript(outsideEps);
    expect(badWeight.valid).toBe(false);
    expect(badWeight.issues.some((i) => i.field === 'hits.dmgWeight')).toBe(true);

    const zeroWeightHit = createValidScript({
      hits: [
        {
          t: 0,
          freezeMs: 0,
          shakePx: 0,
          impactFlash: false,
          dmgWeight: 0,
          vfxId: 'whiff_air',
          sfxId: 'whiff_whoosh',
        },
      ],
    });
    expect(validateActionScript(zeroWeightHit).valid).toBe(false);

    const emptyNonDamaging = createValidScript({ hits: [] });
    expect(validateActionScript(emptyNonDamaging).valid).toBe(true);
  });

  it('rejects out-of-range hit.t, non-monotonic hits, invalid vfxId/sfxId, and duplicate registry ids', () => {
    const badTimeLow = createValidScript({
      id: 'bad_t_low',
      hits: [
        {
          t: -1,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1,
          vfxId: 'slash_horizontal',
          sfxId: 'sword_slash',
        },
      ],
    });
    expect(validateActionScript(badTimeLow).valid).toBe(false);

    const badTimeHigh = createValidScript({
      id: 'bad_t_high',
      activeMs: 200,
      hits: [
        {
          t: 201,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1,
          vfxId: 'slash_horizontal',
          sfxId: 'sword_slash',
        },
      ],
    });
    expect(validateActionScript(badTimeHigh).valid).toBe(false);

    const unorderedHits = createValidScript({
      id: 'unordered_hits',
      activeMs: 300,
      hits: [
        {
          t: 200,
          freezeMs: 35,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 0.5,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 100,
          freezeMs: 90,
          shakePx: 4,
          impactFlash: true,
          dmgWeight: 0.5,
          vfxId: 'impact_crit',
          sfxId: 'sword_crit',
        },
      ],
    });
    expect(validateActionScript(unorderedHits).valid).toBe(false);

    const badIds = createValidScript({
      id: 'bad_asset_ids',
      hits: [
        {
          t: 50,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1,
          vfxId: 'invalid_vfx_key' as VfxId,
          sfxId: 'invalid_sfx_key' as SfxId,
        },
      ],
    });
    const badIdResult = validateActionScript(badIds);
    expect(badIdResult.valid).toBe(false);
    expect(badIdResult.issues.some((i) => i.field === 'hits[0].vfxId')).toBe(true);
    expect(badIdResult.issues.some((i) => i.field === 'hits[0].sfxId')).toBe(true);

    const dupA = createValidScript({ id: 'duplicate_move' });
    const dupB = createValidScript({ id: 'duplicate_move' });
    const dupRes = validateActionRegistry([dupA, dupB]);
    expect(dupRes.valid).toBe(false);
    expect(dupRes.issues.some((i) => i.message.includes('Duplicate'))).toBe(true);
    expect(() => createActionRegistry([dupA, dupB])).toThrow(ActionRegistryError);
  });

  it('fuzzes ActionScript weight partitions and hit.t bounds with fast-check', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 50, max: 2000 }),
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 10, maxLength: 10 }),
        (hitCount, activeMs, rawWeights) => {
          const slice = rawWeights.slice(0, hitCount);
          const total = slice.reduce((acc, v) => acc + v, 0);
          const hits = slice.map((w, idx) => ({
            t: (activeMs * idx) / hitCount,
            freezeMs: idx === hitCount - 1 ? 115 : 35,
            shakePx: idx === hitCount - 1 ? 5 : 2,
            impactFlash: idx === hitCount - 1,
            dmgWeight: w / total,
            vfxId: VFX_IDS[(idx + 1) % VFX_IDS.length]!,
            sfxId: SFX_IDS[(idx + 1) % SFX_IDS.length]!,
          }));

          const validScript: ActionScript = {
            id: `fuzz_${hitCount}_${activeMs}`,
            windupMs: 100,
            dashMs: 80,
            activeMs,
            recoveryMs: 140,
            isContinuousRanged: false,
            hits,
          };
          expect(validateActionScript(validScript).valid).toBe(true);

          const outOfBoundsScript: ActionScript = {
            ...validScript,
            hits: [
              ...hits.slice(0, -1),
              { ...hits[hits.length - 1]!, t: activeMs + 1 },
            ],
          };
          expect(validateActionScript(outOfBoundsScript).valid).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });
});
