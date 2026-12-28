import { CardMaker, cardName, isDiscardable, isFlipTarget, isPlayable, type Card } from './cards';
import type { CarState, TurnInfo, TurnStep } from './car';
import type { RaceEvent } from './log';
import { createRng, type Rng } from './random';
import { cooldownForGear, defaultRules, type RulesConfig } from './rules';
import { cornersCrossed, spaceOf, type Corner, type TrackData } from './track';
import { upgradeById } from './upgrades';
import { Weather, type WeatherMode, type WeatherState } from './weather';
import {
  baseHeatOnly,
  cornerWear,
  wearLapScale,
  defaultF1,
  rainSetsForRace,
  setsForRace,
  tireBonus,
  type Compound,
  type F1Config,
  type F1Options,
} from './f1';

/** The longest race you can set up. Nothing breaks above this; it is just a sensible top. */
export const MAX_LAPS = 99;

/** Every lap count you can pick: 1 to MAX_LAPS. */
export const lapChoices: readonly number[] = Array.from({ length: MAX_LAPS }, (_, i) => i + 1);

/** Turn any number into a lap count we allow (a whole number from 1 to MAX_LAPS). */
export function clampLaps(n: number): number {
  return Number.isFinite(n) ? Math.min(MAX_LAPS, Math.max(1, Math.round(n))) : 2;
}

export interface RaceOptions {
  track: TrackData;
  /** Car names, in starting grid order (first = pole position). */
  cars: string[];
  laps: number;
  /** Same seed = same shuffles = the same race. */
  seed: number;
  rules?: RulesConfig;
  /** Which F1 rules are on. Leave out for base Heat. */
  f1?: F1Options;
  f1Config?: F1Config;
  /** Weather kind (only used when the F1 weather rule is on). Default dry. */
  weather?: WeatherMode;
}

/** A gear the car may pick this turn, and the Heat it costs to get there. */
export interface GearOption {
  gear: number;
  heatCost: number;
}

/**
 * Makes decisions for one car. A bot is a Driver. Later, a human player on
 * the playmat will be a Driver too. Like a C# interface.
 */
export interface Driver {
  /** Pick a gear and which cards to play (by card id). */
  planTurn(race: Race, car: CarState): { gear: number; cardIds: number[]; pit?: boolean };
  /** In the pits: which tires, and shuffle the discard pile back into the deck? */
  choosePit?(race: Race, car: CarState): { compound: Compound; refreshDeck: boolean };
  /** After moving: pay Heat to flip for extra speed? */
  wantsBoost(race: Race, car: CarState): boolean;
  /** After slipstream: spend ERS battery for extra spaces? */
  wantsErs?(race: Race, car: CarState): boolean;
  /** Next to or right behind a car: take the free spaces? */
  wantsSlipstream(race: Race, car: CarState): boolean;
  /** Which cards to throw away before drawing (by card id). */
  chooseDiscards(race: Race, car: CarState): number[];
}

/**
 * The race and all its rules.
 *
 * One round = every car takes one turn. A turn has these steps, in order:
 *   1. plan       (shift gears, pick cards face down: everyone does this first)
 *   2. reveal     (show cards, Stress flips, move)
 *      adrenaline (only the last car: +1 space, NOT +1 speed, and +1 cooldown)
 *   3. react      (cooldown, ERS charge from your gear, boost)
 *   4. slipstream (then ERS, with F1 rules)
 *   5. corners    (LAST thing that moves you happens before this. Speed =
 *                  cards + Stress + boost. Pay Heat for going too fast, or
 *                  pay all your Heat and spin out)
 *   6. discard
 *   7. draw       (fill your hand back up)
 *
 * Steps 2 to 7 are played one car at a time, leader first.
 */
export class Race {
  readonly track: TrackData;
  readonly rules: RulesConfig;
  readonly laps: number;
  readonly f1: F1Options;
  readonly f1Config: F1Config;
  readonly cars: CarState[] = [];
  readonly events: RaceEvent[] = [];
  round = 0;

  private readonly rng: Rng;
  /** The weather for this race (null = always dry). */
  readonly weather: Weather | null;
  private readonly cardMaker = new CardMaker();
  private readonly turns = new Map<number, TurnInfo>();
  private finishedCount = 0;
  /** Cars that crossed the finish this round. They get places when the round ends. */
  private crossedThisRound: CarState[] = [];

  constructor(options: RaceOptions) {
    this.track = options.track;
    this.rules = options.rules ?? defaultRules;
    this.laps = options.laps;
    this.f1 = options.f1 ?? baseHeatOnly;
    this.f1Config = options.f1Config ?? defaultF1;
    this.rng = createRng(options.seed);
    this.weather = this.f1.weather && options.weather && options.weather !== 'dry' ? new Weather(this.track, this.laps, options.weather, options.seed) : null;
    const sets = setsForRace(this.laps, this.f1Config);
    const rainSets = rainSetsForRace(this.laps, this.f1Config);

    options.cars.forEach((name, i) => {
      // Start grid: two cars per space, behind the finish line.
      const car: CarState = {
        id: i + 1,
        name,
        distance: -1 - Math.floor(i / 2),
        lane: i % 2,
        gear: this.rules.startingGear,
        deck: [],
        hand: [],
        discard: [],
        engine: [],
        played: [],
        finished: false,
        out: false,
        lastSpeed: 0,
        skipTurns: 0,
        // Everyone starts on a set of mediums. Players can pick before the start.
        tire: { compound: 'medium', wear: 100 },
        tireSets: { soft: sets, medium: sets - 1, hard: sets, inter: rainSets, wet: rainSets },
        pitStops: 0,
        pitState: 'none',
        pitRequest: false,
        pitShift: 0,
        pitLane: 0,
        exitBoost: 0,
        ers: this.f1.ers ? this.f1Config.ers.start : 0,
        place: 0,
        stats: { spinOuts: 0, heatPaid: 0, boosts: 0, slipstreams: 0, lapRounds: [], lapStartRound: 1, speedTotal: 0, turns: 0 },
      };
      const startCards = [
        ...this.cardMaker.makeMany(this.rules.startingDeck),
        ...this.cardMaker.makeMany([{ kind: 'stress', value: 0, count: this.rules.startingStress }]),
      ];
      car.deck = this.rng.shuffle(startCards);
      car.engine = this.cardMaker.makeMany([{ kind: 'heat', value: 0, count: this.rules.engineHeat }]);
      this.cars.push(car);
      this.drawUpTo(car, this.rules.handSize);
    });
  }

  // ---------------------------------------------------------------------
  // Looking at the race
  // ---------------------------------------------------------------------

  get isOver(): boolean {
    return this.cars.every((c) => c.finished || c.out);
  }

  /** Is this car still driving (not finished and not out)? */
  isRacing(car: CarState): boolean {
    return !car.finished && !car.out;
  }

