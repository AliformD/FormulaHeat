import { describe, expect, it } from 'vitest';
import ring from '../src/data/tracks/test-ring.json';
import twisty from '../src/data/tracks/test-twisty.json';
import type { Card, CardKind } from '../src/engine/cards';
import type { CarState } from '../src/engine/car';
import { Race } from '../src/engine/race';
import { runBotRace } from '../src/engine/simulate';
import { checkTrack, cornersCrossed, nextCorner, type TrackData } from '../src/engine/track';

/**
 * Tests for the base rules. Each `it(...)` checks one rule.
 * Run them with `npm test`.
 */

/** A small test track: 20 spaces, one corner (speed 3) after space 9, one (speed 5) after space 15. */
const track: TrackData = {
  id: 'unit',
  name: 'Unit test track',
  spaces: 20,
  corners: [
    { afterSpace: 9, speed: 3 },
    { afterSpace: 15, speed: 5 },
  ],
};

let nextId = 10000;
function card(kind: CardKind, value = 0): Card {
  return { id: nextId++, kind, value };
}
const speed = (v: number) => card('speed', v);
const heat = () => card('heat');
const stress = () => card('stress');

/** Makes a race and parks every car far apart, so they don't get in each other's way. */
function setup(cars = 2, laps = 2): { race: Race; a: CarState; b: CarState } {
  const names = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, cars);
  const race = new Race({ track, cars: names, laps, seed: 1 });
  race.cars.forEach((c, i) => {
    c.distance = -i * 5; // A at 0, B at -5, C at -10 ...
    c.lane = 0;
  });
  return { race, a: race.cars[0], b: race.cars[1] };
}

/** Starts a round with nobody getting adrenaline (for tests where a car at the back would get it). */
function startRoundNoAdrenaline(race: Race): void {
  race.startRound();
  for (const c of race.cars) race.turnOf(c).hasAdrenaline = false;
}

/** Gives a car exactly these cards in hand, and this deck (last card = top of deck). */
function give(car: CarState, hand: Card[], deck: Card[] = []): void {
  car.hand = hand;
  car.deck = deck;
  car.discard = [];
}

/** Plays one car's turn up to the corner check, using the cards given. */
function playTo(race: Race, car: CarState, gear: number, cards: Card[], opts: { boost?: boolean; slip?: boolean } = {}) {
  race.plan(car, gear, cards.map((c) => c.id));
  race.reveal(car);
  race.cooldown(car);
  if (opts.boost) race.boost(car);
  race.endReact(car);
  race.slipstream(car, opts.slip ?? false);
  race.checkCorners(car);
}

describe('cards and deck', () => {
  it('starts with 7 cards in hand, the rest in the deck, and 6 Heat in the engine', () => {
    const { a } = setup();
    expect(a.hand).toHaveLength(7);
    expect(a.hand.length + a.deck.length).toBe(18); // 12 speed + 0 + 5 + 1 Heat + 3 Stress
    expect(a.engine).toHaveLength(6);
    expect(a.engine.every((c) => c.kind === 'heat')).toBe(true);
  });

  it('gives the same shuffle for the same seed, and a different one for another seed', () => {
    const hand = (seed: number) => new Race({ track, cars: ['A'], laps: 1, seed }).cars[0].hand.map((c) => `${c.kind}${c.value}`);
    expect(hand(5)).toEqual(hand(5));
    expect([hand(6), hand(7), hand(8)].some((h) => h.join() !== hand(5).join())).toBe(true);
  });

  it('shuffles the discard pile into a new deck when the deck runs out', () => {
    const { race, a } = setup();
    const p = [speed(1)];
    give(a, [...p, speed(2), speed(2), speed(2), speed(2), speed(2), speed(2)], []);
    a.discard = [speed(4), speed(4)];
    race.startRound();
    playTo(race, a, 1, p);
    race.discard(a);
    race.draw(a);
    expect(a.hand).toHaveLength(7);
    expect(race.events.some((e) => e.type === 'reshuffle')).toBe(true);
  });

  it('does not let you discard Heat or Stress cards', () => {
    const { race, a } = setup();
    // Gear 3, so cooldown doesn't take the Heat card out of the hand first.
    a.gear = 3;
    const p = [speed(1), speed(1), speed(1)];
    const h = heat();
    const s = stress();
    give(a, [...p, h, s, speed(2), speed(2)]);
    race.startRound();
    playTo(race, a, 3, p);
    expect(() => race.discard(a, [h.id])).toThrow();
    expect(() => race.discard(a, [s.id])).toThrow();
  });

  it('lets you discard normal cards, which go to the discard pile', () => {
    const { race, a } = setup();
    const p = [speed(1)];
    const junk = speed(2);
    give(a, [...p, junk, speed(3), speed(3), speed(3), speed(3), speed(3)], [speed(4), speed(4)]);
    race.startRound();
    playTo(race, a, 1, p);
    race.discard(a, [junk.id]);
    expect(a.discard.map((c) => c.id)).toContain(junk.id);
    expect(a.discard.map((c) => c.id)).toContain(p[0].id);
  });
});

