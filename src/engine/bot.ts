import type { Card } from './cards';
import { isDiscardable, isPlayable } from './cards';
import type { CarState } from './car';
import type { Driver, Race } from './race';
import { createRng, type Rng } from './random';
import { cooldownForGear } from './rules';
import { nextCorner } from './track';

/**
 * Bots: computer drivers.
 *
 * How a bot picks cards: it tries every gear it may shift to, and every mix
 * of cards for that gear. It gives each choice a score (more spaces = good,
 * paying Heat = bad, spinning out = very bad) and plays the best one.
 *
 * Bots have a skill level and a personality:
 * - Skill: easy bots make more mistakes and don't plan ahead. Hard bots
 *   think about the next corner too.
 * - Aggression: how much they are willing to pay Heat to go faster.
 * - Mistakes: now and then a bot misjudges its hand (it thinks Stress
 *   cards will be small, or forgets how much Heat it has left), and may
 *   spin out, just like a person.
 */

export type BotSkill = 'easy' | 'normal' | 'hard';

export interface BotProfile {
  skill: BotSkill;
  /** 0 = very careful, 1 = flat out. */
  aggression: number;
  /** Chance each turn of misjudging the hand (0 to 1). */
  mistakeChance: number;
  /** Thinks about the corner after this move. */
  plansAhead: boolean;
}

/** Makes a bot profile for a skill level, with a random personality. */
export function makeProfile(skill: BotSkill, rng: Rng): BotProfile {
  const aggression = Math.round(rng.next() * 100) / 100;
  switch (skill) {
    case 'easy':
      return { skill, aggression, mistakeChance: 0.22, plansAhead: false };
    case 'normal':
      return { skill, aggression, mistakeChance: 0.08, plansAhead: true };
    case 'hard':
      return { skill, aggression, mistakeChance: 0.02, plansAhead: true };
  }
}

/** A short word for a bot's personality, for the race setup screen. */
export function personalityName(p: BotProfile): string {
  if (p.aggression > 0.7) return 'pusher';
  if (p.aggression < 0.3) return 'careful';
  return 'balanced';
}

/** Hooks so later rules (tires, pits, ERS) can add their own bot thinking. */
export interface BotPlanCheck {
  /** Extra score for a plan (can be negative). */
  score(race: Race, car: CarState, plan: { gear: number; speed: number }, bot: Bot): number;
}

export class Bot implements Driver {
  readonly profile: BotProfile;
  private readonly rng: Rng;
  /** Extra checks added by later rules. */
  static readonly planChecks: BotPlanCheck[] = [];

  constructor(profile?: BotProfile, seed = 1) {
    this.rng = createRng(seed);
    this.profile = profile ?? { skill: 'normal', aggression: 0.5, mistakeChance: 0, plansAhead: true };
  }

  /** How many spaces one Heat card is "worth" to this bot. Higher = more careful. */
  get heatWeight(): number {
    return 3.2 - this.profile.aggression * 1.4;
  }

  planTurn(race: Race, car: CarState): { gear: number; cardIds: number[] } {
    const playable = car.hand.filter(isPlayable);
    const turn = race.turnOf(car);
    const extra = turn.hasAdrenaline ? race.rules.adrenaline.extraSpaces : 0;
    const heatInHand = car.hand.length - playable.length;

    // A mistake this turn? Then the bot is too hopeful about Stress and Heat.
    const mistake = this.rng.next() < this.profile.mistakeChance;
    const stressGuess = mistake ? 1 : 2.5;
    const spinPenalty = mistake ? 4 : 30;
    const heatWeight = mistake ? this.heatWeight * 0.4 : this.heatWeight;

    let best: { score: number; gear: number; cards: Card[] } | null = null;
    for (const option of race.gearOptions(car)) {
      for (const cards of cardChoices(car.hand, playable, option.gear)) {
        const guess = cards.reduce((sum, c) => sum + (c.kind === 'stress' ? stressGuess : c.value), 0) + extra;
        // Be careful: for corners, count Stress as a bit higher than average.
        const stressCount = cards.filter((c) => c.kind === 'stress').length;
        const speed = Math.ceil(guess + (mistake ? 0 : stressCount * 0.5));
        const engineLeft = car.engine.length - option.heatCost;
        const cornerHeat = race.heatForCorners(car, car.distance, car.distance + speed, speed);

        let score = guess;
        score -= option.heatCost * heatWeight;
        score -= cornerHeat * heatWeight;
        if (cornerHeat > engineLeft) score -= spinPenalty;
        // Low gears cool the engine down. Worth something if Heat is clogging the hand.
        score += Math.min(heatInHand, cooldownForGear(race.rules, option.gear)) * 1.2;
        if (this.profile.plansAhead && !mistake) score -= this.nextCornerRisk(race, car, option.gear, speed, engineLeft - cornerHeat);
        for (const check of Bot.planChecks) score += check.score(race, car, { gear: option.gear, speed }, this);
        // Small tie-breaker: keep the best cards for later.
        score -= cards.reduce((s, c) => s + (c.kind === 'stress' ? 0 : 0.01 * c.value), 0);
        score += this.rng.next() * 0.05;

        if (!best || score > best.score) best = { score, gear: option.gear, cards };
      }
    }
    if (!best) throw new Error(`${car.name}'s bot found no legal move.`);
    return { gear: best.gear, cardIds: best.cards.map((c) => c.id) };
  }

  /**
   * Planning ahead: if we end close to a slow corner while in a high gear,
   * next turn we can only drop one gear, so we may be too fast. Score how bad that is.
   */
  private nextCornerRisk(race: Race, car: CarState, gear: number, speed: number, engineAfter: number): number {
    const next = nextCorner(race.track, car.distance + speed);
    if (!next) return 0;
    const nextGear = Math.max(1, gear - 1);
    const minNextSpeed = nextGear * 1.5; // even low cards add up
    if (next.spacesAway > minNextSpeed + 2) return 0;
    const limit = race.cornerLimit(car, next.corner);
    const over = Math.max(0, minNextSpeed - limit);
    return over > engineAfter ? over * 2 : over * 0.6;
  }

  wantsBoost(race: Race, car: CarState): boolean {
    const turn = race.turnOf(car);
    const cost = race.rules.boostHeatCost;
    // Worst case: boost flips a 4, and then we slipstream 2 more spaces.
    const worstSpeed = turn.speed + 4;
    const reach = car.distance + 4 + race.rules.slipstreamSpaces;
    const owed = race.heatForCorners(car, turn.startDistance, reach, worstSpeed);
    const keep = this.profile.aggression > 0.7 ? 1 : 2;
    return car.engine.length - cost >= Math.max(keep, owed);
  }

  wantsSlipstream(race: Race, car: CarState): boolean {
    // Only take it if it doesn't add any Heat to pay.
    const turn = race.turnOf(car);
    const without = race.heatForCorners(car, turn.startDistance, car.distance, turn.speed);
    const withIt = race.heatForCorners(car, turn.startDistance, car.distance + race.rules.slipstreamSpaces, turn.speed);
    return withIt <= without;
  }

  chooseDiscards(_race: Race, car: CarState): number[] {
    // Throw away the 0 card, and 1s when in a high gear.
    return car.hand
      .filter((c) => isDiscardable(c) && (c.value === 0 || (c.value === 1 && car.gear >= 3)))
      .map((c) => c.id);
  }
}

/** The plain bot used by tests and the race log: normal skill, no mistakes. */
export class SimpleBot extends Bot {
  constructor() {
    super({ skill: 'normal', aggression: 0.5, mistakeChance: 0, plansAhead: true });
  }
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
