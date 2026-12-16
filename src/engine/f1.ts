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
    rainTiresOnDryFactor: number;
    dangerZone: number;
    blowoutBelow: number;
    limpInSpaces: number;
  };
  pits: {
    entrySpeed: number;
    pitTurnSpaces: number;
    mandatoryStops: number;
    setsPerRace: { short: number; long: number; longFromLaps: number };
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
 * Under the printed speed: a little. At it: some. Each point over: more.
 */
export function cornerWear(compound: Compound, speed: number, printed: number, cfg: F1Config, wetTrack = false): number {
  const w = cfg.wear;
  let rate = cfg.tires[compound].wearRate;
  if ((compound === 'inter' || compound === 'wet') && !wetTrack) rate *= w.rainTiresOnDryFactor;
  if (speed < printed) return rate * w.underFactor;
  return rate * (w.atFactor + w.overFactor * Math.pow(speed - printed, w.overPower ?? 1));
}

/** How many sets of each dry tire a car gets for a race of this many laps. */
export function setsForRace(laps: number, cfg: F1Config): number {
  return laps >= cfg.pits.setsPerRace.longFromLaps ? cfg.pits.setsPerRace.long : cfg.pits.setsPerRace.short;
}

export function rainSetsForRace(laps: number, cfg: F1Config): number {
  return laps >= cfg.pits.setsPerRace.longFromLaps ? cfg.pits.rainSetsPerRace.long : cfg.pits.rainSetsPerRace.short;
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
