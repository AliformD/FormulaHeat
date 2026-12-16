import { Container, Graphics, Text } from 'pixi.js';
import { theme } from '../theme';

/**
 * A car speedometer for the dashboard.
 *
 * The needle and the colored arc show the speed. The red tick shows the limit
 * of the next corner, so you can see at a glance if you're going too fast.
 */
export class SpeedGauge extends Container {
  static readonly WIDTH = 112;
  /** The top of the dial (the needle goes up to here). */
  static readonly MAX = 20;

  private readonly g = new Graphics();
  private readonly value: Text;
  private readonly kindText: Text;
  private readonly corner: Text;
  private readonly limitText: Text;
  private readonly cx = 56;
  private readonly cy = 54;
  private readonly r = 46;

  constructor() {
    super();
    const style = (size: number, fill: number, weight: '600' | '700' | '900' = '700') => ({ fontFamily: theme.font, fontSize: size, fontWeight: weight, fill });
    this.value = new Text({ text: '', style: style(34, theme.colors.text, '900') });
    this.value.anchor.set(0.5);
    this.value.position.set(this.cx, this.cy + 2);
    this.kindText = new Text({ text: 'SPEED', style: { ...style(10, theme.colors.textDim), letterSpacing: 1.5 } });
    this.kindText.anchor.set(0.5, 0);
    this.kindText.position.set(this.cx, this.cy + 22);
    this.corner = new Text({ text: '', style: style(11, 0xb8c4d2, '600') });
    this.corner.anchor.set(0.5, 0);
    this.corner.position.set(this.cx, this.cy + 40);
    this.limitText = new Text({ text: '', style: style(11, 0xff6b5f, '900') });
    this.limitText.anchor.set(0.5);
    this.addChild(this.g, this.value, this.kindText, this.corner, this.limitText);
  }

  /** Start a new line at a point on the arc (so the arc doesn't join the last line drawn). */
  private moveToArc(speed: number): void {
    const a = this.dialAngle(speed);
    this.g.moveTo(this.cx + Math.cos(a) * (this.r - 4), this.cy + Math.sin(a) * (this.r - 4));
  }

  /** The angle on the dial for a speed (0 = left-bottom, MAX = right-bottom). */
  private dialAngle(speed: number): number {
    const t = Math.max(0, Math.min(1, speed / SpeedGauge.MAX));
    return Math.PI * (0.75 + 1.5 * t);
  }

  /**
   * speed: the number to show (null = nothing yet).
   * label: what the number is ("PLANNED", "LAST TURN").
   * limit: the next corner's limit for this car (null = no corner).
   * cornerText: a short line under the dial.
   */
  set(speed: number | null, label: string, limit: number | null, cornerText: string): void {
    const { cx, cy, r } = this;
    const g = this.g.clear();
    g.circle(cx, cy, r + 6).fill(0x0d1116).stroke({ color: 0x323b47, width: 2 });
    // The track of the arc.
    this.moveToArc(0);
    g.arc(cx, cy, r - 4, this.dialAngle(0), this.dialAngle(SpeedGauge.MAX)).stroke({ color: 0x2a313b, width: 8, cap: 'round' });
    // Ticks every 2.
    for (let v = 0; v <= SpeedGauge.MAX; v += 2) {
      const a = this.dialAngle(v);
      const big = v % 4 === 0;
      g.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12))
        .lineTo(cx + Math.cos(a) * (r - (big ? 18 : 15)), cy + Math.sin(a) * (r - (big ? 18 : 15)))
        .stroke({ color: 0x5b6676, width: big ? 2 : 1 });
    }
    const over = speed !== null && limit !== null && speed > limit;
    if (speed !== null && speed > 0) {
      const color = over ? 0xff4b3e : speed >= SpeedGauge.MAX * 0.6 ? 0xf5c518 : 0x2ec27e;
      this.moveToArc(0);
      g.arc(cx, cy, r - 4, this.dialAngle(0), this.dialAngle(speed)).stroke({ color, width: 8, cap: 'round' });
    }
    // The next corner's limit: a red tick on the rim.
    if (limit !== null) {
      const a = this.dialAngle(limit);
      g.moveTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10))
        .lineTo(cx + Math.cos(a) * (r + 5), cy + Math.sin(a) * (r + 5))
        .stroke({ color: 0xff3b30, width: 3, cap: 'round' });
      this.limitText.text = String(limit);
      this.limitText.position.set(cx + Math.cos(a) * (r + 14), cy + Math.sin(a) * (r + 14));
      this.limitText.visible = true;
    } else {
      this.limitText.visible = false;
    }
    // Needle.
    const a = this.dialAngle(speed ?? 0);
    // Needle: a pointer near the rim, so it doesn't cover the number.
    g.moveTo(cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24)).lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)).stroke({ color: theme.colors.accent, width: 4, cap: 'round' });
    this.value.text = speed === null ? '–' : String(speed);
    this.value.style.fill = over ? 0xff6b5f : theme.colors.text;
    this.kindText.text = label;
    this.corner.text = cornerText;
  }
}
