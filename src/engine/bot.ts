import type { Card } from './cards';
import { isDiscardable, isPlayable } from './cards';
import type { CarState } from './car';
import type { Driver, Race } from './race';
import { cooldownForGear } from './rules';
import { cornersCrossed } from './track';

/**
 * A simple bot. It makes legal moves and tries not to spin out.
 * It is NOT smart yet. Better bots (skill levels, mistakes, personalities)
 * come in Phase 4.
 *
 * How it picks cards: it tries every gear it may shift to, and every mix of
 * cards for that gear. It gives each choice a score (more spaces = good,
 * paying Heat = bad, spinning out = very bad) and plays the best one.
 */
export class SimpleBot implements Driver {
  /** Guess for what a Stress card will flip (speed cards are 1 to 4). */
  private static readonly stressGuess = 2.5;
  /** How many spaces one Heat card is "worth" to the bot. Higher = more careful. */
  private static readonly heatWeight = 2.5;

  planTurn(race: Race, car: CarState): { gear: number; cardIds: number[] } {
    const playable = car.hand.filter(isPlayable);
    const turn = race.turnOf(car);
    const extra = turn.hasAdrenaline ? race.rules.adrenaline.extraSpaces : 0;
    const heatInHand = car.hand.length - playable.length;

    let best: { score: number; gear: number; cards: Card[] } | null = null;
    for (const option of race.gearOptions(car)) {
      for (const cards of cardChoices(car.hand, playable, option.gear)) {
        const guess = cards.reduce((sum, c) => sum + (c.kind === 'stress' ? SimpleBot.stressGuess : c.value), 0) + extra;
        const speed = Math.ceil(guess);
        const engineLeft = car.engine.length - option.heatCost;
        const cornerHeat = heatForCorners(race, car.distance, car.distance + speed, speed);

        let score = guess;
        score -= option.heatCost * SimpleBot.heatWeight;
        score -= cornerHeat * SimpleBot.heatWeight;
        if (cornerHeat > engineLeft) score -= 25; // Would spin out.
        // Low gears cool the engine down. Worth something if Heat is clogging the hand.
        score += Math.min(heatInHand, cooldownForGear(race.rules, option.gear)) * 1.2;
        // Small tie-breaker: keep the best cards for later.
        score -= cards.reduce((s, c) => s + (c.kind === 'stress' ? 0 : 0.01 * c.value), 0);

        if (!best || score > best.score) best = { score, gear: option.gear, cards };
      }
    }
    if (!best) throw new Error(`${car.name}'s bot found no legal move.`);
    return { gear: best.gear, cardIds: best.cards.map((c) => c.id) };
  }

  wantsBoost(race: Race, car: CarState): boolean {
    const turn = race.turnOf(car);
    const cost = race.rules.boostHeatCost;
    // Worst case: boost flips a 4, and then we slipstream 2 more spaces.
    const worstSpeed = turn.speed + 4;
    const reach = car.distance + 4 + race.rules.slipstreamSpaces;
    const owed = heatForCorners(race, turn.startDistance, reach, worstSpeed);
    return car.engine.length - cost >= Math.max(2, owed);
  }

  wantsSlipstream(race: Race, car: CarState): boolean {
    // Only take it if it doesn't add any Heat to pay.
    const turn = race.turnOf(car);
    const without = heatForCorners(race, turn.startDistance, car.distance, turn.speed);
    const withIt = heatForCorners(race, turn.startDistance, car.distance + race.rules.slipstreamSpaces, turn.speed);
    return withIt <= without;
  }

  chooseDiscards(_race: Race, car: CarState): number[] {
    // Throw away the 0 card, and 1s when in a high gear.
    return car.hand
      .filter((c) => isDiscardable(c) && (c.value === 0 || (c.value === 1 && car.gear >= 3)))
      .map((c) => c.id);
  }
}

/** Total Heat owed for the corners between two race distances, at this speed. */
function heatForCorners(race: Race, from: number, to: number, speed: number): number {
  return cornersCrossed(race.track, from, to).reduce((sum, x) => sum + Math.max(0, speed - x.corner.speed), 0);
}

/** The card sets the bot may play: playable cards, topped up with Heat cards only when there aren't enough. */
function cardChoices(hand: readonly Card[], playable: readonly Card[], gear: number): Card[][] {
  if (playable.length >= gear) return pickSets(playable, gear);
  const heat = hand.filter((c) => !isPlayable(c)).slice(0, gear - playable.length);
  return [[...playable, ...heat]];
}

/**
 * Every way to pick `count` cards from a list (order doesn't matter).
 * Cards with the same kind and value are treated as the same, so we don't
 * try "3 + 3" six times.
 */
export function pickSets(cards: readonly Card[], count: number): Card[][] {
  const result: Card[][] = [];
  const seen = new Set<string>();
  const pick = (start: number, chosen: Card[]) => {
    if (chosen.length === count) {
      const key = chosen.map((c) => `${c.kind}${c.value}`).sort().join(',');
      if (!seen.has(key)) {
        seen.add(key);
        result.push([...chosen]);
      }
      return;
    }
    for (let i = start; i < cards.length; i++) {
      chosen.push(cards[i]);
      pick(i + 1, chosen);
      chosen.pop();
    }
  };
  if (count <= cards.length) pick(0, []);
  return result;
}
