import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { Bot, makeProfile } from '../src/engine/bot';
import type { Card } from '../src/engine/cards';
import type { CarState } from '../src/engine/car';
import { allF1, cornerWear, defaultF1, setsForRace, tireBonus, wearLapScale } from '../src/engine/f1';
import { Race, type Driver } from '../src/engine/race';
import { createRng } from '../src/engine/random';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import type { TrackData } from '../src/engine/track';

const track: TrackData = {
  id: 'unit',
  name: 'Unit',
  spaces: 20,
  corners: [{ afterSpace: 9, speed: 3 }],
  pit: { entryAfterSpace: 12, exitSpace: 2 },
};
let id = 50000;
const speed = (v: number): Card => ({ id: id++, kind: 'speed', value: v });
const tiresOnly = { ...allF1, pits: false, ers: false, weather: false, safetyCar: false };

function setup(cars = 2) {
  const race = new Race({ track, cars: ['A', 'B', 'C'].slice(0, cars), laps: 2, seed: 1, f1: tiresOnly });
  race.cars.forEach((c, i) => {
    c.distance = -i * 5;
    c.lane = 0;
  });
  return race;
}
function give(car: CarState, hand: Card[]) {
  car.hand = hand;
  car.deck = [speed(1), speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)];
  car.discard = [];
}
function turn(race: Race, car: CarState, gear: number, cards: Card[]) {
  for (const c of race.cars) if (c !== car) race.turnOf(c).hasAdrenaline = false;
  race.turnOf(car).hasAdrenaline = false;
  race.plan(car, gear, cards.map((c) => c.id));
  race.reveal(car);
  race.endReact(car);
  race.slipstream(car, false);
  race.checkCorners(car);
}

