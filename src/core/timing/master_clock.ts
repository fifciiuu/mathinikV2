import {
  DEFAULT_TURN_GRACE_MS,
  MAX_DT_MS,
  type AutoPauseListener,
  type CleanupCallback,
  type ClockPhase,
  type ClockTick,
  type MasterClockOptions,
  type PauseReason,
  type ScheduleOptions,
  type TickListener,
  type TurnExpiryEvent,
  type TurnTimeoutListener,
  type VisibilityTransitionResult,
} from './clock_types.ts';

export * from './clock_types.ts';

type TaskDomain = 'sim' | 'display';

interface ScheduledTask {
  readonly id: number;
  readonly domain: TaskDomain;
  readonly dueAtMs: number;
  readonly token: number;
  readonly scopeToPhase: boolean;
  readonly callback: (motionToken: number) => void;
}

const SCHEDULE_EPSILON_MS = 1e-9;

export class MasterClock {
  private phase: ClockPhase;
  private motionToken = 1;
  private timeScale: number;

  private lastNowMs: number | null = null;
  private needsReanchor = false;

  private displayTimeMs = 0;
  private simTimeMs = 0;
  private hitstopRemainingMs = 0;

  private paused = false;
  private pauseReason: PauseReason = null;

  private hidden = false;
  private hiddenWallAtMs: number | null = null;
  private hiddenTurnAccruedMs = 0;

  private turnElapsedMs = 0;
  private turnLimitMs: number | null = null;
  private turnGraceMs = DEFAULT_TURN_GRACE_MS;
  private turnExpired = false;
  private pendingTurnExpiry: TurnExpiryEvent | null = null;

  private nextTaskId = 1;
  private readonly tasks = new Map<number, ScheduledTask>();
  private readonly tickListeners = new Set<TickListener>();
  private readonly phaseCleanups = new Set<CleanupCallback>();
  private readonly turnTimeoutListeners = new Set<TurnTimeoutListener>();
  private readonly expiredTurnResumeListeners = new Set<TurnTimeoutListener>();
  private readonly autoPauseListeners = new Set<AutoPauseListener>();

  constructor(options?: MasterClockOptions) {
    this.phase = options?.initialPhase ?? 'MENU';
    this.timeScale = sanitizeTimeScale(options?.timeScale ?? 1);
  }

  getPhase(): ClockPhase { return this.phase; }
  getMotionToken(): number { return this.motionToken; }
  getDisplayTimeMs(): number { return this.displayTimeMs; }
  getSimTimeMs(): number { return this.simTimeMs; }
  getHitstopRemainingMs(): number { return this.hitstopRemainingMs; }
  isHitstopActive(): boolean { return this.hitstopRemainingMs > 0; }
  isPaused(): boolean { return this.paused; }
  getPauseReason(): PauseReason { return this.pauseReason; }
  isHidden(): boolean { return this.hidden; }
  getTimeScale(): number { return this.timeScale; }
  setTimeScale(scale: number): void { this.timeScale = sanitizeTimeScale(scale); }
  getTurnElapsedMs(): number { return this.turnElapsedMs; }
  getTurnLimitMs(): number | null { return this.turnLimitMs; }
  getTurnGraceMs(): number { return this.turnGraceMs; }
  isTurnExpired(): boolean { return this.turnExpired; }
  hasPendingTurnExpiry(): boolean { return this.pendingTurnExpiry !== null; }
  getPendingTurnExpiry(): TurnExpiryEvent | null { return this.pendingTurnExpiry; }
  getPendingTaskCount(): number { return this.tasks.size; }

  isFrozen(): boolean {
    if (this.hidden || this.paused) {
      return !this.isLiveTurnActive();
    }
    return false;
  }

  getTurnRemainingMs(): number | null {
    return this.turnLimitMs === null
      ? null
      : Math.max(0, this.turnLimitMs - this.turnElapsedMs);
  }

