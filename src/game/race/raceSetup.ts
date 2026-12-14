import riverside from '../../data/tracks/riverside-park.json';
import desert from '../../data/tracks/desert-mile.json';
import harbour from '../../data/tracks/harbour-streets.json';
import alpine from '../../data/tracks/alpine-ring.json';
import coastline from '../../data/tracks/coastline.json';
import type { BotProfile, BotSkill } from '../../engine/bot';
import { loadCustomTracks } from '../../engine/trackEditor';
import type { TrackFile } from '../../engine/trackFile';
import type { WeatherMode } from '../../engine/weather';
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
  /** Base Heat rules, or the F1 rules on top (tires, pits, ERS, weather, safety car). */
  rules: 'base' | 'f1';
  /** Upgrade cards before the race: none, pick from offers, or random. */
  upgrades?: 'off' | 'pick' | 'random';
  /** How many upgrade cards each car gets. */
  upgradeCount?: number;
  /** Upgrade cards already chosen (season mode: each player's own cards, by car name). */
  decks?: Record<string, string[]>;
  /** Fixed bot names (Grand Prix / season, so the same drivers race every time). */
  botNames?: string[];
  /** Fixed bot personalities, by name. */
  botProfiles?: Record<string, BotProfile>;
  /** Weather kind (F1 rules only). */
  weather?: WeatherMode;
  /** Starting grid order. */
  grid?: 'random' | 'humans-front' | 'humans-back';
  /** Tutorial race: the coach explains things as they happen. */
  tutorial?: boolean;
  /** Grand Prix and season mode use this to go on after the race. */
  onFinish?: (game: Game, rows: ResultRow[]) => void;
}

/** The tracks that come with the game. */
export const builtInTracks: TrackFile[] = [riverside, desert, harbour, alpine, coastline] as TrackFile[];

/** All the tracks you can pick (built-in, plus any made in the track editor). */
export const allTracks: TrackFile[] = [...builtInTracks, ...loadCustomTracks()];

/** Call after saving or deleting a track in the editor, so every menu sees it. */
export function refreshTracks(): void {
  allTracks.length = 0;
  allTracks.push(...builtInTracks, ...loadCustomTracks());
}

export function defaultSetup(): RaceSetup {
  return {
    track: allTracks[0],
    laps: 2,
    humans: ['Player 1'],
    bots: 5,
    botSkill: 'normal',
    seed: newSeed(),
    grid: 'random',
    rules: 'f1',
    weather: 'changeable',
    upgrades: 'pick',
    upgradeCount: 2,
  };
}

export function newSeed(): number {
  return 1 + Math.floor(Math.random() * 999999);
}

/** The tutorial race: short, dry, 3 easy bots, you start in the middle. */
export function tutorialSetup(): RaceSetup {
  return {
    ...defaultSetup(),
    track: builtInTracks[0],
    laps: 2,
    humans: ['Player 1'],
    bots: 3,
    botSkill: 'easy',
    weather: 'dry',
    upgrades: 'off',
    grid: 'random',
    tutorial: true,
  };
}
