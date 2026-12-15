import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { Bot, makeProfile } from '../src/engine/bot';
import type { Card } from '../src/engine/cards';
import type { CarState } from '../src/engine/car';
import { allF1, baseHeatOnly } from '../src/engine/f1';
import { Race, type Driver } from '../src/engine/race';
import { createRng } from '../src/engine/random';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import type { TrackData } from '../src/engine/track';
import { availableUpgrades, randomOffer, upgradeById, upgradePool } from '../src/engine/upgrades';

const track: TrackData = { id: 'unit', name: 'Unit', spaces: 40, corners: [{ afterSpace: 9, speed: 3 }] };
let id = 99000;
const speed = (v: number): Card => ({ id: id++, kind: 'speed', value: v });
const up = (special: string): Card => ({ id: id++, kind: 'upgrade', value: upgradeById(special)!.value, special });
const noSC = { ...allF1, safetyCar: false, weather: false };

function setup(f1 = noSC) {
  const race = new Race({ track, cars: ['A', 'B'], laps: 3, seed: 1, f1 });
  race.cars.forEach((c, i) => {
    c.distance = 20 - i * 8;
    c.lane = 0;
  });
  race.startRound();
  for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
  return race;
}
function play(race: Race, car: CarState, cards: Card[], gear = cards.length) {
  car.hand = [...cards, speed(1)];
  car.deck = Array.from({ length: 8 }, () => speed(2));
  car.gear = gear;
  race.turnOf(car).startDistance = car.distance;
  race.plan(car, gear, cards.map((c) => c.id));
  race.reveal(car);
}

describe('upgrade cards', () => {
  it('every card in the pool has a name, text and sensible numbers', () => {
    expect(upgradePool.length).toBeGreaterThanOrEqual(10);
    for (const u of upgradePool) {
      expect(u.name.length).toBeGreaterThan(0);
      expect(u.text.length).toBeGreaterThan(0);
      expect(u.value).toBeGreaterThanOrEqual(0);
      expect(u.price).toBeGreaterThan(0);
    }
    expect(new Set(upgradePool.map((u) => u.id)).size).toBe(upgradePool.length);
  });

  it('F1 cards only show up when their rule is on', () => {
    expect(availableUpgrades(baseHeatOnly).some((u) => u.needs)).toBe(false);
    expect(availableUpgrades(allF1).some((u) => u.needs === 'ers')).toBe(true);
    const offer = randomOffer(createRng(3), allF1, 4);
    expect(new Set(offer.map((u) => u.id)).size).toBe(4);
  });

  it('upgrades go into the deck', () => {
    const race = new Race({ track, cars: ['A'], laps: 1, seed: 1 });
    const a = race.cars[0];
    const before = a.deck.length;
    race.addUpgrades(a, ['turbo', 'brakeBias']);
    expect(a.deck.length).toBe(before + 2);
    expect(a.deck.filter((c) => c.special).map((c) => c.special).sort()).toEqual(['brakeBias', 'turbo']);
  });

  it('Turbo: speed 6, pays 1 Heat', () => {
    const race = setup();
    const a = race.cars[0];
    play(race, a, [up('turbo')], 1);
    expect(race.turnOf(a).speed).toBe(6);
    expect(a.engine).toHaveLength(5);
  });

  it('Cool Head: +3 cooldown this turn', () => {
    const race = setup();
    const a = race.cars[0];
    play(race, a, [up('coolHead'), speed(1)], 2);
    expect(race.turnOf(a).cooldownLeft).toBe(1 + 3); // gear 2 cools 1
  });

  it('Late Braking: corner limits +1 this turn', () => {
    const race = setup();
    const a = race.cars[0];
    a.distance = 8;
    play(race, a, [up('lateBraking'), speed(1)], 2); // speed 4 through a 3 corner
    expect(race.cornerLimit(a, track.corners[0])).toBe(3 + 2 + 1); // medium tires +2, card +1
  });

  it('Gamble: flips like Stress and adds what it finds', () => {
    const race = setup();
    const a = race.cars[0];
    play(race, a, [up('gamble')], 1);
    expect(race.turnOf(a).speed).toBe(1 + 2); // the deck is all 2s
  });

  it('Harvest charges the battery; Smooth Line halves wear', () => {
    const race = setup();
    const a = race.cars[0];
    a.ers = 0;
    a.distance = 8;
    play(race, a, [up('harvest'), up('smoothLine')], 2); // speed 5 through a 3 corner
    expect(a.ers).toBe(upgradeById('harvest')!.effects.ersCharge! + race.ersChargeForGear(2));
    race.cooldown(a);
    race.endReact(a);
    race.slipstream(a, false);
    race.checkCorners(a);
    // Medium wears 2.0 x (1 + 1.0 x 2 over to the power 1.5) = 7.66, halved = 3.83. Plus the charge... none (over the printed speed).
    expect(a.tire.wear).toBeCloseTo(96.17, 1);
  });

  it('bots play upgrade cards and finish', () => {
    const t = trackDataFromFile(riverside as TrackFile);
    let played = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const race = new Race({ track: t, cars: ['a', 'b', 'c', 'd', 'e', 'f'], laps: 2, seed, f1: allF1, weather: 'changeable' });
      const rng = createRng(seed);
      const drivers = new Map<number, Driver>();
      for (const c of race.cars) {
        const bot = new Bot(makeProfile('normal', rng), seed + c.id);
        race.setStartingTire(c, bot.startingTire(race));
        race.addUpgrades(c, [bot.chooseUpgrade(randomOffer(rng, allF1, 3)).id, bot.chooseUpgrade(randomOffer(rng, allF1, 3)).id]);
        drivers.set(c.id, bot);
      }
      race.playToEnd(drivers);
      expect(race.isOver).toBe(true);
      played += race.events.filter((e) => e.type === 'upgrade').length;
    }
    expect(played).toBeGreaterThan(20);
  });
});
