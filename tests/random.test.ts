import { describe, expect, it } from 'vitest';
import { createRng } from '../src/engine/random';

describe('seeded random numbers', () => {
  it('gives the same numbers for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next());
  });

  it('gives different numbers for different seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('keeps next() between 0 and 1', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const n = rng.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it('keeps int(min, max) inside the range and hits both ends', () => {
    const rng = createRng(99);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const n = rng.int(1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
      seen.add(n);
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('refuses a bad range', () => {
    expect(() => createRng(1).int(5, 2)).toThrow();
  });
});

describe('shuffle', () => {
  const deck = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it('keeps every card, just in a new order', () => {
    const shuffled = createRng(3).shuffle(deck);
    expect([...shuffled].sort((x, y) => x - y)).toEqual(deck);
  });

  it('does not change the original deck', () => {
    const copy = [...deck];
    createRng(3).shuffle(deck);
    expect(deck).toEqual(copy);
  });

  it('shuffles the same way for the same seed', () => {
    expect(createRng(5).shuffle(deck)).toEqual(createRng(5).shuffle(deck));
  });
});
