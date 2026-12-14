import { Container, Graphics, Text } from 'pixi.js';
import type { CarState } from '../../engine/car';
import { compoundColors, inDangerZone } from '../../engine/f1';
import type { Race } from '../../engine/race';
import { tween } from '../anim/tween';
import { theme } from '../theme';

/**
 * The TV-style standings tower on the left of the race screen, like on a
 * real race broadcast: position, team color, driver, tires, and one stat
 * that changes every few seconds (gap, pace, average speed...).
 */

interface Metric {
  title: string;
  /** The value shown for a car. */
  value: (race: Race, car: CarState, leader: CarState | undefined) => string;
  /** Only show this stat when the race uses it. */
  available?: (race: Race) => boolean;
}

const metrics: Metric[] = [
  {
    title: 'GAP TO LEADER (SPACES)',
    value: (_race, car, leader) => {
      if (car.finished) return `P${car.place}`;
      if (!leader || leader === car) return 'LEADER';
      return `+${Math.max(0, leader.distance - car.distance)}`;
    },
  },
  {
    title: 'ROUNDS PER LAP (AVERAGE)',
    value: (_race, car) => {
      const laps = car.stats.lapRounds;
      return laps.length ? (laps.reduce((a, b) => a + b, 0) / laps.length).toFixed(1) : '–';
    },
  },
  {
    title: 'AVERAGE SPEED PER TURN',
    value: (_race, car) => (car.stats.turns ? (car.stats.speedTotal / car.stats.turns).toFixed(1) : '–'),
  },
  {
    title: 'TIRE WEAR LEFT',
    value: (_race, car) => `${Math.round(car.tire.wear)}%`,
    available: (race) => race.f1.tires,
  },
  {
    title: 'ENGINE HEAT LEFT',
    value: (_race, car) => String(car.engine.length),
  },
  {
    title: 'ERS BATTERY',
    value: (_race, car) => `${car.ers}/10`,
    available: (race) => race.f1.ers,
  },
  {
    title: 'PIT STOPS',
    value: (race, car) => `${car.pitStops}/${race.requiredStops}`,
    available: (race) => race.requiredStops > 0,
  },
];

const tireLetters: Record<string, string> = { soft: 'S', medium: 'M', hard: 'H', inter: 'I', wet: 'W' };

/** How long each stat stays up, in milliseconds. */
const METRIC_MS = 8000;

interface Row {
  view: Container;
  bg: Graphics;
  pos: Text;
  posBox: Graphics;
  name: Text;
  tire: Graphics;
  tireText: Text;
  value: Text;
  arrow: Text;
  tag: Text;
  arrowMs: number;
  index: number;
}

export class Leaderboard extends Container {
  private readonly panel = new Graphics();
  private readonly lapText: Text;
  private readonly metricText: Text;
  private readonly timer = new Graphics();
  private readonly rows = new Map<number, Row>();
  private readonly rowH: number;
  private readonly width_ = 350;
  private readonly metrics: Metric[];
  private metricIndex = 0;
  private metricMs = 0;
  private activeId: number | null = null;

