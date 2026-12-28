import { Container, Graphics, Text } from 'pixi.js';
import { tween } from '../anim/tween';
import { sound } from '../audio/sound';
import { theme } from '../theme';
import { Button } from '../ui/Button';

/**
 * The tutorial coach: a friendly box with a tip, shown once per topic.
 * The race waits until you press "Got it", so you can read in peace.
 */
export const coachTips = {
  welcome: ['Welcome to your first race!', 'You drive the orange car (the one with the glow). The race is 2 laps against 3 bots. First over the line wins. I will pop up with tips as things happen.'],
  tires: ['Tires', 'Pick your starting tires. Soft tires let you take corners 4 faster, but wear out fast. Hard tires only +1, but last. Medium is in between. Try Medium for now.'],
  plan: ['Your turn: gear and cards', 'First pick a gear (1 to 4) on the gear tiles and press Lock gear. Each tile shows what that gear gives you: cards to play, cooldown, ERS charge. Then click that many cards in your hand: your speed is the cards added up. Press Go. You can shift 1 gear up or down for free.'],
  corners: ['Watch the corners', 'Each corner has a speed sign (the number in the red circle). Go through faster than that and you pay the difference in Heat from your engine. The playmat shows a preview of where you will end up.'],
  heat: ['Heat and cooling', 'Heat cards clog your hand: they are worth nothing. Low gears cool your engine: in gear 1 you put 3 Heat back, in gear 2 you put 1 back. Run out of engine Heat in a corner and you spin!'],
  cornerHeat: ['You paid Heat', 'You took that corner too fast, so Heat cards went into your discard pile. They will come back in your hand later. Slow down a little before tight corners.'],
  boost: ['Boost', 'Pay 1 Heat to flip cards until a speed card comes up, and add it to your speed. Great on long straights, risky right before a corner.'],
  slipstream: ['Slipstream', 'You are right behind (or next to) another car. Take 2 free spaces! It does not count as speed for corners, but it can still carry you into one.'],
  ers: ['ERS battery', 'Your battery charges in low gears: gear 1 charges the most, gear 2 a little, gears 3 and 4 not at all. Spend it for extra spaces: cheap right after a corner, dearer elsewhere. Like slipstream, it does not count as speed for corners.'],
  pit: ['Pit stop coming up', 'You must stop once in the pits this race. Turn on "Pit: YES" on the playmat. It stays on, and your car turns into the pits on the first move that reaches the pit entry. The pit entry has a speed limit of 2, like a corner, so slow down first.'],
  pitstop: ['In the pits', 'Pick fresh tires. You can also shuffle your discard pile back into your deck. Then your car waits in its pit box for one whole turn. The turn after, you play cards again: the first spaces of that move are spent driving down the pit lane. The crew is usually quick, but now and then they have a great (or a slow) stop.'],
  discard: ['End of your turn', 'The game asks: throw away cards? Say yes to pick cards you do not want (not Heat or Stress), or no to keep them all. Then you draw back up to 7 cards. Tip: keep high cards for the straights.'],
  spin: ['Spin out!', 'Not enough Heat left to pay for that corner, so you spun: back before the corner, gear 1, and Stress cards in your hand. Keep some Heat in the engine for the corners.'],
  adrenaline: ['Adrenaline', 'The car in last place gets +1 space (it does not count as speed in corners) and +1 cooldown. It helps you catch up.'],
  finish: ['Well done!', 'You finished your first race. Try a single race next, with more bots, weather and upgrade cards. Have fun!'],
} as const;

export type CoachTopic = keyof typeof coachTips;

export class Coach extends Container {
  private readonly seen = new Set<CoachTopic>();

  constructor(private readonly centerX: number, private readonly topY: number) {
    super();
  }

  has(topic: CoachTopic): boolean {
    return this.seen.has(topic);
  }

  /** Show a tip (once per topic) and wait for "Got it". */
  async tip(topic: CoachTopic): Promise<void> {
    if (this.seen.has(topic)) return;
    this.seen.add(topic);
    const [title, text] = coachTips[topic];
    const box = new Container();
    const w = 760;
    const body = new Text({ text, style: { fontFamily: theme.font, fontSize: 22, fill: 0x1b1b1b, wordWrap: true, wordWrapWidth: w - 150, lineHeight: 30 } });
    const h = Math.max(150, body.height + 110);
    const bg = new Graphics().roundRect(0, 0, w, h, 18).fill(0xfff4c2).stroke({ width: 4, color: 0xf5c518 });
    const face = new Graphics().circle(56, 58, 36).fill(theme.colors.accent);
    const faceText = new Text({ text: '🏁', style: { fontSize: 34 } });
    faceText.anchor.set(0.5);
    faceText.position.set(56, 58);
    const head = new Text({ text: title, style: { fontFamily: theme.font, fontSize: 28, fontWeight: '900', fill: 0x1b1b1b } });
    head.position.set(110, 18);
    body.position.set(110, 58);
    box.addChild(bg, face, faceText, head, body);
    box.position.set(this.centerX - w / 2, this.topY);
    this.addChild(box);
    sound.play('click');
    box.alpha = 0;
    await tween(200, (t) => (box.alpha = t));
    await new Promise<void>((resolve) => {
      const ok = new Button({ label: 'Got it', width: 150, height: 46, fontSize: 20, center: true, primary: true, onClick: () => resolve() });
      ok.position.set(w - 170, h - 60);
      box.addChild(ok);
    });
    box.destroy({ children: true });
  }
}