  /** Where the finish is, as race distance. */
  get finishDistance(): number {
    return this.laps * this.track.spaces;
  }

  /**
   * Where a car counts as being in the race order. A car in the pit lane
   * keeps its place until the cars behind it drive past the pit exit, so
   * it counts as being at the pit exit (where it will come out).
   */
  trackPosition(car: CarState): number {
    if (car.pitState === 'inPit' && this.track.pit) return this.pitExitDistance(car);
    return car.distance;
  }

  /** Cars still racing, leader first. On the same space, the racing line (lane 0) is ahead. */
  raceOrder(): CarState[] {
    return this.cars
      .filter((c) => this.isRacing(c))
      .sort((a, b) => this.trackPosition(b) - this.trackPosition(a) || (a.pitState === 'none' ? 0 : 1) - (b.pitState === 'none' ? 0 : 1) || a.lane - b.lane);
  }

  /** The turn info for a car this round. */
  turnOf(car: CarState): TurnInfo {
    const turn = this.turns.get(car.id);
    if (!turn) throw new Error(`${car.name} has no turn this round. Call startRound() first.`);
    return turn;
  }

  /** The turn info for a car this round, or undefined between rounds. */
  turnIfAny(car: CarState): TurnInfo | undefined {
    return this.turns.get(car.id);
  }

  /** The lap a car is on (1 = first lap). */
  lapOf(car: CarState): number {
    return Math.min(this.laps, Math.max(1, Math.floor(car.distance / this.track.spaces) + 1));
  }

  /** Is this spot taken by a car (other than `ignore`)? */
  isSpotTaken(distance: number, lane: number, ignore?: CarState): boolean {
    return this.cars.some((c) => c !== ignore && this.isRacing(c) && c.pitState === 'none' && c.distance === distance && c.lane === lane);
  }

  /**
   * The speed a car may take a corner at without paying Heat.
   * In base Heat this is just the printed speed. Later rules (tires,
   * weather) change it here, so bots and the screen see the same number.
   */
  cornerLimit(car: CarState, corner: Corner): number {
    let limit = corner.speed + (this.turns.get(car.id)?.mods.limitBonus ?? 0);
    const state = this.weatherAt(corner.afterSpace);
    const raining = state === 'light' || state === 'heavy';
    // Dry tires lose their bonus in the rain. The bonus is fixed for the whole turn.
    const turn = this.turns.get(car.id);
    const bonus = turn && turn.step !== 'plan' && turn.step !== 'pit' && turn.step !== 'done' ? turn.tireBonus : tireBonus(car.tire, this.f1Config);
    if (this.f1.tires && !raining) limit += bonus;
    if (raining) {
      const w = this.f1Config.weather;
      let penalty = state === 'heavy' ? w.heavyRainPenalty : w.lightRainPenalty;
      if (this.f1.tires && car.tire.compound === 'inter') penalty -= w.rainTireCancel.inter;
      if (this.f1.tires && car.tire.compound === 'wet') penalty -= w.rainTireCancel.wet;
      limit -= Math.max(0, penalty);
    }
    // Never below 1. At 0 or less, every move is too fast, so a car with an
    // empty engine (no Heat to pay) spun out every turn, forever. Found in
    // long rainy races.
    return Math.max(1, limit);
  }

  /** The weather at a race distance right now. */
  weatherAt(distance: number): WeatherState {
    if (!this.weather) return 'dry';
    return this.weather.atDistance(Math.max(1, this.round), distance);
  }

  /** Choose a car's tires before the race starts (F1 rules). */
  setStartingTire(car: CarState, compound: Compound): void {
    if (this.round > 0) throw new Error('Tires are picked before the start.');
    // Put the medium set back, take the chosen set.
    car.tireSets[car.tire.compound]++;
    if (car.tireSets[compound] <= 0) throw new Error(`${car.name} has no ${compound} tires left.`);
    car.tireSets[compound]--;
    car.tire = { compound, wear: 100 };
    this.events.push({ type: 'tires', car: car.name, compound });
  }

  /** Heat a car would pay for the corners between two race distances, at a speed. */
  heatForCorners(car: CarState, from: number, to: number, speed: number): number {
    return cornersCrossed(this.track, from, to).reduce((sum, x) => sum + Math.max(0, speed - this.cornerLimit(car, x.corner)), 0);
  }

  /** The gears a car may shift to this turn: up or down 1 for free, 2 for Heat. */
  gearOptions(car: CarState): GearOption[] {
    const options: GearOption[] = [];
    const playable = car.hand.filter(isPlayable).length;
    for (let gear = 1; gear <= this.rules.highestGear; gear++) {
      const jump = Math.abs(gear - car.gear);
      if (jump > 2) continue;
      const heatCost = jump === 2 ? this.rules.heatToShiftTwoGears : 0;
      if (heatCost > car.engine.length) continue;
      if (gear > playable) continue;
      options.push({ gear, heatCost });
    }
    // Stuck: not enough playable cards for any gear you can reach. Then you
    // drop one gear for free and fill the missing cards with Heat cards (worth 0).
    // (Our own rule for a rare case. Easy to change.)
    if (options.length === 0) options.push({ gear: Math.max(1, car.gear - 1), heatCost: 0 });
    return options;
  }

  // ---------------------------------------------------------------------
  // Running a round
  // ---------------------------------------------------------------------

  /** Starts a new round: works out who gets adrenaline and opens a turn for every car. */
  startRound(): void {
    if (this.isOver) throw new Error('The race is over.');
    this.round++;
    this.turns.clear();
    this.crossedThisRound = [];
    this.events.push({ type: 'round', round: this.round });
    if (this.weather) {
      for (const item of this.weather.forecast(this.round - 1, 1)) this.events.push({ type: 'weather', sector: item.sector, state: item.state });
      if (this.weather.snowing(this.round)) {
        this.stopRace('snow');
        return;
      }
    }

    this.startNeutralRound();
    const order = this.raceOrder();
    const backCount = this.cars.length >= 5 ? this.rules.adrenaline.lastCars5OrMore : this.rules.adrenaline.lastCarsUnder5Cars;
    const atTheBack = order.length > 1 ? new Set(order.slice(-backCount)) : new Set<CarState>();

    for (const car of order) {
      const skip = car.skipTurns > 0;
      if (skip) car.skipTurns--;
      this.turns.set(car.id, {
        startDistance: car.distance,
        plannedCards: [],
        speed: 0,
        hasAdrenaline: atTheBack.has(car),
        cooldownLeft: 0,
        boostsUsed: 0,
        slipstreamed: false,
        ersUsed: false,
        capLeft: null,
        mods: { cooldown: 0, limitBonus: 0, slipstreamBonus: 0, wearFactor: 1, pitLimitBonus: 0 },
        tireBonus: this.f1.tires ? tireBonus(car.tire, this.f1Config) : 0,
        spunOut: false,
        pitting: false,
        enteredPit: false,
        // In the pit box: this turn is the pit wait (no moving).
        step: skip ? 'done' : car.pitState === 'inPit' ? 'wait' : 'plan',
      });
      if (skip) this.events.push({ type: 'skip', car: car.name, reason: 'in the pits' });
    }
  }

