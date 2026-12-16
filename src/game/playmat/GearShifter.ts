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
    // A brushed-metal plate with a bevel and a carbon-look inner panel.
    plate.roundRect(-64, -86, 128, 172, 18).fill(0x0c0f13);
    plate.roundRect(-62, -84, 124, 168, 16).fill(0x1c2229).stroke({ width: 2, color: 0x3a434e });
    plate.roundRect(-54, -76, 108, 152, 12).fill(0x151a20);
    for (let y = -70; y < 72; y += 8) plate.rect(-52, y, 104, 3).fill({ color: 0xffffff, alpha: 0.025 });
    // Screws in the corners.
    for (const [x, y] of [[-52, -74], [52, -74], [-52, 74], [52, 74]]) plate.circle(x, y, 3).fill(0x5a6370).circle(x, y, 1).fill(0x23292f);
    // The H gate: a deep slot with a soft highlight.
    plate.moveTo(-30, -46).lineTo(-30, 46).moveTo(30, -46).lineTo(30, 46).moveTo(-30, 0).lineTo(30, 0);
    plate.stroke({ width: 14, color: 0x05070a, cap: 'round' });
    plate.moveTo(-30, -46).lineTo(-30, 46).moveTo(30, -46).lineTo(30, 46).moveTo(-30, 0).lineTo(30, 0);
    plate.stroke({ width: 2, color: 0x2f3740, cap: 'round' });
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
    // Chrome ring, orange top, shine.
    k.circle(1, 3, 19).fill({ color: 0x000000, alpha: 0.45 });
    k.circle(0, 0, 19).fill(0xc9d1da);
    k.circle(0, 0, 16).fill(theme.colors.accent);
    k.circle(0, 0, 16).stroke({ width: 2, color: 0xffb08a, alpha: 0.6 });
    k.ellipse(-4, -7, 8, 4).fill({ color: 0xffffff, alpha: 0.4 });
    const kt = new Text({ text: '1', style: { fontFamily: theme.font, fontSize: 18, fontWeight: '900', fill: 0xffffff } });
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
