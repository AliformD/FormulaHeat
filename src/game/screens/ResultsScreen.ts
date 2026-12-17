import { Container, Graphics, Text } from 'pixi.js';
import { createCar } from '../draw/drawCar';
import type { CarState } from '../../engine/car';
import { bestLap, pointsFor } from '../../engine/points';
import { MAX_LAPS } from '../../engine/race';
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
      out: c.out,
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
    /** How many laps the race was (used for the 99 lap "Marathon" award). */
    laps = 0,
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

    this.addChild(this.podium(rows));
    // The Marathon award: someone (a player, if there are any) went the full 99 laps.
    const players = rows.filter((r) => r.human);
    const marathon = laps >= MAX_LAPS && (players.length ? players : rows).some((r) => r.place > 0);
    if (marathon) this.addChild(this.marathonBadge(players.length > 0, 160 + buttons.length * 80 + 20));
    // Confetti when a human player makes the podium (or wins the Marathon award).
    this.confettiLeft = marathon || rows.some((r) => r.human && r.place >= 1 && r.place <= 3) ? 260 : 0;
    this.addChild(this.confetti);
  }

  private readonly confetti = new Container();
  private readonly bits: { g: Graphics; vx: number; vy: number; spin: number }[] = [];
  private confettiLeft = 0;

  /** A gold award card for finishing a 99 lap race. Players' awards are counted and saved. */
  private marathonBadge(player: boolean, y: number): Container {
    let count = 0;
    if (player) {
      try {
        count = Number(localStorage.getItem('formulaheat.marathon') ?? 0) + 1;
        localStorage.setItem('formulaheat.marathon', String(count));
      } catch {
        // No saving (private browsing): the award still shows.
      }
    }
    const box = new Container();
    box.position.set(1200, y);
    const bg = new Graphics().roundRect(0, 0, 300, count > 1 ? 160 : 125, 14).fill(0x2b2410).stroke({ width: 3, color: 0xf5c518 });
    const head = new Text({ text: '🏆 MARATHON LEGEND', style: { fontFamily: theme.font, fontSize: 24, fontWeight: '900', fill: 0xf5c518 } });
    head.anchor.set(0.5, 0);
    head.position.set(150, 16);
    const text = player
      ? `You went the full 99 laps. Your arms must be tired!${count > 1 ? `\nMarathons finished: ${count}` : ''}`
      : 'The full 99 laps, done. What a race.';
    const body = new Text({
      text,
      style: { fontFamily: theme.font, fontSize: 18, fontWeight: '600', fill: theme.colors.text, wordWrap: true, wordWrapWidth: 260, align: 'center' },
    });
    body.anchor.set(0.5, 0);
    body.position.set(150, 56);
    box.addChild(bg, head, body);
    return box;
  }

  /** The top three on a podium, with their cars on top. */
  private podium(rows: ResultRow[]): Container {
    const box = new Container();
    const base = 860;
    const spots = [
      { place: 2, x: 1190, h: 120 },
      { place: 1, x: 1310, h: 170 },
      { place: 3, x: 1430, h: 90 },
    ];
    for (const spot of spots) {
      const r = rows.find((x) => x.place === spot.place);
      const block = new Graphics().roundRect(spot.x, base - spot.h, 115, spot.h, 6).fill(spot.place === 1 ? 0xf5c518 : spot.place === 2 ? 0xc0c7d0 : 0xd4a373);
      const num = new Text({ text: String(spot.place), style: { fontFamily: theme.font, fontSize: 52, fontWeight: '900', fill: 0x1b1b1b } });
      num.anchor.set(0.5);
      num.position.set(spot.x + 57, base - spot.h / 2);
      box.addChild(block, num);
      if (!r) continue;
      const car = createCar(r.color);
      car.rotation = -Math.PI / 2;
      car.scale.set(1.4);
      car.position.set(spot.x + 57, base - spot.h - 34);
      const name = new Text({ text: r.name, style: { fontFamily: theme.font, fontSize: 18, fontWeight: '800', fill: r.human ? theme.colors.accent : theme.colors.text } });
      name.anchor.set(0.5, 1);
      name.position.set(spot.x + 57, base - spot.h - 64);
      box.addChild(car, name);
    }
    return box;
  }

  onShow(): void {
    sound.play('cheer');
  }

  override update(deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 16.7;
    if (this.confettiLeft > 0) {
      const n = Math.min(this.confettiLeft, 3);
      this.confettiLeft -= n;
      const colors = [0xff5a1f, 0xf5c518, 0x2f8cff, 0x2ec27e, 0xff3b6b, 0xffffff];
      for (let i = 0; i < n; i++) {
        const g = new Graphics().rect(-5, -3, 10, 6).fill(colors[Math.floor(Math.random() * colors.length)]);
        g.position.set(Math.random() * theme.designWidth, -20);
        g.rotation = Math.random() * Math.PI;
        this.confetti.addChild(g);
        this.bits.push({ g, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, spin: (Math.random() - 0.5) * 0.3 });
      }
    }
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.g.x += b.vx * dt + Math.sin(b.g.y / 40) * 0.6 * dt;
      b.g.y += b.vy * dt;
      b.g.rotation += b.spin * dt;
      if (b.g.y > theme.designHeight + 20) {
        b.g.destroy();
        this.bits.splice(i, 1);
      }
    }
  }
}

export { newSeed };
export type { RaceSetup };
