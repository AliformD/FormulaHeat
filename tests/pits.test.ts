import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { Bot, makeProfile } from '../src/engine/bot';
import type { Card } from '../src/engine/cards';
import type { CarState } from '../src/engine/car';
import { allF1 } from '../src/engine/f1';
import { Race, type Driver } from '../src/engine/race';
import { createRng } from '../src/engine/random';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import type { TrackData } from '../src/engine/track';

const track: TrackData = {
  id: 'unit',
  name: 'Unit',
  spaces: 20,
  corners: [{ afterSpace: 5, speed: 9 }],
  pit: { entryAfterSpace: 12, exitSpace: 2 },
};
let id = 70000;
const speed = (v: number): Card => ({ id: id++, kind: 'speed', value: v });
const withPits = { ...allF1, ers: false, weather: false, safetyCar: false };

function setup(laps = 2) {
  const race = new Race({ track, cars: ['A', 'B'], laps, seed: 1, f1: withPits });
  race.cars.forEach((c, i) => {
    c.distance = -i * 5;
    c.lane = 0;
  });
  race.startRound();
  for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
  return race;
}
function give(car: CarState, hand: Card[]) {
  car.hand = hand;
  car.deck = [speed(1), speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)];
  car.discard = [];
}
function drive(race: Race, car: CarState, gear: number, cards: Card[], pit = false) {
  race.plan(car, gear, cards.map((c) => c.id), pit);
  race.reveal(car);
  race.endReact(car);
  race.slipstream(car, false);
  race.checkCorners(car);
}