  isTurnInGraceWindow(): boolean {
    if (this.phase !== 'PLAYER_TURN' || this.turnExpired || this.turnLimitMs === null) {
      return false;
    }
    return (
      this.turnElapsedMs > this.turnLimitMs + SCHEDULE_EPSILON_MS &&
      this.turnElapsedMs <= this.turnLimitMs + this.turnGraceMs + SCHEDULE_EPSILON_MS
    );
  }

  consumePendingTurnExpiry(): TurnExpiryEvent | null {
    const event = this.pendingTurnExpiry;
    this.pendingTurnExpiry = null;
    return event;
  }

  startPlayerTurn(
    limitMs: number | null = null,
    graceMs: number = DEFAULT_TURN_GRACE_MS,
  ): number {
    const token = this.setPhase('PLAYER_TURN');
    this.turnElapsedMs = 0;
    this.turnLimitMs = sanitizeOptionalLimit(limitMs);
    this.turnGraceMs = sanitizeGraceMs(graceMs);
    this.turnExpired = false;
    this.pendingTurnExpiry = null;
    return token;
  }

  resetTurnTimer(limitMs?: number | null, graceMs?: number): void {
    this.turnElapsedMs = 0;
    if (limitMs !== undefined) {
      this.turnLimitMs = sanitizeOptionalLimit(limitMs);
    }
    if (graceMs !== undefined) {
      this.turnGraceMs = sanitizeGraceMs(graceMs);
    }
    this.turnExpired = false;
    this.pendingTurnExpiry = null;
  }

  setPhase(nextPhase: ClockPhase): number {
    const prevPhase = this.phase;
    this.flushPhaseCleanupsAndScopedTasks();
    this.hitstopRemainingMs = 0;
    this.phase = nextPhase;
    this.motionToken += 1;

    if (prevPhase === 'PLAYER_TURN' && nextPhase !== 'PLAYER_TURN') {
      this.turnLimitMs = null;
      this.turnExpired = false;
      this.pendingTurnExpiry = null;
      if (this.hidden && !this.paused) {
        this.paused = true;
        this.pauseReason = 'BACKGROUND_TURN_END';
        this.emitAutoPause('BACKGROUND_TURN_END');
      }
      if (this.paused) {
        this.needsReanchor = true;
      }
    }

    return this.motionToken;
  }

  advanceMotionToken(): number {
    this.flushPhaseCleanupsAndScopedTasks();
    this.hitstopRemainingMs = 0;
    this.motionToken += 1;
    return this.motionToken;
  }

  triggerHitstop(durationMs: number): void {
    if (Number.isFinite(durationMs) && durationMs > this.hitstopRemainingMs) {
      this.hitstopRemainingMs = durationMs;
    }
  }

  clearHitstop(): void {
    this.hitstopRemainingMs = 0;
  }

  setPaused(paused: boolean, nowMs?: number): void {
    if (paused === this.paused) {
      if (nowMs !== undefined && Number.isFinite(nowMs)) {
        this.lastNowMs = nowMs;
        this.needsReanchor = false;
      }
      return;
    }

    if (paused) {
      this.paused = true;
      this.pauseReason = 'MANUAL';
      if (nowMs !== undefined && Number.isFinite(nowMs)) {
        this.lastNowMs = nowMs;
        this.needsReanchor = false;
      } else if (!this.isLiveTurnActive()) {
        this.needsReanchor = true;
      }
      return;
    }

    const wasFrozen = this.isFrozen();
    this.paused = false;
    this.pauseReason = null;
    if (nowMs !== undefined && Number.isFinite(nowMs)) {
      this.lastNowMs = nowMs;
      this.needsReanchor = false;
    } else if (wasFrozen) {
      this.needsReanchor = true;
    }

    if (this.phase === 'PLAYER_TURN' && this.pendingTurnExpiry !== null) {
      const pending = this.pendingTurnExpiry;
      for (const listener of [...this.expiredTurnResumeListeners]) {
        listener(pending);
      }
    }
  }

