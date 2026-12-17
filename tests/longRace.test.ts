import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { SimpleBot } from '../src/engine/bot';
import { allF1 } from '../src/engine/f1';
import { clampLaps, lapChoices, MAX_LAPS, Race, type Driver } from '../src/engine/race';
import { trackFromJson } from '../src/engine/trackEditor';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';

const track = trackDataFromFile(riverside as TrackFile);

describe('long races (up to 99 laps)', () => {
  it('lets you pick any lap count from 1 to 99', () => {
    expect(MAX_LAPS).toBe(99);
    expect(lapChoices[0]).toBe(1);
    expect(lapChoices.at(-1)).toBe(99);
    expect(lapChoices).toHaveLength(99);
    expect(clampLaps(0)).toBe(1);
    expect(clampLaps(60)).toBe(60);
    expect(clampLaps(500)).toBe(99);
    expect(clampLaps(Number.NaN)).toBe(2);
  });

  it('a track file with a silly lap count is brought back into range', () => {
    const t = trackFromJson(JSON.stringify({ id: 'x', name: 'X', segments: [], defaultLaps: 400 }));
    expect(typeof t).not.toBe('string');
    if (typeof t !== 'string') expect(t.defaultLaps).toBe(99);
  });

  it('bots in a 60 lap race stop as late as their tires allow, not every lap', () => {
    const race = new Race({ track, cars: ['A', 'B', 'C', 'D'], laps: 60, seed: 4, f1: { ...allF1, weather: false, safetyCar: false } });
    const drivers = new Map<number, Driver>();
    for (const c of race.cars) {
      drivers.set(c.id, new SimpleBot());
      // Plenty of tires, so this only tests WHEN bots stop (how many sets a
      // long race gives is the tire rules' job).
      c.tireSets = { soft: 20, medium: 20, hard: 20, inter: 20, wet: 20 };
    }
    race.playToEnd(drivers);
    expect(race.isOver).toBe(true);
    const finishers = race.cars.filter((c) => c.finished);
    expect(finishers.length).toBeGreaterThan(0);
    for (const c of finishers) {
      // Tires last several laps, so far fewer stops than laps.
      expect(c.pitStops).toBeLessThan(30);
      expect(Object.values(c.tireSets).every((n) => n >= 0)).toBe(true);
    }
  }, 30000);

  it('the safety round limit grows with the race length', () => {
    const short = new Race({ track, cars: ['A'], laps: 2, seed: 1 });
    const long = new Race({ track, cars: ['A'], laps: 99, seed: 1 });
    expect(short.roundLimit).toBe(500);
    expect(long.roundLimit).toBeGreaterThan(99 * Math.ceil(track.spaces / 7) * 2);
  });

  it('a corner limit never drops below 1, even in heavy rain on a slow corner', () => {
    const race = new Race({ track, cars: ['A'], laps: 2, seed: 1, f1: allF1 });
    race.weatherAt = () => 'heavy';
    expect(race.cornerLimit(race.cars[0], { afterSpace: 5, speed: 2 })).toBe(1);
    race.weatherAt = () => 'dry';
    expect(race.cornerLimit(race.cars[0], { afterSpace: 5, speed: 2 })).toBeGreaterThan(2);
  });
});