  /** Step 1: shift gears and pick cards (face down). */
  plan(car: CarState, gear: number, cardIds: number[], pit = false): void {
    const turn = this.expectStep(car, 'plan');
    if (pit && !this.canPit(car)) throw new Error(`${car.name} can't pit now.`);
    // "Pit: YES" stays on until the car reaches the pit entry (or it is switched off).
    car.pitRequest = pit;
    turn.pitting = pit;
    const option = this.gearOptions(car).find((o) => o.gear === gear);
    if (!option) throw new Error(`${car.name} can't shift from gear ${car.gear} to gear ${gear}.`);
    if (cardIds.length !== gear) throw new Error(`In gear ${gear} you play exactly ${gear} cards. Got ${cardIds.length}.`);
    if (new Set(cardIds).size !== cardIds.length) throw new Error('The same card was picked twice.');

    const cards = cardIds.map((id) => {
      const card = car.hand.find((c) => c.id === id);
      if (!card) throw new Error(`${car.name} doesn't have card ${id} in hand.`);
      return card;
    });
    // Heat cards can only be played to fill a gap when you don't have enough other cards.
    const playableInHand = car.hand.filter(isPlayable).length;
    const heatPlayed = cards.filter((c) => !isPlayable(c)).length;
    if (heatPlayed > Math.max(0, gear - playableInHand)) throw new Error('Heat cards can\'t be played.');

    const fromGear = car.gear;
    this.payHeat(car, option.heatCost);
    car.gear = gear;
    car.hand = car.hand.filter((c) => !cardIds.includes(c.id));
    turn.plannedCards = cards;
    turn.step = 'reveal';
    this.events.push({ type: 'plan', car: car.name, fromGear, gear, shiftHeat: option.heatCost, cards: cards.map(cardName) });
  }

  /** Step 2: show the cards, resolve Stress, add up speed, move. Then adrenaline. */
  reveal(car: CarState): void {
    const turn = this.expectStep(car, 'reveal');
    let speed = 0;
    for (const card of turn.plannedCards) {
      car.played.push(card);
      if (card.kind === 'stress') {
        const found = this.flipForSpeed(car);
        this.events.push({ type: 'stress', car: car.name, flipped: found.flipped, got: found.value });
        speed += found.value;
      } else if (card.kind !== 'heat') {
        speed += card.value;
        if (card.special) speed += this.playUpgrade(car, card.special);
      }
    }
    const cap = this.speedCap(car);
    if (cap !== null) {
      // Safety car: the front row moves exactly its spaces, everyone else up to the cap.
      speed = this.isFrontRow(car) && car.pitState === 'none' && !turn.pitting ? cap : Math.min(speed, cap);
      turn.capLeft = cap;
    }
    turn.speed = speed;
    car.lastSpeed = speed;
    car.stats.speedTotal += speed;
    car.stats.turns++;

    let move = speed;
    if (car.pitState === 'pitExit') {
      // Drive down the pit lane and back onto the track. The pit lane is a
      // short cut along the main straight, but it isn't free: the first
      // spaces of this move are spent driving down it.
      const laneSpaces = car.pitLane;
      car.pitLane = 0;
      car.pitState = 'none';
      move = Math.max(0, speed - laneSpaces);
      this.events.push({ type: 'pitRejoin', car: car.name, at: car.distance, laneSpaces });
    }
    const from = car.distance;
    const blocked = this.moveCar(car, move);
    if (from === car.distance) this.findFreeSpot(car);
    this.events.push({ type: 'move', car: car.name, speed, from, to: car.distance, lane: car.lane, blocked });

    if (car.exitBoost > 0) {
      const spaces = car.exitBoost;
      car.exitBoost = 0;
      this.moveCar(car, spaces);
      this.events.push({ type: 'exitBoost', car: car.name, spaces, to: car.distance, lane: car.lane });
    }

    if (turn.hasAdrenaline) {
      // Adrenaline (only the last car): +1 space. It does NOT add to your speed,
      // so corners are checked at the speed of your cards (our F1 rule; the
      // board game adds +1 speed too).
      const extra = this.rules.adrenaline.extraSpaces;
      // The extra space is skipped if it would carry you into a corner you can't pay for
      // (you'd be a fool to take it, so the game doesn't make you).
      const spinsIfTaken = this.heatForCorners(car, turn.startDistance, car.distance + extra, turn.speed) > car.engine.length;
      if (!spinsIfTaken || turn.enteredPit) this.moveCar(car, extra);
      this.events.push({ type: 'adrenaline', car: car.name, to: car.distance, lane: car.lane });
    }

    turn.cooldownLeft = cooldownForGear(this.rules, car.gear) + (turn.hasAdrenaline ? this.rules.adrenaline.extraCooldown : 0) + turn.mods.cooldown;
    // ERS: low gears recharge the battery (like cooldown: gear 1 the most, gear 3 and 4 nothing).
    if (this.f1.ers) this.chargeErs(car);
    turn.step = 'react';
  }

  /** Step 3a: move Heat cards from your hand back to the engine. Returns how many were cooled. */
  cooldown(car: CarState, amount?: number): number {
    const turn = this.expectStep(car, 'react');
    const heatInHand = car.hand.filter((c) => c.kind === 'heat');
    const n = Math.min(amount ?? turn.cooldownLeft, turn.cooldownLeft, heatInHand.length);
    if (n <= 0) return 0;
    const cooled = heatInHand.slice(0, n);
    car.hand = car.hand.filter((c) => !cooled.includes(c));
    car.engine.push(...cooled);
    turn.cooldownLeft -= n;
    this.events.push({ type: 'cooldown', car: car.name, amount: n });
    return n;
  }

  /** Can this car boost right now? */
  canBoost(car: CarState): boolean {
    const turn = this.turns.get(car.id);
    if (turn && turn.capLeft !== null && turn.capLeft <= 0) return false; // Safety car: can't go any further this turn.
    return !!turn && turn.step === 'react' && !turn.enteredPit && turn.boostsUsed < this.rules.boostsPerTurn && car.engine.length >= this.rules.boostHeatCost;
  }

  /** Step 3b: pay Heat, flip cards until a speed card shows, add it to your speed and move. */
  boost(car: CarState): void {
    const turn = this.expectStep(car, 'react');
    if (!this.canBoost(car)) throw new Error(`${car.name} can't boost now.`);
    this.payHeat(car, this.rules.boostHeatCost);
    turn.boostsUsed++;
    car.stats.boosts++;
    const found = this.flipForSpeed(car);
    turn.speed += found.value;
    if (turn.capLeft !== null) turn.speed = Math.min(turn.speed, this.speedCap(car) ?? turn.speed);
    car.lastSpeed = turn.speed;
    this.moveCar(car, found.value);
    this.events.push({ type: 'boost', car: car.name, flipped: found.flipped, got: found.value, speed: turn.speed, to: car.distance, lane: car.lane });
  }

