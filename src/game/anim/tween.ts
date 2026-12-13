/**
 * Tweens: smooth changes over time ("move this car from A to B in 0.4 seconds").
 *
 * `tween(ms, update)` calls `update(t)` every frame with t going from 0 to 1,
 * and gives back a Promise that finishes when the tween is done. A Promise is
 * like a C# Task: you can `await` it.
 */

type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  in: (t: number) => t * t * t,
  back: (t: number) => {
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  },
} satisfies Record<string, Ease>;

interface Running {
  elapsed: number;
  duration: number;
  update: (t: number) => void;
  ease: Ease;
  done: () => void;
}

const running: Running[] = [];

/** Global speed for all animations. 2 = twice as fast. Set from the settings. */
export const animationSettings = { speed: 1, paused: false };

export function tween(durationMs: number, update: (t: number) => void, easing: Ease = ease.inOut): Promise<void> {
  const duration = durationMs / animationSettings.speed;
  if (duration <= 1) {
    update(1);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    running.push({ elapsed: 0, duration, update, ease: easing, done: resolve });
  });
}

/** Wait a little. */
export function wait(ms: number): Promise<void> {
  return tween(ms, () => {});
}

/** Called every frame by the game. */
export function updateTweens(deltaMs: number): void {
  if (animationSettings.paused) return;
  for (let i = running.length - 1; i >= 0; i--) {
    const r = running[i];
    r.elapsed += deltaMs;
    const t = Math.min(1, r.elapsed / r.duration);
    r.update(r.ease(t));
    if (t >= 1) {
      running.splice(i, 1);
      r.done();
    }
  }
}

/** Finish every running tween right now (used when skipping animations). */
export function finishAllTweens(): void {
  const paused = animationSettings.paused;
  animationSettings.paused = false;
  updateTweens(1e9);
  animationSettings.paused = paused;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Drop every running tween without finishing it. Used when leaving a screen:
 * anything still waiting on an animation just stops (it never continues).
 */
export function clearTweens(): void {
  running.length = 0;
}