describe('tires', () => {
  it('soft +4, medium +2, hard +1 to every corner limit', () => {
    const race = setup();
    const a = race.cars[0];
    const corner = track.corners[0];
    for (const [compound, bonus] of [['soft', 4], ['medium', 2], ['hard', 1], ['inter', 0], ['wet', 0]] as const) {
      a.tire = { compound, wear: 100 };
      expect(race.cornerLimit(a, corner)).toBe(3 + bonus);
    }
  });

  it('a corner within the tire limit costs no Heat but wears the tires (wear counts from the printed speed)', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 6;
    a.gear = 2;
    race.setStartingTire(a, 'soft');
    const p = [speed(4), speed(3)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    turn(race, a, 2, p); // speed 7 at a printed-3 corner, soft limit 7
    expect(a.engine).toHaveLength(6);
    expect(a.tire.wear).toBeCloseTo(100 - race.tireWear(a, 7, 3));
    // This test track has 1 corner a lap, so each corner wears the most it can (maxLapScale).
    expect(race.tireWear(a, 7, 3)).toBeCloseTo(cornerWear('soft', 7, 3, defaultF1) * defaultF1.wear.maxLapScale!);
  });

  it('wears more the faster you go over the printed speed, and a little under it', () => {
    expect(cornerWear('medium', 2, 3, defaultF1)).toBeLessThan(cornerWear('medium', 3, 3, defaultF1));
    expect(cornerWear('medium', 3, 3, defaultF1)).toBeLessThan(cornerWear('medium', 5, 3, defaultF1));
    expect(cornerWear('soft', 5, 3, defaultF1)).toBeGreaterThan(cornerWear('hard', 5, 3, defaultF1));
  });

  it('every point over the printed speed costs more wear than the one before (the tire bonus is not free)', () => {
    const w = (over: number) => cornerWear('soft', 3 + over, 3, defaultF1);
    expect(w(2) - w(1)).toBeGreaterThan(w(1) - w(0));
    expect(w(3) - w(2)).toBeGreaterThan(w(2) - w(1));
    // Using the whole soft bonus (4 over) still eats over a fifth of a fresh tire in one corner.
    expect(w(4)).toBeGreaterThan(20);
  });

  it('soft tires take 1 less wear for each point over the printed speed (overWearRelief)', () => {
    const noRelief = { ...defaultF1, tires: { ...defaultF1.tires, soft: { ...defaultF1.tires.soft, overWearRelief: 0 } } };
    for (const over of [1, 2, 3, 4]) {
      expect(cornerWear('soft', 3 + over, 3, noRelief) - cornerWear('soft', 3 + over, 3, defaultF1)).toBeCloseTo(over * defaultF1.tires.soft.overWearRelief!);
    }
    // At or under the printed speed nothing changes.
    expect(cornerWear('soft', 3, 3, defaultF1)).toBeCloseTo(cornerWear('soft', 3, 3, noRelief));
    // Medium and hard have no relief.
    expect(defaultF1.tires.medium.overWearRelief ?? 0).toBe(0);
    expect(defaultF1.tires.hard.overWearRelief ?? 0).toBe(0);
  });

  it('tracks with few corners wear more per corner, so tires last about the same number of laps', () => {
    const ref = defaultF1.wear.refCornersPerLap!;
    expect(wearLapScale(ref, defaultF1)).toBe(1);
    expect(wearLapScale(ref - 1, defaultF1)).toBeGreaterThan(1);
    expect(wearLapScale(ref + 1, defaultF1)).toBeLessThan(1);
    // Kept inside the limits.
    expect(wearLapScale(1, defaultF1)).toBe(defaultF1.wear.maxLapScale);
    expect(wearLapScale(40, defaultF1)).toBe(defaultF1.wear.minLapScale);
    // Switched off.
    expect(wearLapScale(3, { ...defaultF1, wear: { ...defaultF1.wear, refCornersPerLap: 0 } })).toBe(1);
  });

  it('tire life targets on a normal track: soft 1-3 laps, medium about 2-6, hard 6+', () => {
    // A 9-corner lap with every corner at printed speed 4. "Laps" = laps until the blowout line.
    const corners = 9;
    const laps = (c: 'soft' | 'medium' | 'hard', over: number) => (100 - defaultF1.wear.blowoutBelow) / (corners * cornerWear(c, 4 + over, 4, defaultF1));
    expect(laps('soft', 0)).toBeLessThan(4); // gentle soft: about 3 laps at most
    expect(laps('soft', 2)).toBeGreaterThan(0.9); // a push lap on softs (+2 every corner) is possible
    expect(laps('soft', 2)).toBeLessThan(2);
    expect(laps('medium', 0)).toBeGreaterThan(5); // gentle medium: 5-6 laps
    expect(laps('medium', 0)).toBeLessThan(6.5);
    expect(laps('medium', 1)).toBeGreaterThan(2); // pushed medium: about 2-3 laps
    expect(laps('medium', 1)).toBeLessThan(3.5);
    expect(laps('hard', 1)).toBeGreaterThan(6); // hard pushed with its full bonus: still 6+ laps
  });

  it('long races get more tire sets', () => {
    expect(setsForRace(2, defaultF1)).toBe(1);
    expect(setsForRace(4, defaultF1)).toBe(2);
    expect(setsForRace(10, defaultF1)).toBe(3);
    expect(setsForRace(60, defaultF1)).toBe(11);
    expect(setsForRace(99, defaultF1)).toBeGreaterThan(15);
  });

  it('worn tires (danger zone) lose their corner bonus', () => {
    expect(tireBonus({ compound: 'soft', wear: 26 }, defaultF1)).toBe(4);
    expect(tireBonus({ compound: 'soft', wear: 25 }, defaultF1)).toBe(0);
  });

  it('blowout far from the pits: out of the race', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 6;
    a.tire = { compound: 'medium', wear: 5.5 };
    const p = [speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    turn(race, a, 1, p); // 6 -> 10, crosses the corner, pit entry is 2 spaces after... space 10 -> entry 12 = 2 away
    // 2 spaces from the pit entry: limps in.
    expect(a.out).toBe(false);
    expect(race.events.some((e) => e.type === 'limp')).toBe(true);
    expect(a.skipTurns).toBe(1);
    expect(a.tire.wear).toBe(100);
  });

  it('blowout far from the pit lane puts you out', () => {
    const race = new Race({ track: { ...track, pit: { entryAfterSpace: 19, exitSpace: 2 } }, cars: ['A', 'B'], laps: 2, seed: 1, f1: tiresOnly });
    const a = race.cars[0];
    race.cars[1].distance = -5;
    a.distance = 6;
    a.tire = { compound: 'medium', wear: 5.5 };
    const p = [speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    turn(race, a, 1, p);
    expect(a.out).toBe(true);
    expect(race.raceOrder()).not.toContain(a);
  });

  it('soft tire overtake: faster than both blocking cars = squeeze past', () => {
    const race = setup(3);
    const [a, b, c] = race.cars;
    race.setStartingTire(a, 'soft');
    b.distance = 4;
    b.lane = 0;
    b.lastSpeed = 3;
    c.distance = 4;
    c.lane = 1;
    c.lastSpeed = 3;
    a.distance = 0;
    const p = [speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    for (const x of race.cars) race.turnOf(x).hasAdrenaline = false;
    race.plan(a, 1, p.map((x) => x.id));
    race.reveal(a);
    expect(a.distance).toBe(5);
    expect(race.events.some((e) => e.type === 'overtake')).toBe(true);
  });

  it('soft tire overtake fails when not faster: stop behind, no cost', () => {
    const race = setup(3);
    const [a, b, c] = race.cars;
    race.setStartingTire(a, 'soft');
    b.distance = 4;
    b.lastSpeed = 4;
    c.distance = 4;
    c.lane = 1;
    c.lastSpeed = 2;
    a.distance = 0;
    const p = [speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    for (const x of race.cars) race.turnOf(x).hasAdrenaline = false;
    race.plan(a, 1, p.map((x) => x.id));
    race.reveal(a);
    expect(a.distance).toBe(3);
    expect(a.engine).toHaveLength(6);
  });

  it('only one tire set of each kind at the start (picking softs uses the soft set)', () => {
    const race = setup();
    const a = race.cars[0];
    race.setStartingTire(a, 'soft');
    expect(a.tireSets.soft).toBe(0);
    expect(a.tireSets.medium).toBe(1);
  });

  it('bots finish races with tire rules on', () => {
    const t = trackDataFromFile(riverside as TrackFile);
    for (let seed = 1; seed <= 20; seed++) {
      const race = new Race({ track: t, cars: ['a', 'b', 'c', 'd', 'e', 'f'], laps: 3, seed, f1: tiresOnly });
      const rng = createRng(seed);
      const drivers = new Map<number, Driver>();
      for (const c of race.cars) {
        const bot = new Bot(makeProfile('normal', rng), seed + c.id);
        race.setStartingTire(c, bot.startingTire());
        drivers.set(c.id, bot);
      }
      race.playToEnd(drivers);
      expect(race.isOver).toBe(true);
      expect(race.cars.map((c) => c.place).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });
});
