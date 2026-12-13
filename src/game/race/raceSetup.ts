import riverside from '../../data/tracks/riverside-park.json';
import type { BotSkill } from '../../engine/bot';
import type { TrackFile } from '../../engine/trackFile';

/** Everything needed to start a race. Filled in by the race setup screen. */
export interface RaceSetup {
  track: TrackFile;
  laps: number;
  /** Names of the human players (hot seat). */
  humans: string[];
  bots: number;
  botSkill: BotSkill;
  seed: number;
}

/** All the tracks you can pick. More are added in later phases. */
export const allTracks: TrackFile[] = [riverside as TrackFile];

export function defaultSetup(): RaceSetup {
  return {
    track: allTracks[0],
    laps: 2,
    humans: ['Player 1'],
    bots: 5,
    botSkill: 'normal',
    seed: newSeed(),
  };
}

export function newSeed(): number {
  return 1 + Math.floor(Math.random() * 999999);
}
