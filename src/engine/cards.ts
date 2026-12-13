import { upgradeById } from './upgrades';
/**
 * Cards.
 *
 * Every card is a small object with an id, a kind, and a value.
 * Like a C# class with three fields:
 *   class Card { int Id; CardKind Kind; int Value; }
 */

/**
 * The kinds of card.
 * - speed:   the basic speed cards, 1 to 4.
 * - upgrade: extra speed cards from the starting upgrades (the 0 and the 5).
 * - heat:    Heat cards. They can't be played. Get rid of them with cooldown.
 * - stress:  Stress cards. When played, flip cards from your deck until a speed card shows.
 */
export type CardKind = 'speed' | 'upgrade' | 'heat' | 'stress';

export interface Card {
  /** A number that is different for every card in the race. Lets us tell two "3" cards apart. */
  readonly id: number;
  readonly kind: CardKind;
  /** How far the card moves you. Heat and Stress cards have 0 here. */
  readonly value: number;
  /** For special upgrade cards: the upgrade's id (see upgrades.ts). */
  readonly special?: string;
}

/** One line of a deck list in the rules file, like "three speed 2 cards". */
export interface DeckEntry {
  kind: CardKind;
  value: number;
  count: number;
}

/** Hands out card ids, so no two cards share one. */
export class CardMaker {
  private nextId = 1;

  make(kind: CardKind, value = 0, special?: string): Card {
    return special ? { id: this.nextId++, kind, value, special } : { id: this.nextId++, kind, value };
  }

  makeMany(entries: readonly DeckEntry[]): Card[] {
    const cards: Card[] = [];
    for (const entry of entries) {
      for (let i = 0; i < entry.count; i++) cards.push(this.make(entry.kind, entry.value));
    }
    return cards;
  }
}

/** Can this card be played from your hand? Heat cards can't. */
export function isPlayable(card: Card): boolean {
  return card.kind !== 'heat';
}

/** Can this card be thrown away in the discard step? Heat and Stress cards can't. */
export function isDiscardable(card: Card): boolean {
  return card.kind !== 'heat' && card.kind !== 'stress';
}

/** Is this card what Stress and Boost flip for? Only the basic speed cards (1 to 4) count. */
export function isFlipTarget(card: Card): boolean {
  return card.kind === 'speed';
}

/** A short name for a card, used in the race log. Example: "3", "Heat", "Stress". */
export function cardName(card: Card): string {
  switch (card.kind) {
    case 'speed':
    case 'upgrade':
      return card.special ? `${upgradeById(card.special)?.name ?? card.special} (${card.value})` : String(card.value);
    case 'heat':
      return 'Heat';
    case 'stress':
      return 'Stress';
  }
}
