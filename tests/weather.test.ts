import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { Bot, makeProfile } from '../src/engine/bot';
import { allF1 } from '../src/engine/f1';
import { Race, type Driver } from '../src/engine/race';
import { createRng } from '../src/engine/random';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import { Weather, type WeatherMode } from '../src/engine/weather';

const track = trackDataFromFile(riverside as TrackFile);
const noSC = { ...allF1, safetyCar: false };

function wetRace(state: 'light' | 'heavy') {
  const race = new Race({ track, cars: ['A'], laps: 2, seed: 5, f1: noSC, weather: 'changeable' });
  for (let s = 0; s < 3; s++) race.weather!.set(0, s, state);
  return race;
}

describe('weather', () => {
  it('dry races have no weather', () => {
    const race = new Race({ track, cars: ['A'], laps: 2, seed: 5, f1: noSC });
    expect(race.weather).toBeNull();
    expect(race.isWet(race.cars[0])).toBe(false);
  });

  it('light rain: -2, dry tires lose their bonus, inters cancel it', () => {
    const race = wetRace('light');
    const a = race.cars[0];
    const corner = track.corners[0];
    a.tire = { compound: 'soft', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBe(corner.speed - 2);
    a.tire = { compound: 'inter', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBe(corner.speed);
    a.tire = { compound: 'wet', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBe(corner.speed);
  });

  it('heavy rain: -3, inters only cancel 2, wets cancel all of it', () => {
    const race = wetRace('heavy');
    const a = race.cars[0];
    const corner = track.corners[0];
    a.tire = { compound: 'hard', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBe(corner.speed - 3);
    a.tire = { compound: 'inter', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBe(corner.speed - 1);
    a.tire = { compound: 'wet', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBe(corner.speed);
  });

  it('rain tires are never faster than dry tires on a dry track', () => {
    const race = new Race({ track, cars: ['A'], laps: 2, seed: 5, f1: noSC, weather: 'changeable' });
    for (let s = 0; s < 3; s++) race.weather!.set(0, s, 'dry');
    const a = race.cars[0];
    const corner = track.corners[0];
    a.tire = { compound: 'inter', wear: 100 };
    const inter = race.cornerLimit(a, corner);
    a.tire = { compound: 'hard', wear: 100 };
    expect(race.cornerLimit(a, corner)).toBeGreaterThanOrEqual(inter);
  });

  it('rain only where it is raining (sectors)', () => {
    const race = new Race({ track, cars: ['A'], laps: 2, seed: 5, f1: noSC, weather: 'changeable' });
    const w = race.weather!;
    for (let s = 0; s < 3; s++) w.set(0, s, 'dry');
    w.set(0, 1, 'heavy');
    const a = race.cars[0];
    a.distance = 0; // sector 1 of 3 (index 0)
    expect(race.isWet(a)).toBe(false);
    a.distance = Math.floor(track.spaces / 2);
    expect(race.isWet(a)).toBe(true);
  });

  it('the same seed gives the same weather, and the forecast shows changes ahead', () => {
    const a = new Weather(track, 3, 'changeable', 42);
    const b = new Weather(track, 3, 'changeable', 42);
    for (let r = 0; r < 40; r++) for (let s = 0; s < 3; s++) expect(a.at(r, s)).toBe(b.at(r, s));
    let found = false;
    for (let seed = 1; seed < 30 && !found; seed++) {
      const w = new Weather(track, 3, 'changeable', seed);
      for (let r = 0; r < 30; r++) {
        const items = w.forecast(r, 5);
        if (items.length > 0) {
          const item = items[0];
          const sector = item.sector ?? 0;
          expect(w.at(r + item.inRounds, sector)).toBe(item.state);
          found = true;
          break;
        }
      }
    }
    expect(found).toBe(true);
  });

  it('a wet start is wet everywhere', () => {
    for (let seed = 1; seed < 10; seed++) {
      const w = new Weather(track, 3, 'wet', seed);
      expect(w.wetSectors(1)).toBe(3);
    }
  });

  it('snow stops the race: everyone still racing gets a place', () => {
    const race = new Race({ track, cars: ['A', 'B', 'C'], laps: 3, seed: 9, f1: noSC, weather: 'wild' });
    for (let s = 0; s < 3; s++) race.weather!.set(4, s, 'snow');
    const rng = createRng(1);
    const drivers = new Map<number, Driver>(race.cars.map((c) => [c.id, new Bot(makeProfile('normal', rng), c.id)]));
    race.playToEnd(drivers);
    expect(race.stopped).toBe(true);
    expect(race.round).toBe(4);
    expect(race.cars.map((c) => c.place).sort()).toEqual([1, 2, 3]);
    expect(race.events.some((e) => e.type === 'raceStopped')).toBe(true);
  });

  it('bots finish races in every kind of weather, and change to rain tires in the wet', () => {
    for (const mode of ['changeable', 'wet', 'wild'] as WeatherMode[]) {
      let rainStops = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const race = new Race({ track, cars: ['a', 'b', 'c', 'd', 'e', 'f'], laps: 3, seed, f1: noSC, weather: mode });
        const rng = createRng(seed);
        const drivers = new Map<number, Driver>();
        for (const c of race.cars) {
          const bot = new Bot(makeProfile('normal', rng), seed + c.id);
          race.setStartingTire(c, bot.startingTire(race));
          drivers.set(c.id, bot);
        }
        race.playToEnd(drivers);
        expect(race.isOver).toBe(true);
        rainStops += race.events.filter((e) => e.type === 'pitStop' && (e.compound === 'inter' || e.compound === 'wet')).length;
      }
      if (mode !== 'wet') expect(rainStops).toBeGreaterThan(0);
    }
  });
});