  /** Ends the react step. */
  endReact(car: CarState): void {
    this.expectStep(car, 'react').step = 'slipstream';
  }

  /** Is there a car beside this car, or in the space right in front of it? */
  canSlipstream(car: CarState): boolean {
    const turn = this.turns.get(car.id);
    if (!turn || turn.step !== 'slipstream' || turn.slipstreamed || turn.enteredPit) return false;
    if (turn.capLeft !== null && turn.capLeft <= 0) return false; // Safety car: no more spaces this turn.
    // Like the board game: slipstream can't carry you over the finish line.
    if (car.distance + this.slipstreamSpaces(car) >= this.finishDistance) return false;
    return this.cars.some(
      (o) => o !== car && this.isRacing(o) && o.pitState === 'none' && (o.distance === car.distance || o.distance === car.distance + 1),
    );
  }

  /** How many spaces a slipstream would move this car this turn (upgrades can add more). */
  slipstreamSpaces(car: CarState): number {
    return this.rules.slipstreamSpaces + this.turnOf(car).mods.slipstreamBonus;
  }

  /** Step 4: move extra spaces for free. Does NOT add to your speed for corners. */
  slipstream(car: CarState, take: boolean): void {
    const turn = this.expectStep(car, 'slipstream');
    if (take) {
      if (!this.canSlipstream(car)) throw new Error(`${car.name} has no car to slipstream.`);
      const from = car.distance;
      this.moveCar(car, this.slipstreamSpaces(car));
      turn.slipstreamed = true;
      if (car.distance > from) {
        car.stats.slipstreams++;
        this.events.push({ type: 'slipstream', car: car.name, from, to: car.distance, lane: car.lane });
      }
    }
    turn.step = 'corners';
  }

  /**
   * ERS (F1 rules), between slipstream and corners: spend battery for extra
   * spaces. Like slipstream, it does NOT add to your speed for corners.
   * Right after a corner (your move went through one this turn) it's cheap.
   */
  ersOption(car: CarState): { cost: number; spaces: number } | null {
    if (!this.f1.ers) return null;
    const turn = this.turns.get(car.id);
    if (!turn || turn.step !== 'corners' || turn.ersUsed || turn.enteredPit || car.pitState !== 'none') return null;
    if (turn.capLeft !== null && turn.capLeft <= 0) return null; // Safety car: no more spaces this turn, don't waste the battery.
    const cfg = this.f1Config.ers;
    const afterCorner = cornersCrossed(this.track, turn.startDistance, car.distance).length > 0;
    const option = afterCorner ? cfg.spendAfterCorner : cfg.spendOther;
    return car.ers >= option.cost ? { ...option } : null;
  }

  canUseErs(car: CarState): boolean {
    return this.ersOption(car) !== null;
  }

  useErs(car: CarState): void {
    const option = this.ersOption(car);
    if (!option) throw new Error(`${car.name} can't use ERS now.`);
    const turn = this.turnOf(car);
    const from = car.distance;
    car.ers -= option.cost;
    turn.ersUsed = true;
    this.moveCar(car, option.spaces);
    this.events.push({ type: 'ers', car: car.name, spent: option.cost, spaces: car.distance - from, from, to: car.distance, lane: car.lane, battery: car.ers });
  }

  /** How much the battery charges in this gear (gear 1 the most, high gears nothing). */
  ersChargeForGear(gear: number): number {
    return this.f1Config.ers.chargeByGear[String(gear)] ?? 0;
  }

  /** Charge the battery for the gear the car is in this turn. */
  private chargeErs(car: CarState): void {
    const cfg = this.f1Config.ers;
    const before = car.ers;
    car.ers = Math.min(cfg.capacity, car.ers + this.ersChargeForGear(car.gear));
    if (car.ers > before) this.events.push({ type: 'ersCharge', car: car.name, amount: car.ers - before, battery: car.ers });
  }

  /**
   * Step 5: check every corner line crossed this turn, in order.
   * Too fast = pay 1 Heat for each point over the limit.
   * Can't pay = spin out.
   */
  checkCorners(car: CarState): void {
    const turn = this.expectStep(car, 'corners');
    for (const crossing of cornersCrossed(this.track, turn.startDistance, car.distance)) {
      const limit = this.cornerLimit(car, crossing.corner);
      const over = Math.max(0, turn.speed - limit);
      // Tires wear on every corner, compared to the PRINTED speed.
      // Tires don't wear behind the safety car.
      if (this.f1.tires && !this.safetyCarOut) this.wearTires(car, turn.speed, crossing.corner.speed);
      if (over <= car.engine.length) {
        this.payHeat(car, over);
        this.events.push({ type: 'corner', car: car.name, limit, speed: turn.speed, heatPaid: over, lineAt: crossing.lineAt, printed: crossing.corner.speed });
        continue;
      }
      this.spinOut(car, crossing.lineAt, limit, turn.speed);
      break;
    }
    if (turn.enteredPit && !turn.spunOut) this.checkPitLimit(car);
    if (this.f1.tires && !car.out && car.tire.wear < this.f1Config.wear.blowoutBelow && car.pitState === 'none') this.blowout(car, turn.speed);
    // Made it into the pit lane (or limped in): pick the new tires now.
    turn.step = car.pitState === 'inPit' ? 'pit' : 'discard';
  }

  /** Step 6: played cards go to the discard pile, and you may throw away cards from your hand. */
  discard(car: CarState, cardIds: number[] = []): void {
    const turn = this.expectStep(car, 'discard');
    car.discard.push(...car.played);
    car.played = [];
    const thrown = car.hand.filter((c) => cardIds.includes(c.id));
    if (thrown.some((c) => !isDiscardable(c))) throw new Error('Heat and Stress cards can\'t be discarded.');
    car.hand = car.hand.filter((c) => !thrown.includes(c));
    car.discard.push(...thrown);
    if (thrown.length > 0) this.events.push({ type: 'discard', car: car.name, cards: thrown.map(cardName) });
    turn.step = 'draw';
  }

  /** Step 7: draw back up to a full hand. Then the turn is over. */
  draw(car: CarState): void {
    const turn = this.expectStep(car, 'draw');
    this.drawUpTo(car, this.rules.handSize);
    turn.step = 'done';

    // Lap and finish messages.
    const startLap = Math.floor(turn.startDistance / this.track.spaces);
    const nowLap = Math.floor(car.distance / this.track.spaces);
    if (nowLap > startLap && nowLap >= 1) {
      // A lap was completed this turn (the first crossing from the grid doesn't count).
      car.stats.lapRounds.push(this.round - car.stats.lapStartRound + 1);
      car.stats.lapStartRound = this.round + 1;
    }
    if (car.distance >= this.finishDistance && turn.startDistance < this.finishDistance) {
      this.crossedThisRound.push(car);
    } else if (nowLap > startLap && nowLap >= 1) {
      this.events.push({ type: 'lap', car: car.name, lap: nowLap + 1, of: this.laps });
    }
  }

