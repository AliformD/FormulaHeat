import { Container, Graphics } from 'pixi.js';

/**
 * Rain (or snow) falling over the race view. Drawn on the screen, not on the
 * track, so it looks the same at any zoom. Strength 0 = none, 1 = heavy.
 */
export class RainOverlay extends Container {
  private readonly drops: { g: Graphics; speed: number }[] = [];
  private strength = 0;
  private snow = false;
  private last = performance.now();

  constructor(
    private readonly w: number,
    private readonly h: number,
  ) {
    super();
    this.eventMode = 'none';
  }

  set(strength: number, snow = false): void {
    if (strength === this.strength && snow === this.snow) return;
    const changedKind = snow !== this.snow;
    this.strength = strength;
    this.snow = snow;
    const wanted = Math.round(strength * (snow ? 160 : 260));
    if (changedKind) this.clearDrops();
    while (this.drops.length > wanted) this.drops.pop()!.g.destroy();
    while (this.drops.length < wanted) {
      const g = new Graphics();
      if (snow) g.circle(0, 0, 2 + Math.random() * 2.5).fill({ color: 0xffffff, alpha: 0.85 });
      else g.moveTo(0, 0).lineTo(-4, 18).stroke({ width: 2, color: 0xbcd4f5, alpha: 0.45 });
      g.position.set(Math.random() * this.w, Math.random() * this.h);
      this.addChild(g);
      this.drops.push({ g, speed: snow ? 60 + Math.random() * 50 : 900 + Math.random() * 500 });
    }
  }

  update(): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    for (const d of this.drops) {
      d.g.y += d.speed * dt;
      d.g.x -= (this.snow ? 20 + Math.sin(now / 600 + d.speed) * 30 : d.speed * 0.22) * dt;
      if (d.g.y > this.h) {
        d.g.y = -20;
        d.g.x = Math.random() * (this.w + 200);
      }
      if (d.g.x < -20) d.g.x += this.w + 40;
    }
  }

  private clearDrops(): void {
    for (const d of this.drops) d.g.destroy();
    this.drops.length = 0;
  }
}
