import { lapChoices } from '../../engine/race';
import { weatherModeNames, type WeatherMode } from '../../engine/weather';
import { Container, Graphics, Text } from 'pixi.js';
import { cleanName, pickNames } from '../../engine/names';
import { createRng } from '../../engine/random';
import { askText } from '../ui/textPrompt';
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

  /** Bot names for this race: random, but the player can change any of them. */
  private botNames: string[] = [];

  constructor() {
    super();
    this.botNames = pickNames(this.setup.bots, createRng(newSeed()), this.setup.humans);
    const c = theme.colors;
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));
    const title = new Text({ text: 'Single race', style: { fontFamily: theme.font, fontSize: 56, fontWeight: '900', fill: c.text } });
    title.position.set(90, 50);
    this.addChild(title);

    // Picking a track sets its usual lap count, so the Laps row shows it too.
    const lapsRow = new Stepper('Laps', lapChoices, this.setup.laps, (n) => String(n), (n) => {
      this.setup.laps = n;
      this.refresh();
    });
    const rows = [
      new Stepper('Track', allTracks, this.setup.track, (t) => t.name, (t) => {
        this.setup.track = t;
        this.setup.laps = t.defaultLaps;
        lapsRow.select(t.defaultLaps);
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
      lapsRow,
      new Stepper('Human players', [0, 1, 2, 3, 4], 1, (n) => (n === 0 ? '0 (watch the bots)' : `${n} (hot seat)`), (n) => {
        const old = this.setup.humans;
        this.setup.humans = Array.from({ length: n }, (_, i) => old[i] ?? cleanName(`Player ${i + 1}`, [...old, ...this.botNames])!);
        this.refresh();
      }),
      new Stepper('Bots', Array.from({ length: 21 }, (_, i) => i), this.setup.bots, (n) => String(n), (n) => {
        this.setup.bots = n;
        this.fitBotNames();
        this.refresh();
      }),
      new Stepper<NonNullable<RaceSetup['grid']>>('Starting grid', ['random', 'humans-front', 'humans-back'], 'random', (g) => ({ random: 'Random', 'humans-front': 'Humans at the front', 'humans-back': 'Humans at the back', order: 'Set order' })[g], (g) => {
        this.setup.grid = g;
        this.refresh();
      }),
      new Stepper<NonNullable<RaceSetup['upgrades']>>('Upgrade cards', ['pick', 'draft', 'random', 'off'], this.setup.upgrades ?? 'pick', (u) => ({ pick: 'Pick 2 before the race', draft: 'Snake draft (2 each)', random: '2 random', off: 'None' })[u], (u) => {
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
    const names = new Button({ label: 'Driver names', width: 180, center: true, fontSize: 22, onClick: () => this.openNames() });
    names.position.set(610, 130 + rows.length * 60 + 20);
    this.addChild(start, back, names);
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
      `Drivers: ${[...s.humans, ...this.botNames].join(', ')}\n` +
      (total < 2 ? 'You need at least 2 cars.' : '') +
      (s.rules === 'base' && s.weather && s.weather !== 'dry' ? 'Weather only comes with the F1 rules.\n' : '') +
      (s.humans.length > 1 ? 'Hot seat: pass the computer to each player when the game asks. Your hand stays hidden from the others.' : '');
  }

  private start(): void {
    if (this.setup.humans.length + this.setup.bots < 2) return;
    this.setup.seed = newSeed();
    this.game.show(new RaceScreen({ ...this.setup, botNames: [...this.botNames] }));
  }

  /** Keep the names already picked (or typed) and add or drop names to match the bot count. */
  private fitBotNames(): void {
    const n = this.setup.bots;
    if (this.botNames.length > n) this.botNames = this.botNames.slice(0, n);
    else if (this.botNames.length < n) {
      this.botNames.push(...pickNames(n - this.botNames.length, createRng(newSeed()), [...this.setup.humans, ...this.botNames]));
    }
  }

  private namesPanel: Container | null = null;

  /** A panel with every driver's name. Click a name to type a new one. */
  private openNames(): void {
    this.namesPanel?.destroy({ children: true });
    const panel = new Container();
    this.namesPanel = panel;
    const c = theme.colors;
    panel.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x000000, alpha: 0.7 }));
    panel.eventMode = 'static';
    const box = new Graphics().roundRect(150, 70, 1300, 760, 20).fill(c.panel).stroke({ width: 3, color: c.accent });
    panel.addChild(box);
    const head = new Text({ text: 'Driver names', style: { fontFamily: theme.font, fontSize: 40, fontWeight: '900', fill: c.text } });
    head.position.set(190, 95);
    const help = new Text({ text: 'Click a name to change it. Bots get random names; roll new ones any time.', style: { fontFamily: theme.font, fontSize: 20, fill: c.textDim } });
    help.position.set(190, 150);
    panel.addChild(head, help);

    const all = [...this.setup.humans.map((name, i) => ({ name, human: true, i })), ...this.botNames.map((name, i) => ({ name, human: false, i }))];
    all.forEach((d, k) => {
      const col = k % 4;
      const row = Math.floor(k / 4);
      const chip = new Button({
        label: `${d.human ? '🎮 ' : ''}${d.name}`,
        width: 290,
        height: 46,
        fontSize: 20,
        center: true,
        primary: d.human,
        onClick: async () => {
          const typed = await askText(d.human ? `Name for player ${d.i + 1}` : 'Name for this bot', d.name, { okLabel: 'Save' });
          if (typed === null) return;
          const others = [...this.setup.humans, ...this.botNames].filter((n) => n !== d.name);
          const clean = cleanName(typed, others);
          if (!clean) return;
          if (d.human) this.setup.humans[d.i] = clean;
          else this.botNames[d.i] = clean;
          this.refresh();
          this.openNames();
        },
      });
      chip.position.set(190 + col * 310, 200 + row * 56);
      panel.addChild(chip);
    });

    const reroll = new Button({ label: '🎲 New random bot names', width: 360, height: 56, fontSize: 22, center: true, onClick: () => {
      this.botNames = pickNames(this.setup.bots, createRng(newSeed()), this.setup.humans);
      this.refresh();
      this.openNames();
    } });
    reroll.position.set(190, 750);
    const done = new Button({ label: 'Done', width: 220, height: 56, primary: true, center: true, onClick: () => {
      panel.destroy({ children: true });
      this.namesPanel = null;
    } });
    done.position.set(1190, 750);
    panel.addChild(reroll, done);
    this.addChild(panel);
  }
}
