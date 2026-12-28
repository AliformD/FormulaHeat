import { Graphics, Text } from 'pixi.js';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';

/** Short help pages. Plain words, one idea per line. */
const pages: { title: string; lines: string[] }[] = [
  {
    title: 'The basics',
    lines: [
      'Each turn you pick a gear (1 to 4), then play that many cards.',
      'Add up the cards: that is your speed. Your car moves that many spaces.',
      'Shift 1 gear for free. Shift 2 gears for 1 Heat.',
      'Your hand has 7 cards. After your turn you draw back up to 7.',
      'The first car to finish the last lap wins.',
    ],
  },
  {
    title: 'Corners and Heat',
    lines: [
      'Every corner has a speed limit on a red sign.',
      'Too fast? Pay 1 Heat for each point over the limit.',
      'Heat comes from your engine. Paid Heat goes into your deck and clogs your hand.',
      'Can\'t pay? You SPIN OUT: back before the corner, gear 1, and Stress cards.',
      'Cool down: in gear 1 you send 3 Heat back to the engine, in gear 2 you send 1.',
    ],
  },
  {
    title: 'Extra moves',
    lines: [
      'Stress cards: flip cards from your deck until a speed card shows. That is its value.',
      'Boost: pay 1 Heat to flip for a speed card and add it to your speed.',
      'Slipstream: end next to a car or just behind one? Move 2 more spaces for free.',
      'Adrenaline: the car in last place gets +1 space (not +1 speed, so corners don\'t get harder) and +1 cooldown.',
      'Two cars fit side by side. If your space is full, you stop behind it.',
    ],
  },
  {
    title: 'Tires',
    lines: [
      'Soft tires add +4 to every corner limit, medium +2, hard +1.',
      'The bonus means no Heat up to printed speed + bonus. But every point over the PRINTED speed eats tire,',
      'and each extra point eats more than the last: using the whole soft bonus costs about a quarter of a new tire.',
      'Wear counts down from 100%. Worn tires lose their bonus. Under 5%: blowout!',
      'Soft tires can overtake: if your space is blocked and you are faster, you get past.',
      'Intermediate and wet tires cancel the rain penalty.',
    ],
  },
  {
    title: 'Pits, ERS and more',
    lines: [
      'Pit: turn on "Pit: YES". It stays on: you turn in when a move reaches the pit entry (extra spaces are lost).',
      'Pit limit 2: each point faster costs 1 Heat. Pick tires, then wait 1 turn in the pit box.',
      'Every car must pit at least once (or drops behind). Leaving the pits gives a boost: soft +3.',
      'ERS battery (10): charges each turn in low gears (gear 1 +3, gear 2 +1, gears 3-4 nothing). Right after a corner: 2 for +3 spaces.',
      'Weather: rain lowers corner limits (-2 light, -3 heavy). Rain tires cancel it. Snow stops the race.',
      'Rain comes in long spells. The weather report gives rough numbers (it can be a few rounds off). The radar, 2 rounds ahead, is exact.',
      'Crash (6+ over a limit) = out. A crash, or a blowout too far from the pits, brings out the safety car.',
      'Safety car: 2 to 6 rounds (secret, you get a warning the round before it goes in). No overtaking.',
      'The front row moves 2 a turn, everyone else up to 5. Decks shuffle, gear 1, batteries full, no tire wear.',
    ],
  },
  {
    title: 'Upgrade cards',
    lines: [
      'Teal cards are upgrades. They are speed cards that also do something extra when you play them.',
      'The text on the card says what. Some are trade-offs: Turbo is a 6 but costs 1 Heat.',
      'Before a race you pick 2 (set this on the race setup screen). They are shuffled into your deck.',
      'In season mode you buy more in the shop between races, so your deck grows.',
    ],
  },
];

export class HowToPlayScreen extends Screen {
  private page = 0;
  private readonly title: Text;
  private readonly body: Text;
  private readonly counter: Text;

  constructor() {
    super();
    const c = theme.colors;
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));
    const head = new Text({ text: 'How to play', style: { fontFamily: theme.font, fontSize: 30, fontWeight: '700', fill: c.textDim } });
    head.position.set(120, 60);
    this.title = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 60, fontWeight: '900', fill: c.accent } });
    this.title.position.set(120, 100);
    this.body = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 28, fill: c.text, lineHeight: 52, wordWrap: true, wordWrapWidth: 1300 } });
    this.body.position.set(120, 210);
    this.counter = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 22, fill: c.textDim } });
    this.counter.position.set(120, 780);
    this.addChild(head, this.title, this.body, this.counter);

    const prev = new Button({ label: 'Back', width: 180, height: 56, center: true, onClick: () => this.go(-1) });
    const next = new Button({ label: 'Next', width: 180, height: 56, center: true, primary: true, onClick: () => this.go(1) });
    const menu = new Button({ label: 'Main menu', width: 220, height: 56, center: true, onClick: () => this.game.show(new TitleScreen()) });
    prev.position.set(900, 770);
    next.position.set(1100, 770);
    menu.position.set(1300, 60);
    this.addChild(prev, next, menu);
    this.go(0);
  }

  private go(dir: number): void {
    this.page = Math.max(0, Math.min(pages.length - 1, this.page + dir));
    const p = pages[this.page];
    this.title.text = p.title;
    this.body.text = p.lines.map((l) => `•  ${l}`).join('\n');
    this.counter.text = `Page ${this.page + 1} of ${pages.length}`;
  }
}
