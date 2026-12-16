import { Container, Graphics, Text } from 'pixi.js';
import { ease, tween } from '../anim/tween';
import { theme } from '../theme';

/** What one gear gives you this turn. */
export interface GearPerks {
  gear: number;
  /** Cards you play in this gear. */
  cards: number;
  /** Heat you may move from your hand back to the engine. */
  cooldown: number;
  /** ERS battery charged (F1 rules), or null when ERS is off. */
  ers: number | null;
  /** Heat to shift here (0 = free), or null if you can't reach this gear now. */
  shiftHeat: number | null;
}

const TILE_W = 124;
const TILE_H = 112;
const GAP = 8;

/**
 * Step 1 of a turn: four big gear tiles in the play area. Each one shows
 * what that gear gives you (cards, cooldown, ERS charge) and what it costs
 * to shift there. Click one to pick it.
 */
export class GearPicker extends Container {
  private readonly tiles: Container[] = [];
  private perks: GearPerks[] = [];
  private picked = 1;
  onPick: ((gear: number) => void) | null = null;

  /** Width of all four tiles together. */
  static readonly width = TILE_W * 4 + GAP * 3;

  show(perks: GearPerks[], picked: number): void {
    this.perks = perks;
    this.picked = picked;
    this.visible = true;
    this.draw();
    this.alpha = 0;
    void tween(220, (t) => (this.alpha = t), ease.out);
  }

  hide(): void {
    this.visible = false;
  }

  setPicked(gear: number): void {
    this.picked = gear;
    this.draw();
  }

  private draw(): void {
    this.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.tiles.length = 0;
    this.perks.forEach((p, i) => {
      const tile = new Container();
      tile.position.set(i * (TILE_W + GAP), 0);
      const can = p.shiftHeat !== null;
      const on = p.gear === this.picked;
      const g = new Graphics();
      // Card-like tile: dark glass with a coloured top strip.
      g.roundRect(0, 0, TILE_W, TILE_H, 12).fill(on ? 0x2a1d16 : 0x1b2129);
      g.roundRect(0, 0, TILE_W, TILE_H, 12).stroke({ width: on ? 3 : 1.5, color: on ? theme.colors.accent : 0x343c47 });
      g.roundRect(2, 2, TILE_W - 4, 6, 3).fill(on ? theme.colors.accent : can ? 0x4a5563 : 0x2a3038);
      // Speedometer arc: more gear = more of the arc lit.
      const cx = 30;
      const cy = 46;
      g.arc(cx, cy, 20, Math.PI * 0.8, Math.PI * 2.2).stroke({ width: 5, color: 0x2a3038, cap: 'round' });
      g.arc(cx, cy, 20, Math.PI * 0.8, Math.PI * (0.8 + (1.4 * p.gear) / 4)).stroke({ width: 5, color: on ? theme.colors.accent : 0x8a96a6, cap: 'round' });
      tile.addChild(g);

      const num = new Text({ text: String(p.gear), style: { fontFamily: theme.font, fontSize: 30, fontWeight: '900', fill: on ? 0xffffff : theme.colors.text } });
      num.anchor.set(0.5);
      num.position.set(cx, cy + 2);
      tile.addChild(num);

      const line = (text: string, y: number, color: number, x = 58, size = 14) => {
        const t = new Text({ text, style: { fontFamily: theme.font, fontSize: size, fontWeight: '700', fill: color } });
        t.position.set(x, y);
        tile.addChild(t);
      };
      line(`${p.cards} card${p.cards > 1 ? 's' : ''}`, 22, theme.colors.text);
      line(p.cooldown > 0 ? `❄ Cool ${p.cooldown}` : '❄ —', 42, p.cooldown > 0 ? 0x7fd4ff : 0x4f5966);
      if (p.ers !== null) line(p.ers > 0 ? `⚡ ERS +${p.ers}` : '⚡ —', 62, p.ers > 0 ? 0x39d0ff : 0x4f5966);
      const cost = !can ? "Can't shift here" : p.shiftHeat ? `Shift: ${p.shiftHeat} Heat` : 'Shift: free';
      line(cost, 88, !can ? 0x6b7480 : p.shiftHeat ? 0xff8a5c : 0x7ee081, 10, 13);

      tile.alpha = can ? 1 : 0.38;
      if (can) {
        tile.eventMode = 'static';
        tile.cursor = 'pointer';
        tile.on('pointertap', () => this.onPick?.(p.gear));
        tile.on('pointerover', () => (tile.y = -4));
        tile.on('pointerout', () => (tile.y = 0));
      }
      this.tiles.push(tile);
      this.addChild(tile);
    });
  }
}
