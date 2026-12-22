export const MAX_DT_MS = 50;
export const DEFAULT_TURN_GRACE_MS = 100;

export const CLOCK_PHASES = [
  'MENU',
  'INTRO',
  'CORRIDOR',
  'NAMEPLATE',
  'ENEMY_INTRO',
  'TURN_STEP',
  'DOT_TICK',
  'WEAPON_SWAP',
  'PLAYER_TURN',
  'VERDICT_HOLD',
  'ACTION_CINEMATIC',
  'DEATH_COLLAPSE',
  'VICTORY_FLOURISH',
  'REWARD_MODAL',
  'STAIRS',
  'OUTRO',
] as const;

export type ClockPhase = (typeof CLOCK_PHASES)[number];

export type PauseReason = 'MANUAL' | 'BACKGROUND_TURN_END' | null;

export interface ClockTick {
  readonly nowMs: number;
  readonly rawDtMs: number;
  readonly clampedDtMs: number;
  readonly displayDtMs: number;
  readonly simDtMs: number;
  readonly turnDtMs: number;
  readonly displayTimeMs: number;
  readonly simTimeMs: number;
  readonly turnElapsedMs: number;
  readonly turnRemainingMs: number | null;
  readonly turnInGraceWindow: boolean;
  readonly turnExpired: boolean;
  readonly hitstopActive: boolean;
  readonly hitstopRemainingMs: number;
  readonly isPaused: boolean;
  readonly pauseReason: PauseReason;
  readonly isHidden: boolean;
  readonly isFrozen: boolean;
  readonly phase: ClockPhase;
  readonly motionToken: number;
}

export interface TurnExpiryEvent {
  readonly turnElapsedMs: number;
  readonly turnLimitMs: number;
  readonly turnGraceMs: number;
  readonly expiredWhilePaused: boolean;
  readonly expiredWhileHidden: boolean;
  readonly motionToken: number;
}

export interface VisibilityTransitionResult {
  readonly hidden: boolean;
  readonly wallDeltaMs: number;
  readonly appliedTurnDeltaMs: number;
  readonly turnExpired: boolean;
  readonly autoPaused: boolean;
}

export interface ScheduleOptions {
  readonly scopeToPhase?: boolean;
}

export interface MasterClockOptions {
  readonly initialPhase?: ClockPhase;
  readonly timeScale?: number;
}

export type TickListener = (tick: ClockTick) => void;
export type CleanupCallback = () => void;
export type TurnTimeoutListener = (event: TurnExpiryEvent) => void;
export type AutoPauseListener = (
  reason: Exclude<PauseReason, null>,
  motionToken: number,
) => void;
