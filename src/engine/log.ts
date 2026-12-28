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
  | { type: 'corner'; car: string; limit: number; speed: number; heatPaid: number; lineAt?: number; printed?: number }
  | { type: 'spinout'; car: string; limit: number; speed: number; stress: number; backTo: number; lane: number; lineAt?: number; heatPaid?: number }
  | { type: 'discard'; car: string; cards: string[] }
  | { type: 'reshuffle'; car: string; cards: number }
  | { type: 'lap'; car: string; lap: number; of: number }
  | { type: 'finish'; car: string; place: number; round: number }
  | { type: 'wear'; car: string; amount: number; left: number }
  | { type: 'blowout'; car: string; speed: number }
  | { type: 'limp'; car: string; to: number; lane: number }
  | { type: 'out'; car: string; reason: string }
  | { type: 'overtake'; car: string; to: number; lane: number }
  | { type: 'skip'; car: string; reason: string }
  | { type: 'tires'; car: string; compound: string }
  | { type: 'pitEntry'; car: string; to: number; speed: number }
  | { type: 'pitLimit'; car: string; speed: number; heatPaid: number }
  | { type: 'pitStop'; car: string; compound: string; refreshed: boolean; to: number; lane: number; crew?: 'great' | 'normal' | 'slow' | 'bad' }
  | { type: 'pitWait'; car: string }
  | { type: 'pitRejoin'; car: string; at: number; laneSpaces?: number }
  | { type: 'exitBoost'; car: string; spaces: number; to: number; lane: number }
  | { type: 'penalty'; car: string; reason: string }
  | { type: 'ers'; car: string; spent: number; spaces: number; from: number; to: number; lane: number; battery: number }
  | { type: 'ersCharge'; car: string; amount: number; battery: number }
  | { type: 'weather'; sector: number | null; state: string }
  | { type: 'raceStopped'; reason: string }
  | { type: 'crash'; car: string; speed: number; limit: number }
  | { type: 'incident'; kind: 'sc' | 'red'; rounds: number; speed: number }
  | { type: 'safetyCarOut' }
  | { type: 'safetyCarEnding' }
  | { type: 'bunch'; moves: { car: string; to: number; lane: number }[] }
  | { type: 'greenFlag' }
  | { type: 'redFlag' }
  | { type: 'upgrade'; car: string; name: string; text: string; got?: number }
  | { type: 'upgradesAdded'; car: string; names: string[] };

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
      return `${e.car} is last: adrenaline, +1 space (to ${sp(e.to)}, speed stays the same) and +1 cooldown.`;
    case 'cooldown':
      return `${e.car} cools down ${e.amount} Heat (back to the engine).`;
    case 'boost':
      return `${e.car} boosts (pays 1 Heat), flips ${e.flipped.join(', ')}: +${e.got}. Speed is now ${e.speed}, at space ${sp(e.to)}.`;
    case 'slipstream':
      return `${e.car} slipstreams, from space ${sp(e.from)} to ${sp(e.to)}.`;
    case 'corner':
    {
      const printed = e.printed ?? e.limit;
      const name = printed === e.limit ? `a ${printed} corner` : `a ${printed} corner (limit ${e.limit} with ${e.limit > printed ? 'tires/cards' : 'rain'})`;
      return e.heatPaid > 0 ? `${e.car} takes ${name} at speed ${e.speed}: pays ${e.heatPaid} Heat.` : `${e.car} takes ${name} at speed ${e.speed}: no Heat.`;
    }
    case 'spinout':
      return `SPIN OUT! ${e.car} takes a ${e.limit} corner at ${e.speed} and can't pay the Heat${e.heatPaid ? ` (loses all ${e.heatPaid} Heat left)` : ''}. Back to space ${sp(e.backTo)}, gear 1, +${e.stress} Stress.`;
    case 'discard':
      return `${e.car} discards ${e.cards.join(', ')}.`;
    case 'reshuffle':
      return `${e.car}'s deck ran out: shuffles ${e.cards} discarded cards into a new deck.`;
    case 'lap':
      return `${e.car} starts lap ${e.lap} of ${e.of}.`;
    case 'finish':
      return `🏁 ${e.car} finishes in place ${e.place}!`;
    case 'wear':
      return `${e.car}'s tires wear ${Math.round(e.amount)}% (${Math.max(0, Math.round(e.left))}% left).`;
    case 'blowout':
      return `💥 BLOWOUT! ${e.car}'s tires are gone.`;
    case 'limp':
      return `${e.car} limps into the pits.`;
    case 'out':
      return `${e.car} is out of the race (${e.reason}).`;
    case 'overtake':
      return `${e.car} is faster on soft tires and squeezes past to space ${sp(e.to)}!`;
    case 'skip':
      return `${e.car} misses this turn (${e.reason}).`;
    case 'tires':
      return `${e.car} is on ${e.compound} tires.`;
    case 'pitEntry':
      return `${e.car} turns into the pit lane.`;
    case 'pitLimit':
      return e.heatPaid > 0 ? `${e.car} enters the pits at speed ${e.speed}: over the pit limit, pays ${e.heatPaid} Heat.` : `${e.car} enters the pits at the speed limit.`;
    case 'pitStop':
      return `🔧 ${e.car} pits: new ${e.compound} tires${e.refreshed ? ' and a fresh deck' : ''}.${e.crew === 'great' ? ' Great stop!' : e.crew === 'slow' ? ' Slow stop.' : e.crew === 'bad' ? ' Bad stop: a wheel nut got stuck!' : ''} Waits in the pit box for one turn.`;
    case 'pitWait':
      return `${e.car} waits in the pit box.`;
    case 'pitRejoin':
      return e.laneSpaces ? `${e.car} drives down the pit lane (${e.laneSpaces} spaces of the move) and back onto the track.` : `${e.car} drives out of the pit lane.`;
    case 'exitBoost':
      return `${e.car} gets a pit exit boost: +${e.spaces} spaces.`;
    case 'ers':
      return `⚡ ${e.car} deploys ERS: ${e.spent} battery for +${e.spaces} spaces (${e.battery} left).`;
    case 'ersCharge':
      return `🔋 ${e.car} charges the battery +${e.amount} (now ${e.battery}).`;
    case 'weather':
      return `${e.state === 'dry' ? '☀' : e.state === 'snow' ? '❄' : '🌧'} ${e.sector === null ? 'The whole track' : `Sector ${e.sector + 1}`}: ${e.state === 'light' ? 'light rain' : e.state === 'heavy' ? 'heavy rain' : e.state === 'dry' ? 'drying out' : 'snow'}.`;
    case 'raceStopped':
      return `🚩 Race stopped: ${e.reason}. The order now is the result.`;
    case 'crash':
      return `💥 ${e.car} crashes at speed ${e.speed} (limit ${e.limit}) and is out!`;
    case 'incident':
      return e.kind === 'sc'
        ? '🚨 Safety car! It comes out next round.'
        : '🟥 Red flag! The race stops and restarts with everyone lined up.';
    case 'safetyCarOut':
      return '🚨 Safety car out: no overtaking. The front row moves 2 a turn, everyone else up to 5. Decks reshuffled, gear 1, batteries full, no tire wear.';
    case 'safetyCarEnding':
      return '🟨 Safety car in this lap: racing starts again next round!';
    case 'bunch':
      return '';
    case 'upgrade':
      return `✨ ${e.car} plays ${e.name}: ${e.text}${e.got !== undefined ? ` (found ${e.got})` : ''}`;
    case 'upgradesAdded':
      return `${e.car} adds ${e.names.join(', ')} to the deck.`;
    case 'redFlag':
      return '🟥 Red flag restart: everyone lines up, gear 1, engines cooled, fresh tires.';
    case 'greenFlag':
      return '🟩 Green flag: racing again!';
    case 'penalty':
      return `⚠ ${e.car} gets a penalty: ${e.reason}.`;
  }
}