describe('gears', () => {
  it('lets you shift up or down 1 gear for free, or 2 gears for 1 Heat', () => {
    const { a, race } = setup();
    a.gear = 2;
    race.startRound();
    expect(race.gearOptions(a)).toEqual([
      { gear: 1, heatCost: 0 },
      { gear: 2, heatCost: 0 },
      { gear: 3, heatCost: 0 },
      { gear: 4, heatCost: 1 },
    ]);
  });

  it('charges 1 Heat to jump 2 gears', () => {
    const { race, a } = setup();
    const p = [speed(1), speed(1), speed(1)];
    give(a, [...p, speed(2), speed(2), speed(2), speed(2)]);
    race.startRound();
    race.plan(a, 3, p.map((c) => c.id));
    expect(a.gear).toBe(3);
    expect(a.engine).toHaveLength(5);
    expect(a.discard.filter((c) => c.kind === 'heat')).toHaveLength(1);
  });

  it('does not allow a 2 gear jump with an empty engine', () => {
    const { race, a } = setup();
    a.engine = [];
    race.startRound();
    expect(race.gearOptions(a).map((o) => o.gear)).toEqual([1, 2]);
  });

  it('makes you play exactly as many cards as your gear', () => {
    const { race, a } = setup();
    give(a, [speed(1), speed(2), speed(3), speed(4), speed(4), speed(4), speed(4)]);
    race.startRound();
    expect(() => race.plan(a, 2, [a.hand[0].id])).toThrow();
  });

  it('does not let you play Heat cards when you have other cards', () => {
    const { race, a } = setup();
    const h = heat();
    give(a, [h, speed(2), speed(3), speed(4), speed(4), speed(4), speed(4)]);
    race.startRound();
    expect(() => race.plan(a, 1, [h.id])).toThrow();
  });

  it('when stuck with too few playable cards, drops a gear and fills with Heat', () => {
    const { race, a } = setup();
    a.gear = 4;
    a.engine = [];
    give(a, [speed(3), heat(), heat(), heat(), heat(), heat(), heat()]);
    race.startRound();
    expect(race.gearOptions(a)).toEqual([{ gear: 3, heatCost: 0 }]);
  });
});

