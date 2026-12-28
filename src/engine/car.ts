import type { Card } from './cards';
import type { Compound, TireState } from './f1';

/**
 * Everything about one car during a race. Like a C# class with public fields.
 *
 * Piles of cards are arrays (lists). For the draw deck, the END of the
 * array is the top of the deck, so drawing is `deck.pop()`.
 */
export interface CarState {
  readonly id: number;
  readonly name: string;
  /** Where the car is, as race distance (see track.ts). */
  distance: number;
  /** 0 = the racing line (the front spot of a space), 1 = the outside spot. */
  lane: number;
  gear: number;

  deck: Card[];
  hand: Card[];
  discard: Card[];
  /** Heat cards waiting in the engine. Pay Heat = move one from here to the discard pile. */
  engine: Card[];
  /** Cards on the table this turn (played cards plus cards found by Stress or Boost). */
  played: Card[];

  finished: boolean;
  /** Out of the race (blowout far from the pits, or a crash). */
  out: boolean;
  /** Speed of this car's most recent turn (used by soft tire overtakes). */
  lastSpeed: number;
  /** Turns this car must sit out (for example after limping into the pits). */
  skipTurns: number;
  /** Tires on the car (F1 rules only). */
  tire: TireState;
  /** Tire sets still unused, by compound (F1 rules only). */
  tireSets: Record<Compound, number>;
  /** How many pit stops this car has made. */
  pitStops: number;
  /**
   * Pit stop progress:
   * - 'none': on the track.
   * - 'inPit': turned into the pit lane. New tires go on straight away, then
   *   the car sits still in its pit box for one whole turn (the pit wait).
   * - 'pitExit': the wait is over. The car counts as being at the pit exit
   *   (its distance), but the first `pitLane` spaces of its next move are
   *   spent driving down the pit lane.
   */
  pitState: 'none' | 'inPit' | 'pitExit';
  /**
   * "Pit: YES" is switched on. It stays on from turn to turn: the first
   * move that reaches the pit entry turns into the pits by itself.
   */
  pitRequest: boolean;
  /** Spaces the pit crew's luck (and a safety car) moves the car's rejoin spot: + is ahead, - is behind. */
  pitShift: number;
  /**
   * After the pit wait: how long the pit lane is. The car's next move spends
   * this many spaces driving down the pit lane before it counts on the track.
   */
  pitLane: number;
  /** ERS battery units (0 to capacity). */
  ers: number;
  /** Extra spaces on the next turn after leaving the pits (the pit exit boost). */
  exitBoost: number;
  /** 1 = winner. 0 = not finished yet. */
  place: number;

  /** Numbers for the results table. */
  stats: {
    spinOuts: number;
    heatPaid: number;
    boosts: number;
    slipstreams: number;
    /** How many rounds each finished lap took. The smallest is the fastest lap. */
    lapRounds: number[];
    /** The round the current lap started in. */
    lapStartRound: number;
    /** All the speeds played added up, and how many turns: for the average speed. */
    speedTotal: number;
    turns: number;
  };
}

/** What a car is doing during its turn in the current round. */
export interface TurnInfo {
  /** Where the car started this turn. Corners between here and the end are checked. */
  startDistance: number;
  /** Cards chosen in the plan step (face down until reveal). */
  plannedCards: Card[];
  /** Speed for corners: card values + Stress finds + Boost + adrenaline. Not slipstream. */
  speed: number;
  hasAdrenaline: boolean;
  cooldownLeft: number;
  boostsUsed: number;
  slipstreamed: boolean;
  spunOut: boolean;
  /** Under VSC / safety car: spaces this car may still move this turn (null = no limit). */
  capLeft: number | null;
  /** The tire bonus for this whole turn (checked at the start, so wear in one corner doesn't change the next corner's limit mid-move). */
  tireBonus: number;
  /** Effects from upgrade cards played this turn. */
  mods: { cooldown: number; limitBonus: number; slipstreamBonus: number; wearFactor: number; pitLimitBonus: number };
  /** Used the ERS battery this turn. */
  ersUsed: boolean;
  /** "Pit: YES" is on this turn: reaching the pit entry turns into the pits. */
  pitting: boolean;
  /** This turn's move reached the pit entry, so the car is in the pit lane. */
  enteredPit: boolean;
  /** Which step of the turn we are at, so steps can't run in the wrong order. */
  step: TurnStep;
}

export type TurnStep = 'plan' | 'wait' | 'pit' | 'reveal' | 'react' | 'slipstream' | 'corners' | 'discard' | 'draw' | 'done';
