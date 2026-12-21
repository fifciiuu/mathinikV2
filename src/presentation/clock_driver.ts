import type {
  ClockTick,
  MasterClock,
  VisibilityTransitionResult,
} from '../core/timing/master_clock.ts';

export interface CapacitorListenerHandle {
  remove(): void | Promise<void>;
}

export interface CapacitorAppState {
  readonly isActive: boolean;
}

export interface CapacitorAppBridge {
  addListener(
    eventName: 'appStateChange',
    listenerFunc: (state: CapacitorAppState) => void,
  ): CapacitorListenerHandle | Promise<CapacitorListenerHandle>;
}

export interface VisibilityDocumentLike {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface ClockDriverOptions {
  readonly now?: () => number;
  readonly wallNow?: () => number;
  readonly requestFrame?: (cb: (timestamp: number) => void) => number;
  readonly cancelFrame?: (handle: number) => void;
  readonly doc?: VisibilityDocumentLike | null;
  readonly capacitorApp?: CapacitorAppBridge | null;
  readonly onTick?: (tick: ClockTick) => void;
  readonly onVisibilityTransition?: (result: VisibilityTransitionResult) => void;
}

interface GlobalCapacitorContainer {
  readonly Capacitor?: {
    readonly Plugins?: {
      readonly App?: CapacitorAppBridge;
    };
  };
}

function resolveDefaultCapacitorApp(): CapacitorAppBridge | null {
  const container = globalThis as unknown as GlobalCapacitorContainer;
  const app = container.Capacitor?.Plugins?.App;
  if (app && typeof app.addListener === 'function') {
    return app;
  }
  return null;
}

function resolveDefaultDocument(): VisibilityDocumentLike | null {
  if (typeof document !== 'undefined') {
    return document;
  }
  return null;
}

function resolveDefaultNow(): () => number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return () => performance.now();
  }
  return () => Date.now();
}

export class ClockDriver {
  private readonly clock: MasterClock;
  private readonly now: () => number;
  private readonly wallNow: () => number;
  private readonly requestFrame: (cb: (timestamp: number) => void) => number;
  private readonly cancelFrame: (handle: number) => void;
  private readonly doc: VisibilityDocumentLike | null;
  private readonly capacitorApp: CapacitorAppBridge | null;
  private readonly onTickCallback: ((tick: ClockTick) => void) | undefined;
  private readonly onVisibilityCallback:
    | ((result: VisibilityTransitionResult) => void)
    | undefined;

  private running = false;
  private disposed = false;
  private rafHandle: number | null = null;
  private listenersAttached = false;
  private capacitorHandle: CapacitorListenerHandle | null = null;
  private capacitorAttachGeneration = 0;

  private readonly handleFrame = (): void => {
    this.rafHandle = null;
    if (!this.running || this.disposed) {
      return;
    }

    const tick = this.clock.step(this.now());
    this.onTickCallback?.(tick);

    if (this.running && !this.disposed) {
      this.rafHandle = this.requestFrame(this.handleFrame);
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (!this.running || this.disposed || !this.doc) {
      return;
    }
    const result = this.clock.onVisibilityChange(
      this.doc.hidden,
      this.now(),
      this.wallNow(),
    );
    this.onVisibilityCallback?.(result);
  };

  private readonly handleCapacitorAppState = (state: CapacitorAppState): void => {
    if (!this.running || this.disposed) {
      return;
    }
    const result = this.clock.onVisibilityChange(
      !state.isActive,
      this.now(),
      this.wallNow(),
    );
    this.onVisibilityCallback?.(result);
  };

  constructor(clock: MasterClock, options?: ClockDriverOptions) {
    this.clock = clock;
    this.now = options?.now ?? resolveDefaultNow();
    this.wallNow = options?.wallNow ?? (() => Date.now());
    this.requestFrame =
      options?.requestFrame ?? ((cb) => requestAnimationFrame(cb));
    this.cancelFrame =
      options?.cancelFrame ?? ((handle) => cancelAnimationFrame(handle));
    this.doc =
      options?.doc !== undefined ? options.doc : resolveDefaultDocument();
    this.capacitorApp =
      options?.capacitorApp !== undefined
        ? options.capacitorApp
        : resolveDefaultCapacitorApp();
    this.onTickCallback = options?.onTick;
    this.onVisibilityCallback = options?.onVisibilityTransition;
  }

  isRunning(): boolean {
    return this.running;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  start(): void {
    if (this.disposed || this.running) {
      return;
    }
    this.running = true;
    this.attachLifecycleListeners();

    const startNow = this.now();
    if (this.doc && this.doc.hidden) {
      const result = this.clock.onVisibilityChange(true, startNow, this.wallNow());
      this.onVisibilityCallback?.(result);
    } else {
      const tick = this.clock.step(startNow);
      this.onTickCallback?.(tick);
    }

    if (this.running && !this.disposed) {
      this.rafHandle = this.requestFrame(this.handleFrame);
    }
  }

  stop(): void {
    if (!this.running) {
      return;
    }
    this.running = false;
    if (this.rafHandle !== null) {
      this.cancelFrame(this.rafHandle);
      this.rafHandle = null;
    }
    this.detachLifecycleListeners();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.stop();
    this.disposed = true;
  }

  private attachLifecycleListeners(): void {
    if (this.listenersAttached) {
      return;
    }
    this.listenersAttached = true;

    if (this.doc) {
      this.doc.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    if (this.capacitorApp) {
      this.capacitorAttachGeneration += 1;
      const generation = this.capacitorAttachGeneration;
      const maybeHandle = this.capacitorApp.addListener(
        'appStateChange',
        this.handleCapacitorAppState,
      );

      if (isPromiseLike<CapacitorListenerHandle>(maybeHandle)) {
        void maybeHandle.then((handle) => {
          if (
            this.disposed ||
            !this.listenersAttached ||
            generation !== this.capacitorAttachGeneration
          ) {
            void handle.remove();
            return;
          }
          this.capacitorHandle = handle;
        });
      } else {
        this.capacitorHandle = maybeHandle;
      }
    }
  }

  private detachLifecycleListeners(): void {
    if (!this.listenersAttached) {
      return;
    }
    this.listenersAttached = false;
    this.capacitorAttachGeneration += 1;

    if (this.doc) {
      this.doc.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
    }

    if (this.capacitorHandle) {
      const handle = this.capacitorHandle;
      this.capacitorHandle = null;
      void handle.remove();
    }
  }
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}
