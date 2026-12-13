import riverside from '../../data/tracks/riverside-park.json';
import type { TrackFile } from '../../engine/trackFile';

/** Everything needed to start a race. Filled in by the race setup screen. */
export interface RaceSetup {
  track: TrackFile;
  laps: number;
  /** Names of the human players (hot seat). */
  humans: string[];
  bots: number;
  seed: number;
}

export function defaultSetup(): RaceSetup {
  return {
    track: riverside as TrackFile,
    laps: 2,
    humans: ['Player 1'],
    bots: 1,
    seed: 1 + Math.floor(Math.random() * 999999),
  };
}