  /** Ends the round. Cars that crossed the line get their places (furthest past the line first). */
  endRound(): void {
    for (const car of this.raceOrder()) {
      const turn = this.turns.get(car.id);
      if (turn && turn.step !== 'done') throw new Error(`${car.name} hasn't finished their turn.`);
    }
    if (this.neutral && this.neutral.started) this.neutral.roundsLeft--;
    const finishers = [...this.crossedThisRound].sort((a, b) => b.distance - a.distance || a.lane - b.lane);
    for (const car of finishers) {
      car.finished = true;
      car.place = ++this.finishedCount;
      this.events.push({ type: 'finish', car: car.name, place: car.place, round: this.round });
    }
    this.crossedThisRound = [];
    // Race over: cars that skipped a required pit stop drop behind everyone who made theirs.
    if (this.isOver && this.requiredStops > 0 && !this.stopped) {
      const finishers = this.cars.filter((c) => c.finished).sort((a, b) => a.place - b.place);
      const legal = finishers.filter((c) => c.pitStops >= this.requiredStops);
      const cheats = finishers.filter((c) => c.pitStops < this.requiredStops);
      [...legal, ...cheats].forEach((c, i) => (c.place = i + 1));
      for (const c of cheats) this.events.push({ type: 'penalty', car: c.name, reason: `no pit stop (must make ${this.requiredStops})` });
    }
    // Race over: cars that went out get the places after the finishers.
    if (this.isOver) {
      const outCars = this.cars.filter((c) => c.out && !c.place).sort((a, b) => b.distance - a.distance);
      for (const car of outCars) car.place = ++this.finishedCount;
    }
  }

  /** Plays a whole round, asking each car's driver for its choices. */
  playRound(drivers: Map<number, Driver>): void {
    this.startRound();
    const order = this.raceOrder();
    // Everyone plans first, face down, before anyone moves.
    for (const car of order) {
      if (this.turnOf(car).step !== 'plan') continue;
      const choice = this.driverOf(drivers, car).planTurn(this, car);
      this.plan(car, choice.gear, choice.cardIds, choice.pit ?? false);
    }
    // Then cars move one at a time, leader first.
    for (const car of order) {
      if (this.turnOf(car).step === 'done' || !this.isRacing(car)) continue;
      const driver = this.driverOf(drivers, car);
      if (this.turnOf(car).step === 'wait') {
        // Sitting in the pit box: no moving this turn.
        this.pitWait(car);
        this.discard(car, driver.chooseDiscards(this, car));
        this.draw(car);
        continue;
      }
      this.reveal(car);
      this.cooldown(car);
      if (this.canBoost(car) && driver.wantsBoost(this, car)) this.boost(car);
      this.endReact(car);
      this.slipstream(car, this.canSlipstream(car) && driver.wantsSlipstream(this, car));
      if (this.canUseErs(car) && driver.wantsErs?.(this, car)) this.useErs(car);
      this.checkCorners(car);
      if (this.turnOf(car).step === 'pit') {
        const choice = driver.choosePit?.(this, car) ?? { compound: this.bestSetLeft(car), refreshDeck: false };
        this.pitStop(car, choice.compound, choice.refreshDeck);
      }
      this.discard(car, driver.chooseDiscards(this, car));
      this.draw(car);
    }
    this.endRound();
  }

  /** Plays rounds until every car has finished (or a safety limit is hit). */
  playToEnd(drivers: Map<number, Driver>, maxRounds = this.roundLimit): void {
    while (!this.isOver && this.round < maxRounds) this.playRound(drivers);
  }

  // ---------------------------------------------------------------------
  // Helpers used by the steps above
  // ---------------------------------------------------------------------

  private driverOf(drivers: Map<number, Driver>, car: CarState): Driver {
    const driver = drivers.get(car.id);
    if (!driver) throw new Error(`No driver for ${car.name}.`);
    return driver;
  }

  private expectStep(car: CarState, step: TurnStep): TurnInfo {
    const turn = this.turnOf(car);
    if (turn.step !== step) throw new Error(`${car.name} is at step "${turn.step}", not "${step}".`);
    return turn;
  }

  /** How much each corner's wear is scaled on this track (fewer corners a lap = more wear per corner). */
  get wearScale(): number {
    return wearLapScale(this.track.corners.length, this.f1Config);
  }

  /** Tire wear (%) this car's tires would take for one corner at `speed`. */
  tireWear(car: CarState, speed: number, printed: number, compound = car.tire.compound): number {
    return cornerWear(compound, speed, printed, this.f1Config, this.isWet(car), this.wearScale);
  }

  /** Wear the tires for one corner. */
  private wearTires(car: CarState, speed: number, printed: number): void {
    const amount = this.tireWear(car, speed, printed) * (this.turns.get(car.id)?.mods.wearFactor ?? 1);
    car.tire.wear = Math.max(0, car.tire.wear - amount);
    this.events.push({ type: 'wear', car: car.name, amount, left: car.tire.wear });
  }

  /** Is it raining where this car is? (Weather rules come later; base = dry.) */
  isWet(car: CarState): boolean {
    const state = this.weatherAt(car.distance);
    return state === 'light' || state === 'heavy';
  }

  /**
   * Put upgrade cards into a car's deck (before the start). They are
   * shuffled in with the rest of the deck.
   */
  addUpgrades(car: CarState, ids: string[]): void {
    const cards = ids.filter((id) => upgradeById(id)).map((id) => this.cardMaker.make('upgrade', upgradeById(id)!.value, id));
    if (cards.length === 0) return;
    car.deck = this.rng.shuffle([...car.deck, ...cards]);
    this.events.push({ type: 'upgradesAdded', car: car.name, names: cards.map((c) => upgradeById(c.special!)!.name) });
  }

  /** An upgrade card was played: do its extra effect. Returns extra speed (from flips). */
  private playUpgrade(car: CarState, id: string): number {
    const def = upgradeById(id);
    if (!def) return 0;
    const turn = this.turnOf(car);
    const fx = def.effects;
    let extra = 0;
    let got: number | undefined;
    if (fx.payHeat) this.payHeat(car, Math.min(fx.payHeat, car.engine.length));
    if (fx.cooldown) turn.mods.cooldown += fx.cooldown;
    if (fx.limitBonus) turn.mods.limitBonus += fx.limitBonus;
    if (fx.slipstreamBonus) turn.mods.slipstreamBonus += fx.slipstreamBonus;
    if (fx.wearFactor) turn.mods.wearFactor *= fx.wearFactor;
    if (fx.pitLimitBonus) turn.mods.pitLimitBonus += fx.pitLimitBonus;
    if (fx.ersCharge && this.f1.ers) car.ers = Math.min(this.f1Config.ers.capacity, car.ers + fx.ersCharge);
    for (let i = 0; i < (fx.flips ?? 0); i++) {
      got = this.flipForSpeed(car).value;
      extra += got;
    }
    this.events.push({ type: 'upgrade', car: car.name, name: def.name, text: def.text, got });
    return extra;
  }

