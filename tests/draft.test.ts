import { describe, expect, it } from 'vitest';
import { Draft, snakeOrder } from '../src/engine/draft';
import { allF1 } from '../src/engine/f1';
import { createRng } from '../src/engine/random';

describe('upgrade snake draft', () => {
  it('snake order goes forward, then backward', () => {
    expect(snakeOrder(['A', 'B', 'C'], 3)).toEqual(['A', 'B', 'C', 'C', 'B', 'A', 'A', 'B', 'C']);
  });

  it('everyone gets their cards; each card on the table is taken once; spares are left', () => {
    const d = new Draft(createRng(3), allF1, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 2, 3);
    expect(d.table.length).toBe(19);
    expect(d.current).toBe('A');
    while (!d.done) d.pick(d.available[0].slot);
    for (const p of Object.values(d.picks)) expect(p.length).toBe(2);
    expect(d.available.length).toBe(3);
    expect(d.current).toBeNull();
    // H picked last in round 1 and first in round 2.
    expect(d.order[7]).toBe('H');
    expect(d.order[8]).toBe('H');
  });

  it("can't take a card that's gone", () => {
    const d = new Draft(createRng(1), allF1, ['A', 'B'], 1);
    d.pick(0);
    expect(() => d.pick(0)).toThrow();
  });
});
