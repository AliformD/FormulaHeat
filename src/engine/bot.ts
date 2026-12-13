import type { Card } from './cards';
import { isDiscardable, isPlayable } from './cards';
import type { CarState } from './car';
import type { Driver, Race } from './race';
import { createRng, type Rng } from './random';
import { cooldownForGear } from './rules';
import { cornersCrossed, nextCorner } from './track';
import { cornerWear, type Compound } from './f1';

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
        if (race.f1.tires) score -= this.tireCost(race, car, speed, mistake);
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
   * Tire thinking: wear costs a little (more for careful bots), and a
   * blowout far from the pits is a disaster.
   */
  tireCost(race: Race, car: CarState, speed: number, mistake: boolean): number {
    const cfg = race.f1Config;
    let wear = 0;
    for (const x of cornersCrossed(race.track, car.distance, car.distance + speed)) {
      wear += cornerWear(car.tire.compound, speed, x.corner.speed, cfg, race.isWet(car));
    }
    const left = car.tire.wear - wear;
    let cost = wear * this.wearWeight(race, car);
    if (!mistake && left < cfg.wear.blowoutBelow + 1) {
      const away = race.spacesToPitEntry(car);
      const canLimp = away !== null && away - speed <= cfg.wear.limpInSpaces && away - speed >= 0;
      cost += canLimp ? 6 : 40;
    }
    return cost;
  }

  /**
   * How many spaces 1% of tire wear is worth to this bot right now.
   * The bot works out how much wear it needs just to take the corners left
   * (before its next pit stop, or the finish) at their printed speed. The
   * less spare wear it has, the more careful it gets.
   */
  wearWeight(race: Race, car: CarState): number {
    const base = 0.22 - this.profile.aggression * 0.12;
    const cfg = race.f1Config;
    const cornersLeft = this.cornersUntilStop(race, car);
    const need = cornersLeft * cfg.tires[car.tire.compound].wearRate * cfg.wear.atFactor;
    const ratio = need / Math.max(1, car.tire.wear - cfg.wear.blowoutBelow);
    return base * (1 + 10 * Math.max(0, ratio - 0.5));
  }

  /** Corners left until this bot's next planned stop (or the finish line). */
  cornersUntilStop(race: Race, car: CarState): number {
    const end = this.plannedStopAt(race, car) ?? race.finishDistance;
    return cornersCrossed(race.track, car.distance, Math.max(car.distance, end)).length;
  }

  /** Race distance where this bot plans to pit next (null = no stop planned). Pit rules fill this in. */
  plannedStopAt(_race: Race, _car: CarState): number | null {
    return null;
  }

  /** The tire this bot starts the race on. Pushers like softs, careful bots like hards. */
  startingTire(): Compound {
    const a = this.profile.aggression + (this.rng.next() - 0.5) * 0.3;
    return a > 0.66 ? 'soft' : a < 0.33 ? 'hard' : 'medium';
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
    if (car.engine.length - cost < Math.max(keep, owed)) return false;
    if (race.f1.tires) {
      // Extra tire wear from going faster through corners crossed (or close).
      let extra = 0;
      for (const x of cornersCrossed(race.track, turn.startDistance, reach)) {
        extra += cornerWear(car.tire.compound, worstSpeed, x.corner.speed, race.f1Config) - cornerWear(car.tire.compound, turn.speed, x.corner.speed, race.f1Config);
      }
      if (extra * this.wearWeight(race, car) > 2.5) return false;
      if (car.tire.wear - extra < race.f1Config.wear.blowoutBelow + 2) return false;
    }
    return true;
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
