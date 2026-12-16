import { Container, Graphics, Text } from 'pixi.js';
import { roughRounds, SECTORS, type OutlookItem, type Weather, type WeatherState } from '../../engine/weather';
import { theme } from '../theme';

/**
 * The weather box at the top of the race screen.
 *
 *  Left:  the 3 track sectors right now, each with a drawn icon.
 *  Right: the weather report: what's coming, ROUGHLY when, and ROUGHLY how long.
 *  Bottom: a strip of the next rounds. Solid blue = the radar can see it
 *          (exact). Faded blue edges = the forecast isn't sure when it starts/ends.
 */
export class WeatherPanel extends Container {
  static readonly WIDTH = 520;
  static readonly HEIGHT = 118;
  /** How many rounds the strip at the bottom shows. */
  static readonly STRIP = 24;

  private readonly bg = new Graphics();
  private readonly icons = new Container();
  private readonly strip = new Graphics();
  private readonly title: Text;
  private readonly line1: Text;
  private readonly line2: Text;
  private readonly line3: Text;
  private readonly stripLabel: Text;
  private readonly sectorLabels: Text[] = [];

  constructor() {
    super();
    const style = (size: number, fill: number, weight: '600' | '700' | '900' = '600') => ({ fontFamily: theme.font, fontSize: size, fontWeight: weight, fill });
    this.title = new Text({ text: 'TRACK NOW', style: { ...style(11, theme.colors.textDim, '700'), letterSpacing: 1.5 } });
    this.title.position.set(12, 6);
    this.line1 = new Text({ text: '', style: style(17, theme.colors.text, '700') });
    this.line2 = new Text({ text: '', style: style(14, 0xb8c4d2) });
    this.line3 = new Text({ text: '', style: style(12, theme.colors.textDim) });
    this.line1.position.set(256, 20);
    this.line2.position.set(256, 42);
    this.line3.position.set(256, 61);
    const report = new Text({ text: 'WEATHER REPORT', style: { ...style(11, theme.colors.textDim, '700'), letterSpacing: 1.5 } });
    report.position.set(214, 6);
    this.stripLabel = new Text({ text: '', style: style(11, theme.colors.textDim) });
    this.stripLabel.position.set(12, 82);
    this.addChild(this.bg, this.icons, this.strip, this.title, report, this.line1, this.line2, this.line3, this.stripLabel);
    for (let s = 0; s < SECTORS; s++) {
      const t = new Text({ text: `S${s + 1}`, style: style(11, theme.colors.textDim, '700') });
      t.anchor.set(0.5, 0);
      t.position.set(12 + 30 + s * 62, 64);
      this.sectorLabels.push(t);
      this.addChild(t);
    }
    this.bg.roundRect(0, 0, WeatherPanel.WIDTH, WeatherPanel.HEIGHT, 12).fill({ color: theme.colors.panel, alpha: 0.86 }).stroke({ color: 0x2a3340, width: 1 });
  }