  onVisibilityChange(
    hidden: boolean,
    nowMs: number,
    wallNowMs?: number,
  ): VisibilityTransitionResult {
    const safeNowMs = Number.isFinite(nowMs) ? nowMs : (this.lastNowMs ?? 0);
    const safeWallNowMs =
      wallNowMs !== undefined && Number.isFinite(wallNowMs)
        ? wallNowMs
        : safeNowMs;

    if (hidden === this.hidden) {
      return {
        hidden: this.hidden,
        wallDeltaMs: 0,
        appliedTurnDeltaMs: 0,
        turnExpired: this.turnExpired,
        autoPaused: false,
      };
    }

    if (hidden) {
      let appliedPreHideTurnMs = 0;
      if (this.isLiveTurnActive() && this.lastNowMs !== null && !this.needsReanchor) {
        const preHideDelta = Math.max(0, safeNowMs - this.lastNowMs);
        if (preHideDelta > 0) {
          appliedPreHideTurnMs = preHideDelta;
          this.turnElapsedMs += preHideDelta;
        }
      }

      this.hidden = true;
      this.hiddenWallAtMs = safeWallNowMs;
      this.hiddenTurnAccruedMs = 0;
      this.lastNowMs = safeNowMs;
      this.needsReanchor = false;

      const autoPaused = this.checkTurnExpiry(true);
      return {
        hidden: true,
        wallDeltaMs: 0,
        appliedTurnDeltaMs: appliedPreHideTurnMs,
        turnExpired: this.turnExpired,
        autoPaused,
      };
    }

    // Wall-clock delta stays accurate even if monotonic performance.now() pauses during mobile OS sleep
    const wallDeltaMs =
      this.hiddenWallAtMs !== null
        ? Math.max(0, safeWallNowMs - this.hiddenWallAtMs)
        : 0;
    const remainingWallTurnMs = Math.max(0, wallDeltaMs - this.hiddenTurnAccruedMs);

    this.hidden = false;
    this.hiddenWallAtMs = null;
    this.hiddenTurnAccruedMs = 0;
    this.lastNowMs = safeNowMs;
    this.needsReanchor = false;

    let appliedTurnDeltaMs = 0;
    let autoPaused = false;
    if (this.isLiveTurnActive() && remainingWallTurnMs > 0) {
      this.turnElapsedMs += remainingWallTurnMs;
      appliedTurnDeltaMs = remainingWallTurnMs;
      autoPaused = this.checkTurnExpiry(true);
    }

    return {
      hidden: false,
      wallDeltaMs,
      appliedTurnDeltaMs,
      turnExpired: this.turnExpired,
      autoPaused,
    };
  }

