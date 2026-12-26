import { Bot, type BotProfile, type BotSkill, makeProfile } from './bot';
import { allF1, baseHeatOnly, defaultF1, dryCompounds, type Compound } from './f1';
import { Race, type Driver } from './race';
import { createRng } from './random';
import { botNames } from './simulate';
import type { TrackData } from './track';
import { availableUpgrades } from './upgrades';
import type { WeatherMode } from './weather';

/**
 * The balance simulator: plays lots of bot races with no graphics and
 * counts what happens. Used by `npm run sim` to check that the numbers in
 * the rules files are fair (no tire that always wins, no card that is far
 * too strong, not too many crashes...).
 *
 * To make tire and card tests fair, every bot gets the same middle-of-the-
 * road personality, and the starting tire / upgrade card is handed out in
 * turn, so each one gets the same number of chances.
 */

export interface BalanceOptions {
  track: TrackData;
  laps: number;
  cars: number;
  races: number;
  rules: 'f1' | 'base';
  weather: WeatherMode;
  skill: BotSkill;
  /** Give each car one upgrade card (handed out in turn) to compare cards. */
  testUpgrades: boolean;
  seed: number;
  /** How hard every bot pushes, 0 (careful) to 1 (pusher). Default 0.5. */
  aggression?: number;
}

