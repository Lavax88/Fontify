import { describe, it, expect, vi, afterEach } from 'vitest';
import { SmoothProgressAnimator } from '../src/ui/components/progressAnimator';

describe('SmoothProgressAnimator', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('interpolates smoothly from 0 to 100 across animation frames and resolves finish()', async () => {
    vi.useFakeTimers();
    let frameTime = 0;
    const queued: Array<FrameRequestCallback> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queued.push(cb);
      return queued.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const frames: number[] = [];
    const animator = new SmoothProgressAnimator({
      min: 0,
      max: 100,
      initial: 0,
      speed: 12,
      onFrame: (val) => frames.push(val),
    });

    animator.setTarget(100);
    const finishPromise = animator.finish(0);

    // Step 16ms frames until settled
    let safety = 0;
    while (queued.length > 0 && safety < 200) {
      const cb = queued.shift()!;
      frameTime += 16;
      cb(frameTime);
      safety++;
    }

    await finishPromise;

    expect(frames.length).toBeGreaterThan(5);
    expect(frames[0]).toBeGreaterThan(0);
    expect(frames[0]).toBeLessThan(100);
    expect(frames[frames.length - 1]).toBe(100);
  });

  it('supports trickle and cancel cleanly', () => {
    const queued: Array<FrameRequestCallback> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queued.push(cb);
      return queued.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const frames: number[] = [];
    const animator = new SmoothProgressAnimator({
      onFrame: (val) => frames.push(val),
    });

    animator.startTrickle(80, 30);
    expect(queued.length).toBe(1);

    queued.shift()!(16);
    queued.shift()!(66);

    expect(animator.getTarget()).toBeGreaterThan(0);
    expect(animator.getCurrent()).toBeGreaterThan(0);

    animator.cancel();
  });
});