  /** Snow: the race stops. Cars still racing get places in the order they are in now. */
  private stopRace(reason: string): void {
    this.events.push({ type: 'raceStopped', reason });
    for (const car of this.raceOrder()) {
      car.finished = true;
      car.place = ++this.finishedCount;
      this.events.push({ type: 'finish', car: car.name, place: car.place, round: this.round });
    }
    this.stopped = true;
  }

  /** The race was stopped early (snow, or a red flag that can't restart). */
  stopped = false;

  /** Spaces from a car to the pit lane entry, going forward. Null if there's no pit lane. */
  spacesToPitEntry(car: CarState): number | null {
    const pit = this.track.pit;
    if (!pit) return null;
    const n = this.track.spaces;
    return (((pit.entryAfterSpace - spaceOf(this.track, car.distance)) % n) + n) % n;
  }

  /**
   * The tires are gone. Close to the pit lane: limp in and lose a turn.
   * Far away: out of the race.
   */
  private blowout(car: CarState, speed: number): void {
    this.events.push({ type: 'blowout', car: car.name, speed });
    const away = this.spacesToPitEntry(car);
    if (away !== null && away <= this.f1Config.wear.limpInSpaces) {
      this.limpToPits(car, away);
      return;
    }
    car.out = true;
    this.events.push({ type: 'out', car: car.name, reason: 'blowout' });
    this.incident(speed);
  }

  /** Limp to the pit entry. New tires go on now, and the next turn is the pit wait. */
  protected limpToPits(car: CarState, away: number): void {
    car.distance += away;
    this.events.push({ type: 'limp', car: car.name, to: car.distance, lane: car.lane });
    if (this.f1.pits) {
      car.pitState = 'inPit';
      car.pitRequest = false;
      return;
    }
    // No pit rules: just sit out a turn and get new tires.
    car.skipTurns = 1;
    this.fitTires(car, this.bestSetLeft(car));
  }

  /** How many pit stops every car must make in this race. */
  get requiredStops(): number {
    if (!this.f1.pits || !this.track.pit) return 0;
    return this.track.mandatoryStops ?? this.f1Config.pits.mandatoryStops;
  }

  /** Tire sets a car has left, of any kind. */
  setsLeft(car: CarState): number {
    return Object.values(car.tireSets).reduce((a, b) => a + b, 0);
  }

  /**
   * A safety stop for bots-only races played in one go (tests, the balance
   * simulator), so a stuck race can't loop forever. About 7 spaces a round is
   * normal; this allows for races 4 times slower than that.
   */
  get roundLimit(): number {
    return Math.max(500, Math.ceil((this.laps * this.track.spaces * 4) / 7));
  }

  /** May this car say "pit this turn"? */
  canPit(car: CarState): boolean {
    return this.f1.pits && !!this.track.pit && car.pitState === 'none' && this.setsLeft(car) > 0 && car.distance < this.finishDistance;
  }

  /**
   * The pit lane has a speed limit (2). Entering faster costs 1 Heat for
   * each point over, like a corner. Can't pay: spin out at the pit entry
   * (you don't get in).
   */
  private checkPitLimit(car: CarState): void {
    const turn = this.turnOf(car);
    const limit = this.f1Config.pits.entrySpeed + turn.mods.pitLimitBonus;
    const over = Math.max(0, turn.speed - limit);
    if (over <= car.engine.length) {
      this.payHeat(car, over);
      this.events.push({ type: 'pitLimit', car: car.name, speed: turn.speed, heatPaid: over });
      return;
    }
    car.pitState = 'none';
    turn.enteredPit = false;
    this.spinOut(car, car.distance, limit, turn.speed, false);
  }

  /** If another car already has this car's spot, drop back to the closest free one. */
  private findFreeSpot(car: CarState): void {
    for (let d = car.distance; ; d--) {
      for (const lane of [car.lane, 1 - car.lane]) {
        if (!this.isSpotTaken(d, lane, car)) {
          car.distance = d;
          car.lane = lane;
          return;
        }
      }
    }
  }

  /** Where the pit exit is, as race distance, for a car in the pit lane. */
  pitExitDistance(car: CarState): number {
    const pit = this.track.pit!;
    const n = this.track.spaces;
    const away = (((pit.exitSpace - spaceOf(this.track, car.distance)) % n) + n) % n;
    return car.distance + (away === 0 ? n : away);
  }

  /** Can a car fit this tire set now? */
  hasSet(car: CarState, compound: Compound): boolean {
    return car.tireSets[compound] > 0;
  }

  /**
   * The pit stop, straight after turning into the pit lane: new tires, and
   * you may shuffle your discard pile back into your deck (Heat cards in it
   * come back into the deck too). The car then sits in its pit box for one
   * whole turn (see pitWait). The pit crew's luck moves the spot where it
   * comes out a little: a great stop is 1 space further on, a slow or bad
   * one a few spaces back.
   */
  pitStop(car: CarState, compound: Compound, refreshDeck: boolean): void {
    const turn = this.expectStep(car, 'pit');
    if (!this.hasSet(car, compound)) compound = this.bestSetLeft(car);
    this.fitTires(car, compound);
    if (refreshDeck && car.discard.length > 0) {
      car.deck = this.rng.shuffle([...car.deck, ...car.discard]);
      car.discard = [];
    }
    car.pitStops++;
    car.gear = 1;
    // The crew: usually a normal stop, sometimes great, sometimes slow.
    const crew = this.f1Config.pits.crew;
    const roll = this.rng.next();
    const result = roll < crew.bad ? 'bad' : roll < crew.bad + crew.slow ? 'slow' : roll < crew.bad + crew.slow + crew.great ? 'great' : 'normal';
    const shift = result === 'great' ? crew.greatSpaces : result === 'slow' ? -crew.slowSpaces : result === 'bad' ? -crew.badSpaces : 0;
    car.pitShift = shift + (this.pitExitExtra?.(car) ?? 0);
    car.pitState = 'inPit';
    car.pitRequest = false;
    car.exitBoost = this.f1Config.tires[compound].pitExitBoost;
    this.events.push({ type: 'pitStop', car: car.name, compound, refreshed: refreshDeck, to: this.pitExitDistance(car) + car.pitShift, lane: 0, crew: result });
    turn.step = 'discard';
  }

