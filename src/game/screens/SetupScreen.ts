import { weatherModeNames, type WeatherMode } from '../../engine/weather';
import { Graphics, Text } from 'pixi.js';
import type { BotSkill } from '../../engine/bot';
import { allTracks, defaultSetup, newSeed, type RaceSetup } from '../race/raceSetup';
import type { TrackFile } from '../../engine/trackFile';
import { TrackPreview } from '../editor/TrackPreview';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Stepper } from '../ui/Stepper';
import { RaceScreen } from './RaceScreen';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';

/** Pick the track, laps, players and bots, then start the race. */
export class SetupScreen extends Screen {
  private readonly setup: RaceSetup = defaultSetup();
  private readonly summary: Text;
  private readonly preview = new TrackPreview(700, 400);

  constructor() {
    super();
    const c = theme.colors;
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));
    const title = new Text({ text: 'Single race', style: { fontFamily: theme.font, fontSize: 56, fontWeight: '900', fill: c.text } });
    title.position.set(90, 50);
    this.addChild(title);

    const rows = [
      new Stepper('Track', allTracks, this.setup.track, (t) => t.name, (t) => {
        this.setup.track = t;
        this.setup.laps = t.defaultLaps;
        this.refresh();
      }),
      new Stepper<RaceSetup['rules']>('Rules', ['f1', 'base'], this.setup.rules, (r) => (r === 'f1' ? 'F1 (tires, pits, ERS...)' : 'Base board game'), (r) => {
        this.setup.rules = r;
        this.refresh();
      }),
      new Stepper<WeatherMode>('Weather', ['dry', 'changeable', 'wet', 'wild'], this.setup.weather ?? 'changeable', (w) => weatherModeNames[w], (w) => {
        this.setup.weather = w;
        this.refresh();
      }),
      new Stepper('Laps', [1, 2, 3, 4, 5], this.setup.laps, (n) => String(n), (n) => {
        this.setup.laps = n;
        this.refresh();
      }),
      new Stepper('Human players', [0, 1, 2, 3, 4], 1, (n) => (n === 0 ? '0 (watch the bots)' : `${n} (hot seat)`), (n) => {
        this.setup.humans = Array.from({ length: n }, (_, i) => `Player ${i + 1}`);
        this.refresh();
      }),
      new Stepper('Bots', Array.from({ length: 21 }, (_, i) => i), this.setup.bots, (n) => String(n), (n) => {
        this.setup.bots = n;
        this.refresh();
      }),
      new Stepper<NonNullable<RaceSetup['grid']>>('Starting grid', ['random', 'humans-front', 'humans-back'], 'random', (g) => ({ random: 'Random', 'humans-front': 'Humans at the front', 'humans-back': 'Humans at the back' })[g], (g) => {
        this.setup.grid = g;
        this.refresh();
      }),
      new Stepper<NonNullable<RaceSetup['upgrades']>>('Upgrade cards', ['pick', 'random', 'off'], this.setup.upgrades ?? 'pick', (u) => ({ pick: 'Pick 2 before the race', random: '2 random', off: 'None' })[u], (u) => {
        this.setup.upgrades = u;
        this.refresh();
      }),
      new Stepper<BotSkill>('Bot skill', ['easy', 'normal', 'hard'], this.setup.botSkill, (s) => s[0].toUpperCase() + s.slice(1), (s) => {
        this.setup.botSkill = s;
        this.refresh();
      }),
    ];
    rows.forEach((r, i) => {
      r.position.set(90, 130 + i * 60);
      this.addChild(r);
    });

    this.summary = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 20, fill: c.textDim, wordWrap: true, wordWrapWidth: 700, lineHeight: 28 } });
    this.summary.position.set(800, 170);
    this.addChild(this.summary);
    this.preview.position.set(800, 440);
    this.addChild(this.preview);

    const start = new Button({ label: 'Start race', primary: true, width: 300, center: true, onClick: () => this.start() });
    start.position.set(90, 130 + rows.length * 60 + 20);
    const back = new Button({ label: 'Back', width: 200, center: true, onClick: () => this.game.show(new TitleScreen()) });
    back.position.set(410, 130 + rows.length * 60 + 20);
    this.addChild(start, back);
    this.refresh();
  }

  private previewOf: TrackFile | null = null;

  private refresh(): void {
    const s = this.setup;
    const total = s.humans.length + s.bots;
    const t = s.track;
    if (this.previewOf !== t) {
      this.preview.show(t);
      this.previewOf = t;
    }
    this.summary.text =
      `${t.name}\n${t.description ?? ''}\n\n` +
      `${total} car${total === 1 ? '' : 's'}: ${s.humans.length} human, ${s.bots} bot${s.bots === 1 ? '' : 's'}.\n` +
      (total < 2 ? 'You need at least 2 cars.' : '') +
      (s.rules === 'base' && s.weather && s.weather !== 'dry' ? 'Weather only comes with the F1 rules.\n' : '') +
      (s.humans.length > 1 ? 'Hot seat: pass the computer to each player when the game asks. Your hand stays hidden from the others.' : '');
  }

  private start(): void {
    if (this.setup.humans.length + this.setup.bots < 2) return;
    this.setup.seed = newSeed();
    this.game.show(new RaceScreen({ ...this.setup }));
  }
}
