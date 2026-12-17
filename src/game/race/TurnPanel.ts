import { Container, Graphics, Text } from 'pixi.js';
import type { RaceEvent } from '../../engine/log';
import { theme } from '../theme';

/**
 * Top right of the race screen: the turn that is happening right now, step
 * by step, for players and bots alike. Each step (gear and cards, move,
 * cooldown, boost, slipstream, ERS, every corner check, discard) gets a
 * line as it happens, so you can follow what a car did and why.
 */
export class TurnPanel extends Container {
  private readonly bg = new Graphics();
  private readonly title: Text;
  private readonly gearText: Text;
  private readonly body: Text;
  private lines: string[] = [];
  private car = '';

  constructor(
    private readonly w: number,
    private readonly h: number,
  ) {
    super();
    this.bg.roundRect(0, 0, w, h, 12).fill({ color: theme.colors.panel, alpha: 0.88 });
    this.title = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 19, fontWeight: '900', fill: theme.colors.text } });
    this.title.position.set(14, 8);
    this.gearText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 16, fontWeight: '900', fill: 0x0b0e12 } });
    this.body = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 15, fill: theme.colors.text, lineHeight: 19, wordWrap: true, wordWrapWidth: w - 28 } });
    this.body.position.set(14, 38);
    this.addChild(this.bg, this.title, this.gearText, this.body);
  }

  /** A new car's turn starts. */
  start(name: string, color: number, gear: number, human: boolean): void {
    this.car = name;
    this.lines = [];
    this.title.text = `${name}${human ? '  (you)' : ''}`;
    this.title.style.fill = color;
    this.setGear(gear);
    this.body.text = human ? 'Your turn: pick a gear and your cards.' : 'Thinking…';
  }

  private setGear(gear: number): void {
    this.gearText.text = `GEAR ${gear}`;
    this.bg.clear().roundRect(0, 0, this.w, this.h, 12).fill({ color: theme.colors.panel, alpha: 0.88 });
    const gw = this.gearText.width + 16;
    this.bg.roundRect(this.w - gw - 12, 9, gw, 24, 6).fill(theme.colors.accent);
    this.gearText.position.set(this.w - gw - 4, 11);
  }

  /** Add a line for an event of the car whose turn it is. */
  add(event: RaceEvent): void {
    if (!('car' in event) || event.car !== this.car) return;
    if (event.type === 'plan') this.setGear(event.gear);
    const line = turnStep(event);
    if (!line) return;
    this.lines.push(line);
    // Keep the newest lines that fit.
    const maxLines = Math.floor((this.h - 44) / 19);
    const shown = this.lines.slice(-maxLines);
    this.body.text = shown.map((l, i) => `${this.lines.length - shown.length + i + 1}. ${l}`).join('\n');
  }
}

/** One short step of a turn, without the car's name. '' = not worth a line. */
export function turnStep(e: RaceEvent): string {
  switch (e.type) {
    case 'plan': {
      const shift = e.gear === e.fromGear ? `Gear ${e.gear}` : `Gear ${e.fromGear} → ${e.gear}${e.shiftHeat > 0 ? ` (pays ${e.shiftHeat} Heat)` : ''}`;
      return `${shift}, plays ${e.cards.join(' + ')}`;
    }
    case 'stress':
      return `Stress card flips ${e.flipped.join(', ')}: counts as ${e.got}`;
    case 'move':
      return `Speed ${e.speed}: moves ${e.to - e.from} space${e.to - e.from === 1 ? '' : 's'}${e.blocked ? ' (blocked, stops behind)' : ''}`;
    case 'adrenaline':
      return 'Adrenaline (last place): +1 space (speed stays the same), +1 cooldown';
    case 'cooldown':
      return `Cooldown: ${e.amount} Heat from hand back to the engine`;
    case 'boost':
      return `Boost (1 Heat): +${e.got}, speed now ${e.speed}`;
    case 'slipstream':
      return `Slipstream: +${e.to - e.from} spaces (speed stays the same)`;
    case 'ers':
      return `ERS: ${e.spent} battery → +${e.spaces} spaces (speed stays the same)`;
    case 'ersCharge':
      return `Battery +${e.amount} (now ${e.battery})`;
    case 'corner': {
      const printed = e.printed ?? e.limit;
      const extra = e.limit - printed;
      const limit = extra === 0 ? `${printed}` : `${printed} ${extra > 0 ? '+' : '−'} ${Math.abs(extra)} = ${e.limit}`;
      return e.heatPaid > 0 ? `Corner ${limit}: speed ${e.speed} → pays ${e.heatPaid} Heat` : `Corner ${limit}: speed ${e.speed} → OK, no Heat`;
    }
    case 'wear':
      // Small wear is normal. Big wear means the car went well over the printed speed.
      return e.amount >= 4 ? `Tires: −${Math.round(e.amount)}% wear for going over the printed speed (${Math.max(0, Math.round(e.left))}% left)` : '';
    case 'spinout':
      return `SPIN OUT: speed ${e.speed} at a ${e.limit} corner, not enough Heat${e.heatPaid ? ` (loses all ${e.heatPaid} Heat left)` : ''}`;
    case 'crash':
      return `CRASH at speed ${e.speed} (limit ${e.limit}): out`;
    case 'discard':
      return `Discards ${e.cards.join(', ')}`;
    case 'overtake':
      return 'Soft tires: squeezes past!';
    case 'exitBoost':
      return `Pit exit boost: +${e.spaces} spaces`;
    case 'pitEntry':
      return 'Turns into the pit lane';
    case 'pitLimit':
      return e.heatPaid > 0 ? `Pit limit: pays ${e.heatPaid} Heat` : 'Enters the pits at the limit';
    case 'pitStop':
      return `Pit stop: ${e.compound} tires${e.refreshed ? ', fresh deck' : ''}${e.crew && e.crew !== 'normal' ? ` (${e.crew} stop)` : ''}. Waits 1 turn`;
    case 'pitWait':
      return 'Waits in the pit box (no moving this turn)';
    case 'pitRejoin':
      return e.laneSpaces ? `Drives down the pit lane (uses ${e.laneSpaces} spaces) and out` : 'Drives out of the pit lane';
    case 'upgrade':
      return `Plays ${e.name}: ${e.text}`;
    case 'blowout':
      return 'BLOWOUT!';
    case 'reshuffle':
      return `Deck ran out: shuffles ${e.cards} cards back in`;
    case 'skip':
      return `Misses this turn (${e.reason})`;
    default:
      return '';
  }
}
