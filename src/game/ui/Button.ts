import { Container, Graphics, Text } from 'pixi.js';
import { theme } from '../theme';
import { sound } from '../audio/sound';

export interface ButtonOptions {
  label: string;
  width?: number;
  height?: number;
  primary?: boolean;
  fontSize?: number;
  /** Put the label in the middle (default: left). */
  center?: boolean;
  onClick: () => void;
}

/** A button that lights up when the mouse is over it. Can be turned off (greyed out). */
export class Button extends Container {
  private readonly bg = new Graphics();
  private readonly labelText: Text;
  readonly w: number;
  readonly h: number;
  private readonly primary: boolean;
  private readonly center: boolean;
  private isEnabled = true;
  private hover = false;
  private selected = false;

  constructor(options: ButtonOptions) {
    super();
    this.w = options.width ?? 360;
    this.h = options.height ?? 64;
    this.primary = options.primary ?? false;
    this.center = options.center ?? false;

    this.labelText = new Text({
      text: options.label,
      style: { fontFamily: theme.font, fontSize: options.fontSize ?? 26, fontWeight: '700', fill: theme.colors.text },
    });
    this.labelText.anchor.set(this.center ? 0.5 : 0, 0.5);
    this.addChild(this.bg, this.labelText);

    // "static" means this object can be clicked. Like setting a UI element to interactable.
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerover', () => {
      this.hover = true;
      if (this.isEnabled) sound.play('hover');
      this.paint();
    });
    this.on('pointerout', () => {
      this.hover = false;
      this.paint();
    });
    this.on('pointertap', () => {
      if (!this.isEnabled) return;
      sound.play('click');
      options.onClick();
    });
    this.paint();
  }

  set label(text: string) {
    this.labelText.text = text;
  }

  get enabled(): boolean {
    return this.isEnabled;
  }

  set enabled(on: boolean) {
    this.isEnabled = on;
    this.cursor = on ? 'pointer' : 'default';
    this.paint();
  }

  /** Shows the button as picked (used for toggles like gear buttons). */
  set picked(on: boolean) {
    this.selected = on;
    this.paint();
  }

  private paint(): void {
    const c = theme.colors;
    const hover = this.hover && this.isEnabled;
    this.bg.clear();
    const fill = this.selected ? 0x3a2418 : this.primary ? c.accent : hover ? 0x262c34 : 0x1a1f26;
    this.bg.roundRect(0, 0, this.w, this.h, 10).fill(fill);
    if (this.selected) this.bg.roundRect(0, 0, this.w, this.h, 10).stroke({ width: 3, color: c.accent });
    else if (!this.primary) this.bg.roundRect(0, 0, this.w, this.h, 10).stroke({ width: 2, color: hover ? c.accent : 0x2c333c });
    if (this.primary && hover) this.bg.roundRect(0, 0, this.w, this.h, 10).stroke({ width: 3, color: 0xffffff });
    this.alpha = this.isEnabled ? 1 : 0.35;
    if (this.center) this.labelText.position.set(this.w / 2, this.h / 2);
    else this.labelText.position.set(hover ? 36 : 28, this.h / 2);
  }
}
