import { createRng, type Rng } from './random';
import { spaceOf, type TrackData } from './track';

/**
 * Weather (F1 rules).
 *
 * The track is cut into 3 sectors. Each round, each sector is dry, in light
 * rain, in heavy rain, or (rarely) in snow. Rain comes as a "front": it starts
 * in one sector and moves on to the next a few rounds later, so one part of
 * the track can be wet while the rest is still dry. Everything is worked out
 * at the start of the race from the seed, so the forecast can show it ahead.
 *
 * - Rain lowers corner limits (light -2, heavy -3). Dry tires also lose their
 *   tire bonus in the rain. Intermediate and wet tires cancel the penalty.
 * - Snow stops the race. The order at that moment is the result.
 */

export type WeatherState = 'dry' | 'light' | 'heavy' | 'snow';

/** What kind of weather a race gets. Picked on the race setup screen. */
export type WeatherMode = 'dry' | 'changeable' | 'wet' | 'wild';

export const weatherModeNames: Record<WeatherMode, string> = {
  dry: 'Dry',
  changeable: 'Changeable',
  wet: 'Wet start',
  wild: 'Wild (snow possible)',
};

export const weatherIcons: Record<WeatherState, string> = {
  dry: '☀',
  light: '🌦',
  heavy: '🌧',
  snow: '❄',
};

export const weatherNames: Record<WeatherState, string> = {
  dry: 'dry',
  light: 'light rain',
  heavy: 'heavy rain',
  snow: 'snow',
};

export const SECTORS = 3;

/** One change in the forecast. */
export interface ForecastItem {
  /** Rounds from now (1 = next round). */
  inRounds: number;
  /** Sector 0, 1 or 2. Null = the whole track. */
  sector: number | null;
  state: WeatherState;
}

export class Weather {
  /** states[round][sector]. Round 1 is index 1. Index 0 is "before the start". */
  private readonly states: WeatherState[][] = [];
  readonly mode: WeatherMode;

  constructor(
    private readonly track: TrackData,
    laps: number,
    mode: WeatherMode,
    seed: number,
  ) {
    this.mode = mode;
    const rng = createRng(seed * 7919 + 17);
    // A rough guess of how many rounds the race lasts (about 7 spaces a round).
    const rounds = Math.ceil((laps * track.spaces) / 7) + 4;
    const total = rounds * 2 + 20; // Plenty, in case the race is slow.
    for (let r = 0; r <= total; r++) this.states.push(Array<WeatherState>(SECTORS).fill('dry'));
    this.generate(rng, rounds);
  }

  /** Which sector a race distance is in. */
  sectorOf(distance: number): number {
    return Math.min(SECTORS - 1, Math.floor((spaceOf(this.track, distance) * SECTORS) / this.track.spaces));
  }

  /** The weather in a sector in a round. */
  at(round: number, sector: number): WeatherState {
    const r = Math.max(0, Math.min(this.states.length - 1, round));
    return this.states[r][sector];
  }

  /** The weather at a race distance in a round. */
  atDistance(round: number, distance: number): WeatherState {
    return this.at(round, this.sectorOf(distance));
  }

  /** Is it snowing anywhere this round? */
  snowing(round: number): boolean {
    for (let s = 0; s < SECTORS; s++) if (this.at(round, s) === 'snow') return true;
    return false;
  }

  /** The changes coming up in the next `ahead` rounds. */
  forecast(round: number, ahead: number): ForecastItem[] {
    const items: ForecastItem[] = [];
    for (let r = round + 1; r <= round + ahead; r++) {
      const changed: number[] = [];
      for (let s = 0; s < SECTORS; s++) if (this.at(r, s) !== this.at(r - 1, s)) changed.push(s);
      if (changed.length === SECTORS && new Set(changed.map((s) => this.at(r, s))).size === 1) {
        items.push({ inRounds: r - round, sector: null, state: this.at(r, 0) });
      } else {
        for (const s of changed) items.push({ inRounds: r - round, sector: s, state: this.at(r, s) });
      }
    }
    return items;
  }

  /** Is any rain (or snow) on the way in the next `ahead` rounds, for a sector? */
  rainComing(round: number, ahead: number, sector: number): boolean {
    for (let r = round; r <= round + ahead; r++) if (this.at(r, sector) !== 'dry') return true;
    return false;
  }

  /** How many sectors are wet in a round. */
  wetSectors(round: number): number {
    let n = 0;
    for (let s = 0; s < SECTORS; s++) if (this.at(round, s) === 'light' || this.at(round, s) === 'heavy') n++;
    return n;
  }

  // ---------------------------------------------------------------------

  /** Change the weather in a sector from a round on (used by tests and generation). */
  set(round: number, sector: number, state: WeatherState): void {
    for (let r = Math.max(0, round); r < this.states.length; r++) this.states[r][sector] = state;
  }

  /**
   * A rain front: starts in one sector, then moves to the next every few
   * rounds. It stays a while in each sector, then that sector dries.
   */
  private front(rng: Rng, start: number, state: WeatherState, length: number): void {
    const first = rng.int(0, SECTORS - 1);
    const step = rng.int(1, 3);
    for (let k = 0; k < SECTORS; k++) {
      const sector = (first + k) % SECTORS;
      const from = start + k * step;
      // Only fill the rounds of this front (don't wipe later weather).
      for (let r = from; r < from + length && r < this.states.length; r++) this.states[r][sector] = state;
    }
  }

  private generate(rng: Rng, rounds: number): void {
    switch (this.mode) {
      case 'dry':
        return;
      case 'changeable': {
        const fronts = rng.next() < 0.5 ? 1 : 2;
        for (let i = 0; i < fronts; i++) {
          const start = rng.int(3, Math.max(4, Math.floor(rounds * 0.75)));
          this.front(rng, start, rng.next() < 0.7 ? 'light' : 'heavy', rng.int(5, 12));
        }
        return;
      }
      case 'wet': {
        // Wet from the start, drying out (sector by sector) at some point.
        const heavy = rng.next() < 0.4;
        for (let s = 0; s < SECTORS; s++) this.set(0, s, heavy ? 'heavy' : 'light');
        if (heavy) {
          const ease = rng.int(4, Math.max(5, Math.floor(rounds * 0.4)));
          for (let s = 0; s < SECTORS; s++) this.set(ease + s, s, 'light');
        }
        if (rng.next() < 0.7) {
          const dry = rng.int(Math.floor(rounds * 0.4), Math.max(Math.floor(rounds * 0.4) + 1, Math.floor(rounds * 0.8)));
          const first = rng.int(0, SECTORS - 1);
          for (let k = 0; k < SECTORS; k++) this.set(dry + k * 2, (first + k) % SECTORS, 'dry');
        }
        return;
      }
      case 'wild': {
        const fronts = rng.int(1, 3);
        for (let i = 0; i < fronts; i++) {
          const start = rng.int(2, Math.max(3, Math.floor(rounds * 0.8)));
          this.front(rng, start, rng.next() < 0.5 ? 'light' : 'heavy', rng.int(4, 10));
        }
        if (rng.next() < 0.35) {
          // Snow: the whole track at once, after the race is under way.
          const at = rng.int(Math.floor(rounds * 0.4), Math.max(Math.floor(rounds * 0.4) + 1, rounds - 2));
          for (let s = 0; s < SECTORS; s++) this.set(at, s, 'snow');
        }
        return;
      }
    }
  }
}
