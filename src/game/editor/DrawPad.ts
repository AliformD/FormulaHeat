import { Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import type { Point } from '../draw/trackPath';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Stepper } from '../ui/Stepper';

/**
 * A big drawing area for "Draw a track": hold the mouse button and draw
 * one loop. Let go, and the drawing is turned into track pieces.
 */
export class DrawPad extends Container {
  private points: Point[] = [];
  private drawing = false;
  private readonly ink = new Graphics();
  private readonly hint: Text;
  private length = 60;
  private readonly area = { x: 60, y: 110, w: 1480, h: 650 };

  constructor(
    private readonly onDone: (points: Point[], targetSpaces: number) => boolean,
    private readonly onCancel: () => void,
  ) {
    super();
    const a = this.area;
    const shade = new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x05070a, alpha: 0.92 });
    shade.eventMode = 'static';
    const title = new Text({ text: 'Draw a track', style: { fontFamily: theme.font, fontSize: 40, fontWeight: '900', fill: theme.colors.text } });
    title.position.set(60, 28);
    this.hint = new Text({
      text: 'Hold the mouse button and draw one loop, the way the cars will drive. Let go near where you started.',
      style: { fontFamily: theme.font, fontSize: 20, fill: theme.colors.textDim },
    });
    this.hint.position.set(360, 44);
    const pad = new Graphics().roundRect(a.x, a.y, a.w, a.h, 16).fill(0x16241a).stroke({ width: 3, color: 0x2c333c });
    // A faint grid helps keep lines straight.
    const grid = new Graphics();
    for (let x = a.x + 40; x < a.x + a.w; x += 40) grid.moveTo(x, a.y + 4).lineTo(x, a.y + a.h - 4);
    for (let y = a.y + 40; y < a.y + a.h; y += 40) grid.moveTo(a.x + 4, y).lineTo(a.x + a.w - 4, y);
    grid.stroke({ width: 1, color: 0xffffff, alpha: 0.05 });
    pad.eventMode = 'static';
    pad.cursor = 'crosshair';
    this.addChild(shade, title, this.hint, pad, grid, this.ink);

    pad.on('pointerdown', (e: FederatedPointerEvent) => {
      this.drawing = true;
      this.points = [this.toLocal(e.global)];
      this.redraw();
    });
    pad.on('globalpointermove', (e: FederatedPointerEvent) => {
      if (!this.drawing) return;
      const p = this.toLocal(e.global);
      const last = this.points[this.points.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) < 4) return;
      this.points.push({ x: Math.max(a.x, Math.min(a.x + a.w, p.x)), y: Math.max(a.y, Math.min(a.y + a.h, p.y)) });
      this.redraw();
    });
    const finish = () => {
      if (!this.drawing) return;
      this.drawing = false;
      if (!this.onDone(this.points, this.length)) {
        this.hint.text = 'That drawing was too small or had no corners. Try a bigger loop!';
        this.hint.style.fill = 0xff8a80;
      }
    };
    pad.on('pointerup', finish);
    pad.on('pointerupoutside', finish);

    const size = new Stepper('Track length', [40, 50, 60, 70, 80], this.length, (n) => `${n} spaces`, (n) => (this.length = n), 460);
    size.position.set(60, 784);
    const clear = new Button({ label: 'Clear', width: 160, height: 56, center: true, onClick: () => {
      this.points = [];
      this.redraw();
    } });
    clear.position.set(1180, 784);
    const cancel = new Button({ label: 'Cancel', width: 180, height: 56, center: true, onClick: () => this.onCancel() });
    cancel.position.set(1360, 784);
    this.addChild(size, clear, cancel);
  }

  private redraw(): void {
    const g = this.ink.clear();
    if (this.points.length === 0) return;
    const [first, ...rest] = this.points;
    g.moveTo(first.x, first.y);
    for (const p of rest) g.lineTo(p.x, p.y);
    g.stroke({ width: 10, color: 0x4a525c, cap: 'round', join: 'round' });
    g.circle(first.x, first.y, 9).fill(theme.colors.accent);
    // Show the gap back to the start, which will be joined up.
    const last = this.points[this.points.length - 1];
    g.moveTo(last.x, last.y).lineTo(first.x, first.y).stroke({ width: 2, color: 0xffd23f, alpha: 0.6 });
  }
}