  step(nowMs: number): ClockTick {
    const safeNowMs = Number.isFinite(nowMs) ? nowMs : (this.lastNowMs ?? 0);

    if (this.lastNowMs === null || this.needsReanchor) {
      this.lastNowMs = safeNowMs;
      this.needsReanchor = false;
      const anchorTick = this.buildTick(safeNowMs, 0, 0, 0, 0, 0);
      this.emitTick(anchorTick);
      return anchorTick;
    }

    const rawDtMs = Math.max(0, safeNowMs - this.lastNowMs);
    this.lastNowMs = safeNowMs;

    if (this.hidden) {
      let turnDtMs = 0;
      if (this.isLiveTurnActive() && rawDtMs > 0) {
        this.turnElapsedMs += rawDtMs;
        this.hiddenTurnAccruedMs += rawDtMs;
        turnDtMs = rawDtMs;
        this.checkTurnExpiry(true);
      }
      const hiddenTick = this.buildTick(safeNowMs, rawDtMs, 0, 0, 0, turnDtMs);
      this.emitTick(hiddenTick);
      return hiddenTick;
    }

    if (this.paused) {
      const clampedDtMs = Math.min(MAX_DT_MS, rawDtMs);
      if (this.isLiveTurnActive()) {
        this.turnElapsedMs += clampedDtMs;
        this.checkTurnExpiry(false);
        const pausedTurnTick = this.buildTick(safeNowMs, rawDtMs, clampedDtMs, 0, 0, clampedDtMs);
        this.emitTick(pausedTurnTick);
        return pausedTurnTick;
      }

      const frozenTick = this.buildTick(safeNowMs, rawDtMs, 0, 0, 0, 0);
      this.emitTick(frozenTick);
      return frozenTick;
    }

    const clampedDtMs = Math.min(MAX_DT_MS, rawDtMs);
    const displayDtMs = clampedDtMs;
    this.displayTimeMs += displayDtMs;

    const scaledDtMs = clampedDtMs * this.timeScale;
    let simDtMs = 0;

    if (this.hitstopRemainingMs > 0) {
      // Split partial hitstop exit so 60 Hz and 120 Hz accrue identical simTimeMs
      if (scaledDtMs <= this.hitstopRemainingMs) {
        this.hitstopRemainingMs -= scaledDtMs;
      } else {
        simDtMs = scaledDtMs - this.hitstopRemainingMs;
        this.hitstopRemainingMs = 0;
      }
    } else {
      simDtMs = scaledDtMs;
    }

    this.simTimeMs += simDtMs;

    let turnDtMs = 0;
    if (this.isLiveTurnActive()) {
      turnDtMs = clampedDtMs;
      this.turnElapsedMs += turnDtMs;
      this.checkTurnExpiry(false);
    }

    this.flushDueTasks('display', this.displayTimeMs);
    if (simDtMs > 0) {
      this.flushDueTasks('sim', this.simTimeMs);
    }

    const tick = this.buildTick(safeNowMs, rawDtMs, clampedDtMs, displayDtMs, simDtMs, turnDtMs);
    this.emitTick(tick);
    return tick;
  }

  scheduleSim(delayMs: number, callback: (motionToken: number) => void, options?: ScheduleOptions): number {
    return this.scheduleTask('sim', delayMs, callback, options);
  }

  scheduleDisplay(delayMs: number, callback: (motionToken: number) => void, options?: ScheduleOptions): number {
    return this.scheduleTask('display', delayMs, callback, options);
  }

  cancelTask(taskId: number): boolean { return this.tasks.delete(taskId); }

  subscribe(listener: TickListener): () => void {
    this.tickListeners.add(listener);
    return () => { this.tickListeners.delete(listener); };
  }

  onPhaseCleanup(cleanup: CleanupCallback): () => void {
    this.phaseCleanups.add(cleanup);
    return () => { this.phaseCleanups.delete(cleanup); };
  }

  onTurnTimeout(listener: TurnTimeoutListener): () => void {
    this.turnTimeoutListeners.add(listener);
    return () => { this.turnTimeoutListeners.delete(listener); };
  }

  onExpiredTurnResume(listener: TurnTimeoutListener): () => void {
    this.expiredTurnResumeListeners.add(listener);
    return () => { this.expiredTurnResumeListeners.delete(listener); };
  }

  onAutoPause(listener: AutoPauseListener): () => void {
    this.autoPauseListeners.add(listener);
    return () => { this.autoPauseListeners.delete(listener); };
  }

  private isLiveTurnActive(): boolean {
    return this.phase === 'PLAYER_TURN' && !this.turnExpired;
  }

  private checkTurnExpiry(fromBackground: boolean): boolean {
    if (this.phase !== 'PLAYER_TURN' || this.turnExpired || this.turnLimitMs === null) {
      return false;
    }

    // Wait strictly past turnLimitMs + turnGraceMs so evaluator.ts +100ms grace remains intact
    const hardDeadlineMs = this.turnLimitMs + this.turnGraceMs;
    if (this.turnElapsedMs <= hardDeadlineMs + SCHEDULE_EPSILON_MS) {
      return false;
    }

    const wasPaused = this.paused;
    this.turnExpired = true;
    let autoPaused = false;
    if (fromBackground && !this.paused) {
      this.paused = true;
      this.pauseReason = 'BACKGROUND_TURN_END';
      autoPaused = true;
    }

    const event: TurnExpiryEvent = {
      turnElapsedMs: this.turnElapsedMs,
      turnLimitMs: this.turnLimitMs,
      turnGraceMs: this.turnGraceMs,
      expiredWhilePaused: wasPaused || autoPaused,
      expiredWhileHidden: fromBackground || this.hidden,
      motionToken: this.motionToken,
    };
    this.pendingTurnExpiry = event;

    for (const listener of [...this.turnTimeoutListeners]) {
      listener(event);
    }

    if (autoPaused) {
      this.emitAutoPause('BACKGROUND_TURN_END');
    }
    return autoPaused;
  }

