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
    this.generate(rng, rounds, Math.max(4, Math.round(track.spaces / 7)));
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

  /** The rain spells (and snow) planned for this race, oldest first. */
  get spells(): readonly Spell[] {
    return this.spellList;
  }

  /**
   * The weather report: what the forecasters THINK is coming. The numbers
   * are estimates. The real rain can start a few rounds early or late and
   * last a bit more or less. That is on purpose: it is a push-your-luck call.
   *
   * Only spells that start within `horizon` rounds get numbers. Spells after
   * that show as "possible later" (far = true).
   */
  outlook(round: number, horizon: number): OutlookItem[] {
    const items: OutlookItem[] = [];
    for (const sp of this.spellList) {
      const end = sp.start + sp.length + (SECTORS - 1) * sp.stepOut; // last wet round + 1
      if (round >= end && sp.state !== 'snow') continue; // already over
      const now = round >= sp.start && (sp.state === 'snow' || round < end);
      if (now) {
        const left = sp.fcStart + sp.fcLength - round;
        items.push({ state: sp.state, now: true, startsIn: 0, lasts: sp.state === 'snow' ? null : sp.fcLength, endsIn: sp.state === 'snow' ? null : Math.max(0, left), shower: sp.shower, far: false, radar: true });
        continue;
      }
      // Close enough to see on the radar: the start is exact.
      const radar = sp.start - round <= RADAR_ROUNDS;
      const startsIn = radar ? sp.start - round : Math.max(0, sp.fcStart - round);
      const far = !radar && sp.fcStart - round > horizon;
      items.push({ state: sp.state, now: false, startsIn, lasts: sp.state === 'snow' ? null : sp.fcLength, endsIn: null, shower: sp.shower, far, radar });
    }
    return items;
  }

  /**
   * What the forecast EXPECTS the whole track to be in a later round (not
   * what will really happen). Bots plan with this, so they don't peek.
   * Up to RADAR_ROUNDS ahead the radar is right; after that it's the estimate.
   */
  expected(round: number, at: number): WeatherState {
    if (at - round <= RADAR_ROUNDS) {
      const wet = this.wetSectors(at);
      if (this.snowing(at)) return 'snow';
      if (wet < 2) return 'dry';
      let heavy = 0;
      for (let s = 0; s < SECTORS; s++) if (this.at(at, s) === 'heavy') heavy++;
      return heavy >= 2 ? 'heavy' : 'light';
    }
    for (const sp of this.spellList) {
      const radarStart = sp.start - round <= RADAR_ROUNDS;
      const from = radarStart ? sp.start : sp.fcStart;
      if (sp.state === 'snow') {
        if (at >= from) return 'snow';
        continue;
      }
      if (at >= from && at < sp.fcStart + sp.fcLength) return sp.state;
    }
    return 'dry';
  }

  // ---------------------------------------------------------------------

  /** The spells worked out at the start. */
  private readonly spellList: Spell[] = [];

  /**
   * Puts a spell on the track. Rain reaches one sector first, then the next
   * one a round or two later. When it stops, it dries the same way.
   * Heavy rain starts and ends as light rain.
   */
  private addSpell(rng: Rng, spell: Omit<Spell, 'firstSector' | 'stepIn' | 'stepOut'>): void {
    const sp: Spell = { ...spell, firstSector: rng.int(0, SECTORS - 1), stepIn: spell.start === 0 ? 0 : rng.int(1, 2), stepOut: rng.int(1, 2) };
    this.spellList.push(sp);
    for (let k = 0; k < SECTORS; k++) {
      const sector = (sp.firstSector + k) % SECTORS;
      if (sp.state === 'snow') {
        this.set(sp.start, sector, 'snow');
        continue;
      }
      const from = sp.start + k * sp.stepIn;
      const to = sp.start + sp.length + k * sp.stepOut;
      for (let r = from; r < to && r < this.states.length; r++) {
        const edge = sp.state === 'heavy' && sp.length > 6 && sp.start > 0 && (r < from + 2 || r >= to - 2);
        this.states[r][sector] = edge ? 'light' : sp.state;
      }
    }
  }

  /** A spell from forecast numbers: the real start and length wander a bit. */
  private plan(rng: Rng, state: WeatherState, fcStart: number, fcLength: number, wobble: { start: [number, number]; length: [number, number] }, shower = false): Omit<Spell, 'firstSector' | 'stepIn' | 'stepOut'> {
    const start = fcStart === 0 ? 0 : Math.max(2, fcStart + rng.int(wobble.start[0], wobble.start[1]));
    const factor = wobble.length[0] + rng.next() * (wobble.length[1] - wobble.length[0]);
    const length = Math.max(shower ? 2 : 5, Math.round(fcLength * factor));
    return { state, fcStart, fcLength, start, length, shower };
  }

  private generate(rng: Rng, rounds: number, roundsPerLap: number): void {
    // A "real" rain spell lasts at least about 1.75 laps, so tire choice matters.
    const minLong = Math.max(8, Math.ceil(roundsPerLap * 1.75));
    const longSpell = (lo: number, hi: number) => Math.max(minLong, Math.round(rounds * (lo + rng.next() * (hi - lo))));
    const calm = { start: [-2, 3] as [number, number], length: [0.75, 1.15] as [number, number] };
    const wild = { start: [-3, 4] as [number, number], length: [0.6, 1.3] as [number, number] };
    // The first round after the last spell's forecast end (spells don't overlap).
    let free = 2;
    const gap = Math.max(6, roundsPerLap);

    switch (this.mode) {
      case 'dry':
        return;
      case 'changeable': {
        const fcStart = rng.int(3, Math.max(4, Math.floor(rounds * 0.55)));
        const sp = this.plan(rng, rng.next() < 0.65 ? 'light' : 'heavy', fcStart, longSpell(0.45, 0.7), calm);
        this.addSpell(rng, sp);
        free = Math.max(sp.fcStart + sp.fcLength, sp.start + sp.length) + gap;
        if (rng.next() < 0.25 && free + minLong < rounds) {
          // A second spell later on.
          this.addSpell(rng, this.plan(rng, 'light', rng.int(free, Math.max(free, rounds - minLong)), longSpell(0.25, 0.45), calm));
        } else if (rng.next() < 0.3) {
          // A passing shower: the rare quick flip-flop. Before or after the big spell.
          const before = Math.min(sp.start, sp.fcStart) - 9;
          const at = before >= 3 && (rng.next() < 0.5 || free + 4 >= rounds) ? rng.int(3, before) : free + 4 < rounds ? rng.int(free, rounds - 4) : null;
          if (at !== null) this.addSpell(rng, this.plan(rng, 'light', at, rng.int(3, 5), { start: [-1, 2], length: [0.7, 1.3] }, true));
        }
        this.spellList.sort((a, b) => a.start - b.start);
        return;
      }
      case 'wet': {
        // Wet from the start, drying out at some point.
        const heavy = rng.next() < 0.4;
        const sp = this.plan(rng, heavy ? 'heavy' : 'light', 0, longSpell(0.35, 0.7), calm);
        this.addSpell(rng, sp);
        free = Math.max(sp.fcLength, sp.length) + gap;
        if (rng.next() < 0.3 && free + minLong < rounds) {
          this.addSpell(rng, this.plan(rng, 'light', rng.int(free, Math.max(free, rounds - minLong)), longSpell(0.2, 0.35), calm));
        }
        return;
      }
      case 'wild': {
        const count = rng.next() < 0.5 ? 1 : 2;
        for (let i = 0; i < count && free + minLong < rounds; i++) {
          const fcStart = rng.int(free + (i === 0 ? 0 : 0), Math.max(free, Math.floor(rounds * (i === 0 ? 0.45 : 0.85)) - minLong));
          const sp = this.plan(rng, rng.next() < 0.5 ? 'light' : 'heavy', fcStart, longSpell(0.3, 0.5), wild);
          this.addSpell(rng, sp);
          free = Math.max(sp.fcStart + sp.fcLength, sp.start + sp.length) + gap;
        }
        if (rng.next() < 0.35) {
          // Snow: the whole track at once, after the race is under way.
          const lo = Math.floor(rounds * 0.5);
          const fcStart = rng.int(lo, Math.max(lo + 1, rounds - 2));
          this.addSpell(rng, this.plan(rng, 'snow', fcStart, 1, wild));
        }
        this.spellList.sort((a, b) => a.start - b.start);
        return;
      }
    }
  }
}

