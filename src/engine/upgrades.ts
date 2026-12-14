import pool from '../data/cards/upgrades.json';
import type { F1Options } from './f1';
import type { Rng } from './random';

/**
 * Upgrade cards: special speed cards you add to your deck. Each one does
 * something extra when you play it (see `src/data/cards/upgrades.json`).
 */

export interface UpgradeEffects {
  payHeat?: number;
  cooldown?: number;
  limitBonus?: number;
  slipstreamBonus?: number;
  flips?: number;
  wearFactor?: number;
  ersCharge?: number;
  pitLimitBonus?: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  value: number;
  text: string;
  effects: UpgradeEffects;
  needs?: 'tires' | 'pits' | 'ers' | 'weather' | 'safetyCar';
  price: number;
  tier: number;
}

export const upgradePool: UpgradeDef[] = (pool as { cards: UpgradeDef[] }).cards;

export function upgradeById(id: string): UpgradeDef | undefined {
  return upgradePool.find((u) => u.id === id);
}

/** The upgrades that make sense with these rules (F1 cards need their rule on). */
export function availableUpgrades(f1: F1Options, maxTier = 3): UpgradeDef[] {
  return upgradePool.filter((u) => u.tier <= maxTier && (!u.needs || f1[u.needs]));
}

/** A random offer of `count` different upgrades. */
export function randomOffer(rng: Rng, f1: F1Options, count: number, maxTier = 3, exclude: string[] = []): UpgradeDef[] {
  return rng.shuffle(availableUpgrades(f1, maxTier).filter((u) => !exclude.includes(u.id))).slice(0, count);
}
