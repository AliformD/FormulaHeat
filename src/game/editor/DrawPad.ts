import { Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import { trackSpaces } from '../../engine/trackEditor';
import type { TrackFile } from '../../engine/trackFile';
import { buildGeometry, sampleAt, SPACE_LENGTH } from '../draw/trackGeometry';
import type { Point } from '../draw/trackPath';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { isClosed } from './layout';
import { sketchSpaces, sketchToTrack } from './sketch';

/** One square of the grid = one track space, in screen pixels. */
export const DRAW_GRID = 36;

/**
 * A big drawing area for "Draw a track": hold the mouse button and draw
 * one loop. The grid behind it is to scale: one square is one track space,
 * so a straight 10 squares long becomes a 10-space straight.
 *
 * Let go, and you see the track the game made from it on top of your
 * drawing. Keep it, or draw again.
 */
export class DrawPad extends Container {
  private points: Point[] = [];
  private drawing = false;
  private made: TrackFile | null = null;
  private readonly ink = new Graphics();
  private readonly result = new Graphics();
  private readonly labels = new Container();
  private readonly hint: Text;
  private readonly counter: Text;
  private readonly use: Button;
  private readonly area = { x: 60, y: 110, w: 1476, h: 648 };

  constructor(
    private readonly onAccept: (track: TrackFile) => void,
    private readonly onCancel: () => void,
  ) {
    super();
    const a = this.area;
    const shade = new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x05070a, alpha: 0.92 });
    shade.eventMode = 'static';
    const title = new Text({ text: 'Draw a track', style: { fontFamily: theme.font, fontSize: 40, fontWeight: '900', fill: theme.colors.text } });
    title.position.set(60, 22);
    this.hint = new Text({
      text: 'One square = one space. Hold the mouse button and draw one loop the way the cars drive.\nTight corners (1 square round) are slow, wide ones (4-5 squares round) are fast.',
      style: { fontFamily: theme.font, fontSize: 19, fill: theme.colors.textDim, lineHeight: 25 },
    });
    this.hint.position.set(330, 26);
    const pad = new Graphics().roundRect(a.x, a.y, a.w, a.h, 16).fill(0x16241a).stroke({ width: 3, color: 0x2c333c });
    // The grid is to scale. Every 5th line is brighter, to make counting easy.
    const grid = new Graphics();
    const cols = Math.floor(a.w / DRAW_GRID);
    const rows = Math.floor(a.h / DRAW_GRID);
    for (let i = 1; i < cols; i++) {
      const x = a.x + i * DRAW_GRID;
      grid.moveTo(x, a.y + 4).lineTo(x, a.y + a.h - 4).stroke({ width: 1, color: 0xffffff, alpha: i % 5 === 0 ? 0.16 : 0.06 });
    }
    for (let j = 1; j < rows; j++) {
      const y = a.y + j * DRAW_GRID;
      grid.moveTo(a.x + 4, y).lineTo(a.x + a.w - 4, y).stroke({ width: 1, color: 0xffffff, alpha: j % 5 === 0 ? 0.16 : 0.06 });
    }
    // A little key: what 5 spaces look like.
    const key = new Graphics();
    key.moveTo(a.x + 14, a.y + a.h - 14).lineTo(a.x + 14 + DRAW_GRID * 5, a.y + a.h - 14).stroke({ width: 4, color: 0xffd23f });
    const keyText = new Text({ text: '5 spaces', style: { fontFamily: theme.font, fontSize: 15, fontWeight: '700', fill: 0xffd23f } });
    keyText.position.set(a.x + 22 + DRAW_GRID * 5, a.y + a.h - 24);
    pad.eventMode = 'static';
    pad.cursor = 'crosshair';
    this.counter = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 24, fontWeight: '800', fill: theme.colors.text } });
    this.counter.position.set(60, 796);
    this.addChild(shade, title, this.hint, pad, grid, key, keyText, this.ink, this.result, this.labels);

    pad.on('pointerdown', (e: FederatedPointerEvent) => {
      this.drawing = true;
      this.made = null;
      this.use.enabled = false;
      this.result.clear();
      this.labels.removeChildren().forEach((c) => c.destroy());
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
      this.convert();
    };
    pad.on('pointerup', finish);
    pad.on('pointerupoutside', finish);

    this.use = new Button({ label: 'Use this track ✓', width: 240, height: 56, center: true, primary: true, onClick: () => {
      if (this.made) this.onAccept(this.made);
    } });
    this.use.position.set(960, 784);
    this.use.enabled = false;
    const clear = new Button({ label: 'Draw again', width: 160, height: 56, center: true, onClick: () => {
      this.points = [];
      this.made = null;
      this.use.enabled = false;
      this.result.clear();
      this.labels.removeChildren().forEach((c) => c.destroy());
      this.redraw();
    } });
    clear.position.set(1212, 784);
    const cancel = new Button({ label: 'Cancel', width: 140, height: 56, center: true, onClick: () => this.onCancel() });
    cancel.position.set(1384, 784);
    this.addChild(this.use, clear, cancel, this.counter);
    this.redraw();
  }

  /** Turn the drawing into a track and show it on top, to scale. */
  private convert(): void {
    const made = sketchToTrack(this.points, { spacePx: DRAW_GRID });
    if (!made) {
      this.counter.text = 'That drawing was too small or had no corners. Try a bigger loop!';
      this.counter.style.fill = 0xff8a80;
      return;
    }
    this.made = made;
    this.use.enabled = true;
    const corners = made.segments.filter((s) => s.type === 'corner').length;
    this.counter.text = `Your track: ${trackSpaces(made)} spaces, ${corners} corners${isClosed(made) ? '' : ' (not joined up yet)'}. The numbers are corner speeds.`;
    this.counter.style.fill = 0x7ee081;
    this.showResult(made);
  }

  private showResult(track: TrackFile): void {
    const g = buildGeometry(track);
    const scale = DRAW_GRID / SPACE_LENGTH;
    // Line the result up with the drawing (middle on middle).
    const xs = this.points.map((p) => p.x);
    const ys = this.points.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const gx = (g.bounds.minX + g.bounds.maxX) / 2;
    const gy = (g.bounds.minY + g.bounds.maxY) / 2;
    const at = (p: Point): Point => ({ x: cx + (p.x - gx) * scale, y: cy + (p.y - gy) * scale });

    const r = this.result.clear();
    const s = g.samples.map(at);
    r.moveTo(s[0].x, s[0].y);
    for (const p of s.slice(1)) r.lineTo(p.x, p.y);
    r.closePath().stroke({ width: DRAW_GRID * 0.8, color: 0x8d97a3, alpha: 0.55, join: 'round' });
    // One tick per space, so you can count them.
    for (let i = 0; i < g.spaces; i++) {
      const p = at(sampleAt(g, g.spaceStarts[i]));
      r.circle(p.x, p.y, 2.5).fill({ color: 0xffffff, alpha: 0.8 });
    }
    // The start line.
    const start = sampleAt(g, 0);
    const sp = at(start);
    const nx = -Math.sin(start.angle);
    const ny = Math.cos(start.angle);
    const half = DRAW_GRID * 0.5;
    r.moveTo(sp.x - nx * half, sp.y - ny * half).lineTo(sp.x + nx * half, sp.y + ny * half).stroke({ width: 5, color: 0xffffff });

    // Corner speed numbers, in the middle of each corner.
    this.labels.removeChildren().forEach((c) => c.destroy());
    let space = 0;
    for (const seg of track.segments) {
      if (seg.type === 'corner') {
        const mid = space + Math.floor(seg.spaces / 2);
        const p = at(sampleAt(g, g.spaceStarts[Math.min(mid, g.spaces - 1)]));
        const tag = new Graphics().circle(0, 0, 15).fill(0xd62828).stroke({ width: 2, color: 0xffffff });
        const t = new Text({ text: String(seg.speed), style: { fontFamily: theme.font, fontSize: 17, fontWeight: '900', fill: 0xffffff } });
        t.anchor.set(0.5);
        tag.addChild(t);
        tag.position.set(p.x, p.y);
        this.labels.addChild(tag);
      }
      space += seg.spaces;
    }
  }

  private redraw(): void {
    const g = this.ink.clear();
    if (this.points.length === 0) {
      this.counter.text = 'Draw a loop to see how many spaces it is.';
      this.counter.style.fill = theme.colors.textDim;
      return;
    }
    const [first, ...rest] = this.points;
    g.moveTo(first.x, first.y);
    for (const p of rest) g.lineTo(p.x, p.y);
    g.stroke({ width: 8, color: 0x4a525c, cap: 'round', join: 'round' });
    // A dot every space along the line, so you can see the length grow.
    let along = 0;
    let next = DRAW_GRID;
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      while (along + len >= next) {
        const t = (next - along) / (len || 1);
        g.circle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 2.5).fill({ color: 0xffd23f, alpha: 0.9 });
        next += DRAW_GRID;
      }
      along += len;
    }
    g.circle(first.x, first.y, 9).fill(theme.colors.accent);
    // Show the gap back to the start, which will be joined up.
    const last = this.points[this.points.length - 1];
    g.moveTo(last.x, last.y).lineTo(first.x, first.y).stroke({ width: 2, color: 0xffd23f, alpha: 0.6 });
    if (this.drawing) {
      const { drawn, gap } = sketchSpaces(this.points, DRAW_GRID);
      this.counter.text = `Drawn: ${Math.round(drawn)} spaces  ·  ${Math.round(gap)} more back to the start  ·  about ${Math.round(drawn + gap)} in all`;
      this.counter.style.fill = theme.colors.text;
    }
  }
}
