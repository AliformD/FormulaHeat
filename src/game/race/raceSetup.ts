import riverside from '../../data/tracks/riverside-park.json';
import type { BotSkill } from '../../engine/bot';
import type { TrackFile } from '../../engine/trackFile';
import type { Game } from '../Game';
import type { ResultRow } from '../screens/ResultsScreen';

/** Everything needed to start a race. Filled in by the race setup screen. */
export interface RaceSetup {
  track: TrackFile;
  laps: number;
  /** Names of the human players (hot seat). */
  humans: string[];
  bots: number;
  botSkill: BotSkill;
  seed: number;
  /** Starting grid order. */
  grid?: 'random' | 'humans-front' | 'humans-back';
  /** Grand Prix and season mode use this to go on after the race. */
  onFinish?: (game: Game, rows: ResultRow[]) => void;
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
    grid: 'random',
  };
}

export function newSeed(): number {
  return 1 + Math.floor(Math.random() * 999999);
}