  private scheduleTask(
    domain: TaskDomain,
    delayMs: number,
    callback: (motionToken: number) => void,
    options?: ScheduleOptions,
  ): number {
    const safeDelay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
    const baseTime = domain === 'sim' ? this.simTimeMs : this.displayTimeMs;
    const id = this.nextTaskId;
    this.nextTaskId += 1;

    this.tasks.set(id, {
      id,
      domain,
      dueAtMs: baseTime + safeDelay,
      token: this.motionToken,
      scopeToPhase: options?.scopeToPhase ?? true,
      callback,
    });
    return id;
  }

  private flushDueTasks(domain: TaskDomain, currentTimeMs: number): void {
    const due: ScheduledTask[] = [];
    for (const task of this.tasks.values()) {
      if (task.domain === domain && currentTimeMs + SCHEDULE_EPSILON_MS >= task.dueAtMs) {
        due.push(task);
      }
    }
    if (due.length === 0) return;

    due.sort((a, b) => a.dueAtMs - b.dueAtMs || a.id - b.id);
    for (const task of due) {
      if (!this.tasks.has(task.id)) continue;
      if (task.scopeToPhase && task.token !== this.motionToken) {
        this.tasks.delete(task.id);
        continue;
      }
      this.tasks.delete(task.id);
      task.callback(this.motionToken);
    }
  }

  private flushPhaseCleanupsAndScopedTasks(): void {
    for (const [id, task] of this.tasks.entries()) {
      if (task.scopeToPhase) this.tasks.delete(id);
    }
    const cleanups = [...this.phaseCleanups];
    this.phaseCleanups.clear();
    for (const cleanup of cleanups) cleanup();
  }

  private emitTick(tick: ClockTick): void {
    for (const listener of [...this.tickListeners]) listener(tick);
  }

  private emitAutoPause(reason: Exclude<PauseReason, null>): void {
    const token = this.motionToken;
    for (const listener of [...this.autoPauseListeners]) listener(reason, token);
  }

  private buildTick(
    nowMs: number,
    rawDtMs: number,
    clampedDtMs: number,
    displayDtMs: number,
    simDtMs: number,
    turnDtMs: number,
  ): ClockTick {
    return {
      nowMs,
      rawDtMs,
      clampedDtMs,
      displayDtMs,
      simDtMs,
      turnDtMs,
      displayTimeMs: this.displayTimeMs,
      simTimeMs: this.simTimeMs,
      turnElapsedMs: this.turnElapsedMs,
      turnRemainingMs: this.getTurnRemainingMs(),
      turnInGraceWindow: this.isTurnInGraceWindow(),
      turnExpired: this.turnExpired,
      hitstopActive: this.hitstopRemainingMs > 0,
      hitstopRemainingMs: this.hitstopRemainingMs,
      isPaused: this.paused,
      pauseReason: this.pauseReason,
      isHidden: this.hidden,
      isFrozen: this.isFrozen(),
      phase: this.phase,
      motionToken: this.motionToken,
    };
  }
}

function sanitizeTimeScale(scale: number): number {
  return Number.isFinite(scale) && scale >= 0 ? scale : 1;
}

function sanitizeOptionalLimit(limitMs: number | null): number | null {
  return limitMs !== null && Number.isFinite(limitMs) && limitMs >= 0 ? limitMs : null;
}

function sanitizeGraceMs(graceMs: number): number {
  return Number.isFinite(graceMs) && graceMs >= 0 ? graceMs : DEFAULT_TURN_GRACE_MS;
}