interface Tally {
  races: number;
  places: number;
  wins: number;
  outs: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const tally = (): Tally => ({ races: 0, places: 0, wins: 0, outs: 0 });

export interface BalanceReport {
  options: Omit<BalanceOptions, 'track'> & { track: string };
  avgRounds: number;
  perCar: { spinOuts: number; heatPaid: number; pitStops: number; ersUses: number; boosts: number };
  perRace: { crashes: number; blowoutsOut: number; safetyCars: number; redFlags: number; snowStops: number };
  finishRate: number;
  /** By starting tire (F1 rules). */
  tires: Record<string, { avgPlace: number; winRate: number; outRate: number; n: number }>;
  /** By number of pit stops made. */
  stops: Record<string, { avgPlace: number; n: number }>;
  /** By upgrade card ('none' = no card). */
  upgrades: Record<string, { avgPlace: number; winRate: number; n: number }>;
  /**
   * How fast each tire wears in these races (F1 rules). perCorner = average
   * wear (%) per corner taken, perLap = per lap, lapsPerSet = how many laps
   * a fresh set lasts at that rate before it is down to the blowout line.
   */
  wear: Record<string, { corners: number; perCorner: number; perLap: number; lapsPerSet: number }>;
}

/** The same steady bot for everyone, so only the tire / card differs. */
const evenProfile = (skill: BotSkill, aggression = 0.5): BotProfile => ({ ...makeProfile(skill, createRng(1)), aggression });

export function runBalance(o: BalanceOptions): BalanceReport {
  const f1 = o.rules === 'f1' ? allF1 : baseHeatOnly;
  const cards = ['none', ...availableUpgrades(f1).map((u) => u.id)];
  const tires = new Map<string, Tally>();
  const stopsT = new Map<string, Tally>();
  const ups = new Map<string, Tally>();
  let rounds = 0;
  let finished = 0;
  let carRaces = 0;
  const perCar = { spinOuts: 0, heatPaid: 0, pitStops: 0, ersUses: 0, boosts: 0 };
  const perRace = { crashes: 0, blowoutsOut: 0, safetyCars: 0, redFlags: 0, snowStops: 0 };
  let tireTurn = 0;
  const wearT = new Map<string, { corners: number; wear: number }>();
  let cardTurn = 0;

  for (let r = 0; r < o.races; r++) {
    const seed = o.seed + r * 7919;
    const names = botNames.slice(0, o.cars);
    const race = new Race({ track: o.track, cars: createRng(seed).shuffle(names), laps: o.laps, seed, f1, weather: o.weather });
    const drivers = new Map<number, Driver>();
    const startTire = new Map<number, Compound>();
    const card = new Map<number, string>();
    for (const car of race.cars) {
      const bot = new Bot(evenProfile(o.skill, o.aggression), seed + car.id);
      drivers.set(car.id, bot);
      if (f1.tires) {
        const wet = race.weather && race.weather.wetSectors(1) >= 2;
        const compound = wet ? bot.startingTire(race) : dryCompounds[tireTurn++ % dryCompounds.length];
        race.setStartingTire(car, compound);
        startTire.set(car.id, compound);
      }
      if (o.testUpgrades) {
        const id = cards[cardTurn++ % cards.length];
        card.set(car.id, id);
        if (id !== 'none') race.addUpgrades(car, [id, id]);
      }
    }
    race.playToEnd(drivers, 400);
    rounds += race.round;
    if (race.stopped && race.events.some((e) => e.type === 'raceStopped' && e.reason === 'snow')) perRace.snowStops++;
    // Which tire each car is on, to add up wear by compound.
    const onTire = new Map<string, string>(race.cars.map((c) => [c.name, startTire.get(c.id) ?? 'medium']));
    for (const e of race.events) {
      if (e.type === 'pitStop') onTire.set(e.car, e.compound);
      if (e.type === 'wear') {
        const k = onTire.get(e.car) ?? 'medium';
        const t = wearT.get(k) ?? { corners: 0, wear: 0 };
        t.corners++;
        t.wear += e.amount;
        wearT.set(k, t);
      }
      if (e.type === 'crash') perRace.crashes++;
      if (e.type === 'out' && e.reason === 'blowout') perRace.blowoutsOut++;
      if (e.type === 'incident') {
        if (e.kind === 'sc') perRace.safetyCars++;
        else perRace.redFlags++;
      }
      if (e.type === 'ers') perCar.ersUses++;
    }
    for (const car of race.cars) {
      carRaces++;
      if (car.finished) finished++;
      perCar.spinOuts += car.stats.spinOuts;
      perCar.heatPaid += car.stats.heatPaid;
      perCar.pitStops += car.pitStops;
      perCar.boosts += car.stats.boosts;
      const add = (map: Map<string, Tally>, key: string) => {
        const t = map.get(key) ?? tally();
        t.races++;
        t.places += car.place || o.cars;
        if (car.place === 1) t.wins++;
        if (car.out) t.outs++;
        map.set(key, t);
      };
      if (startTire.has(car.id)) add(tires, startTire.get(car.id)!);
      if (f1.pits) add(stopsT, String(car.pitStops));
      if (card.has(car.id)) add(ups, card.get(car.id)!);
    }
  }

  const avg = (n: number) => Math.round((n / Math.max(1, carRaces)) * 100) / 100;
  const avgR = (n: number) => Math.round((n / Math.max(1, o.races)) * 100) / 100;
  const sum = (m: Map<string, Tally>) =>
    Object.fromEntries(
      [...m.entries()].sort().map(([k, t]) => [
        k,
        { avgPlace: Math.round((t.places / t.races) * 100) / 100, winRate: Math.round((t.wins / t.races) * 1000) / 1000, outRate: Math.round((t.outs / t.races) * 1000) / 1000, n: t.races },
      ]),
    );
  return {
    options: { ...o, track: o.track.name },
    avgRounds: avgR(rounds),
    perCar: {
      spinOuts: avg(perCar.spinOuts),
      heatPaid: avg(perCar.heatPaid),
      pitStops: avg(perCar.pitStops),
      ersUses: avg(perCar.ersUses),
      boosts: avg(perCar.boosts),
    },
    perRace: {
      crashes: avgR(perRace.crashes),
      blowoutsOut: avgR(perRace.blowoutsOut),
      safetyCars: avgR(perRace.safetyCars),
      redFlags: avgR(perRace.redFlags),
      snowStops: avgR(perRace.snowStops),
    },
    finishRate: Math.round((finished / Math.max(1, carRaces)) * 1000) / 1000,
    tires: sum(tires),
    stops: Object.fromEntries(Object.entries(sum(stopsT)).map(([k, v]) => [k, { avgPlace: v.avgPlace, n: v.n }])),
    wear: Object.fromEntries(
      [...wearT.entries()].sort().map(([k, t]) => {
        const perCorner = t.wear / Math.max(1, t.corners);
        const perLap = perCorner * Math.max(1, o.track.corners.length);
        return [k, { corners: t.corners, perCorner: round1(perCorner), perLap: round1(perLap), lapsPerSet: round1((100 - defaultF1.wear.blowoutBelow) / Math.max(0.01, perLap)) }];
      }),
    ),
    upgrades: Object.fromEntries(Object.entries(sum(ups)).map(([k, v]) => [k, { avgPlace: v.avgPlace, winRate: v.winRate, n: v.n }])),
  };
}