/** How many rounds ahead the rain radar sees exactly. */
export const RADAR_ROUNDS = 2;

/** A rain spell (or snow). fc = forecast numbers; the others are what really happens. */
export interface Spell {
  state: WeatherState;
  /** Forecast start round and length (estimates shown to players). */
  fcStart: number;
  fcLength: number;
  /** Real start round and length (in the first sector it reaches). */
  start: number;
  length: number;
  /** A short passing shower. */
  shower: boolean;
  /** The sector the rain reaches first, and how many rounds it takes to reach / leave each next sector. */
  firstSector: number;
  stepIn: number;
  stepOut: number;
}

/** One line of the weather report. */
export interface OutlookItem {
  state: WeatherState;
  /** It is here now. */
  now: boolean;
  /** About how many rounds until it starts (0 = due now). */
  startsIn: number;
  /** About how many rounds it lasts in all (null = snow, which stops the race). */
  lasts: number | null;
  /** While it's here: about how many rounds are left. */
  endsIn: number | null;
  shower: boolean;
  /** Too far ahead for numbers: "possible later". */
  far: boolean;
  /** The radar can see it, so the start is exact. */
  radar: boolean;
}

/** "~25" style: rough numbers look rough. Small numbers stay exact-ish. */
export function roughRounds(n: number): string {
  if (n <= 10) return `~${Math.max(1, Math.round(n))}`;
  return `~${Math.round(n / 5) * 5}`;
}
