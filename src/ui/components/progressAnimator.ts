/**
 * Smooth frame-rate-independent progress animator for M3E progress indicators.
 * Supports smooth tweening between discrete progress updates, optional gentle
 * trickle during slow operations, and graceful completion at 100%.
 */

export interface SmoothProgressOptions {
  min?: number;
  max?: number;
  initial?: number;
  /** Exponential smoothing speed (higher = faster catch-up). Default: 10 */
  speed?: number;
  onFrame: (value: number) => void;
}

export class SmoothProgressAnimator {
  private readonly min: number;
  private readonly max: number;
  private readonly speed: number;
  private readonly onFrame: (value: number) => void;

  private current: number;
  private target: number;
  private rafId: number | null = null;
  private lastTimestamp: number | null = null;
  private trickleCap: number | null = null;
  private trickleRate = 0;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private finishResolvers: Array<() => void> = [];

  constructor(options: SmoothProgressOptions) {
    this.min = options.min ?? 0;
    this.max = options.max ?? 100;
    this.speed = options.speed ?? 10;
    this.onFrame = options.onFrame;
    this.current = this.clamp(options.initial ?? this.min);
    this.target = this.current;
  }

  private clamp(val: number): number {
    return Math.max(this.min, Math.min(this.max, val));
  }

  public getCurrent(): number {
    return this.current;
  }

  public getTarget(): number {
    return this.target;
  }

  /**
   * Sets a new target value and starts animating toward it.
   * Falls back to immediate update in non-browser/test environments without rAF.
   */
  public setTarget(value: number, options?: { immediate?: boolean }): void {
    this.target = this.clamp(value);

    if (options?.immediate || typeof requestAnimationFrame === 'undefined') {
      this.stopRaf();
      this.current = this.target;
      this.onFrame(this.current);
      if (Math.abs(this.current - this.max) < 0.01) {
        this.resolveFinishWaiters();
      }
      return;
    }

    this.ensureRunning();
  }

  /**
   * Gently advances target up to `cap` at `ratePerSec` so progress never looks stalled.
   * Real setTarget() calls above `cap` or current target take precedence.
   */
  public startTrickle(cap = 85, ratePerSec = 18): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    this.trickleCap = this.clamp(cap);
    this.trickleRate = Math.max(0, ratePerSec);
    this.ensureRunning();
  }

  public stopTrickle(): void {
    this.trickleCap = null;
    this.trickleRate = 0;
  }

  /**
   * Animates smoothly to max (100%) and optionally holds briefly so 100% is visible.
   */
  public finish(holdMs = 160): Promise<void> {
    this.stopTrickle();
    this.target = this.max;

    if (typeof requestAnimationFrame === 'undefined') {
      this.stopRaf();
      this.current = this.max;
      this.onFrame(this.current);
      return Promise.resolve();
    }

    if (Math.abs(this.current - this.max) < 0.15) {
      this.current = this.max;
      this.onFrame(this.current);
      if (holdMs <= 0) return Promise.resolve();
      return new Promise(resolve => {
        this.holdTimer = setTimeout(() => {
          this.holdTimer = null;
          resolve();
        }, holdMs);
      });
    }

    return new Promise(resolve => {
      this.finishResolvers.push(() => {
        if (holdMs <= 0) {
          resolve();
          return;
        }
        this.holdTimer = setTimeout(() => {
          this.holdTimer = null;
          resolve();
        }, holdMs);
      });
      this.ensureRunning();
    });
  }

  public cancel(): void {
    this.stopTrickle();
    this.stopRaf();
    if (this.holdTimer !== null) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    this.resolveFinishWaiters();
  }

  /**
   * Resets internal current/target state without emitting an onFrame update.
   */
  public reset(value = this.min): void {
    this.cancel();
    this.current = this.clamp(value);
    this.target = this.current;
  }

  private ensureRunning(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = null;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopRaf(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTimestamp = null;
  }

  private resolveFinishWaiters(): void {
    if (this.finishResolvers.length === 0) return;
    const resolvers = this.finishResolvers.splice(0);
    for (const r of resolvers) r();
  }

  private tick = (timestamp: number): void => {
    this.rafId = null;
    const dt = this.lastTimestamp === null
      ? 1 / 60
      : Math.min(0.1, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    if (this.trickleCap !== null && this.target < this.trickleCap) {
      this.target = Math.min(this.trickleCap, this.target + this.trickleRate * dt);
    }

    const diff = this.target - this.current;
    if (Math.abs(diff) < 0.15) {
      this.current = this.target;
    } else {
      // Smooth exponential ease-out with a minimum linear floor so it finishes crisply
      const factor = 1 - Math.exp(-this.speed * dt);
      const step = diff * factor;
      const minStep = Math.sign(diff) * Math.min(Math.abs(diff), 18 * dt);
      this.current += Math.abs(step) > Math.abs(minStep) ? step : minStep;
    }

    this.onFrame(this.current);

    const needsMore =
      Math.abs(this.target - this.current) >= 0.15 ||
      (this.trickleCap !== null && this.target < this.trickleCap);

    if (needsMore) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.lastTimestamp = null;
      if (Math.abs(this.current - this.max) < 0.15) {
        this.current = this.max;
        this.onFrame(this.current);
        this.resolveFinishWaiters();
      }
    }
  };
}
