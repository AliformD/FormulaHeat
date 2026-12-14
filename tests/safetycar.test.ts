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

  it('slow crash = VSC: next round everyone is limited to speed 4', () => {
    const race = setup();
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    startRound(race);
    turn(race, d, [4, 4]); // speed 8 < 10
    finishRound(race);
    expect(race.neutral?.kind).toBe('vsc');
    startRound(race);
    expect(race.speedCap()).toBe(cfg.vscMaxSpeed);
    const a = race.cars[0];
    const from = a.distance;
    turn(race, a, [4, 4]);
    expect(a.distance - from).toBe(cfg.vscMaxSpeed);
    expect(race.turnOf(a).speed).toBe(cfg.vscMaxSpeed);
  });

  it('faster crash = safety car: the field bunches up behind the leader', () => {
    const race = setup();
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    startRound(race);
    turn(race, d, [4, 4, 4]); // speed 12: safety car
    finishRound(race);
    expect(race.neutral?.kind).toBe('sc');
    startRound(race);
    const [a, b, c] = race.cars;
    expect(b.distance).toBe(a.distance);
    expect(b.lane).not.toBe(a.lane);
    expect(c.distance).toBe(a.distance - 1);
    expect(race.speedCap()).toBe(cfg.safetyCarMaxSpeed);
  });

  it('the safety car goes in after its rounds: green flag', () => {
    const race = setup();
    const d = race.cars[3];
    d.distance = 7;
    d.engine = [];
    startRound(race);
    turn(race, d, [4, 4, 4]);
    finishRound(race);
    for (let i = 0; i < cfg.safetyCarRounds; i++) {
      startRound(race);
      expect(race.speedCap()).not.toBeNull();
      finishRound(race);
    }
    startRound(race);
    expect(race.speedCap()).toBeNull();
    expect(race.events.some((e) => e.type === 'greenFlag')).toBe(true);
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