  /**
   * The pit wait: the turn after the pit stop, the car sits still in its
   * pit box (no cards played, no moving). You may still throw away cards
   * and draw. Next turn it drives out of the pit lane with its cards.
   */
  pitWait(car: CarState): void {
    const turn = this.expectStep(car, 'wait');
    // From now on the car counts as being where it will come out: the pit
    // exit (moved by the crew's luck). The car itself still sits in its box,
    // so its next move first has to cover the pit lane.
    const exit = this.pitExitDistance(car);
    car.pitLane = exit - car.distance;
    car.distance = exit + car.pitShift;
    car.lane = 0;
    car.pitShift = 0;
    car.pitState = 'pitExit';
    this.events.push({ type: 'pitWait', car: car.name });
    turn.step = 'discard';
  }

  /** Extra spaces out of the pits: pitting under the safety car loses less time. */
  protected pitExitExtra = (_car: CarState): number => (this.neutral?.kind === 'sc' && this.neutral.started ? this.f1Config.safetyCar.safetyCarPitExtraSpaces : 0);

  // ---------------------------------------------------------------------
  // Crashes and the safety car (F1 rules)
  // ---------------------------------------------------------------------

  /**
   * The safety car, if one is out (or coming out next round).
   * - started: false while waiting for the next round to begin.
   * - roundsLeft: secret! Players only hear about it the round before it goes in.
   */
  neutral: { kind: 'sc'; roundsLeft: number; started: boolean; endAnnounced: boolean } | null = null;
  /** A red flag is waiting to happen at the start of the next round. */
  private redFlagPending = false;

  /** Is the safety car out on track right now? */
  get safetyCarOut(): boolean {
    return !!this.neutral?.started;
  }

  /**
   * Most spaces this car may move this turn under the safety car, or null
   * (no safety car). The front row moves exactly this many.
   */
  speedCap(car?: CarState): number | null {
    if (!this.neutral?.started) return null;
    const cfg = this.f1Config.safetyCar;
    if (car && this.isFrontRow(car)) return cfg.leaderSpaces;
    return cfg.followerMaxSpaces;
  }

  /** Under the safety car: is this car in the front row (moves exactly the leader spaces)? */
  isFrontRow(car: CarState): boolean {
    // The real race order, cars in the pit lane included: a car doesn't
    // become the leader just because the cars ahead of it are in the pits.
    const i = this.raceOrder().indexOf(car);
    return i >= 0 && i < this.f1Config.safetyCar.frontRowCars;
  }

  /** A crash, or a blowout the car can't limp home from. Its speed decides: safety car or red flag. */
  private incident(speed: number): void {
    if (!this.f1.safetyCar) return;
    const cfg = this.f1Config.safetyCar;
    if (speed >= cfg.redFlagFromSpeed) {
      this.redFlagPending = true;
      this.events.push({ type: 'incident', kind: 'red', rounds: 0, speed });
      return;
    }
    if (this.neutral) {
      // Already out: another incident keeps it out a bit longer (still secret).
      this.neutral.roundsLeft = Math.max(this.neutral.roundsLeft, cfg.minRounds);
      this.neutral.endAnnounced = false;
      return;
    }
    const rounds = this.rng.int(cfg.minRounds, cfg.maxRounds);
    this.neutral = { kind: 'sc', roundsLeft: rounds, started: false, endAnnounced: false };
    this.events.push({ type: 'incident', kind: 'sc', rounds: 0, speed });
  }

  /** At the start of a round: red flag restart, bring out the safety car, warn it's coming in, or wave the green flag. */
  private startNeutralRound(): void {
    if (this.redFlagPending) {
      this.redFlagPending = false;
      this.neutral = null;
      this.redFlagRestart();
      return;
    }
    if (!this.neutral) return;
    if (!this.neutral.started) {
      this.neutral.started = true;
      this.safetyCarReset();
    } else if (this.neutral.roundsLeft <= 0) {
      this.neutral = null;
      this.events.push({ type: 'greenFlag' });
      return;
    }
    if (this.neutral.roundsLeft === 1 && !this.neutral.endAnnounced) {
      this.neutral.endAnnounced = true;
      this.events.push({ type: 'safetyCarEnding' });
    }
  }

  /**
   * The safety car comes out: every car shuffles its discard pile back into
   * its deck, drops to gear 1, and gets a full battery.
   */
  private safetyCarReset(): void {
    for (const car of this.raceOrder()) {
      car.deck = this.rng.shuffle([...car.deck, ...car.discard]);
      car.discard = [];
      car.gear = 1;
      if (this.f1.ers) car.ers = this.f1Config.ers.capacity;
    }
    this.events.push({ type: 'safetyCarOut' });
  }

  /**
   * Close up the gaps: every car moves up to just behind the car in front
   * (two cars per space), keeping the order. Nobody moves backwards.
   */
  private bunchUp(gapPerRow = 1): void {
    const order = this.raceOrder().filter((c) => c.pitState === 'none');
    if (order.length === 0) return;
    const moves: { car: string; to: number; lane: number }[] = [];
    const lead = order[0].distance;
    order.forEach((car, i) => {
      const target = lead - Math.floor(i / 2) * gapPerRow;
      const lane = i % 2;
      if (target > car.distance || (target === car.distance && car.lane !== lane)) {
        // Don't jump over the finish line (that would finish the race).
        const d = Math.min(target, this.finishDistance - 1 - Math.floor(i / 2));
        if (d >= car.distance) {
          car.distance = d;
          car.lane = lane;
          moves.push({ car: car.name, to: d, lane });
        }
      }
    });
    if (moves.length > 0) this.events.push({ type: 'bunch', moves });
  }

  /**
   * Red flag: everyone lines up in order (like a grid), shifts to gear 1,
   * cools the engine (Heat in hand goes back to the engine) and gets a
   * fresh set of the same tires. Then the race goes on.
   */
  private redFlagRestart(): void {
    this.events.push({ type: 'redFlag' });
    this.bunchUp();
    for (const car of this.raceOrder()) {
      car.gear = 1;
      const heat = car.hand.filter((c) => c.kind === 'heat');
      car.hand = car.hand.filter((c) => c.kind !== 'heat');
      car.engine.push(...heat);
      this.drawUpTo(car, this.rules.handSize);
      if (this.f1.tires) car.tire = { compound: car.tire.compound, wear: 100 };
    }
    this.events.push({ type: 'greenFlag' });
  }

  /** The tire set a crew grabs when there's no time to choose: the hardest dry set left. */
  bestSetLeft(car: CarState): Compound {
    for (const c of ['hard', 'medium', 'soft', 'inter', 'wet'] as Compound[]) if (car.tireSets[c] > 0) return c;
    return car.tire.compound; // No sets left: the old set gets patched up.
  }

