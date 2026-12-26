import f1Json from '../data/rules/f1-rules.json';

/**
 * The F1 rules that sit on top of base Heat: tires, pits, ERS, weather and
 * the safety car. All numbers live in `src/data/rules/f1-rules.json`.
 */

export type Compound = 'soft' | 'medium' | 'hard' | 'inter' | 'wet';
export const dryCompounds: Compound[] = ['soft', 'medium', 'hard'];
export const allCompounds: Compound[] = ['soft', 'medium', 'hard', 'inter', 'wet'];

export interface TireSpec {
  cornerBonus: number;
  wearRate: number;
  /**
   * Wear taken OFF for each point over the printed speed (soft = 1). Makes
   * pushing past the printed speed cheaper on this tire. 0 or missing = none.
   */
  overWearRelief?: number;
  pitExitBoost: number;
}

export interface F1Config {
  tires: Record<Compound, TireSpec>;
  wear: {
    underFactor: number;
    atFactor: number;
    overFactor: number;
    /** 2 = each extra point over the printed speed hurts more than the one before. */
    overPower: number;
    /**
     * Tracks have 4 to 15 corners a lap. So a tire lasts about the same
     * number of LAPS everywhere, each corner's wear is multiplied by
     * (refCornersPerLap / corners on this track), kept between minLapScale
     * and maxLapScale. 0 or missing = off (every corner wears the same).
     */
    refCornersPerLap?: number;
    minLapScale?: number;
    maxLapScale?: number;
    rainTiresOnDryFactor: number;
    dangerZone: number;
    blowoutBelow: number;
    limpInSpaces: number;
  };
  pits: {
    entrySpeed: number;
    pitTurnSpaces: number;
    mandatoryStops: number;
    setsPerRace: { short: number; long: number; longFromLaps: number; extraSetEveryLaps?: number };
    rainSetsPerRace: { short: number; long: number };
    safetyCarPitTurnSpaces: number;
    /**
     * How the pit crew does. Chances (0 to 1) of a great, slow or bad stop;
     * the rest are normal. The spaces are how far ahead (great) or behind
     * (slow, bad) of the pit exit the car waits to rejoin.
     */
    crew: { great: number; slow: number; bad: number; greatSpaces: number; slowSpaces: number; badSpaces: number };
  };
  ers: {
    capacity: number;
    start: number;
    /** Battery charged each turn, by gear (key = gear). Low gears charge most. */
    chargeByGear: Record<string, number>;
    spendAfterCorner: { cost: number; spaces: number };
    spendOther: { cost: number; spaces: number };
    spendsPerTurn: number;
  };
  weather: { lightRainPenalty: number; heavyRainPenalty: number; forecastLaps: number; rainTireCancel: { inter: number; wet: number } };
  safetyCar: {
    crashOverLimit: number;
    safetyCarPitExtraSpaces: number;
    redFlagFromSpeed: number;
    /** The safety car stays out a random number of rounds, from min to max. */
    minRounds: number;
    maxRounds: number;
    /** How many cars count as the front row (they move exactly leaderSpaces). */
    frontRowCars: number;
    leaderSpaces: number;
    /** Everyone else moves up to this many spaces, never past the car ahead. */
    followerMaxSpaces: number;
  };
}

export const defaultF1: F1Config = f1Json as unknown as F1Config;

/** Which F1 rules are switched on for a race. Base Heat = all off. */
export interface F1Options {
  tires: boolean;
  pits: boolean;
  ers: boolean;
  weather: boolean;
  safetyCar: boolean;
}

export const baseHeatOnly: F1Options = { tires: false, pits: false, ers: false, weather: false, safetyCar: false };
export const allF1: F1Options = { tires: true, pits: true, ers: true, weather: true, safetyCar: true };

/** A set of tires on a car. */
export interface TireState {
  compound: Compound;
  /** 100 = new, 0 = gone. */
  wear: number;
}

/** Is this tire worn into the danger zone (no corner bonus)? */
export function inDangerZone(tire: TireState, cfg: F1Config): boolean {
  return tire.wear <= cfg.wear.dangerZone;
}

/** The corner bonus a tire gives right now (0 in the danger zone). */
export function tireBonus(tire: TireState, cfg: F1Config): number {
  return inDangerZone(tire, cfg) ? 0 : cfg.tires[tire.compound].cornerBonus;
}

/**
 * Wear for taking a corner at `speed`, compared to its PRINTED speed.
 * Under the printed speed: a little. At it: some. Each point over: more
 * (minus the tire's overWearRelief for each point over, never less than
 * the wear at the printed speed). `lapScale` comes from wearLapScale().
 */
export function cornerWear(compound: Compound, speed: number, printed: number, cfg: F1Config, wetTrack = false, lapScale = 1): number {
  const w = cfg.wear;
  const spec = cfg.tires[compound];
  let rate = spec.wearRate;
  if ((compound === 'inter' || compound === 'wet') && !wetTrack) rate *= w.rainTiresOnDryFactor;
  if (speed < printed) return rate * w.underFactor * lapScale;
  const over = speed - printed;
  const atPrinted = rate * w.atFactor;
  const wear = rate * (w.atFactor + w.overFactor * Math.pow(over, w.overPower ?? 1)) - (spec.overWearRelief ?? 0) * over;
  return Math.max(atPrinted, wear) * lapScale;
}

/**
 * How much each corner's wear is multiplied by on a track with this many
 * corners a lap (see refCornersPerLap). 1 when it is switched off.
 */
export function wearLapScale(cornersPerLap: number, cfg: F1Config): number {
  const ref = cfg.wear.refCornersPerLap ?? 0;
  if (!ref || cornersPerLap <= 0) return 1;
  const lo = cfg.wear.minLapScale ?? 0.5;
  const hi = cfg.wear.maxLapScale ?? 2.5;
  return Math.min(hi, Math.max(lo, ref / cornersPerLap));
}

/** How many sets of each dry tire a car gets for a race of this many laps. */
export function setsForRace(laps: number, cfg: F1Config): number {
  const s = cfg.pits.setsPerRace;
  return laps >= s.longFromLaps ? s.long + extraSets(laps, cfg) : s.short;
}

export function rainSetsForRace(laps: number, cfg: F1Config): number {
  const s = cfg.pits.setsPerRace;
  return laps >= s.longFromLaps ? cfg.pits.rainSetsPerRace.long + extraSets(laps, cfg) : cfg.pits.rainSetsPerRace.short;
}

/** Long races get one more set for every extraSetEveryLaps laps past longFromLaps. */
function extraSets(laps: number, cfg: F1Config): number {
  const s = cfg.pits.setsPerRace;
  return s.extraSetEveryLaps ? Math.floor((laps - s.longFromLaps) / s.extraSetEveryLaps) : 0;
}

export const compoundNames: Record<Compound, string> = {
  soft: 'Soft',
  medium: 'Medium',
  hard: 'Hard',
  inter: 'Intermediate',
  wet: 'Wet',
};

/** Tire colors, like the sidewall stripes in real racing. */
export const compoundColors: Record<Compound, number> = {
  soft: 0xe8322b,
  medium: 0xf5c518,
  hard: 0xf2f2f2,
  inter: 0x2ec27e,
  wet: 0x2f8cff,
};