describe('pit stops', () => {
  it('turning in at the pit speed limit: stop at the entry, no Heat', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 10;
    a.gear = 2;
    const cards = [speed(1), speed(1)];
    give(a, [...cards, speed(4)]);
    drive(race, a, 2, cards, true);
    expect(a.distance).toBe(12);
    expect(a.pitState).toBe('inPit');
    expect(a.engine).toHaveLength(6);
    expect(race.events.some((e) => e.type === 'pitEntry')).toBe(true);
  });

  it('extra movement past the entry is wasted, and speed over 2 costs Heat', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 10;
    a.gear = 2;
    const cards = [speed(3), speed(2)];
    give(a, [...cards, speed(4)]);
    drive(race, a, 2, cards, true);
    expect(a.distance).toBe(12);
    expect(a.engine).toHaveLength(3); // speed 5 - limit 2 = 3 Heat
  });

  it("can't pay for the pit entry: spin out at the entry, not in the pits", () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 10;
    a.gear = 2;
    a.engine = a.engine.slice(0, 1);
    const cards = [speed(4), speed(4)];
    give(a, [...cards, speed(4)]);
    drive(race, a, 2, cards, true);
    expect(a.pitState).toBe('none');
    expect(race.events.some((e) => e.type === 'spinout')).toBe(true);
  });

  it('not reaching the entry: drive on as normal', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 2;
    a.gear = 2;
    const cards = [speed(1), speed(2)];
    give(a, [...cards, speed(4)]);
    drive(race, a, 2, cards, true);
    expect(a.distance).toBe(5);
    expect(a.pitState).toBe('none');
  });

  it('the pit stop: tires on entry, then a whole turn waiting in the pit box, then out down the pit lane', () => {
    const race = setup();
    const [a, b] = race.cars;
    a.distance = 10;
    a.gear = 2;
    a.tire = { compound: 'medium', wear: 30 };
    const cards = [speed(1), speed(1)];
    give(a, [...cards, speed(4)]);
    drive(race, a, 2, cards, true);
    // Turned in: the tires are picked straight away, in the same turn.
    expect(race.turnOf(a).step).toBe('pit');
    a.discard.push(speed(4), speed(4));
    race.pitStop(a, 'soft', true);
    expect(a.tire).toEqual({ compound: 'soft', wear: 100 });
    expect(a.tireSets.soft).toBe(0);
    expect(a.discard).toHaveLength(0);
    expect(a.gear).toBe(1);
    expect(a.pitStops).toBe(1);
    expect(a.exitBoost).toBe(3);
    expect(a.pitState).toBe('inPit');
    expect(a.pitRequest).toBe(false);
    expect(a.distance).toBe(12); // Sits in the pit box by the pit entry.
    const shift = a.pitShift;
    expect([1, 0, -2, -4]).toContain(shift);
    race.discard(a, []);
    race.draw(a);
    race.turnOf(b).step = 'done';
    race.endRound();

    // Next round: the pit wait. No planning, no moving.
    race.startRound();
    expect(race.turnOf(a).step).toBe('wait');
    race.pitWait(a);
    // Now it counts as waiting at the pit exit (22, moved by the crew's luck),
    // with the 10-space pit lane still to drive.
    expect(a.distance).toBe(22 + shift);
    expect(a.pitLane).toBe(10);
    expect(a.pitState).toBe('pitExit');
    expect(race.events.some((e) => e.type === 'pitWait')).toBe(true);
    race.discard(a, []);
    race.draw(a);
    race.turnOf(b).step = 'done';
    race.endRound();

    // The turn after: play cards. The pit lane (12 -> 22, 10 spaces) uses up
    // the first spaces of the move, then the exit boost adds 3.
    race.startRound();
    for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
    expect(race.turnOf(a).step).toBe('plan');
    const fast = [speed(4), speed(4), speed(4)];
    give(a, [...fast, speed(1)]);
    a.gear = 3;
    race.plan(a, 3, fast.map((c) => c.id));
    race.reveal(a);
    expect(a.pitState).toBe('none');
    // speed 12 - 10 pit lane = 2, + 3 boost.
    expect(a.distance).toBe(22 + shift + 2 + 3);
    expect(race.events.some((e) => e.type === 'pitRejoin' && e.laneSpaces === 10)).toBe(true);
  });

  it('a short first move out of the pits just reaches the pit exit', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 22;
    a.pitLane = 10;
    a.pitState = 'pitExit';
    a.exitBoost = 0;
    const one = [speed(3)]; // Less than the 10-space pit lane.
    give(a, [...one, speed(1)]);
    a.gear = 1;
    race.plan(a, 1, one.map((c) => c.id));
    race.reveal(a);
    expect(a.pitState).toBe('none');
    expect(a.distance).toBe(22);
  });

  it('"Pit: YES" stays on: the car turns in on the first move that reaches the entry', () => {
    const race = setup();
    const [a, b] = race.cars;
    a.distance = 2;
    a.gear = 1;
    const first = [speed(4)];
    give(a, [...first, speed(1)]);
    drive(race, a, 1, first, true);
    expect(a.distance).toBe(6); // Too far away this turn: drives on.
    expect(a.pitState).toBe('none');
    expect(a.pitRequest).toBe(true); // Still on for next turn.
    race.discard(a, []);
    race.draw(a);
    race.turnOf(b).step = 'done';
    race.endRound();

    race.startRound();
    for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
    // Passing the entry (12) with room to spare still turns in.
    const second = [speed(4), speed(4)];
    give(a, [...second, speed(1)]);
    a.gear = 2;
    drive(race, a, 2, second, a.pitRequest);
    expect(a.distance).toBe(12);
    expect(a.pitState).toBe('inPit');
    expect(a.engine).toHaveLength(0); // Speed 8 at the pit limit 2: 6 Heat.
    expect(race.turnOf(a).step).toBe('pit');
  });

  it('switching "Pit: YES" off again drives past the pits', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 10;
    a.gear = 1;
    a.pitRequest = true;
    const cards = [speed(4)];
    give(a, [...cards, speed(1)]);
    drive(race, a, 1, cards, false);
    expect(a.pitRequest).toBe(false);
    expect(a.pitState).toBe('none');
    expect(a.distance).toBe(14);
  });

  it('a blowout close to the pits: limp in, new tires straight away, then the pit wait', () => {
    const race = setup();
    const [a, b] = race.cars;
    a.distance = 4;
    a.gear = 1;
    a.tire = { compound: 'soft', wear: 5.5 };
    const cards = [speed(4)];
    give(a, [...cards, speed(1)]);
    drive(race, a, 1, cards); // 4 -> 8 over the corner: the tire pops 4 spaces from the entry.
    expect(race.events.some((e) => e.type === 'limp')).toBe(true);
    expect(a.distance).toBe(12);
    expect(a.pitState).toBe('inPit');
    expect(race.turnOf(a).step).toBe('pit');
    race.pitStop(a, 'hard', false);
    expect(a.tire).toEqual({ compound: 'hard', wear: 100 });
    race.discard(a, []);
    race.draw(a);
    race.turnOf(b).step = 'done';
    race.endRound();
    race.startRound();
    expect(race.turnOf(a).step).toBe('wait');
  });

  it("only cars with tire sets left can pit, and not after the finish", () => {
    const race = setup();
    const a = race.cars[0];
    expect(race.canPit(a)).toBe(true);
    a.tireSets = { soft: 0, medium: 0, hard: 0, inter: 0, wet: 0 };
    expect(race.canPit(a)).toBe(false);
  });

  it('skipping the required stop drops you behind cars that made it', () => {
    const t = trackDataFromFile(riverside as TrackFile);
    const race = new Race({ track: t, cars: ['A', 'B'], laps: 1, seed: 3, f1: withPits });
    const [a, b] = race.cars;
    a.distance = race.finishDistance - 1;
    b.distance = race.finishDistance - 3;
    b.pitStops = 1;
    race.startRound();
    for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
    for (const [car, v] of [[a, 3], [b, 4]] as const) {
      const cards = [speed(v)];
      give(car, [...cards, speed(1)]);
      car.gear = 1;
      drive(race, car, 1, cards);
      race.discard(car, []);
      race.draw(car);
    }
    race.endRound();
    expect(race.isOver).toBe(true);
    expect(b.place).toBe(1);
    expect(a.place).toBe(2);
    expect(race.events.some((e) => e.type === 'penalty' && e.car === 'A')).toBe(true);
  });

  it('bots make their pit stops and finish', () => {
    const t = trackDataFromFile(riverside as TrackFile);
    let stops = 0;
    let cars = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const race = new Race({ track: t, cars: ['a', 'b', 'c', 'd', 'e', 'f'], laps: 3, seed, f1: withPits });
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
      for (const c of race.cars) {
        cars++;
        if (c.pitStops >= 1) stops++;
      }
    }
    // Almost every bot makes its required stop.
    expect(stops / cars).toBeGreaterThan(0.9);
  });

  it('the pit crew is usually normal, sometimes great, slow or (rarely) bad', () => {
    const counts: Record<string, number> = { great: 0, normal: 0, slow: 0, bad: 0 };
    for (let seed = 1; seed <= 400; seed++) {
      const race = new Race({ track, cars: ['A'], laps: 3, seed, f1: withPits });
      const a = race.cars[0];
      a.distance = 12;
      race.startRound();
      a.pitState = 'inPit';
      race.turnOf(a).step = 'pit';
      race.pitStop(a, 'soft', false);
      const e = race.events.find((x) => x.type === 'pitStop');
      if (e?.type === 'pitStop' && e.crew) counts[e.crew]++;
    }
    expect(counts.normal).toBeGreaterThan(220);
    expect(counts.great).toBeGreaterThan(20);
    expect(counts.slow).toBeGreaterThan(20);
    expect(counts.bad).toBeGreaterThan(0);
    expect(counts.bad).toBeLessThan(counts.slow);
  });

  it('cars waiting in the pits are off the track: they block nobody', () => {
    const race = setup();
    const [a, b] = race.cars;
    a.pitState = 'pitExit';
    a.distance = 22;
    a.lane = 0;
    b.distance = 18;
    const cards = [speed(4)];
    give(b, [...cards, speed(1)]);
    race.turnOf(a).step = 'done';
    drive(race, b, 1, cards);
    expect(b.distance).toBe(22);
    expect(b.lane).toBe(0); // a's waiting spot doesn't count
  });

  it('two cars that pitted together rejoin with their own moves, not on the same space', () => {
    const race = setup();
    const [a, b] = race.cars;
    for (const c of [a, b]) {
      c.pitState = 'pitExit';
      c.distance = 22; // At the pit exit, with the 10-space pit lane to drive.
      c.pitLane = 10;
      c.exitBoost = 0;
    }
    a.lane = 0;
    b.lane = 0;
    // The pit lane is 10 spaces: 14 and 12 leave 4 and 2 spaces after the exit.
    const ca = [speed(10), speed(4)];
    const cb = [speed(10), speed(2)];
    give(a, [...ca, speed(1)]);
    give(b, [...cb, speed(1)]);
    a.gear = 2;
    b.gear = 2;
    drive(race, a, 2, ca);
    drive(race, b, 2, cb);
    expect(a.pitState).toBe('none');
    expect(b.pitState).toBe('none');
    expect(a.distance).toBe(26);
    expect(b.distance).toBe(24);
    expect(race.events.filter((e) => e.type === 'pitRejoin')).toHaveLength(2);
  });
});
