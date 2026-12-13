import { Container, Graphics, Text } from 'pixi.js';
import { theme } from '../theme';

export interface ButtonOptions {
  label: string;
  width?: number;
  height?: number;
  primary?: boolean;
  onClick: () => void;
}

/** A menu button that lights up when the mouse is over it. */
export class Button extends Container {
  private readonly bg = new Graphics();
  private readonly labelText: Text;
  private readonly w: number;
  private readonly h: number;
  private readonly primary: boolean;

  constructor(options: ButtonOptions) {
    super();
    this.w = options.width ?? 360;
    this.h = options.height ?? 64;
    this.primary = options.primary ?? false;

    this.labelText = new Text({
      text: options.label,
      style: { fontFamily: theme.font, fontSize: 26, fontWeight: '700', fill: theme.colors.text },
    });
    this.labelText.anchor.set(0, 0.5);
    this.labelText.position.set(28, this.h / 2);
    this.addChild(this.bg, this.labelText);

    // "static" means this object can be clicked. Like setting a UI element to interactable.
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerover', () => this.paint(true));
    this.on('pointerout', () => this.paint(false));
    this.on('pointertap', options.onClick);
    this.paint(false);
  }

  private paint(hover: boolean): void {
    const c = theme.colors;
    this.bg.clear();
    const fill = this.primary ? c.accent : hover ? 0x262c34 : 0x1a1f26;
    this.bg.roundRect(0, 0, this.w, this.h, 10).fill(fill);
    if (!this.primary) this.bg.roundRect(0, 0, this.w, this.h, 10).stroke({ width: 2, color: hover ? c.accent : 0x2c333c });
    if (this.primary && hover) this.bg.roundRect(0, 0, this.w, this.h, 10).stroke({ width: 3, color: 0xffffff });
    this.labelText.x = hover ? 36 : 28;
  }
}
