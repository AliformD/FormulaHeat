import { Container, Graphics, Text } from 'pixi.js';
import type { CarState } from '../../engine/car';
import { compoundColors, compoundNames, inDangerZone } from '../../engine/f1';
import type { Race } from '../../engine/race';
import { theme } from '../theme';

/**
 * The F1 part of the dashboard: tires (and their wear), tire sets left,
 * and the ERS battery. Each part only shows when its rule is on.
 */
export class CarStatus extends Container {
  private readonly g = new Graphics();
  private readonly tireText: Text;
  private readonly setsText: Text;
  private readonly ersText: Text;

  constructor() {
    super();
    const style = (size: number, color: number) => ({ fontFamily: theme.font, fontSize: size, fontWeight: '700' as const, fill: color });
    this.tireText = new Text({ text: '', style: style(15, theme.colors.text) });
    this.setsText = new Text({ text: '', style: style(12, theme.colors.textDim) });
    this.ersText = new Text({ text: '', style: style(14, theme.colors.text) });
    this.tireText.position.set(30, -2);
    this.setsText.position.set(30, 32);
    this.ersText.position.set(0, 52);
    this.addChild(this.g, this.tireText, this.setsText, this.ersText);
  }

  /** Where battery cell i sits (in this panel's space), for the ERS animation. */
  cellCenter(race: Race, i: number): { x: number; y: number } {
    const cap = race.f1Config.ers.capacity;
    const top = race.f1.tires ? 54 : 0;
    const cell = Math.min(14, Math.floor(170 / cap) - 3);
    return { x: Math.min(i, cap - 1) * (cell + 3) + cell / 2, y: top + 28 };
  }

  /** Redraw. `ersShown` shows a different battery level (used while the charge animation plays). */
  refresh(race: Race, car: CarState, ersShown = car.ers): void {
    const g = this.g;
    g.clear();
    this.visible = race.f1.tires || race.f1.ers;
    if (race.f1.tires) {
      const t = car.tire;
      const danger = inDangerZone(t, race.f1Config);
      // Tire: a black ring with a colored stripe.
      g.circle(12, 12, 12).fill(0x111111);
      g.circle(12, 12, 9).stroke({ width: 3, color: compoundColors[t.compound] });
      g.circle(12, 12, 4).fill(0x555555);
      this.tireText.text = `${compoundNames[t.compound]} ${Math.round(t.wear)}%${danger ? '  WORN' : ''}`;
      this.tireText.style.fill = danger ? 0xff5a4f : theme.colors.text;
      // Wear bar.
      const w = 150;
      g.roundRect(30, 20, w, 8, 4).fill(0x2a2f36);
      const color = t.wear > 50 ? 0x2ec27e : t.wear > race.f1Config.wear.dangerZone ? 0xf5c518 : 0xff3b30;
      g.roundRect(30, 20, Math.max(2, (w * t.wear) / 100), 8, 4).fill(color);
      // The danger zone mark.
      const dz = 30 + (w * race.f1Config.wear.dangerZone) / 100;
      g.rect(dz, 17, 2, 14).fill(0xffffff);
      const sets = (['soft', 'medium', 'hard', 'inter', 'wet'] as const).map((c) => `${compoundNames[c][0]}${car.tireSets[c]}`).join(' ');
      const stops = race.requiredStops > 0 ? ` · Stops ${car.pitStops}/${race.requiredStops}` : '';
      this.setsText.text = `Sets: ${sets}${stops}`;
    } else {
      this.tireText.text = '';
      this.setsText.text = '';
    }
    if (race.f1.ers) {
      // Battery: one cell per unit.
      const cap = race.f1Config.ers.capacity;
      const top = race.f1.tires ? 54 : 0;
      this.ersText.text = `⚡ ERS ${ersShown}/${cap}`;
      this.ersText.position.set(0, top);
      const cell = Math.min(14, Math.floor(170 / cap) - 3);
      for (let i = 0; i < cap; i++) {
        g.roundRect(i * (cell + 3), top + 22, cell, 12, 3).fill(i < ersShown ? 0x39d0ff : 0x2a2f36);
      }
    } else {
      this.ersText.text = '';
    }
  }
}
