import { Graphics, Text } from 'pixi.js';
import type { CarState } from '../../engine/car';
import { bestLap, pointsFor } from '../../engine/points';
import { sound } from '../audio/sound';
import { newSeed, type RaceSetup } from '../race/raceSetup';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Screen } from './Screen';

/** What a results screen needs to know about one car. */
export interface ResultRow {
  name: string;
  place: number;
  color: number;
  human: boolean;
  spinOuts: number;
  heatPaid: number;
  bestLap: number;
  out?: boolean;
}

export function resultRows(cars: CarState[], colors: Map<number, number>, humans: string[]): ResultRow[] {
  return [...cars]
    .sort((a, b) => (a.place || 99) - (b.place || 99))
    .map((c) => ({
      name: c.name,
      place: c.place,
      color: colors.get(c.id) ?? 0xffffff,
      human: humans.includes(c.name),
      spinOuts: c.stats.spinOuts,
      heatPaid: c.stats.heatPaid,
      bestLap: bestLap(c.stats.lapRounds),
      out: (c as CarState & { out?: boolean }).out,
    }));
}

/**
 * The results table at the end of a race: places, points, fastest lap.
 * `next` lets Grand Prix and season mode decide what the buttons do.
 */
export class ResultsScreen extends Screen {
  constructor(
    title: string,
    rows: ResultRow[],
    buttons: { label: string; primary?: boolean; onClick: (screen: ResultsScreen) => void }[],
  ) {
    super();
    const c = theme.colors;
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));
    const head = new Text({ text: title, style: { fontFamily: theme.font, fontSize: 54, fontWeight: '900', fill: c.text } });
    head.position.set(100, 40);
    this.addChild(head);

    const fastest = Math.min(...rows.map((r) => r.bestLap || 999));
    const cols = [100, 190, 520, 640, 800, 960];
    const headers = ['Pos', 'Driver', 'Points', 'Best lap', 'Spin outs', 'Heat paid'];
    headers.forEach((h, i) => {
      const t = new Text({ text: h, style: { fontFamily: theme.font, fontSize: 18, fontWeight: '700', fill: c.textDim } });
      t.position.set(cols[i], 130);
      this.addChild(t);
    });
    const rowH = rows.length > 14 ? 33 : 40;
    rows.forEach((r, i) => {
      const y = 165 + i * rowH;
      const bg = new Graphics().roundRect(90, y - 4, 1000, rowH - 4, 6).fill(r.human ? 0x2a1d16 : i % 2 ? 0x161b21 : 0x12161b);
      const dot = new Graphics().circle(205, y + rowH / 2 - 6, 7).fill(r.color);
      this.addChild(bg, dot);
      const cells = [
        r.place ? String(r.place) : r.out ? 'OUT' : '-',
        r.name,
        String(r.place ? pointsFor(r.place) : 0),
        r.bestLap ? `${r.bestLap} rounds${r.bestLap === fastest ? ' ⏱' : ''}` : '-',
        String(r.spinOuts),
        String(r.heatPaid),
      ];
      cells.forEach((text, k) => {
        const t = new Text({ text, style: { fontFamily: theme.font, fontSize: rowH > 36 ? 22 : 19, fontWeight: k < 2 ? '700' : '600', fill: r.human ? c.accent : c.text } });
        t.position.set(k === 1 ? cols[k] + 30 : cols[k], y);
        this.addChild(t);
      });
    });

    const note = new Text({
      text: 'Best lap = the fewest rounds a driver needed for one lap. ⏱ = fastest lap of the race.',
      style: { fontFamily: theme.font, fontSize: 17, fill: c.textDim },
    });
    note.position.set(100, 165 + rows.length * rowH + 10);
    this.addChild(note);

    buttons.forEach((b, i) => {
      const button = new Button({ label: b.label, width: 300, height: 60, center: true, primary: b.primary, onClick: () => b.onClick(this) });
      button.position.set(1200, 160 + i * 80);
      this.addChild(button);
    });
  }

  onShow(): void {
    sound.play('cheer');
  }
}

export { newSeed };
export type { RaceSetup };
