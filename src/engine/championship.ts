import { makeProfile, type BotProfile, type BotSkill } from './bot';
import type { F1Options } from './f1';
import { pointsFor } from './points';
import { createRng } from './random';
import { botNames } from './simulate';
import { randomOffer, upgradeById, type UpgradeDef } from './upgrades';
import type { WeatherMode } from './weather';

/**
 * Grand Prix and season mode: a list of races, points after each one, and
 * (in a season) money, a shop and decks that grow.
 *
 * Everything here is plain data, so a season can be saved as JSON in the
 * browser and loaded again later.
 */

export type ChampionshipKind = 'gp' | 'season';

export interface ChampDriver {
  name: string;
  human: boolean;
  /** Bots keep the same personality all season. */
  profile?: BotProfile;
  points: number;
  money: number;
  /** Upgrade card ids in this driver's deck. */
  deck: string[];
  wins: number;
  /** Finishing place in each race so far (0 = out / didn't finish). */
  places: number[];
}

export interface ChampRace {
  trackId: string;
  laps: number;
  /** Filled in after the race. */
  done: boolean;
}

export interface Championship {
  version: 1;
  kind: ChampionshipKind;
  name: string;
  races: ChampRace[];
  /** Index of the next race to run. */
  next: number;
  drivers: ChampDriver[];
  botSkill: BotSkill;
  rules: 'f1' | 'base';
  weather: WeatherMode;
  seed: number;
  /** True once the upgrade draft before race 1 has happened. */
  drafted?: boolean;
}

/** Season money: prize money for each place, and the money everyone starts with. */
export const prizeMoney = [100, 80, 65, 55, 45, 40, 35, 30, 25, 20];
export const startingMoney = 60;
export const finishMoney = 15;
/** The most upgrade cards one deck can hold. */
export const maxDeckUpgrades = 10;
/** Everyone drafts this many upgrade cards before the first race (Grand Prix and season). */
export const gpUpgrades = 2;

export interface ChampionshipOptions {
  kind: ChampionshipKind;
  /** Track ids for each race, in order. */
  tracks: { id: string; laps: number }[];
  humans: string[];
  bots: number;
  botSkill: BotSkill;
  rules: 'f1' | 'base';
  weather: WeatherMode;
  seed: number;
  f1: F1Options;
}

export function createChampionship(o: ChampionshipOptions): Championship {
  const rng = createRng(o.seed);
  const botList = botNames.filter((n) => !o.humans.includes(n)).slice(0, o.bots);
  const drivers: ChampDriver[] = [
    ...o.humans.map((name) => ({ name, human: true, points: 0, money: startingMoney, deck: [] as string[], wins: 0, places: [] })),
    ...botList.map((name) => ({ name, human: false, profile: makeProfile(o.botSkill, rng), points: 0, money: startingMoney, deck: [] as string[], wins: 0, places: [] })),
  ];
  // Upgrade cards: everyone drafts gpUpgrades cards before the first race (a snake draft).
  return {
    version: 1,
    kind: o.kind,
    name: o.kind === 'gp' ? 'Grand Prix' : 'Season',
    races: o.tracks.map((t) => ({ trackId: t.id, laps: t.laps, done: false })),
    next: 0,
    drivers,
    botSkill: o.botSkill,
    rules: o.rules,
    weather: o.weather,
    seed: o.seed,
  };
}

/** One finished car, as the race reports it. */
export interface RaceFinish {
  name: string;
  place: number;
  out?: boolean;
}

/** Points, wins, places and prize money for the race that just ended. */
export function recordRace(champ: Championship, finishes: RaceFinish[]): void {
  for (const f of finishes) {
    const d = champ.drivers.find((x) => x.name === f.name);
    if (!d) continue;
    const place = f.out ? 0 : f.place;
    d.places.push(place);
    d.points += place ? pointsFor(place) : 0;
    if (place === 1) d.wins++;
    if (champ.kind === 'season') d.money += place ? (prizeMoney[place - 1] ?? finishMoney) : finishMoney;
  }
  champ.races[champ.next].done = true;
  champ.next++;
}