describe('moving', () => {
  it('moves the total of the played cards', () => {
    const { race, a } = setup();
    const p = [speed(2), speed(1)];
    give(a, [...p, speed(4), speed(4), speed(4), speed(4), speed(4)]);
    a.gear = 2;
    race.startRound();
    race.plan(a, 2, p.map((c) => c.id));
    race.reveal(a);
    expect(a.distance).toBe(3);
    expect(race.turnOf(a).speed).toBe(3);
  });

  it('drives past other cars', () => {
    const { race, a, b } = setup();
    b.distance = 0;
    b.lane = 0;
    a.distance = -1; // A is right behind B
    const p = [speed(3)];
    give(a, [...p, speed(4), speed(4), speed(4), speed(4), speed(4), speed(4)]);
    startRoundNoAdrenaline(race);
    race.plan(a, 1, p.map((c) => c.id));
    race.reveal(a);
    expect(a.distance).toBe(2);
  });

  it('takes the outside spot when one car is already on the space', () => {
    const { race, a, b } = setup();
    b.distance = 4;
    b.lane = 0;
    const p = [speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    startRoundNoAdrenaline(race);
    race.plan(a, 1, p.map((c) => c.id));
    race.reveal(a);
    expect(a.distance).toBe(4);
    expect(a.lane).toBe(1);
  });

  it('stops behind when both spots of the target space are full', () => {
    const { race, a, b } = setup(3);
    const c = race.cars[2];
    b.distance = 4;
    b.lane = 0;
    c.distance = 4;
    c.lane = 1;
    const p = [speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    race.plan(a, 1, p.map((x) => x.id));
    race.reveal(a);
    expect(a.distance).toBe(3);
    expect(race.events.some((e) => e.type === 'move' && e.blocked)).toBe(true);
  });
});

describe('stress cards', () => {
  it('flips cards until a speed card shows, and counts that card', () => {
    const { race, a } = setup();
    const s = stress();
    const h = heat();
    const five = card('upgrade', 5); // Upgrade cards don't count for Stress.
    // Top of deck is the END of the list: flips 5, then Heat, then the 3.
    give(a, [s, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)], [speed(4), speed(3), h, five]);
    race.startRound();
    race.plan(a, 1, [s.id]);
    race.reveal(a);
    expect(race.turnOf(a).speed).toBe(3);
    expect(a.discard.map((c) => c.id)).toEqual([five.id, h.id]);
  });
});

describe('corners', () => {
  it('is free at or under the corner speed', () => {
    const { race, a } = setup();
    a.distance = 7;
    const p = [speed(3)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    playTo(race, a, 1, p); // 7 -> 10 crosses the speed 3 corner at speed 3
    expect(a.engine).toHaveLength(6);
    expect(race.events.at(-1)).toMatchObject({ type: 'corner', heatPaid: 0 });
  });

  it('costs 1 Heat for each point over the corner speed', () => {
    const { race, a } = setup();
    a.distance = 5;
    a.gear = 2;
    const p = [speed(4), speed(1)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    playTo(race, a, 2, p); // speed 5 at a 3 corner = 2 Heat
    expect(a.engine).toHaveLength(4);
    expect(a.distance).toBe(10);
  });

  it('checks every corner crossed in one move', () => {
    const { race, a } = setup();
    a.distance = 8;
    a.gear = 3;
    const p = [speed(4), speed(4), speed(1)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    playTo(race, a, 3, p); // speed 9: corner 3 (+6 Heat) and corner 5 (+4) = 10. Engine has 6.
    // The first corner costs 6, which uses the whole engine. Then the second can't be paid.
    expect(race.events.filter((e) => e.type === 'corner')).toHaveLength(1);
    expect(race.events.at(-1)).toMatchObject({ type: 'spinout', limit: 5 });
  });

  it('spins out when you can\'t pay: back before the corner, gear 1, and Stress cards', () => {
    const { race, a } = setup();
    a.distance = 6;
    a.gear = 3;
    a.engine = [heat()];
    const p = [speed(4), speed(4), speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    playTo(race, a, 3, p); // speed 12 at a 3 corner, only 1 Heat
    expect(a.distance).toBe(9); // the space just before the corner line
    expect(a.gear).toBe(1);
    expect(a.hand.filter((c) => c.kind === 'stress')).toHaveLength(2); // gear 3 or 4 = 2 Stress
    expect(a.stats.spinOuts).toBe(1);
  });

  it('gives only 1 Stress card for a spin out in gear 1 or 2', () => {
    const { race, a } = setup();
    a.distance = 7;
    a.gear = 2;
    a.engine = [];
    const p = [speed(4), speed(4)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    playTo(race, a, 2, p);
    expect(a.hand.filter((c) => c.kind === 'stress')).toHaveLength(1);
  });
});

describe('cooldown, boost, adrenaline, slipstream', () => {
  it('cools down 3 Heat in gear 1 and 1 Heat in gear 2', () => {
    for (const [gear, cooled] of [[1, 3], [2, 1], [3, 0], [4, 0]]) {
      const { race, a } = setup();
      a.gear = gear;
      a.engine = [];
      const p = Array.from({ length: gear }, () => speed(1));
      give(a, [...p, ...Array.from({ length: 7 - gear }, () => heat())]);
      race.startRound();
      race.plan(a, gear, p.map((c) => c.id));
      race.reveal(a);
      race.cooldown(a);
      expect(a.engine).toHaveLength(cooled);
    }
  });

  it('boost pays 1 Heat and adds a flipped speed card to your speed (once per turn)', () => {
    const { race, a } = setup();
    const p = [speed(1)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)], [speed(2), heat()]);
    race.startRound();
    race.plan(a, 1, p.map((c) => c.id));
    race.reveal(a);
    race.boost(a);
    expect(race.turnOf(a).speed).toBe(3);
    expect(a.distance).toBe(3);
    expect(a.engine).toHaveLength(5);
    expect(race.canBoost(a)).toBe(false);
  });

  it('gives adrenaline (+1 space, +1 cooldown) to the last car', () => {
    const { race, b } = setup(2);
    const p = [speed(1)];
    b.engine = [];
    give(b, [...p, heat(), heat(), heat(), heat(), speed(1), speed(1)]);
    race.startRound();
    expect(race.turnOf(b).hasAdrenaline).toBe(true);
    expect(race.turnOf(race.cars[0]).hasAdrenaline).toBe(false);
    race.plan(b, 1, p.map((c) => c.id));
    race.reveal(b);
    expect(b.distance).toBe(-5 + 2);
    expect(race.cooldown(b)).toBe(4); // 3 for gear 1, +1 adrenaline
  });

  it('gives adrenaline only to the last car, even with 5 or more cars', () => {
    const { race } = setup(5);
    race.startRound();
    const withAdrenaline = race.cars.filter((c) => race.turnOf(c).hasAdrenaline).map((c) => c.name);
    expect(withAdrenaline).toEqual(['E']);
  });

  it('adrenaline moves +1 space but does not add to speed for corners', () => {
    const { race, b } = setup(2);
    const p = [speed(1)];
    give(b, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    race.plan(b, 1, p.map((c) => c.id));
    race.reveal(b);
    expect(b.distance).toBe(-5 + 2);
    expect(race.turnOf(b).speed).toBe(1);
  });

  it('boost speed counts in the corner check (boost cannot dodge a corner)', () => {
    const { race, a } = setup();
    const corner = race.track.corners[0];
    a.distance = corner.afterSpace - 1;
    const p = [speed(1)];
    // Boost finds a 4: speed 5, crossing the corner.
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)], [speed(4)]);
    race.startRound();
    race.turnOf(a).hasAdrenaline = false;
    race.plan(a, 1, p.map((c) => c.id));
    race.reveal(a);
    race.boost(a);
    race.endReact(a);
    race.slipstream(a, false);
    const heatBefore = a.engine.length;
    race.checkCorners(a);
    const over = Math.max(0, 5 - race.cornerLimit(a, corner));
    expect(heatBefore - a.engine.length).toBe(Math.min(over, heatBefore));
    expect(over).toBeGreaterThan(0);
  });

  it('a spin out costs all the Heat left in the engine', () => {
    const { race, a } = setup();
    const corner = race.track.corners[0];
    a.distance = corner.afterSpace - 1;
    a.engine = a.engine.slice(0, 1); // only 1 Heat left
    const fast = [speed(4), speed(4), speed(4), speed(4)];
    give(a, [...fast, speed(1), speed(1), speed(1)]);
    a.gear = 3;
    race.startRound();
    race.turnOf(a).hasAdrenaline = false;
    race.plan(a, 4, fast.map((c) => c.id));
    race.reveal(a);
    race.endReact(a);
    race.slipstream(a, false);
    race.checkCorners(a);
    expect(race.turnOf(a).spunOut).toBe(true);
    expect(a.engine).toHaveLength(0);
  });

  it('slipstream moves 2 more spaces but does not add to your speed for corners', () => {
    const { race, a, b } = setup();
    b.distance = 9; // B sits on the space before the corner
    a.distance = 6;
    const p = [speed(2)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    startRoundNoAdrenaline(race);
    race.plan(a, 1, p.map((c) => c.id));
    race.reveal(a); // A ends on 8, right behind B
    race.endReact(a);
    expect(race.canSlipstream(a)).toBe(true);
    race.slipstream(a, true);
    expect(a.distance).toBe(10); // past the corner line
    race.checkCorners(a);
    expect(race.turnOf(a).speed).toBe(2);
    expect(a.engine).toHaveLength(6); // speed 2 at a 3 corner: free
  });

  it('no slipstream when no car is beside you or right in front', () => {
    const { race, a, b } = setup();
    b.distance = 15;
    const p = [speed(2)];
    give(a, [...p, speed(1), speed(1), speed(1), speed(1), speed(1), speed(1)]);
    race.startRound();
    race.plan(a, 1, p.map((c) => c.id));
    race.reveal(a);
    race.endReact(a);
    expect(race.canSlipstream(a)).toBe(false);
  });
});

describe('turn order', () => {
  it('won\'t let steps run out of order', () => {
    const { race, a } = setup();
    race.startRound();
    expect(() => race.reveal(a)).toThrow();
  });

  it('puts the leader first, and the racing line ahead on the same space', () => {
    const { race, a, b } = setup(3);
    const c = race.cars[2];
    a.distance = 5;
    a.lane = 1;
    b.distance = 5;
    b.lane = 0;
    c.distance = 9;
    expect(race.raceOrder().map((x) => x.name)).toEqual(['C', 'B', 'A']);
  });
});

describe('laps and finish', () => {
  it('finishes a full bot race with every car placed 1, 2, 3 ...', () => {
    const race = runBotRace({ track: ring, bots: 6, laps: 2, seed: 3 });
    expect(race.isOver).toBe(true);
    expect(race.cars.map((c) => c.place).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(race.events.filter((e) => e.type === 'finish')).toHaveLength(6);
  });

  it('the same seed gives the exact same race', () => {
    const one = runBotRace({ track: ring, bots: 5, laps: 2, seed: 99 });
    const two = runBotRace({ track: ring, bots: 5, laps: 2, seed: 99 });
    expect(one.events).toEqual(two.events);
  });

  it('bots never break the rules, and no cards go missing, over many races', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const t = seed % 2 ? ring : twisty;
      const race = runBotRace({ track: t, bots: 2 + (seed % 19), laps: 1 + (seed % 3), seed });
      expect(race.isOver).toBe(true);
      for (const car of race.cars) {
        const all = [...car.deck, ...car.hand, ...car.discard, ...car.engine, ...car.played];
        expect(all.filter((c) => c.kind === 'heat')).toHaveLength(7); // 6 engine + 1 in deck, never lost
        expect(all.filter((c) => c.kind === 'speed')).toHaveLength(12);
        expect(new Set(all.map((c) => c.id)).size).toBe(all.length); // no card in two places
      }
    }
  });
});

describe('track', () => {
  it('finds the corners crossed between two spaces, on any lap', () => {
    expect(cornersCrossed(track, 8, 10).map((x) => x.lineAt)).toEqual([9]);
    expect(cornersCrossed(track, 9, 10).map((x) => x.lineAt)).toEqual([9]);
    expect(cornersCrossed(track, 10, 12)).toEqual([]);
    expect(cornersCrossed(track, 14, 31).map((x) => x.lineAt)).toEqual([15, 29]);
    expect(cornersCrossed(track, -3, 1)).toEqual([]);
  });

  it('finds the next corner and how far away it is', () => {
    expect(nextCorner(track, 7)).toMatchObject({ spacesAway: 3, corner: { speed: 3 } });
    expect(nextCorner(track, 17)).toMatchObject({ spacesAway: 13, corner: { speed: 3 } });
  });

  it('the test track files have no mistakes', () => {
    expect(checkTrack(ring)).toEqual([]);
    expect(checkTrack(twisty)).toEqual([]);
  });
});

describe('bots', () => {
  it('bots of every skill finish races without breaking rules', async () => {
    const { Bot, makeProfile } = await import('../src/engine/bot');
    const { createRng } = await import('../src/engine/random');
    for (const skill of ['easy', 'normal', 'hard'] as const) {
      for (let seed = 1; seed <= 10; seed++) {
        const race = new Race({ track: ring, cars: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], laps: 2, seed });
        const rng = createRng(seed);
        const drivers = new Map(race.cars.map((c) => [c.id, new Bot(makeProfile(skill, rng), seed + c.id)] as const));
        race.playToEnd(drivers);
        expect(race.isOver).toBe(true);
      }
    }
  });
});
