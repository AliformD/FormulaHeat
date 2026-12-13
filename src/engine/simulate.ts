import { SimpleBot } from './bot';
import type { CarState } from './car';
import { describeEvent } from './log';
import { Race, type Driver } from './race';
import type { TrackData } from './track';

export interface BotRaceOptions {
  track: TrackData;
  bots: number;
  laps: number;
  seed: number;
}

/** Original made-up driver names for the test bots. */
export const botNames = [
  'Vega', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Rossi', 'Kowalski', 'Haddad', 'Silva', 'Brandt',
  'Nakamura', 'Duarte', 'Fischer', 'Osei', 'Castillo', 'Novak', 'Reyes', 'Larsen', 'Ivanova', 'Achebe',
];

/** Runs a whole race between bots, with no graphics. Used by the race log page and by tests. */
export function runBotRace(options: BotRaceOptions): Race {
  const names = botNames.slice(0, options.bots);
  const race = new Race({ track: options.track, cars: names, laps: options.laps, seed: options.seed });
  const drivers = new Map<number, Driver>();
  for (const car of race.cars) drivers.set(car.id, new SimpleBot());
  race.playToEnd(drivers);
  return race;
}

/** The whole race as lines of text. */
export function raceLogText(race: Race): string[] {
  return race.events.map((e) => describeEvent(e, race.track.spaces)).filter((line) => line !== '');
}

/** Final results, winner first. */
export function results(race: Race): CarState[] {
  return [...race.cars].sort((a, b) => (a.place || 999) - (b.place || 999));
}
