import { describe, expect, it } from 'vitest';
import { Bot } from '../src/engine/bot';
import {
  botShopping,
  buy,
  createChampionship,
  isFinished,
  maxDeckUpgrades,
  recordRace,
  sell,
  shopOffer,
  standings,
  startingMoney,
  unlockedTier,
  type ChampionshipOptions,
} from '../src/engine/championship';
import { allF1 } from '../src/engine/f1';
import { upgradeById } from '../src/engine/upgrades';

const opts = (kind: 'gp' | 'season'): ChampionshipOptions => ({
  kind,
  tracks: [
    { id: 'riverside-park', laps: 2 },
    { id: 'desert-mile', laps: 2 },
    { id: 'coastline', laps: 2 },
  ],
  humans: ['Ana'],
  bots: 3,
  botSkill: 'normal',
  rules: 'f1',
  weather: 'changeable',
  seed: 7,
  f1: allF1,
});

describe('Grand Prix and season', () => {
  it('sets up drivers, races and starting money', () => {
    const s = createChampionship(opts('season'));
    expect(s.drivers).toHaveLength(4);
    expect(s.drivers[0]).toMatchObject({ name: 'Ana', human: true, money: startingMoney, points: 0 });
    expect(s.drivers[1].profile).toBeDefined();
    expect(s.races).toHaveLength(3);
    expect(s.drivers.every((d) => d.deck.length === 0)).toBe(true);
    // A Grand Prix hands out a couple of upgrades.
    const gp = createChampionship(opts('gp'));
    expect(gp.drivers.every((d) => d.deck.length === 2)).toBe(true);
  });

  it('points, wins, prize money and standings', () => {
    const s = createChampionship(opts('season'));
    const [ana, b, c, d] = s.drivers;
    recordRace(s, [
      { name: b.name, place: 1 },
      { name: 'Ana', place: 2 },
      { name: c.name, place: 3 },
      { name: d.name, place: 0, out: true },
    ]);
    expect(b.points).toBe(25);
    expect(ana.points).toBe(18);
    expect(d.points).toBe(0);
    expect(b.wins).toBe(1);
    expect(ana.money).toBe(startingMoney + 80);
    expect(d.money).toBe(startingMoney + 15);
    expect(standings(s)[0]).toBe(b);
    expect(s.next).toBe(1);
    recordRace(s, [{ name: 'Ana', place: 1 }]);
    recordRace(s, [{ name: 'Ana', place: 1 }]);
    expect(isFinished(s)).toBe(true);
    expect(standings(s)[0]).toBe(ana);
  });

  it('the shop: buy, sell, full deck, not enough money', () => {
    const s = createChampionship(opts('season'));
    const ana = s.drivers[0];
    const offer = shopOffer(s, ana, allF1);
    expect(offer.length).toBe(4);
    expect(shopOffer(s, ana, allF1).map((u) => u.id)).toEqual(offer.map((u) => u.id)); // same offer when you look again
    const cheap = offer.reduce((a, b) => (a.price <= b.price ? a : b));
    expect(buy(ana, cheap.id)).toBeNull();
    expect(ana.deck).toEqual([cheap.id]);
    expect(ana.money).toBe(startingMoney - cheap.price);
    ana.money = 0;
    expect(buy(ana, cheap.id)).toMatch(/money/);
    sell(ana, 0);
    expect(ana.deck).toHaveLength(0);
    expect(ana.money).toBe(Math.floor(cheap.price / 2));
    ana.money = 9999;
    ana.deck = Array(maxDeckUpgrades).fill('turbo');
    expect(buy(ana, 'turbo')).toMatch(/full/);
  });

  it('better cards unlock as the season goes on', () => {
    const s = createChampionship(opts('season'));
    expect(unlockedTier(s)).toBe(1);
    expect(shopOffer(s, s.drivers[0], allF1).every((u) => upgradeById(u.id)!.tier === 1)).toBe(true);
    s.next = 1;
    expect(unlockedTier(s)).toBe(2);
    s.next = 2;
    expect(unlockedTier(s)).toBe(3);
  });

  it('bots buy cards with their prize money', () => {
    const s = createChampionship(opts('season'));
    for (const d of s.drivers) d.money = 200;
    botShopping(s, allF1, (d, offer) => new Bot(d.profile).chooseUpgrade(offer));
    expect(s.drivers.filter((d) => !d.human).every((d) => d.deck.length === 1)).toBe(true);
    expect(s.drivers[0].deck).toHaveLength(0);
  });

  it('a season survives being saved as JSON', () => {
    const s = createChampionship(opts('season'));
    recordRace(s, [{ name: 'Ana', place: 1 }]);
    const back = JSON.parse(JSON.stringify(s));
    expect(back).toEqual(s);
  });
});
