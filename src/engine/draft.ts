import type { F1Options } from './f1';
import type { Rng } from './random';
import { availableUpgrades, type UpgradeDef } from './upgrades';

/**
 * The upgrade draft: a "tableau" of upgrade cards is laid out face up, and
 * the racers take turns picking one card each, in a snake order:
 * 1, 2, 3, 4, then 4, 3, 2, 1, then 1, 2, 3, 4 again... So whoever picks
 * last in one round picks first in the next, which keeps it fair.
 */

export interface DraftSlot {
  /** Position on the table (0 = first). */
  slot: number;
  card: UpgradeDef;
  /** Who took it (undefined = still on the table). */
  takenBy?: string;
}

/** Pick order for a snake draft: forward, backward, forward... */
export function snakeOrder(pickers: readonly string[], rounds: number): string[] {
  const out: string[] = [];
  for (let r = 0; r < rounds; r++) out.push(...(r % 2 === 0 ? pickers : [...pickers].reverse()));
  return out;
}

/**
 * Lay out the cards: everyone's picks plus a few spare, so the last
 * picker still has a choice. With few kinds of card, some appear twice.
 */
export function makeTableau(rng: Rng, f1: F1Options, size: number, maxTier = 3): UpgradeDef[] {
  const pool = availableUpgrades(f1, maxTier);
  if (pool.length === 0) return [];
  const out: UpgradeDef[] = [];
  while (out.length < size) out.push(...rng.shuffle(pool));
  return out.slice(0, size);
}

export class Draft {
  readonly table: DraftSlot[];
  readonly order: string[];
  /** How many picks have been made. */
  turn = 0;
  readonly picks: Record<string, string[]> = {};

  /**
   * @param pickers who picks, in the order of the first round
   * @param rounds how many cards each racer gets
   * @param extra spare cards on the table
   */
  constructor(rng: Rng, f1: F1Options, pickers: readonly string[], rounds: number, extra = 3, maxTier = 3) {
    this.order = snakeOrder(pickers, rounds);
    this.table = makeTableau(rng, f1, this.order.length + extra, maxTier).map((card, slot) => ({ slot, card }));
    for (const p of pickers) this.picks[p] = [];
  }

  get done(): boolean {
    return this.turn >= this.order.length || this.available.length === 0;
  }

  /** Whose pick it is (null when the draft is over). */
  get current(): string | null {
    return this.done ? null : this.order[this.turn];
  }

  /** Which pick round we are in (1 = first). */
  get round(): number {
    const pickers = Object.keys(this.picks).length || 1;
    return Math.floor(this.turn / pickers) + 1;
  }

  get available(): DraftSlot[] {
    return this.table.filter((s) => !s.takenBy);
  }

  /** The current picker takes the card in this slot. */
  pick(slot: number): DraftSlot {
    const who = this.current;
    const s = this.table[slot];
    if (!who) throw new Error('The draft is over.');
    if (!s || s.takenBy) throw new Error(`Slot ${slot} is not on the table.`);
    s.takenBy = who;
    this.picks[who].push(s.card.id);
    this.turn++;
    return s;
  }
}
