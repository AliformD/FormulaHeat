import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { runBalance, type BalanceOptions } from '../src/engine/balance';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';

const options = (over: Partial<BalanceOptions> = {}): BalanceOptions => ({
  track: trackDataFromFile(riverside as TrackFile),
  laps: 1,
  cars: 6,
  races: 6,
  rules: 'f1',
  weather: 'dry',
  skill: 'normal',
  testUpgrades: false,
  seed: 7,
  ...over,
});

describe('balance simulator', () => {
  it('runs bot races and reports sensible numbers', () => {
    const report = runBalance(options());
    expect(report.avgRounds).toBeGreaterThan(3);
    expect(report.finishRate).toBeGreaterThan(0.5);
    expect(report.finishRate).toBeLessThanOrEqual(1);
    const tireCars = Object.values(report.tires).reduce((s, t) => s + t.n, 0);
    expect(tireCars).toBe(6 * 6);
  });

  it('gives the same result for the same seed', () => {
    expect(runBalance(options())).toEqual(runBalance(options()));
  });

  it('hands out upgrade cards in turn when testing them', () => {
    const report = runBalance(options({ testUpgrades: true, races: 4 }));
    const cars = Object.values(report.upgrades).reduce((s, u) => s + u.n, 0);
    expect(cars).toBe(6 * 4);
    expect(Object.keys(report.upgrades).length).toBeGreaterThan(3);
  });

  it('works with the base rules too', () => {
    const report = runBalance(options({ rules: 'base' }));
    expect(report.perCar.pitStops).toBe(0);
    expect(report.avgRounds).toBeGreaterThan(3);
  });
});