  refresh(w: Weather, round: number, roundsPerLap: number, horizon: number): void {
    // Sectors now.
    for (const c of this.icons.removeChildren()) c.destroy({ children: true });
    for (let s = 0; s < SECTORS; s++) {
      const state = w.at(round, s);
      const tile = new Graphics();
      tile.roundRect(12 + s * 62, 22, 60, 40, 8).fill(tileColor[state]);
      this.icons.addChild(tile);
      const icon = weatherIcon(state, 30);
      icon.position.set(12 + 30 + s * 62, 42);
      this.icons.addChild(icon);
    }

    // The report.
    const items = w.outlook(round, horizon);
    const main = items.find((i) => i.now) ?? items.find((i) => !i.far) ?? null;
    const later = items.filter((i) => i !== main);
    let state: WeatherState = 'dry';
    if (!main) {
      this.line1.text = later.length > 0 ? 'Dry for now' : 'No rain expected';
      this.line2.text = later.length > 0 ? `${later[0].state === 'snow' ? 'Snow' : 'Rain'} possible later in the race` : 'Clear skies on the radar';
      this.line3.text = '';
    } else {
      state = main.state;
      const name = nameOf(main);
      if (main.now) {
        this.line1.text = `${name} now`;
        this.line2.text = main.state === 'snow' ? 'The race is stopped' : main.endsIn! > 0 ? `Expected to ease in ${roughRounds(main.endsIn!)} rounds` : 'Should ease any time now';
      } else {
        const when = main.startsIn <= 0 ? 'due any moment' : main.radar ? `in ${main.startsIn} round${main.startsIn === 1 ? '' : 's'}` : `in ${roughRounds(main.startsIn)} rounds`;
        this.line1.text = `${name} ${when}`;
        this.line2.text = main.state === 'snow' ? 'Snow stops the race!' : `Lasting ${roughRounds(main.lasts!)} rounds (≈${roughLaps(main.lasts!, roundsPerLap)})`;
      }
      const next = later.find((i) => !i.far);
      this.line3.text = next
        ? `Then: ${nameOf(next).toLowerCase()} in ${roughRounds(next.startsIn)}${next.state === 'snow' ? ' (race stops!)' : ''}`
        : main.radar && !main.now
          ? 'Radar: start time is certain'
          : main.now
            ? 'The end time is a guess'
            : 'Estimates: could be a few rounds off';
    }
    const big = weatherIcon(main ? state : 'dry', 34);
    big.position.set(232, 44);
    this.icons.addChild(big);

    // The strip: the next STRIP rounds.
    this.drawStrip(w, round, roundsPerLap, items);
  }

  private drawStrip(w: Weather, round: number, roundsPerLap: number, items: OutlookItem[]): void {
    const n = WeatherPanel.STRIP;
    const x0 = 12;
    const y0 = 98;
    const width = WeatherPanel.WIDTH - 24;
    const cell = width / n;
    const g = this.strip.clear();
    g.roundRect(x0, y0, width, 12, 4).fill(0x26303b);
    // What the report expects, per round (fuzzy), and what the radar sees (exact).
    for (let k = 0; k < n; k++) {
      const r = round + k;
      const radar = k <= 2;
      const e = radar ? { state: w.expected(round, r), sure: true } : expectedFuzzy(items, k);
      if (e.state === 'dry') continue;
      const color = e.state === 'heavy' ? 0x2f6fe0 : e.state === 'snow' ? 0xe8f1ff : 0x5aa9ff;
      g.rect(x0 + k * cell + 0.5, y0, cell - 1, 12).fill({ color, alpha: radar ? 1 : e.sure ? 0.8 : 0.35 });
    }
    // Lap marks.
    for (let k = roundsPerLap; k < n; k += roundsPerLap) g.rect(x0 + k * cell - 0.5, y0 - 3, 1, 18).fill({ color: 0xffffff, alpha: 0.35 });
    // "Now" marker.
    g.poly([x0 + cell / 2 - 5, y0 - 6, x0 + cell / 2 + 5, y0 - 6, x0 + cell / 2, y0]).fill(theme.colors.accent);
    this.stripLabel.text = `Next ${n} rounds  ·  white ticks = about 1 lap  ·  faded = not sure`;
  }
}

/** What the report says for a round `k` rounds from now, and how sure it is. */
function expectedFuzzy(items: OutlookItem[], k: number): { state: WeatherState; sure: boolean } {
  for (const i of items) {
    if (i.far) continue;
    if (i.state === 'snow') {
      if (k >= i.startsIn) return { state: 'snow', sure: k >= i.startsIn + 2 };
      continue;
    }
    const from = i.now ? 0 : i.startsIn;
    const to = i.now ? (i.endsIn ?? 0) : i.startsIn + (i.lasts ?? 0);
    // The edges are the unsure part: about 2 rounds at the start, ~15% at the end.
    const startFuzz = i.now || i.radar ? 0 : 2;
    const endFuzz = Math.max(2, Math.round((i.lasts ?? 0) * 0.15));
    if (k >= from - startFuzz && k < to + endFuzz) {
      const sure = k >= from + startFuzz && k < to - endFuzz;
      return { state: i.state, sure };
    }
  }
  return { state: 'dry', sure: true };
}

