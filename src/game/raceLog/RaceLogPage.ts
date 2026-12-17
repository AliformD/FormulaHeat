import ring from '../../data/tracks/test-ring.json';
import twisty from '../../data/tracks/test-twisty.json';
import { trackDataFromFile } from '../../engine/trackFile';
import { builtInTracks } from '../race/raceSetup';
import { Bot, makeProfile } from '../../engine/bot';
import { allF1, baseHeatOnly } from '../../engine/f1';
import { createRng } from '../../engine/random';
import { describeEvent, type RaceEvent } from '../../engine/log';
import { MAX_LAPS, Race, type Driver } from '../../engine/race';
import { botNames, results } from '../../engine/simulate';
import { spaceOf, type TrackData } from '../../engine/track';
import { carColors } from '../theme';

/**
 * The Phase 1 test page: a text log of a whole race between bots.
 *
 * This is plain web page stuff (HTML), not PixiJS. It sits on top of the
 * game while it is open. It goes away when the real race screen arrives.
 */

const tracks: TrackData[] = [...builtInTracks.map((t) => trackDataFromFile(t)), ring, twisty];

const css = `
.rl { position: fixed; inset: 0; overflow: auto; background: #101317; color: #e9edf2;
  font: 400 18px/1.6 'Titillium Web', system-ui, sans-serif; z-index: 10; }
.rl-inner { max-width: 980px; margin: 0 auto; padding: 28px 24px 80px; }
.rl h1 { font-size: 34px; font-weight: 900; margin: 0 0 4px; }
.rl h1 span { color: #ff5a1f; font-style: italic; }
.rl .sub { color: #8c96a3; margin: 0 0 22px; }
.rl .controls { display: flex; flex-wrap: wrap; gap: 14px 22px; align-items: end; background: #0c0f13;
  border: 1px solid #2c333c; border-radius: 12px; padding: 16px 18px; margin-bottom: 22px; }
.rl label { display: flex; flex-direction: column; font-size: 15px; color: #8c96a3; font-weight: 600; }
.rl select, .rl input { font: 600 18px 'Titillium Web', system-ui, sans-serif; background: #1a1f26; color: #e9edf2;
  border: 1px solid #2c333c; border-radius: 8px; padding: 6px 10px; margin-top: 4px; }
.rl input { width: 110px; }
.rl button { font: 700 18px 'Titillium Web', system-ui, sans-serif; border: 0; border-radius: 8px; padding: 9px 18px;
  cursor: pointer; background: #1a1f26; color: #e9edf2; border: 1px solid #2c333c; }
.rl button.primary { background: #ff5a1f; border-color: #ff5a1f; }
.rl button:hover { border-color: #ff5a1f; }
.rl .back { position: sticky; top: 0; float: right; }
.rl h2 { font-size: 24px; margin: 26px 0 10px; }
.rl table { border-collapse: collapse; width: 100%; font-size: 17px; }
.rl th, .rl td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #222930; }
.rl th { color: #8c96a3; font-weight: 600; }
.rl .dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 8px; vertical-align: middle; }
.rl details { background: #0c0f13; border: 1px solid #222930; border-radius: 10px; margin: 8px 0; }
.rl summary { cursor: pointer; padding: 8px 14px; font-weight: 700; }
.rl summary .order { font-weight: 400; color: #8c96a3; font-size: 15px; margin-left: 10px; }
.rl .lines { padding: 4px 16px 12px 16px; }
.rl .line { padding: 2px 0 2px 10px; border-left: 3px solid transparent; }
.rl .line.plan { color: #b8c1cc; }
.rl .line.corner-pay { border-color: #ffb21f; }
.rl .line.spinout { border-color: #ff3b3b; color: #ff8a8a; font-weight: 700; }
.rl .line.finish { border-color: #2ec27e; color: #7fe0ae; font-weight: 700; }
.rl .line.boost, .rl .line.slipstream, .rl .line.adrenaline { border-color: #2f8cff; }
.rl .line.small { color: #8c96a3; font-size: 16px; }
.rl .key { color: #8c96a3; font-size: 15px; margin: 6px 0 0; }
.rl .key b { font-weight: 700; }
`;

interface RoundBlock {
  round: number;
  lines: { text: string; cls: string }[];
  order: string;
}

export class RaceLogPage {
  private readonly root: HTMLDivElement;
  private readonly output: HTMLDivElement;

  constructor(onClose: () => void) {
    if (!document.getElementById('rl-style')) {
      const style = document.createElement('style');
      style.id = 'rl-style';
      style.textContent = css;
      document.head.appendChild(style);
    }

    this.root = document.createElement('div');
    this.root.className = 'rl';
    this.root.innerHTML = `
      <div class="rl-inner">
        <button class="back">Back to title</button>
        <h1>Test race <span>log</span></h1>
        <p class="sub">Phase 1: the rules engine. Bots race on a track made only of numbers. Read the log to check the rules feel right.</p>
        <div class="controls">
          <label>Track <select data-k="track">${tracks.map((t, i) => `<option value="${i}">${t.name} (${t.spaces} spaces)</option>`).join('')}</select></label>
          <label>Bots <input data-k="bots" type="number" min="2" max="20" value="6"></label>
          <label>Laps <input data-k="laps" type="number" min="1" max="99" value="2"></label>
          <label>Seed <input data-k="seed" type="number" min="1" value="1"></label>
          <label>Rules <select data-k="rules"><option value="f1">F1 rules</option><option value="base">Base board game</option></select></label>
          <button class="primary" data-k="run">Run race</button>
          <button data-k="new">New random race</button>
        </div>
        <div data-k="out"></div>
      </div>`;
    document.body.appendChild(this.root);

    this.output = this.q('out') as HTMLDivElement;
    this.root.querySelector('.back')!.addEventListener('click', () => {
      this.root.remove();
      onClose();
    });
    this.q('run').addEventListener('click', () => this.run());
    this.q('new').addEventListener('click', () => {
      (this.q('seed') as HTMLInputElement).value = String(1 + Math.floor(Math.random() * 99999));
      this.run();
    });
    this.run();
  }

