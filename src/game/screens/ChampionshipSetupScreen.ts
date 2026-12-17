import { lapChoices } from '../../engine/race';
import { Graphics, Text } from 'pixi.js';
import type { BotSkill } from '../../engine/bot';
import { createChampionship, deleteSavedChampionship, loadChampionship, type ChampionshipKind } from '../../engine/championship';
import { allF1, baseHeatOnly } from '../../engine/f1';
import { createRng } from '../../engine/random';
import { weatherModeNames, type WeatherMode } from '../../engine/weather';
import { allTracks, newSeed } from '../race/raceSetup';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { Stepper } from '../ui/Stepper';
import { ChampionshipScreen } from './ChampionshipScreen';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';

/**
 * Set up a Grand Prix (a few races, points) or a season (more races,
 * points, money, a shop and decks that grow). A saved one can be continued.
 */
export class ChampionshipSetupScreen extends Screen {
  private races: number;
  private laps = 2;
  private humans = 1;
  private bots = 7;
  private skill: BotSkill = 'normal';
  private rules: 'f1' | 'base' = 'f1';
  private weather: WeatherMode = 'changeable';
  private readonly summary: Text;

  constructor(private readonly kind: ChampionshipKind) {
    super();
    const c = theme.colors;
    this.races = kind === 'gp' ? 3 : 6;
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));
    const title = new Text({ text: kind === 'gp' ? 'Grand Prix' : 'Season', style: { fontFamily: theme.font, fontSize: 54, fontWeight: '900', fill: c.text } });
    title.position.set(90, 40);
    this.addChild(title);

    const raceCounts = kind === 'gp' ? [2, 3, 4, 5] : [4, 6, 8, 10, 12];
    const rows = [
      new Stepper('Races', raceCounts, this.races, (n) => String(n), (n) => {
        this.races = n;
        this.refresh();
      }),
      new Stepper('Laps per race', lapChoices, this.laps, (n) => String(n), (n) => {
        this.laps = n;
        this.refresh();
      }),
      new Stepper('Human players', [1, 2, 3, 4], this.humans, (n) => `${n} (hot seat)`, (n) => {
        this.humans = n;
        this.refresh();
      }),
      new Stepper('Bots', Array.from({ length: 20 }, (_, i) => i), this.bots, (n) => String(n), (n) => {
        this.bots = n;
        this.refresh();
      }),
      new Stepper<BotSkill>('Bot skill', ['easy', 'normal', 'hard'], this.skill, (s) => s[0].toUpperCase() + s.slice(1), (s) => {
        this.skill = s;
        this.refresh();
      }),
      new Stepper<'f1' | 'base'>('Rules', ['f1', 'base'], this.rules, (r) => (r === 'f1' ? 'F1 (tires, pits, ERS...)' : 'Base board game'), (r) => {
        this.rules = r;
        this.refresh();
      }),
      new Stepper<WeatherMode>('Weather', ['dry', 'changeable', 'wet', 'wild'], this.weather, (w) => weatherModeNames[w], (w) => {
        this.weather = w;
        this.refresh();
      }),
    ];
    rows.forEach((r, i) => {
      r.position.set(90, 140 + i * 64);
      this.addChild(r);
    });
    const y = 140 + rows.length * 64 + 20;
    const start = new Button({ label: `Start ${kind === 'gp' ? 'Grand Prix' : 'season'}`, primary: true, width: 300, center: true, onClick: () => this.start() });
    start.position.set(90, y);
    const back = new Button({ label: 'Back', width: 200, center: true, onClick: () => this.game.show(new TitleScreen()) });
    back.position.set(410, y);
    this.addChild(start, back);

    const saved = loadChampionship();
    if (saved && saved.next < saved.races.length) {
      const cont = new Button({
        label: `Continue saved ${saved.name.toLowerCase()} (race ${saved.next + 1} of ${saved.races.length})`,
        width: 620,
        center: true,
        onClick: () => this.game.show(new ChampionshipScreen(saved)),
      });
      cont.position.set(90, y + 84);
      this.addChild(cont);
    }

    this.summary = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 20, fill: c.textDim, wordWrap: true, wordWrapWidth: 700, lineHeight: 28 } });
    this.summary.position.set(800, 150);
    this.addChild(this.summary);
    this.refresh();
  }

  private refresh(): void {
    const total = this.humans + this.bots;
    const lines =
      this.kind === 'gp'
        ? [`${this.races} races back to back. F1 points (25, 18, 15...) after each race.`, 'Before race 1, everyone drafts 2 upgrade cards from one table (snake order).', 'After race 1, each race starts in the order the last one finished.']
        : [
            `${this.races} races. Points after each race, and prize money (100 for a win, 15 for just taking part).`,
            'Before race 1, everyone drafts 2 upgrade cards (snake order). After that, the last race decides the grid.',
            'Between races, spend your money in the shop on upgrade cards. Your deck grows over the season.',
            'Better cards unlock as the season goes on. The season is saved after every race.',
          ];
    if (total < 2) lines.push('You need at least 2 cars.');
    this.summary.text = `${lines.join('\n\n')}\n\n${total} cars. The tracks are picked at random.`;
  }

  private start(): void {
    if (this.humans + this.bots < 2) return;
    const seed = newSeed();
    const rng = createRng(seed);
    // Tracks in a random order; a long season goes round them again.
    const order: typeof allTracks = [];
    while (order.length < this.races) order.push(...rng.shuffle(allTracks));
    const champ = createChampionship({
      kind: this.kind,
      tracks: order.slice(0, this.races).map((t) => ({ id: t.id, laps: this.laps })),
      humans: Array.from({ length: this.humans }, (_, i) => `Player ${i + 1}`),
      bots: this.bots,
      botSkill: this.skill,
      rules: this.rules,
      weather: this.weather,
      seed,
      f1: this.rules === 'f1' ? allF1 : baseHeatOnly,
    });
    deleteSavedChampionship();
    this.game.show(new ChampionshipScreen(champ));
  }
}
