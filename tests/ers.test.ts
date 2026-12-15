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

const track: TrackData = { id: 'unit', name: 'Unit', spaces: 30, corners: [{ afterSpace: 9, speed: 5 }] };
let id = 90000;
const speed = (v: number): Card => ({ id: id++, kind: 'speed', value: v });
const ersOnly = { ...allF1, tires: false, pits: false, weather: false, safetyCar: false };

function setup() {
  const race = new Race({ track, cars: ['A', 'B'], laps: 2, seed: 1, f1: ersOnly });
  race.cars.forEach((c, i) => {
    c.distance = -i * 8;
    c.lane = 0;
  });
  race.startRound();
  for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
  return race;
}
function moveTo(race: Race, car: CarState, gear: number, values: number[]) {
  race.turnOf(car).startDistance = car.distance;
  const cards = values.map(speed);
  car.hand = [...cards, speed(1)];
  car.deck = Array.from({ length: 7 }, () => speed(1));
  car.gear = gear;
  race.plan(car, gear, cards.map((c) => c.id));
  race.reveal(car);
  race.endReact(car);
  race.slipstream(car, false);
}

describe('ERS battery', () => {
  it('starts with the start charge, and only with F1 ERS rules on', () => {
    expect(setup().cars[0].ers).toBe(defaultF1.ers.start);
    const base = new Race({ track, cars: ['A'], laps: 1, seed: 1 });
    expect(base.cars[0].ers).toBe(0);
  });

  it('right after a corner: 2 battery for 3 spaces, speed for corners unchanged', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 7;
    moveTo(race, a, 2, [2, 2]); // 7 -> 11, through the corner at 9
    expect(race.ersOption(a)).toEqual({ cost: 2, spaces: 3 });
    race.useErs(a);
    expect(a.distance).toBe(14);
    expect(a.ers).toBe(defaultF1.ers.start + 1 - 2); // +1 from gear 2, -2 spent
    expect(race.turnOf(a).speed).toBe(4);
    expect(race.canUseErs(a)).toBe(false); // once a turn
  });

  it('away from corners: 5 battery for 4 spaces (needs enough charge)', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 12;
    a.ers = 3;
    moveTo(race, a, 2, [1, 1]);
    expect(race.ersOption(a)).toBeNull(); // only 3 + 1 = 4 in the battery
    a.ers = 6;
    expect(race.ersOption(a)).toEqual({ cost: 5, spaces: 4 });
    race.useErs(a);
    expect(a.distance).toBe(18);
    expect(a.ers).toBe(1);
  });

  it('charges by gear, not speed: gear 1 +3, gear 2 +1, gears 3 and 4 nothing', () => {
    for (const [gear, values, charge] of [[1, [1], 3], [2, [2, 2], 1], [3, [1, 1, 1], 0], [4, [1, 1, 1, 1], 0]] as const) {
      const race = setup();
      const a = race.cars[0];
      a.distance = 12;
      a.ers = 0;
      moveTo(race, a, gear, [...values]);
      expect(a.ers).toBe(charge);
    }
  });

  it('the battery never goes over 10', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 12;
    a.ers = 9;
    moveTo(race, a, 1, [1]);
    expect(a.ers).toBe(defaultF1.ers.capacity);
  });

  it('ERS spaces that reach a corner are checked at your speed', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 2;
    a.ers = 10;
    moveTo(race, a, 2, [3, 4]); // 2 -> 9, corner line not crossed yet
    race.useErs(a); // +4 crosses it at speed 7: limit 5, 2 Heat
    race.checkCorners(a);
    expect(a.engine).toHaveLength(4);
  });

  it('bots use ERS and finish races with all F1 rules on', () => {
    const t = trackDataFromFile(riverside as TrackFile);
    let used = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const race = new Race({ track: t, cars: ['a', 'b', 'c', 'd', 'e', 'f'], laps: 2, seed, f1: { ...allF1, weather: false, safetyCar: false } });
      const rng = createRng(seed);
      const drivers = new Map<number, Driver>();
      for (const c of race.cars) {
        const bot = new Bot(makeProfile('normal', rng), seed + c.id);
        race.setStartingTire(c, bot.startingTire());
        drivers.set(c.id, bot);
      }
      race.playToEnd(drivers);
      expect(race.isOver).toBe(true);
      used += race.events.filter((e) => e.type === 'ers').length;
    }
    expect(used).toBeGreaterThan(20);
  });
});
