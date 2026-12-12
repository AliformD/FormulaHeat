/**
 * Seeded random numbers.
 *
 * A "seed" is a starting number. The same seed always gives the same list of
 * "random" numbers. That means the same seed gives the same card shuffle, so
 * we can replay a race exactly and track down bugs.
 *
 * This is like `new System.Random(seed)` in C#.
 *
 * The engine folder has NO graphics code. It only knows rules and numbers.
 */

export interface Rng {
  /** A number from 0 (included) up to 1 (not included). */
  next(): number;
  /** A whole number from min to max, both included. */
  int(min: number, max: number): number;
  /** Returns a new, shuffled copy of the list. The original list is not changed. */
  shuffle<T>(items: readonly T[]): T[];
}

/** Makes a random number maker from a seed. */
export function createRng(seed: number): Rng {
  // "Mulberry32": a small, fast, well tested formula for seeded random numbers.
  // `>>> 0` keeps the number a whole 32-bit number (like `uint` in C#).
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new Error(`int(min, max) needs whole numbers with min <= max. Got ${min}, ${max}.`);
    }
    return min + Math.floor(next() * (max - min + 1));
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    // Fisher-Yates shuffle: walk from the end, swap each card with a random
    // earlier card. Every order is equally likely.
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = int(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  return { next, int, shuffle };
}
