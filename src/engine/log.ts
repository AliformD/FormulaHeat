/**
 * The race log.
 *
 * Everything that happens in the race is saved as an "event": a small
 * object that says what happened. The screen can animate these later.
 * For now they turn into lines of text you can read.
 *
 * `type RaceEvent = A | B | C` means "a RaceEvent is one of these shapes".
 * The `type` field tells you which one. A bit like a C# base class with
 * several subclasses, where you switch on the subclass.
 */

export type RaceEvent =
  | { type: 'round'; round: number }
  | { type: 'plan'; car: string; fromGear: number; gear: number; shiftHeat: number; cards: string[] }
  | { type: 'stress'; car: string; flipped: string[]; got: number }
  | { type: 'move'; car: string; speed: number; from: number; to: number; lane: number; blocked: boolean }
  | { type: 'adrenaline'; car: string; to: number; lane: number }
  | { type: 'cooldown'; car: string; amount: number }
  | { type: 'boost'; car: string; flipped: string[]; got: number; speed: number; to: number; lane: number }
  | { type: 'slipstream'; car: string; from: number; to: number; lane: number }
  | { type: 'corner'; car: string; limit: number; speed: number; heatPaid: number }
  | { type: 'spinout'; car: string; limit: number; speed: number; stress: number; backTo: number; lane: number }
  | { type: 'discard'; car: string; cards: string[] }
  | { type: 'reshuffle'; car: string; cards: number }
  | { type: 'lap'; car: string; lap: number; of: number }
  | { type: 'finish'; car: string; place: number; round: number };

/** Turns one event into a line of plain English. Returns '' for events that don't need a line. */
export function describeEvent(e: RaceEvent, spacesPerLap: number): string {
  // Events keep race distance. Players think in space numbers (0 to spaces-1).
  const sp = (distance: number): number => ((distance % spacesPerLap) + spacesPerLap) % spacesPerLap;
  switch (e.type) {
    case 'round':
      return `Round ${e.round}`;
    case 'plan': {
      const shift =
        e.gear === e.fromGear
          ? `stays in gear ${e.gear}`
          : `shifts ${e.gear > e.fromGear ? 'up' : 'down'} to gear ${e.gear}` +
            (e.shiftHeat > 0 ? ` (2 gears, pays ${e.shiftHeat} Heat)` : '');
      return `${e.car} ${shift} and plays ${e.cards.join(' + ')}.`;
    }
    case 'stress':
      return `${e.car}'s Stress card flips ${e.flipped.join(', ')}: counts as ${e.got}.`;
    case 'move':
      return `${e.car} moves at speed ${e.speed}, from space ${sp(e.from)} to ${sp(e.to)}.` + (e.blocked ? ' (Blocked, stops behind.)' : '');
    case 'adrenaline':
      return `${e.car} is at the back: adrenaline, +1 space (to ${sp(e.to)}) and +1 cooldown.`;
    case 'cooldown':
      return `${e.car} cools down ${e.amount} Heat (back to the engine).`;
    case 'boost':
      return `${e.car} boosts (pays 1 Heat), flips ${e.flipped.join(', ')}: +${e.got}. Speed is now ${e.speed}, at space ${sp(e.to)}.`;
    case 'slipstream':
      return `${e.car} slipstreams, from space ${sp(e.from)} to ${sp(e.to)}.`;
    case 'corner':
      return e.heatPaid > 0
        ? `${e.car} takes a ${e.limit} corner at ${e.speed}: pays ${e.heatPaid} Heat.`
        : `${e.car} takes a ${e.limit} corner at ${e.speed}: safe.`;
    case 'spinout':
      return `SPIN OUT! ${e.car} takes a ${e.limit} corner at ${e.speed} and can't pay the Heat. Back to space ${sp(e.backTo)}, gear 1, +${e.stress} Stress.`;
    case 'discard':
      return `${e.car} discards ${e.cards.join(', ')}.`;
    case 'reshuffle':
      return `${e.car}'s deck ran out: shuffles ${e.cards} discarded cards into a new deck.`;
    case 'lap':
      return `${e.car} starts lap ${e.lap} of ${e.of}.`;
    case 'finish':
      return `🏁 ${e.car} finishes in place ${e.place}!`;
  }
}