  constructor(
    private readonly race: Race,
    private readonly colors: Map<number, number>,
    private readonly humans: string[],
    maxHeight: number,
  ) {
    super();
    this.metrics = metrics.filter((m) => !m.available || m.available(race));
    const n = race.cars.length;
    this.rowH = Math.max(19, Math.min(30, Math.floor((maxHeight - 74) / n)));
    const height = 70 + n * this.rowH + 8;
    this.panel.roundRect(0, 0, this.width_, height, 12).fill({ color: 0x0b0e12, alpha: 0.88 });
    this.panel.rect(0, 0, this.width_, 36).fill({ color: theme.colors.accent });
    this.addChild(this.panel);

    this.lapText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 19, fontWeight: '900', fill: 0xffffff } });
    this.lapText.position.set(12, 7);
    this.metricText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 14, fontWeight: '800', fill: theme.colors.textDim, letterSpacing: 1 } });
    this.metricText.position.set(12, 42);
    this.addChild(this.lapText, this.metricText, this.timer);

    // Click the stat name to see the next one straight away.
    this.metricText.eventMode = 'static';
    this.metricText.cursor = 'pointer';
    this.metricText.on('pointertap', () => this.nextMetric());

    race.cars.forEach((car, i) => this.rows.set(car.id, this.makeRow(car, i)));
    this.refresh();
  }

  private makeRow(car: CarState, index: number): Row {
    const h = this.rowH;
    const fs = Math.round(h * 0.6);
    const view = new Container();
    const bg = new Graphics();
    const posBox = new Graphics();
    const pos = new Text({ text: '', style: { fontFamily: theme.font, fontSize: fs, fontWeight: '900', fill: 0xffffff } });
    pos.anchor.set(0.5);
    pos.position.set(22, h / 2);
    const stripe = new Graphics().rect(44, 4, 5, h - 8).fill(this.colors.get(car.id) ?? 0xffffff);
    const human = this.humans.includes(car.name);
    const name = new Text({ text: car.name, style: { fontFamily: theme.font, fontSize: fs, fontWeight: '800', fill: human ? theme.colors.accent : theme.colors.text } });
    name.anchor.set(0, 0.5);
    name.position.set(56, h / 2);
    const arrow = new Text({ text: '', style: { fontFamily: theme.font, fontSize: fs - 2, fontWeight: '900', fill: 0x2ec27e } });
    arrow.anchor.set(0.5);
    arrow.position.set(192, h / 2);
    const tire = new Graphics();
    tire.position.set(222, h / 2);
    const tireText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: Math.round(h * 0.42), fontWeight: '900', fill: 0xffffff } });
    tireText.anchor.set(0.5);
    tireText.position.set(222, h / 2 + 0.5);
    const tag = new Text({ text: '', style: { fontFamily: theme.font, fontSize: fs - 3, fontWeight: '900', fill: 0x0b0e12 } });
    tag.anchor.set(0.5);
    tag.position.set(264, h / 2);
    const value = new Text({ text: '', style: { fontFamily: theme.font, fontSize: fs, fontWeight: '700', fill: theme.colors.text } });
    value.anchor.set(1, 0.5);
    value.position.set(this.width_ - 12, h / 2);
    view.addChild(bg, posBox, pos, stripe, name, arrow, tire, tireText, tag, value);
    view.position.set(0, this.rowY(index));
    this.addChild(view);
    return { view, bg, pos, posBox, name, tire, tireText, value, arrow, tag, arrowMs: 0, index };
  }

  private rowY(index: number): number {
    return 70 + index * this.rowH;
  }

  /** Which car is taking its turn (gets a highlight). */
  setActive(car: CarState | null): void {
    this.activeId = car?.id ?? null;
    this.refresh();
  }

  private nextMetric(): void {
    this.metricIndex = (this.metricIndex + 1) % this.metrics.length;
    this.metricMs = 0;
    this.refresh();
  }

  /** The order to show: finished cars by place, then the field, then cars that are out. */
  private order(): CarState[] {
    const r = this.race;
    const finished = r.cars.filter((c) => c.finished).sort((a, b) => a.place - b.place);
    const out = r.cars.filter((c) => c.out && !c.finished);
    return [...finished, ...r.raceOrder(), ...out];
  }

  refresh(): void {
    const race = this.race;
    const order = this.order();
    const racing = race.raceOrder();
    const leader = racing[0];
    const lap = Math.min(race.laps, Math.max(1, ...racing.map((c) => race.lapOf(c)), 1));
    this.lapText.text = `LAP ${lap}/${race.laps}   ·   ROUND ${Math.max(1, race.round)}`;
    const metric = this.metrics[this.metricIndex];
    this.metricText.text = `${metric.title}  ›`;

    order.forEach((car, i) => {
      const row = this.rows.get(car.id);
      if (!row) return;
      const h = this.rowH;
      if (row.index !== i) {
        // Moved up or down: show an arrow for a few seconds and slide the row.
        row.arrow.text = i < row.index ? '▲' : '▼';
        row.arrow.style.fill = i < row.index ? 0x2ec27e : 0xff3b30;
        row.arrowMs = 3500;
        const from = row.view.y;
        const to = this.rowY(i);
        void tween(350, (t) => (row.view.y = from + (to - from) * t));
        row.index = i;
      }
      const active = car.id === this.activeId;
      const human = this.humans.includes(car.name);
      row.bg.clear().rect(4, 1, this.width_ - 8, h - 2).fill({ color: active ? 0x2b3440 : human ? 0x2a1d16 : i % 2 ? 0x141920 : 0x10141a, alpha: 1 });
      const boxColor = i === 0 ? 0xf5c518 : i === 1 ? 0xc0c7d0 : i === 2 ? 0xd4a373 : 0x1e252e;
      row.posBox.clear().roundRect(6, 3, 32, h - 6, 5).fill(boxColor);
      row.pos.text = String(i + 1);
      row.pos.style.fill = i < 3 ? 0x111111 : 0xffffff;
      row.name.alpha = car.out ? 0.45 : 1;

      // Tires: a ring in the tire's color with its letter (red ring = worn out).
      row.tire.clear();
      if (race.f1.tires && !car.out) {
        const r = h * 0.36;
        const worn = inDangerZone(car.tire, race.f1Config);
        row.tire.circle(0, 0, r).fill(0x111111).stroke({ width: Math.max(2, h * 0.1), color: compoundColors[car.tire.compound] });
        if (worn) row.tire.circle(r * 0.95, -r * 0.95, 3).fill(0xff3b30);
        row.tireText.text = tireLetters[car.tire.compound];
        row.tireText.style.fill = compoundColors[car.tire.compound];
      } else {
        row.tireText.text = '';
      }

      // A tag for special states.
      let tag = '';
      let tagColor = 0;
      if (car.out) [tag, tagColor] = ['OUT', 0xff3b30];
      else if (car.finished) [tag, tagColor] = ['FINISH', 0xffffff];
      else if (car.pitState === 'inPit') [tag, tagColor] = ['PIT', 0xf5c518];
      row.tag.text = tag;
      row.tag.style.fill = 0x0b0e12;
      row.tag.visible = !!tag;
      if (tag) {
        const w = row.tag.width + 10;
        row.tire.rect(264 - 222 - w / 2, -h * 0.32, w, h * 0.64).fill(tagColor);
      }

      row.value.text = car.out ? '–' : metric.value(race, car, leader);
    });
    this.drawTimer();
  }

  private drawTimer(): void {
    const left = 1 - this.metricMs / METRIC_MS;
    this.timer.clear().rect(0, 64, this.width_ * left, 3).fill({ color: theme.colors.accent, alpha: 0.8 });
  }

  /** Call every frame. */
  tick(deltaMs: number): void {
    this.metricMs += deltaMs;
    if (this.metricMs >= METRIC_MS) this.nextMetric();
    else this.drawTimer();
    for (const row of this.rows.values()) {
      if (row.arrowMs > 0) {
        row.arrowMs -= deltaMs;
        row.arrow.alpha = Math.min(1, row.arrowMs / 600);
        if (row.arrowMs <= 0) row.arrow.text = '';
      }
    }
  }
}
