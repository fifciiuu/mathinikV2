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
  getHitAbsoluteTimeMs,
  type ActionScript,
} from '../src/core/timing/action_schema.ts';

function createValidScript(): ActionScript {
  return {
    id: 'sword_crit_3hit',
    windupMs: 120,
    dashMs: 140,
    activeMs: 420,
    recoveryMs: 180,
    isContinuousRanged: false,
    hits: [
      { t: 0, freezeMs: 35, shakePx: 3, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
      { t: 180, freezeMs: 35, shakePx: 3, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
      { t: 420, freezeMs: 115, shakePx: 5, impactFlash: true, dmgWeight: 0.5, vfxId: 'impact_crit', sfxId: 'sword_crit' },
    ],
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

    clock.setPaused(false);
    const resumeAnchor = clock.step(25_000);
    expect(resumeAnchor.rawDtMs).toBe(0);
    expect(resumeAnchor.simDtMs).toBe(0);
    expect(clock.getSimTimeMs()).toBe(20);

    const nextFrame = clock.step(25_016);
    expect(nextFrame.simDtMs).toBe(16);
    expect(clock.getSimTimeMs()).toBe(36);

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

    driver.dispose();
    expect(driver.isDisposed()).toBe(true);
    expect(rafQueue.size).toBe(0);
    expect(cancelledIds.length).toBe(1);
    expect(docListeners.size).toBe(0);

    resolveHandle!({ remove: capRemove });
    await Promise.resolve();
    expect(capRemove).toHaveBeenCalledTimes(1);

    nowMs = 900;
    wallNowMs += 5000;
    capturedListener!({ isActive: false });
    expect(clock.isHidden()).toBe(false);
  });
});