  private q(key: string): HTMLElement {
    return this.root.querySelector(`[data-k="${key}"]`) as HTMLElement;
  }

  private num(key: string, min: number, max: number): number {
    const input = this.q(key) as HTMLInputElement;
    const n = Math.min(max, Math.max(min, Math.round(Number(input.value) || min)));
    input.value = String(n);
    return n;
  }

  private run(): void {
    const track = tracks[Number((this.q('track') as HTMLSelectElement).value)];
    const bots = this.num('bots', 2, 20);
    const laps = this.num('laps', 1, MAX_LAPS);
    const seed = this.num('seed', 1, 999999999);

    const f1 = (this.q('rules') as HTMLSelectElement).value === 'f1';
    const race = new Race({ track, cars: botNames.slice(0, bots), laps, seed, f1: f1 ? allF1 : baseHeatOnly });
    const drivers = new Map<number, Driver>();
    const rng = createRng(seed);
    for (const car of race.cars) {
      const bot = new Bot(makeProfile('normal', rng), seed * 13 + car.id);
      if (f1) race.setStartingTire(car, bot.startingTire(race));
      drivers.set(car.id, bot);
    }

    // Play round by round, so we can save the running order after each round.
    const blocks: RoundBlock[] = [];
    let seen = 0;
    while (!race.isOver && race.round < 500) {
      race.playRound(drivers);
      const newEvents = race.events.slice(seen);
      seen = race.events.length;
      const order = race
        .raceOrder()
        .map((c) => `${c.name} (lap ${race.lapOf(c)}, space ${spaceOf(track, c.distance)})`)
        .join(', ');
      blocks.push({
        round: race.round,
        lines: newEvents.filter((e) => e.type !== 'round').map((e) => ({ text: describeEvent(e, track.spaces), cls: lineClass(e) })),
        order: order ? `Order: ${order}` : 'Everyone has finished.',
      });
    }

    const colorOf = new Map(race.cars.map((c, i) => [c.name, carColors[i % carColors.length]]));
    const dot = (name: string) => `<span class="dot" style="background:#${colorOf.get(name)!.toString(16).padStart(6, '0')}"></span>`;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

    const corners = track.corners.map((c) => `after space ${c.afterSpace}: speed ${c.speed}`).join(' · ');
    const table = results(race)
      .map(
        (c) => `<tr><td>${c.place || '-'}</td><td>${dot(c.name)}${c.name}</td><td>${c.stats.spinOuts}</td><td>${c.stats.heatPaid}</td><td>${c.stats.boosts}</td><td>${c.stats.slipstreams}</td></tr>`,
      )
      .join('');

    this.output.innerHTML = `
      <h2>Results: ${track.name}, ${laps} lap${laps > 1 ? 's' : ''}, ${race.round} rounds</h2>
      <p class="key">Corners: ${corners}</p>
      <table>
        <tr><th>Place</th><th>Driver</th><th>Spin outs</th><th>Heat paid</th><th>Boosts</th><th>Slipstreams</th></tr>
        ${table}
      </table>
      <h2>Round by round</h2>
      <p class="key">Click a round to open it. <b style="color:#ffb21f">Orange</b> = paid Heat in a corner. <b style="color:#ff8a8a">Red</b> = spin out. <b style="color:#2f8cff">Blue</b> = boost, slipstream, adrenaline. <b style="color:#7fe0ae">Green</b> = finish.</p>
      ${blocks
        .map(
          (b, i) => `<details${i === 0 ? ' open' : ''}><summary>Round ${b.round}<span class="order">${esc(b.order)}</span></summary>
            <div class="lines">${b.lines.map((l) => `<div class="line ${l.cls}">${esc(l.text)}</div>`).join('')}</div></details>`,
        )
        .join('')}`;
  }
}

function lineClass(e: RaceEvent): string {
  switch (e.type) {
    case 'plan':
      return 'plan';
    case 'corner':
      return e.heatPaid > 0 ? 'corner-pay' : 'small';
    case 'spinout':
    case 'finish':
    case 'boost':
    case 'slipstream':
    case 'adrenaline':
      return e.type;
    case 'blowout':
    case 'out':
      return 'spinout';
    case 'overtake':
    case 'limp':
      return 'boost';
    case 'cooldown':
    case 'wear':
    case 'tires':
    case 'skip':
    case 'discard':
    case 'reshuffle':
    case 'lap':
      return 'small';
    default:
      return '';
  }
}
