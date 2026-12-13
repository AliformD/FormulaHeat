import defaultRulesJson from '../data/rules/base-rules.json';
import type { DeckEntry } from './cards';

/**
 * All the numbers for the base rules, in one place.
 * The real numbers live in `src/data/rules/base-rules.json`.
 */
export interface RulesConfig {
  /** Cards in your hand after you draw. */
  handSize: number;
  startingGear: number;
  highestGear: number;
  /** Heat cards in your engine at the start. */
  engineHeat: number;
  /** Stress cards shuffled into your deck at the start. */
  startingStress: number;
  /** The speed, upgrade and Heat cards in your starting deck (Stress is added on top). */
  startingDeck: DeckEntry[];
  /** How many Heat you may cool down in each gear. Key = gear. */
  cooldownByGear: Record<string, number>;
  /** Heat to pay when you shift two gears at once. */
  heatToShiftTwoGears: number;
  boostHeatCost: number;
  boostsPerTurn: number;
  slipstreamSpaces: number;
  adrenaline: {
    extraSpaces: number;
    extraCooldown: number;
    /** How many cars at the back get adrenaline, with 4 cars or fewer. */
    lastCarsUnder5Cars: number;
    /** How many cars at the back get adrenaline, with 5 cars or more. */
    lastCars5OrMore: number;
  };
  /** Stress cards you take when you spin out. */
  spinOutStress: { lowGears: number; highGears: number; highGearFrom: number };
}

/** The default rules, read from the data file. */
export const defaultRules: RulesConfig = defaultRulesJson as unknown as RulesConfig;

/** How many Heat a car may cool down in this gear. */
export function cooldownForGear(rules: RulesConfig, gear: number): number {
  return rules.cooldownByGear[String(gear)] ?? 0;
}