  /** Put a new set of tires on. */
  fitTires(car: CarState, compound: Compound): void {
    if (car.tireSets[compound] > 0) car.tireSets[compound]--;
    car.tire = { compound, wear: 100 };
    this.events.push({ type: 'tires', car: car.name, compound });
  }

  /** Pay Heat: move Heat cards from the engine to the discard pile. */
  private payHeat(car: CarState, amount: number): void {
    if (amount > car.engine.length) throw new Error(`${car.name} can't pay ${amount} Heat.`);
    for (let i = 0; i < amount; i++) car.discard.push(car.engine.pop()!);
    car.stats.heatPaid += amount;
  }

  /**
   * Move forward up to `spaces`. You can drive past other cars, but if your
   * final space is full (both lanes taken), you stop in the closest free spot
   * behind it. Returns true if the car was blocked.
   */
  private moveCar(car: CarState, spaces: number): boolean {
    if (car.pitState !== 'none') return false; // In the pit lane: no more moving this turn.
    const turn = this.turns.get(car.id);
    if (turn && turn.capLeft !== null) {
      // VSC / safety car: no more than the speed limit in total this turn.
      spaces = Math.min(spaces, turn.capLeft);
      turn.capLeft -= spaces;
      if (spaces <= 0) return false;
    }
    let target = car.distance + spaces;
    if (this.safetyCarOut && !turn?.pitting) {
      // No overtaking under the safety car: stay behind the car ahead.
      const order = this.raceOrder().filter((c) => c.pitState === 'none' && !c.finished);
      const i = order.indexOf(car);
      const ahead = i > 0 ? order[i - 1] : null;
      if (ahead) target = Math.min(target, Math.max(car.distance, ahead.distance - 1));
    }
    if (turn?.pitting) {
      const away = this.spacesToPitEntry(car);
      if (away !== null && away <= spaces) {
        // Reached the pit entry. Any extra movement is wasted.
        car.distance += away;
        car.pitState = 'inPit';
        car.pitRequest = false;
        turn.enteredPit = true;
        this.events.push({ type: 'pitEntry', car: car.name, to: car.distance, speed: turn.speed });
        return false;
      }
    }
    if (!this.safetyCarOut && this.tryOvertake(car, target)) return false;
    for (let d = target; d > car.distance; d--) {
      for (const lane of [0, 1]) {
        if (!this.isSpotTaken(d, lane, car)) {
          car.distance = d;
          car.lane = lane;
          return d !== target;
        }
      }
    }
    return spaces > 0; // Every space ahead was full: the car stays put.
  }

  /**
   * Soft tire overtake: your move would end on a full space (two cars side
   * by side). On soft tires, if your speed this turn is higher than theirs,
   * you squeeze past to the next free spot. No dice, no cost if it fails.
   */
  private tryOvertake(car: CarState, target: number): boolean {
    if (!this.f1.tires || car.tire.compound !== 'soft') return false;
    const blockers = this.cars.filter((c) => c !== car && this.isRacing(c) && c.distance === target);
    if (blockers.length < 2) return false;
    const mySpeed = this.turns.get(car.id)?.speed ?? 0;
    if (!blockers.every((b) => mySpeed > b.lastSpeed)) return false;
    for (let d = target + 1; d <= target + 3; d++) {
      // You can't squeeze past into a corner you weren't going to reach.
      if (cornersCrossed(this.track, target, d).length > 0) return false;
      for (const lane of [0, 1]) {
        if (!this.isSpotTaken(d, lane, car)) {
          car.distance = d;
          car.lane = lane;
          this.events.push({ type: 'overtake', car: car.name, to: d, lane });
          return true;
        }
      }
    }
    return false;
  }

  /** Spin out: back to the space before the corner, gear 1, Stress cards into your hand. */
  private spinOut(car: CarState, lineAt: number, limit: number, speed: number, canCrash = true): void {
    const turn = this.turnOf(car);
    // Like the board game: you can't pay it all, so you pay all the Heat you have left.
    const heatPaid = car.engine.length;
    this.payHeat(car, heatPaid);
    if (canCrash && this.f1.safetyCar && speed - limit >= this.f1Config.safetyCar.crashOverLimit) {
      // Way too fast: a crash. Out of the race, and the safety car may come out.
      car.distance = Math.max(car.distance - 1, lineAt);
      car.out = true;
      car.stats.spinOuts++;
      turn.spunOut = true;
      this.events.push({ type: 'crash', car: car.name, speed, limit });
      this.events.push({ type: 'out', car: car.name, reason: 'crash' });
      this.incident(speed);
      return;
    }
    // Find a free spot, starting at the space just before the corner line.
    let d = lineAt;
    let placed = false;
    while (!placed) {
      for (const lane of [0, 1]) {
        if (!placed && !this.isSpotTaken(d, lane, car)) {
          car.distance = d;
          car.lane = lane;
          placed = true;
        }
      }
      d--;
    }
    const s = this.rules.spinOutStress;
    const stress = car.gear >= s.highGearFrom ? s.highGears : s.lowGears;
    car.hand.push(...this.cardMaker.makeMany([{ kind: 'stress', value: 0, count: stress }]));
    car.gear = 1;
    car.stats.spinOuts++;
    turn.spunOut = true;
    this.events.push({ type: 'spinout', car: car.name, limit, speed, stress, backTo: car.distance, lane: car.lane, lineAt, heatPaid });
  }

  /** Take the top card of the deck. If the deck is empty, shuffle the discard pile into a new deck first. */
  private takeTopCard(car: CarState): Card | undefined {
    if (car.deck.length === 0 && car.discard.length > 0) {
      this.events.push({ type: 'reshuffle', car: car.name, cards: car.discard.length });
      car.deck = this.rng.shuffle(car.discard);
      car.discard = [];
    }
    return car.deck.pop();
  }

  /**
   * Flip cards from the deck until a speed card (1 to 4) shows.
   * Used by Stress cards and Boost. The other flipped cards go to the discard pile.
   * The speed card stays on the table with your played cards.
   */
  private flipForSpeed(car: CarState): { value: number; flipped: string[] } {
    const flipped: string[] = [];
    // A safety limit, so a deck with no speed cards can't loop forever.
    for (let tries = 0; tries < 100; tries++) {
      const card = this.takeTopCard(car);
      if (!card) break;
      flipped.push(cardName(card));
      if (isFlipTarget(card)) {
        car.played.push(card);
        return { value: card.value, flipped };
      }
      car.discard.push(card);
    }
    return { value: 0, flipped: flipped.length ? flipped : ['nothing'] };
  }

  private drawUpTo(car: CarState, size: number): void {
    while (car.hand.length < size) {
      const card = this.takeTopCard(car);
      if (!card) break;
      car.hand.push(card);
    }
  }
}

/** The space number (0 to spaces-1) of a car, for showing to players. */
export function carSpace(race: Race, car: CarState): number {
  return spaceOf(race.track, car.distance);
}
