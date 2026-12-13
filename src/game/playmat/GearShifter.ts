import { Container, Graphics, Text } from 'pixi.js';
import { ease, tween } from '../anim/tween';
import { theme } from '../theme';
import { sound } from '../audio/sound';

/** Where each gear sits in the H-shaped gate. */
const SPOTS: Record<number, { x: number; y: number }> = {
  1: { x: -30, y: -46 },
  2: { x: -30, y: 46 },
  3: { x: 30, y: -46 },
  4: { x: 30, y: 46 },
};

/** A gear stick in an H gate. Click a gear to pick it. The knob slides there. */
export class GearShifter extends Container {
  private readonly knob = new Container();
  private readonly spotMarks = new Map<number, Graphics>();
  private gear = 1;
  /** Called when the player clicks a gear. */
  onPick: ((gear: number) => void) | null = null;

  constructor() {
    super();
    const plate = new Graphics();
    plate.roundRect(-62, -84, 124, 168, 16).fill(0x14181d).stroke({ width: 2, color: 0x2c333c });
    // The H gate.
    plate.moveTo(-30, -46).lineTo(-30, 46).moveTo(30, -46).lineTo(30, 46).moveTo(-30, 0).lineTo(30, 0);
    plate.stroke({ width: 10, color: 0x0a0c0f, cap: 'round' });
    this.addChild(plate);

    for (let g = 1; g <= 4; g++) {
      const spot = SPOTS[g];
      const mark = new Graphics();
      mark.circle(0, 0, 20).fill({ color: 0xffffff, alpha: 0.001 });
      mark.position.set(spot.x, spot.y);
      mark.eventMode = 'static';
      mark.cursor = 'pointer';
      mark.on('pointertap', () => this.onPick?.(g));
      const num = new Text({ text: String(g), style: { fontFamily: theme.font, fontSize: 15, fontWeight: '700', fill: theme.colors.textDim } });
      num.anchor.set(0.5);
      num.position.set(spot.x + (spot.x < 0 ? -20 : 20), spot.y);
      this.spotMarks.set(g, mark);
      this.addChild(mark, num);
    }

    const k = new Graphics();
    k.circle(0, 0, 17).fill(theme.colors.accent);
    k.circle(-4, -5, 6).fill({ color: 0xffffff, alpha: 0.35 });
    const kt = new Text({ text: '1', style: { fontFamily: theme.font, fontSize: 18, fontWeight: '900', fill: 0xffffff } });
    kt.anchor.set(0.5);
    this.knob.addChild(k, kt);
    this.knob.position.set(SPOTS[1].x, SPOTS[1].y);
    this.addChild(this.knob);

    const title = new Text({ text: 'GEAR', style: { fontFamily: theme.font, fontSize: 14, fontWeight: '700', fill: theme.colors.textDim, letterSpacing: 2 } });
    title.anchor.set(0.5);
    title.position.set(0, -100);
    this.addChild(title);
  }

  /** Which gears can be picked right now (others are dimmed). Empty = none. */
  setAllowed(gears: number[], heatCost: Map<number, number>): void {
    for (const [g, mark] of this.spotMarks) {
      mark.clear();
      const ok = gears.includes(g);
      mark.circle(0, 0, 20).fill({ color: ok ? (heatCost.get(g) ? 0xff5a1f : 0x2ec27e) : 0xffffff, alpha: ok ? 0.25 : 0.001 });
      mark.cursor = ok ? 'pointer' : 'default';
    }
  }

  async moveTo(gear: number, animate = true): Promise<void> {
    if (gear === this.gear && animate) return;
    const from = SPOTS[this.gear];
    const to = SPOTS[gear];
    this.gear = gear;
    (this.knob.children[1] as Text).text = String(gear);
    if (!animate) {
      this.knob.position.set(to.x, to.y);
      return;
    }
    sound.play('gear');
    // Through the middle of the gate, like a real gear stick.
    await tween(110, (t) => this.knob.position.set(from.x, from.y + (0 - from.y) * t), ease.in);
    await tween(90, (t) => this.knob.position.set(from.x + (to.x - from.x) * t, 0), ease.linear);
    await tween(130, (t) => this.knob.position.set(to.x, to.y * t), ease.out);
  }
}
