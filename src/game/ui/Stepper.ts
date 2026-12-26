import { Container, Graphics, Text } from 'pixi.js';
import { theme } from '../theme';
import { sound } from '../audio/sound';

/**
 * A setting row: a label, then "◀ value ▶". Click the arrows to change it.
 * Like a simple dropdown, but easier to read and click.
 */
export class Stepper<T> extends Container {
  private index: number;
  private readonly valueText: Text;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    label: string,
    private readonly values: readonly T[],
    start: T,
    private readonly show: (v: T) => string,
    private readonly onChange: (v: T) => void,
    width = 620,
  ) {
    super();
    this.index = Math.max(0, values.indexOf(start));
    const bg = new Graphics().roundRect(0, 0, width, 56, 10).fill(0x1a1f26).stroke({ width: 2, color: 0x2c333c });
    const name = new Text({ text: label, style: { fontFamily: theme.font, fontSize: 22, fontWeight: '700', fill: theme.colors.textDim } });
    name.anchor.set(0, 0.5);
    name.position.set(20, 28);
    this.valueText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 22, fontWeight: '700', fill: theme.colors.text } });
    this.valueText.anchor.set(0.5);
    // Narrow steppers put the left arrow just after the label.
    const leftX = width >= 500 ? width - 300 : Math.ceil(name.width) + 50;
    this.valueText.position.set((leftX + width - 40) / 2, 28);
    this.addChild(bg, name, this.valueText);

    const arrow = (dir: -1 | 1, x: number) => {
      const a = new Container();
      const g = new Graphics().roundRect(-22, -20, 44, 40, 8).fill(0x262c34);
      const t = new Text({ text: dir < 0 ? '◀' : '▶', style: { fontFamily: theme.font, fontSize: 18, fill: theme.colors.accent } });
      t.anchor.set(0.5);
      a.addChild(g, t);
      a.position.set(x, 28);
      a.eventMode = 'static';
      a.cursor = 'pointer';
      // Click = one step. Press and hold = keep stepping, faster and faster
      // (handy for long lists, like 1 to 99 laps).
      a.on('pointerdown', () => {
        sound.play('click');
        this.step(dir);
        this.startHold(dir);
      });
      a.on('pointerup', () => this.stopHold());
      a.on('pointerupoutside', () => this.stopHold());
      a.on('pointerleave', () => this.stopHold());
      this.addChild(a);
    };
    arrow(-1, leftX);
    arrow(1, width - 40);
    this.refresh();
  }

  get value(): T {
    return this.values[this.index];
  }

  /** Show a different value (without calling onChange). */
  select(v: T): void {
    const i = this.values.indexOf(v);
    if (i < 0) return;
    this.index = i;
    this.refresh();
  }

  /** Holding an arrow down: wait a moment, then repeat, speeding up. */
  private startHold(dir: number): void {
    this.stopHold();
    // Short lists don't need it (and it would just whizz past the choice).
    if (this.values.length < 12) return;
    let delay = 380;
    const tick = () => {
      this.step(dir);
      delay = Math.max(35, delay * 0.82);
      this.holdTimer = setTimeout(tick, delay);
    };
    this.holdTimer = setTimeout(tick, delay);
  }

  private stopHold(): void {
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
  }

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    this.stopHold();
    super.destroy(options);
  }

  private step(dir: number): void {
    this.index = (this.index + dir + this.values.length) % this.values.length;
    this.refresh();
    this.onChange(this.value);
  }

  private refresh(): void {
    this.valueText.text = this.show(this.value);
  }
}
