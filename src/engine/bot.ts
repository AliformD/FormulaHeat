import type { Card } from './cards';
import { isDiscardable, isPlayable } from './cards';
import type { CarState } from './car';
import type { Driver, Race } from './race';
import { createRng, type Rng } from './random';
import { cooldownForGear } from './rules';
import { cornersCrossed, nextCorner } from './track';
import { upgradeById, type UpgradeDef } from './upgrades';
import { dryCompounds, type Compound } from './f1';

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
  /** Where each car last left the pits (race distance). */
  private readonly lastStopAt = new Map<number, number>();

  constructor(profile?: BotProfile, seed = 1) {
    this.rng = createRng(seed);
    this.profile = profile ?? { skill: 'normal', aggression: 0.5, mistakeChance: 0, plansAhead: true };
  }

  /** How many spaces one Heat card is "worth" to this bot. Higher = more careful. */
  get heatWeight(): number {
    return 3.2 - this.profile.aggression * 1.4;
  }

  planTurn(race: Race, car: CarState): { gear: number; cardIds: number[]; pit?: boolean } {
    const playable = car.hand.filter(isPlayable);
    const turn = race.turnOf(car);
    const extra = turn.hasAdrenaline ? race.rules.adrenaline.extraSpaces : 0;
    const heatInHand = car.hand.length - playable.length;

    // A mistake this turn? Then the bot is too hopeful about Stress and Heat.
    const mistake = this.rng.next() < this.profile.mistakeChance;
    const stressGuess = mistake ? 1 : 2.5;
    const spinPenalty = mistake ? 4 : 30;
    const heatWeight = mistake ? this.heatWeight * 0.4 : this.heatWeight;

    // Pit stop plans: is our planned stop coming up this lap?
    const stopAt = race.canPit(car) ? this.plannedStopAt(race, car) : null;
    const entryAway = stopAt !== null ? stopAt - car.distance : null;
    const stopSoon = entryAway !== null && entryAway >= 0 && entryAway <= race.track.spaces / 2;

    let best: { score: number; gear: number; cards: Card[]; pit: boolean } | null = null;
    for (const option of race.gearOptions(car)) {
      for (const cards of cardChoices(car.hand, playable, option.gear)) {
        const cap = race.speedCap(car);
        const fx = upgradeTotals(cards);
        // Adrenaline (extra) moves us further but is not speed for corners.
        let guess = cards.reduce((sum, c) => sum + (c.kind === 'stress' ? stressGuess : c.value), 0) + fx.flips * stressGuess;
        if (cap !== null) guess = Math.min(guess, cap);
        // Be careful: for corners, count Stress as a bit higher than average.
        const stressCount = cards.filter((c) => c.kind === 'stress').length + fx.flips;
        let speed = Math.ceil(guess + (mistake ? 0 : stressCount * 0.5));
        if (cap !== null) speed = Math.min(speed, cap);
        const cardHeat = Math.min(fx.payHeat, car.engine.length - option.heatCost);
        const engineLeft = car.engine.length - option.heatCost - cardHeat;
        let reach = cap !== null ? Math.min(speed + extra, cap) : speed + extra;
        // Leaving the pits: the pit lane eats the start of the move, then the
        // pit exit boost adds spaces (at the same speed for corners).
        if (car.pitState === 'pitExit') reach = Math.max(0, reach - car.pitLane) + car.exitBoost;
        let cornerHeat = race.heatForCorners(car, car.distance, car.distance + reach, speed);
        if (fx.limitBonus > 0) cornerHeat = Math.max(0, cornerHeat - fx.limitBonus * cornersCrossed(race.track, car.distance, car.distance + reach).length);

        let score = guess + extra;
        score -= (option.heatCost + cardHeat) * heatWeight;
        score += fx.cooldown * (heatInHand > 0 ? 1.2 : 0.3);
        score -= cornerHeat * heatWeight;
        if (cornerHeat > engineLeft) {
          score -= spinPenalty;
          // Even a bot having a bad turn doesn't drive into a crash on purpose.
          if (race.f1.safetyCar && this.worstOver(race, car, speed, reach) >= race.f1Config.safetyCar.crashOverLimit) score -= 60;
        }
        // Low gears cool the engine down. Worth something if Heat is clogging the hand.
        score += Math.min(heatInHand, cooldownForGear(race.rules, option.gear)) * 1.2;
        if (this.profile.plansAhead && !mistake) score -= this.nextCornerRisk(race, car, option.gear, speed, engineLeft - cornerHeat);
        if (race.f1.tires) score -= this.tireCost(race, car, speed, mistake, stressCount > 0 ? speed + stressCount * 1.5 : speed);
        if (race.f1.ers) score += this.ersChargeValue(race, car, option.gear);
        for (const check of Bot.planChecks) score += check.score(race, car, { gear: option.gear, speed }, this);
        // Small tie-breaker: keep the best cards for later.
        score -= cards.reduce((s, c) => s + (c.kind === 'stress' ? 0 : 0.01 * c.value), 0);
        score += this.rng.next() * 0.05;

        if (stopSoon && entryAway !== null && speed > entryAway) score -= 15; // Would drive past the pit entry.

        if (!best || score > best.score) best = { score, gear: option.gear, cards, pit: false };

        // The same cards, but turning into the pits.
        if (stopSoon && entryAway !== null && speed >= entryAway) {
          const pitScore = this.pitPlanScore(race, car, option.gear, option.heatCost, speed, entryAway, heatWeight, spinPenalty, heatInHand);
          if (pitScore > best.score) best = { score: pitScore, gear: option.gear, cards, pit: true };
        }
      }
    }
    if (!best) throw new Error(`${car.name}'s bot found no legal move.`);
    return { gear: best.gear, cardIds: best.cards.map((c) => c.id), pit: best.pit };
  }

  /** How far over the limit the worst corner of a move would be. */
  private worstOver(race: Race, car: CarState, speed: number, distance = speed): number {
    let worst = 0;
    for (const x of cornersCrossed(race.track, car.distance, car.distance + distance)) worst = Math.max(worst, speed - race.cornerLimit(car, x.corner));
    return worst;
  }

  /** Score for driving into the pits this turn with a plan of this speed. */
  private pitPlanScore(
    race: Race,
    car: CarState,
    gear: number,
    shiftHeat: number,
    speed: number,
    entryAway: number,
    heatWeight: number,
    spinPenalty: number,
    heatInHand: number,
  ): number {
    const cornerHeat = race.heatForCorners(car, car.distance, car.distance + entryAway, speed);
    const limitHeat = Math.max(0, speed - race.f1Config.pits.entrySpeed);
    const engineLeft = car.engine.length - shiftHeat - cornerHeat;
    // Going into the pits counts as the move we wanted (plus a bonus: the
    // stop has to happen some time). The pit lane itself is no short cut:
    // driving down it uses up spaces of the move after the pit wait.
    let score = entryAway + 8;
    score -= (shiftHeat + cornerHeat + limitHeat) * heatWeight;
    if (limitHeat > engineLeft) score -= spinPenalty;
    if (engineLeft < 0) score -= spinPenalty;
    // Never risk a crash on the way to the pit entry.
    if (race.f1.safetyCar && cornerHeat > 0 && this.worstOver(race, car, speed, entryAway) >= race.f1Config.safetyCar.crashOverLimit) score -= 60;
    score += Math.min(heatInHand, cooldownForGear(race.rules, gear)) * 1.2;
    return score;
  }

  /** Corners between two race distances. */
  private cornersBetween(race: Race, from: number, to: number): number {
    return cornersCrossed(race.track, from, Math.max(from, to)).length;
  }

  /**
   * Wear a bot expects to need for this many corners on this compound.
   * Bots (like people) often take corners a bit over the printed speed,
   * so this counts more than the printed-speed wear. Pushers count more,
   * and so do tires with a big corner bonus (a soft tempts you to push).
   */
  private wearNeed(race: Race, compound: Compound, corners: number): number {
    const cfg = race.f1Config;
    const pace = 2 + this.profile.aggression * 0.8 + cfg.tires[compound].cornerBonus * 0.15;
    return corners * cfg.tires[compound].wearRate * cfg.wear.atFactor * pace * race.wearScale;
  }

  /**
   * In the pits: pick tires for the rest of the race. The softest (fastest)
   * set that can last to the finish (with a bit spare). Shuffle the discard
   * pile back in when it holds more good cards than Heat.
   */
  choosePit(race: Race, car: CarState): { compound: Compound; refreshDeck: boolean } {
    const corners = this.cornersBetween(race, race.pitExitDistance(car), race.finishDistance);
    const stopsLeft = Math.max(0, race.requiredStops - (car.pitStops + 1));
    const share = corners / (stopsLeft + 1);
    const room = 100 - race.f1Config.wear.blowoutBelow - 10 + (this.profile.aggression - 0.5) * 20;
    const rain = rainAhead(race, 3);
    const wanted: Compound[] =
      rain === 'heavy' ? ['wet', 'inter', 'medium', 'hard', 'soft'] : rain === 'light' ? ['inter', 'wet', 'medium', 'hard', 'soft'] : [...dryCompounds];
    let compound: Compound | null = null;
    for (const c of wanted) {
      if (car.tireSets[c] > 0 && this.wearNeed(race, c, share) <= room) {
        compound = c;
        break;
      }
    }
    compound ??= race.bestSetLeft(car);
    this.lastStopAt.set(car.id, race.pitExitDistance(car));
    const heat = car.discard.filter((c) => c.kind === 'heat').length;
    const refreshDeck = car.discard.length >= 4 && heat * 3 <= car.discard.length;
    return { compound, refreshDeck };
  }

  /**
   * Tire thinking: wear costs a little (more for careful bots), and a
   * blowout far from the pits is a disaster.
   */
  tireCost(race: Race, car: CarState, speed: number, mistake: boolean, worstSpeed = speed): number {
    const cfg = race.f1Config;
    let wear = 0;
    for (const x of cornersCrossed(race.track, car.distance, car.distance + speed)) {
      wear += race.tireWear(car, speed, x.corner.speed);
    }
    // Stress cards can come out high: check for a blowout at the worst likely speed.
    let worstWear = wear;
    if (worstSpeed > speed && !mistake) {
      worstWear = 0;
      for (const x of cornersCrossed(race.track, car.distance, car.distance + worstSpeed)) worstWear += race.tireWear(car, worstSpeed, x.corner.speed);
    }
    const left = car.tire.wear - Math.max(wear, worstWear);
    let cost = wear * this.wearWeight(race, car);
    // Even on a sloppy turn a bot sees a blowout coming; it just leaves less spare.
    const spare = mistake ? 0 : 2 * cfg.tires[car.tire.compound].wearRate * race.wearScale;
    if (left < cfg.wear.blowoutBelow + spare) {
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
    const base = 0.3 - this.profile.aggression * 0.14;
    const cfg = race.f1Config;
    const cornersLeft = this.cornersUntilStop(race, car);
    const need = this.wearNeed(race, car.tire.compound, cornersLeft) / 2;
    const ratio = need / Math.max(1, car.tire.wear - cfg.wear.blowoutBelow);
    return base * (1 + 10 * Math.max(0, ratio - 0.5));
  }

  /** Corners left until this bot's next planned stop (or the finish line). */
  cornersUntilStop(race: Race, car: CarState): number {
    const end = this.plannedStopAt(race, car) ?? race.finishDistance;
    return cornersCrossed(race.track, car.distance, Math.max(car.distance, end)).length;
  }

  /**
   * Race distance of the pit entry where this bot plans to stop next
   * (null = no stop planned).
   * - Stops the rules make you take are spread out over the race: soft
   *   tires stop earlier, hard tires later.
   * - After that, it stops again only if the tires won't last to the finish.
   * - It always stops early if the tires won't make it to the planned stop.
   */
  plannedStopAt(race: Race, car: CarState): number | null {
    if (!race.f1.pits || !race.track.pit || !race.canPit(car)) return null;
    const away = race.spacesToPitEntry(car);
    if (away === null) return null;
    const n = race.track.spaces;
    const finish = race.finishDistance;
    const nextEntry = car.distance + away;
    if (nextEntry >= finish) return null;
    // The pit lane runs past the finish line: a stop there is all cost (you
    // would cross the line before the new tires do anything), unless the
    // rules still need one from us.
    const lastLap = race.pitExitDistance({ ...car, distance: nextEntry }) >= finish;
    if (lastLap && race.requiredStops <= car.pitStops) return null;
    const room = car.tire.wear - race.f1Config.wear.blowoutBelow - 4;
    const lastsTo = (d: number) => this.wearNeed(race, car.tire.compound, this.cornersBetween(race, car.distance, d)) <= room;

    let target: number | null = null;
    const stopsLeft = race.requiredStops - car.pitStops;
    // Wrong tires for the weather? Stop at the next pit entry.
    const onRainTires = car.tire.compound === 'inter' || car.tire.compound === 'wet';
    const rain = rainAhead(race, 3);
    if ((rain !== 'dry' && !onRainTires) || (rain === 'dry' && onRainTires && rainAhead(race, 8) === 'dry')) {
      target = car.distance;
    } else if (stopsLeft > 0) {
      const lean = car.tire.compound === 'soft' ? 0.8 : car.tire.compound === 'hard' ? 1.15 : 1;
      const start = car.pitStops === 0 ? 0 : (this.lastStopAt.get(car.id) ?? 0);
      const per = (finish - start) / (stopsLeft + 1);
      target = Math.min(finish - 2, start + per * lean);
    } else if (!lastsTo(finish)) {
      // The tires won't last to the finish: stop at the LAST pit entry they
      // can still reach (not the next one, or in a long race a bot would
      // stop every single lap).
      let entry = nextEntry;
      while (entry + n < finish && lastsTo(entry + n)) entry += n;
      return entry;
    }
    if (target === null) return null;

    // The pit entry closest to the target that we can still reach.
    let entry = nextEntry;
    while (entry + n < finish && Math.abs(entry + n - target) < Math.abs(entry - target)) entry += n;
    // Don't wear the tires out on the way there.
    while (entry > nextEntry && !lastsTo(entry)) entry -= n;
    return entry;
  }

  /** Pick one upgrade from an offer. Pushers like big speed, careful bots like cooling and grip. */
  chooseUpgrade(offer: readonly UpgradeDef[]): UpgradeDef {
    const score = (u: UpgradeDef) => {
      const fx = u.effects;
      let v = u.tier * 2 + u.value * (0.5 + this.profile.aggression);
      v -= (fx.payHeat ?? 0) * (2.5 - this.profile.aggression * 1.5);
      v += (fx.cooldown ?? 0) * (1.5 - this.profile.aggression) + (fx.limitBonus ?? 0) * 2;
      return v + this.rng.next() * 0.5;
    };
    return [...offer].sort((a, b) => score(b) - score(a))[0];
  }

  /** The tire this bot starts the race on. Pushers like softs, careful bots like hards. */
  startingTire(race?: Race): Compound {
    const rain = race ? rainAhead(race, 0) : 'dry';
    if (rain !== 'dry') return rain === 'heavy' ? 'wet' : 'inter';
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
    if (race.speedCap() !== null) return false; // No point under the safety car.
    if (this.wouldMissStop(race, car, 4)) return false;
    if (car.engine.length - cost < Math.max(keep, owed)) return false;
    if (race.f1.tires) {
      // Extra tire wear from going faster through corners crossed (or close).
      let extra = 0;
      for (const x of cornersCrossed(race.track, turn.startDistance, reach)) {
        extra += race.tireWear(car, worstSpeed, x.corner.speed) - race.tireWear(car, turn.speed, x.corner.speed);
      }
      if (extra * this.wearWeight(race, car) > 2.5) return false;
      if (car.tire.wear - extra < race.f1Config.wear.blowoutBelow + 2) return false;
    }
    return true;
  }

  /** How much charging the battery in this gear is worth (in spaces). */
  private ersChargeValue(race: Race, car: CarState, gear: number): number {
    const room = race.f1Config.ers.capacity - car.ers;
    return Math.min(race.ersChargeForGear(gear), room) * 0.4;
  }

  /**
   * Spend the battery? Right after a corner it's cheap: do it if the extra
   * spaces don't cost Heat. Away from corners it's expensive: only when the
   * battery is nearly full, or near the finish.
   */
  wantsErs(race: Race, car: CarState): boolean {
    const option = race.ersOption(car);
    if (!option || race.speedCap() !== null) return false;
    const turn = race.turnOf(car);
    if (this.wouldMissStop(race, car, option.spaces)) return false;
    const reach = car.distance + option.spaces;
    const extraHeat = race.heatForCorners(car, turn.startDistance, reach, turn.speed) - race.heatForCorners(car, turn.startDistance, car.distance, turn.speed);
    if (extraHeat > 0 && (extraHeat * this.heatWeight > option.spaces || race.heatForCorners(car, turn.startDistance, reach, turn.speed) > car.engine.length)) return false;
    if (race.f1.tires) {
      let wear = 0;
      for (const x of cornersCrossed(race.track, car.distance, reach)) wear += race.tireWear(car, turn.speed, x.corner.speed);
      if (car.tire.wear - wear < race.f1Config.wear.blowoutBelow + 2) return false;
    }
    const cfg = race.f1Config.ers;
    if (option.cost === cfg.spendAfterCorner.cost) return true;
    const nearFinish = race.finishDistance - car.distance <= 20;
    return nearFinish || car.ers >= cfg.capacity - 1 || (this.profile.aggression > 0.6 && car.ers >= cfg.capacity - 3);
  }

  /** Would moving `extra` more spaces take us past our planned pit stop? */
  private wouldMissStop(race: Race, car: CarState, extra: number): boolean {
    if (race.turnOf(car).pitting) return false;
    const stopAt = this.plannedStopAt(race, car);
    return stopAt !== null && car.distance <= stopAt && car.distance + extra > stopAt;
  }

  wantsSlipstream(race: Race, car: CarState): boolean {
    // Only take it if it doesn't add any Heat to pay.
    const turn = race.turnOf(car);
    const spaces = race.slipstreamSpaces(car);
    if (this.wouldMissStop(race, car, spaces)) return false;
    // Slipstream doesn't add speed, but every corner line it carries you past is checked.
    const without = race.heatForCorners(car, turn.startDistance, car.distance, turn.speed);
    const withIt = race.heatForCorners(car, turn.startDistance, car.distance + spaces, turn.speed);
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
      const key = chosen.map((c) => `${c.kind}${c.value}${c.special ?? ''}`).sort().join(',');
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

/**
 * What the weather report says it will mostly be over the next `ahead`
 * rounds: 'dry', 'light' or 'heavy'. Bots read the same report as players
 * (exact radar for 2 rounds, rough estimates after that), so they don't peek.
 */
export function rainAhead(race: Race, ahead: number): 'dry' | 'light' | 'heavy' {
  const w = race.weather;
  if (!w) return 'dry';
  const start = Math.max(1, race.round);
  let wet = 0;
  let heavy = 0;
  for (let r = start; r <= start + ahead; r++) {
    const e = w.expected(start, r);
    if (e === 'light' || e === 'heavy') wet++;
    if (e === 'heavy') heavy++;
  }
  const rounds = ahead + 1;
  if (wet * 2 < rounds) return 'dry';
  return heavy * 2 >= rounds ? 'heavy' : 'light';
}

/** The upgrade effects of a set of cards, added up (what the bot cares about). */
function upgradeTotals(cards: readonly Card[]): { payHeat: number; flips: number; limitBonus: number; cooldown: number } {
  const t = { payHeat: 0, flips: 0, limitBonus: 0, cooldown: 0 };
  for (const c of cards) {
    if (!c.special) continue;
    const fx = upgradeById(c.special)?.effects;
    if (!fx) continue;
    t.payHeat += fx.payHeat ?? 0;
    t.flips += fx.flips ?? 0;
    t.limitBonus += fx.limitBonus ?? 0;
    t.cooldown += fx.cooldown ?? 0;
  }
  return t;
}