function nameOf(i: OutlookItem): string {
  if (i.state === 'snow') return 'Snow';
  if (i.shower) return 'Passing shower';
  return i.state === 'heavy' ? 'Heavy rain' : 'Light rain';
}

function roughLaps(rounds: number, roundsPerLap: number): string {
  const laps = Math.round((rounds / roundsPerLap) * 2) / 2;
  if (laps < 1) return 'under a lap';
  return `${laps} lap${laps === 1 ? '' : 's'}`;
}

const tileColor: Record<WeatherState, number> = {
  dry: 0x2b3a2e,
  light: 0x23415f,
  heavy: 0x1a2c55,
  snow: 0x51606f,
};

/**
 * A drawn weather icon (not an emoji, so it looks the same everywhere).
 * Centered on (0, 0), about `size` pixels wide.
 */
export function weatherIcon(state: WeatherState, size: number): Container {
  const c = new Container();
  const g = new Graphics();
  c.addChild(g);
  const s = size / 30;
  const sun = (x: number, y: number, r: number) => {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.moveTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35)
        .lineTo(x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8)
        .stroke({ color: 0xffc83d, width: 2.2 * s, cap: 'round' });
    }
    g.circle(x, y, r).fill(0xffc83d);
    g.circle(x - r * 0.3, y - r * 0.3, r * 0.35).fill({ color: 0xffffff, alpha: 0.35 });
  };
  const cloud = (x: number, y: number, color: number) => {
    g.circle(x - 7 * s, y + 1 * s, 6 * s).fill(color);
    g.circle(x + 1 * s, y - 3 * s, 8 * s).fill(color);
    g.circle(x + 8 * s, y + 2 * s, 5.5 * s).fill(color);
    g.roundRect(x - 13 * s, y + 1 * s, 26 * s, 7 * s, 3.5 * s).fill(color);
  };
  const drops = (x: number, y: number, count: number, color: number) => {
    for (let i = 0; i < count; i++) {
      const dx = x + (i - (count - 1) / 2) * 6 * s;
      g.moveTo(dx + 1.5 * s, y).lineTo(dx - 1.5 * s, y + 6 * s).stroke({ color, width: 2 * s, cap: 'round' });
    }
  };
  switch (state) {
    case 'dry':
      sun(0, 0, 7 * s);
      break;
    case 'light':
      sun(6 * s, -6 * s, 5 * s);
      cloud(-1 * s, -1 * s, 0xe3e9f0);
      drops(-1 * s, 10 * s, 2, 0x5aa9ff);
      break;
    case 'heavy':
      cloud(0, -3 * s, 0x8a97aa);
      drops(-3 * s, 8 * s, 3, 0x4a96ff);
      g.poly([4 * s, 5 * s, 9 * s, 5 * s, 6 * s, 10 * s, 10 * s, 10 * s, 2 * s, 18 * s, 4.5 * s, 11.5 * s, 1 * s, 11.5 * s]).fill(0xffd84a);
      break;
    case 'snow':
      cloud(0, -4 * s, 0xd5dde7);
      for (let i = 0; i < 3; i++) {
        const fx = (i - 1) * 7 * s;
        const fy = 10 * s + (i % 2) * 3 * s;
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          g.moveTo(fx - Math.cos(a) * 2.6 * s, fy - Math.sin(a) * 2.6 * s)
            .lineTo(fx + Math.cos(a) * 2.6 * s, fy + Math.sin(a) * 2.6 * s)
            .stroke({ color: 0xffffff, width: 1.4 * s, cap: 'round' });
        }
      }
      break;
  }
  return c;
}
