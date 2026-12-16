import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { Bot, makeProfile } from '../src/engine/bot';
import type { Card } from '../src/engine/cards';
import type { CarState } from '../src/engine/car';
import { allF1, defaultF1 } from '../src/engine/f1';
import { Race, type Driver } from '../src/engine/race';
import { createRng } from '../src/engine/random';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import type { TrackData } from '../src/engine/track';

const track: TrackData = { id: 'unit', name: 'Unit', spaces: 40, corners: [{ afterSpace: 9, speed: 2 }] };
let id = 95000;
const speed = (v: number): Card => ({ id: id++, kind: 'speed', value: v });
const scOnly = { ...allF1, tires: false, pits: false, ers: false, weather: false };
const cfg = defaultF1.safetyCar;

function setup(n = 4) {
  const race = new Race({ track, cars: ['A', 'B', 'C', 'D'].slice(0, n), laps: 3, seed: 1, f1: scOnly });
  race.cars.forEach((c, i) => {
    c.distance = 20 - i * 4;
    c.lane = 0;
  });
  return race;
}
function startRound(race: Race) {
  race.startRound();
  for (const c of race.cars) if (race.isRacing(c)) race.turnOf(c).hasAdrenaline = false;
}
/** Plays one car's whole turn with the given card values. */
function turn(race: Race, car: CarState, values: number[]) {
  const cards = values.map(speed);
  car.hand = [...cards, speed(1)];
  car.deck = Array.from({ length: 8 }, () => speed(1));
  car.gear = values.length;
  race.plan(car, values.length, cards.map((c) => c.id));
  race.reveal(car);
  race.endReact(car);
  race.slipstream(car, false);
  race.checkCorners(car);
  race.discard(car, []);
  race.draw(car);
}
function finishRound(race: Race) {
  for (const c of race.raceOrder()) if (race.turnOf(c).step !== 'done') turn(race, c, [1]);
  race.endRound();
}

