import type { CarState } from '../../engine/car';
import type { RaceEvent } from '../../engine/log';
import type { Compound } from '../../engine/f1';
import type { Driver, Race } from '../../engine/race';

/** A human player's choices. The screen answers these by showing buttons and cards. */
export interface HumanSeat {
  planTurn(car: CarState): Promise<{ gear: number; cardIds: number[]; pit?: boolean }>;
  /** In the pits: pick tires, and whether to shuffle the discard pile back in. */
  choosePit(car: CarState): Promise<{ compound: Compound; refreshDeck: boolean }>;
  askBoost(car: CarState): Promise<boolean>;
  askSlipstream(car: CarState): Promise<boolean>;
  /** Spend ERS battery for extra spaces? */
  askErs(car: CarState, cost: number, spaces: number): Promise<boolean>;
  askDiscard(car: CarState): Promise<number[]>;
}

/** What the screen does to show the race. Every method can take its time (animations). */
export interface RaceAnimator {
  /** A car is about to take its turn. */
  turnStarts(car: CarState): Promise<void>;
  /** Show something that happened. Moves come with where the car went. */
  showEvent(event: RaceEvent, car: CarState | undefined): Promise<void>;
  /** A car's turn is over. */
  turnEnds(car: CarState): Promise<void>;
  /** The round is over. */
  roundEnds(): Promise<void>;
}

export type Seat = { kind: 'bot'; driver: Driver } | { kind: 'human'; seat: HumanSeat };

/**
 * Runs the race one round at a time, waiting for humans and animations.
 * The rules all live in the engine; this just calls the steps in order.
 * (Like a C# coroutine that awaits the UI.)
 */
export class RaceController {
  private shownEvents = 0;

  constructor(
    readonly race: Race,
    private readonly seats: Map<number, Seat>,
    private readonly animator: RaceAnimator,
  ) {}

  /** How many cars humans drive. */
  get humanCount(): number {
    return [...this.seats.values()].filter((s) => s.kind === 'human').length;
  }

  isHuman(car: CarState): boolean {
    return this.seats.get(car.id)?.kind === 'human';
  }

  async playRound(): Promise<void> {
    const race = this.race;
    race.startRound();
    await this.flush();
    const order = race.raceOrder();

    // 1. Everyone plans, face down. Bots first (instant), then humans.
    const active = order.filter((car) => race.turnOf(car).step !== 'done');
    // (Cars waiting in the pit box don't plan: their turn is the pit wait.)
    const planning = active.filter((car) => race.turnOf(car).step === 'plan');
    for (const car of planning) {
      const seat = this.seat(car);
      if (seat.kind === 'bot') {
        const plan = seat.driver.planTurn(race, car);
        race.plan(car, plan.gear, plan.cardIds, plan.pit ?? false);
      }
    }
    for (const car of planning) {
      const seat = this.seat(car);
      if (seat.kind === 'human') {
        const plan = await seat.seat.planTurn(car);
        race.plan(car, plan.gear, plan.cardIds, plan.pit ?? false);
      }
    }
    // The plan events are face down: skip showing them now. They show on reveal.
    this.shownEvents = race.events.length;

    // 2. Cars take their turns, leader first.
    for (const car of active) {
      if (!race.isRacing(car)) continue;
      await this.animator.turnStarts(car);
      const seat = this.seat(car);
      if (race.turnOf(car).step === 'wait') {
        await this.pitWaitTurn(car, seat);
        continue;
      }
      race.reveal(car);
      await this.flush();
      race.cooldown(car);
      await this.flush();
      if (race.canBoost(car)) {
        const yes = seat.kind === 'bot' ? seat.driver.wantsBoost(race, car) : await seat.seat.askBoost(car);
        if (yes) race.boost(car);
        await this.flush();
      }
      race.endReact(car);
      if (race.canSlipstream(car)) {
        const yes = seat.kind === 'bot' ? seat.driver.wantsSlipstream(race, car) : await seat.seat.askSlipstream(car);
        race.slipstream(car, yes);
      } else {
        race.slipstream(car, false);
      }
      await this.flush();
      const ers = race.ersOption(car);
      if (ers) {
        const yes = seat.kind === 'bot' ? (seat.driver.wantsErs?.(race, car) ?? false) : await seat.seat.askErs(car, ers.cost, ers.spaces);
        if (yes) race.useErs(car);
        await this.flush();
      }
      race.checkCorners(car);
      await this.flush();
      if (race.turnOf(car).step === 'pit') await this.pitStop(car, seat);
      const discards = seat.kind === 'bot' ? seat.driver.chooseDiscards(race, car) : await seat.seat.askDiscard(car);
      race.discard(car, discards);
      await this.flush();
      race.draw(car);
      await this.flush();
      await this.animator.turnEnds(car);
    }
    race.endRound();
    await this.flush();
    await this.animator.roundEnds();
  }

  /** Just turned into the pit lane: pick tires, maybe a fresh deck. */
  private async pitStop(car: CarState, seat: Seat): Promise<void> {
    const race = this.race;
    const choice =
      seat.kind === 'bot'
        ? (seat.driver.choosePit?.(race, car) ?? { compound: race.bestSetLeft(car), refreshDeck: false })
        : await seat.seat.choosePit(car);
    race.pitStop(car, choice.compound, choice.refreshDeck);
    await this.flush();
  }

  /** The pit wait: the car sits in its pit box this turn. It may still throw away cards and draw. */
  private async pitWaitTurn(car: CarState, seat: Seat): Promise<void> {
    const race = this.race;
    race.pitWait(car);
    await this.flush();
    const discards = seat.kind === 'bot' ? seat.driver.chooseDiscards(race, car) : await seat.seat.askDiscard(car);
    race.discard(car, discards);
    await this.flush();
    race.draw(car);
    await this.flush();
    await this.animator.turnEnds(car);
  }

  private seat(car: CarState): Seat {
    const seat = this.seats.get(car.id);
    if (!seat) throw new Error(`No seat for ${car.name}`);
    return seat;
  }

  /** Show every event that hasn't been shown yet, one after another. */
  private async flush(): Promise<void> {
    while (this.shownEvents < this.race.events.length) {
      const event = this.race.events[this.shownEvents++];
      const name = 'car' in event ? event.car : undefined;
      const car = name ? this.race.cars.find((c) => c.name === name) : undefined;
      await this.animator.showEvent(event, car);
    }
  }
}
