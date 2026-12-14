import { describe, expect, it } from 'vitest';
import type { Card } from '../src/engine/cards';
import { allF1 } from '../src/engine/f1';
import { Race } from '../src/engine/race';
import type { TrackData } from '../src/engine/track';

/**
 * Every corner line you cross is its own speed check, even when two corners
 * come right after each other. Moving past a line with slipstream or ERS
 * also counts as crossing it (at your card speed, which they don't change).
 */
const track: TrackData = {
  id: 'double',
  name: 'Two corners close together',
  spaces: 30,
  corners: [
    { afterSpace: 9, speed: 7 },
    { afterSpace: 11, speed: 2 },
  ],
};

let nextId = 50000;
const speed = (v: number): Card => ({ id: nextId++, kind: 'speed', value: v });

function setup(ers = false) {
  const race = new Race({ track, cars: ['A', 'B'], laps: 2, seed: 3, ...(ers ? { f1: { ...allF1, tires: false, pits: false, weather: false, safetyCar: false } } : {}) });
  const [a, b] = race.cars;
  a.distance = 8;
  b.distance = 25;
  a.lane = 0;
  b.lane = 0;
  return { race, a, b };
}

function playUpToCorners(race: Race, car: Race['cars'][number], cards: Card[], gear: number, slip = false) {
  car.hand = [...cards, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)].slice(0, 7);
  car.deck = [speed(1), speed(1), speed(1), speed(1)];
  car.discard = [];
  race.startRound();
  for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
  race.plan(car, gear, cards.map((c) => c.id));
  race.reveal(car);
  race.cooldown(car);
  race.endReact(car);
  race.slipstream(car, slip);
}

describe('corner checks', () => {
  it('pays for each corner separately when crossing two in one move', () => {
    const { race, a } = setup();
    playUpToCorners(race, a, [speed(4)], 1);
    expect(a.distance).toBe(12); // past both lines (9 and 11)
    race.checkCorners(a);
    // Speed 4: free at the 7 corner, 2 over at the 2 corner.
    expect(a.engine).toHaveLength(6 - 2);
    const corners = race.events.filter((e) => e.type === 'corner');
    expect(corners).toHaveLength(2);
  });

  it('spins at the second corner if the two together cost too much', () => {
    const { race, a } = setup();
    a.distance = 7;
    playUpToCorners(race, a, [speed(4), speed(4)], 2);
    expect(a.distance).toBe(15);
    race.checkCorners(a);
    // 8 at the 7 corner = 1 Heat (pays), then 8 at the 2 corner = 6 more: only 5 left -> spin.
    expect(race.events.some((e) => e.type === 'spinout')).toBe(true);
  });

  it('a slipstream that carries you past a corner line makes you check that corner', () => {
    const { race, a, b } = setup();
    b.distance = 11; // right in front after A's move
    playUpToCorners(race, a, [speed(3)], 1, true);
    expect(a.distance).toBe(13); // 8 + 3 = 11, beside B, +2 slipstream = 13
    race.checkCorners(a);
    // Speed 3 (slipstream doesn't add speed): free at 7, 1 over at 2.
    expect(a.engine).toHaveLength(6 - 1);
  });

  it('ERS spaces that carry you past a corner line make you check that corner', () => {
    const { race, a } = setup(true);
    a.ers = 10;
    playUpToCorners(race, a, [speed(2)], 1);
    expect(a.distance).toBe(10); // past the 7 line only
    expect(race.canUseErs(a)).toBe(true);
    race.useErs(a);
    expect(a.distance).toBeGreaterThanOrEqual(12); // ERS carries A past the 2 line too
    const before = a.engine.length;
    race.checkCorners(a);
    // Speed 2 at both: nothing to pay, but the 2 corner must have been checked.
    expect(race.events.filter((e) => e.type === 'corner')).toHaveLength(2);
    expect(a.engine.length).toBe(before);
  });
});