describe('crashes and the safety car', () => {
  it('a spin out way over the limit is a crash: out of the race', () => {
    const race = setup();
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    startRound(race);
    turn(race, d, [4, 4]); // speed 8 through a 2 corner: 6 over
    expect(d.out).toBe(true);
    expect(race.events.some((e) => e.type === 'crash')).toBe(true);
  });

  it('a small spin out is still just a spin out', () => {
    const race = setup();
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    startRound(race);
    turn(race, d, [2, 2]); // 2 over
    expect(d.out).toBe(false);
    expect(race.neutral).toBeNull();
  });

  /** Crash car D so the safety car comes out, then start the next round (safety car on track). */
  function bringOutSafetyCar(race: Race) {
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    startRound(race);
    turn(race, d, [4, 4]); // speed 8 through a 2 corner: crash
    finishRound(race);
    expect(race.neutral?.kind).toBe('sc');
    expect(race.safetyCarOut).toBe(false); // comes out next round
    startRound(race);
    expect(race.safetyCarOut).toBe(true);
  }

  it('any crash brings out the safety car (no more VSC)', () => {
    const race = setup();
    bringOutSafetyCar(race);
    expect(race.events.some((e) => e.type === 'safetyCarOut')).toBe(true);
  });

  it('safety car out: everyone shuffles, drops to gear 1, gets a full battery', () => {
    const race = new Race({ track, cars: ['A', 'B', 'C', 'D'], laps: 3, seed: 1, f1: { ...scOnly, ers: true } });
    race.cars.forEach((c, i) => {
      c.distance = 20 - i * 4;
      c.lane = 0;
    });
    const a = race.cars[0];
    a.gear = 4;
    a.ers = 1;
    a.discard = [speed(3), speed(4)];
    bringOutSafetyCar(race);
    expect(a.gear).toBe(1);
    expect(a.ers).toBe(defaultF1.ers.capacity);
    expect(a.discard.length).toBe(0);
  });

  it('front row moves exactly 2; the rest up to 5 and never past the car ahead', () => {
    const race = setup();
    bringOutSafetyCar(race);
    const [a, b, c] = race.cars;
    a.distance = 30; a.lane = 0;
    b.distance = 29; b.lane = 0;
    c.distance = 20; c.lane = 0;
    const fromA = a.distance;
    turn(race, a, [1]);
    expect(a.distance - fromA).toBe(cfg.leaderSpaces);
    const fromB = b.distance;
    turn(race, b, [4]);
    expect(b.distance - fromB).toBe(cfg.leaderSpaces); // front row: exactly 2
    const fromC = c.distance;
    turn(race, c, [4, 4]);
    expect(c.distance - fromC).toBe(cfg.followerMaxSpaces);
    // C is now 25; a big move can't take it past B (31).
    finishRound(race);
    startRound(race);
    turn(race, a, [1]);
    turn(race, b, [1]);
    c.distance = 31; // right behind B (33)
    turn(race, c, [4, 4]);
    expect(c.distance).toBeLessThan(b.distance);
  });

  it('lasts 2 to 6 rounds, secret, with a warning the round before it goes in', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const race = new Race({ track, cars: ['A', 'B', 'C', 'D'], laps: 9, seed, f1: scOnly });
      race.cars.forEach((c, i) => {
        c.distance = 20 - i * 4;
        c.lane = 0;
      });
      bringOutSafetyCar(race);
      let rounds = 1;
      let warnedAt = -1;
      while (race.safetyCarOut && rounds < 20) {
        if (warnedAt < 0 && race.events.some((e) => e.type === 'safetyCarEnding')) warnedAt = rounds;
        finishRound(race);
        startRound(race);
        if (race.safetyCarOut) rounds++;
      }
      expect(rounds).toBeGreaterThanOrEqual(cfg.minRounds);
      expect(rounds).toBeLessThanOrEqual(cfg.maxRounds);
      expect(warnedAt).toBe(rounds); // warned in the last safety car round
      expect(race.events.some((e) => e.type === 'greenFlag')).toBe(true);
    }
  });

  it('huge crash = red flag: line up, gear 1, Heat back in the engine', () => {
    const race = setup();
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    const a = race.cars[0];
    startRound(race);
    turn(race, d, [4, 4, 4, 4]); // speed 16
    finishRound(race);
    a.hand.push({ id: id++, kind: 'heat', value: 0 });
    const engineBefore = a.engine.length;
    startRound(race);
    expect(race.events.some((e) => e.type === 'redFlag')).toBe(true);
    expect(a.gear).toBe(1);
    expect(a.engine.length).toBeGreaterThan(engineBefore);
    expect(race.speedCap()).toBeNull();
  });

  it('no crashes without the safety car rule', () => {
    const race = new Race({ track, cars: ['A', 'B'], laps: 3, seed: 1, f1: { ...scOnly, safetyCar: false } });
    const b = race.cars[1];
    b.distance = 7;
    b.engine = [];
    startRound(race);
    turn(race, b, [4, 4, 4]);
    expect(b.out).toBe(false);
  });

  it('bots finish races with every F1 rule on', () => {
    const t = trackDataFromFile(riverside as TrackFile);
    let incidents = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const race = new Race({ track: t, cars: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], laps: 3, seed, f1: allF1, weather: 'changeable' });
      const rng = createRng(seed);
      const drivers = new Map<number, Driver>();
      for (const c of race.cars) {
        const bot = new Bot(makeProfile('normal', rng), seed + c.id);
        race.setStartingTire(c, bot.startingTire(race));
        drivers.set(c.id, bot);
      }
      race.playToEnd(drivers);
      expect(race.isOver).toBe(true);
      expect(race.cars.map((c) => c.place).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      incidents += race.events.filter((e) => e.type === 'incident').length;
    }
    expect(incidents).toBeGreaterThan(0);
  });
});

describe('safety car front row with cars in the pits', () => {
  it('a car does not become the front row just because the leaders are in the pit lane', () => {
    const track2: TrackData = { id: 'pit', name: 'Pit', spaces: 40, corners: [{ afterSpace: 20, speed: 9 }], pit: { entryAfterSpace: 36, exitSpace: 4 } };
    const race = new Race({ track: track2, cars: ['A', 'B', 'C', 'D'], laps: 3, seed: 1, f1: { ...allF1, tires: false, ers: false, weather: false } });
    race.cars.forEach((c, i) => {
      c.distance = 34 - i * 4; // A 34, B 30, C 26, D 22
      c.lane = 0;
    });
    race.neutral = { kind: 'sc', roundsLeft: 5, started: true, endAnnounced: false };
    const [a, b, c, d] = race.cars;
    // The two leaders are in the pit lane.
    a.pitState = 'inPit';
    a.distance = 36;
    b.pitState = 'inPit';
    b.distance = 36;
    expect(race.raceOrder().slice(0, 2)).toEqual(expect.arrayContaining([a, b]));
    expect(race.isFrontRow(c)).toBe(false);
    expect(race.isFrontRow(d)).toBe(false);
    expect(race.speedCap(c)).toBe(cfg.followerMaxSpaces);
  });
});