export function isFinished(champ: Championship): boolean {
  return champ.next >= champ.races.length;
}

/**
 * The starting grid for the next race: the order the last race finished in
 * (winner on pole). Cars that didn't finish start at the back, in
 * championship order. Null before the first race (then the grid is random).
 */
export function gridForNextRace(champ: Championship): string[] | null {
  if (champ.next === 0) return null;
  const last = (d: ChampDriver) => d.places[d.places.length - 1] ?? 0;
  const table = standings(champ);
  const finished = champ.drivers.filter((d) => last(d) > 0).sort((a, b) => last(a) - last(b));
  const out = table.filter((d) => last(d) === 0);
  return [...finished, ...out].map((d) => d.name);
}

/** Does this championship still need its upgrade draft (before the first race)? */
export function needsDraft(champ: Championship): boolean {
  return champ.next === 0 && !champ.drafted;
}

/** Standings: most points first; ties go to more wins, then the best single result. */
export function standings(champ: Championship): ChampDriver[] {
  const best = (d: ChampDriver) => Math.min(...d.places.map((p) => p || 99), 99);
  return [...champ.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins || best(a) - best(b) || a.name.localeCompare(b.name));
}

/**
 * Better cards unlock as the season goes on: tier 1 from the start,
 * tier 2 after a third of the races, tier 3 after two thirds.
 */
export function unlockedTier(champ: Championship): number {
  const share = champ.next / Math.max(1, champ.races.length);
  return share >= 2 / 3 ? 3 : share >= 1 / 3 ? 2 : 1;
}

/** The shop's cards for one driver before the next race (the same each time you look). */
export function shopOffer(champ: Championship, driver: ChampDriver, f1: F1Options, count = 4): UpgradeDef[] {
  const rng = createRng(champ.seed * 101 + champ.next * 7 + champ.drivers.indexOf(driver) * 13);
  return randomOffer(rng, f1, count, unlockedTier(champ));
}

/** Buy an upgrade card. Returns a reason if it can't be bought. */
export function buy(driver: ChampDriver, id: string): string | null {
  const def = upgradeById(id);
  if (!def) return 'No such card.';
  if (driver.deck.length >= maxDeckUpgrades) return `Your deck is full (${maxDeckUpgrades} upgrades).`;
  if (driver.money < def.price) return `Not enough money (need ${def.price}).`;
  driver.money -= def.price;
  driver.deck.push(id);
  return null;
}

/** Sell an upgrade card back for half its price. */
export function sell(driver: ChampDriver, index: number): void {
  const id = driver.deck[index];
  const def = id ? upgradeById(id) : undefined;
  if (!def) return;
  driver.deck.splice(index, 1);
  driver.money += Math.floor(def.price / 2);
}

/**
 * Bots go shopping too: they buy the best card they can afford from their
 * own offer (pushers buy more often).
 */
export function botShopping(champ: Championship, f1: F1Options, choose: (driver: ChampDriver, offer: UpgradeDef[]) => UpgradeDef): void {
  if (champ.kind !== 'season') return;
  for (const d of champ.drivers) {
    if (d.human) continue;
    const offer = shopOffer(champ, d, f1).filter((u) => u.price <= d.money);
    if (offer.length === 0 || d.deck.length >= maxDeckUpgrades) continue;
    buy(d, choose(d, offer).id);
  }
}

// ---------------------------------------------------------------------
// Saving (browser localStorage)
// ---------------------------------------------------------------------

const SAVE_KEY = 'formulaheat.championship';

export function saveChampionship(champ: Championship): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(SAVE_KEY, JSON.stringify(champ));
}

export function loadChampionship(): Championship | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const champ = JSON.parse(raw) as Championship;
    return champ.version === 1 && Array.isArray(champ.races) ? champ : null;
  } catch {
    return null;
  }
}

export function deleteSavedChampionship(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(SAVE_KEY);
}
