import { Container, Graphics, Text } from 'pixi.js';
import { Bot } from '../../engine/bot';
import {
  botShopping,
  gpUpgrades,
  gridForNextRace,
  needsDraft,
  deleteSavedChampionship,
  isFinished,
  recordRace,
  saveChampionship,
  standings,
  type ChampDriver,
  type Championship,
} from '../../engine/championship';
import { allF1, baseHeatOnly, type F1Options } from '../../engine/f1';
import { weatherModeNames } from '../../engine/weather';
import { sound } from '../audio/sound';
import { allTracks, type RaceSetup } from '../race/raceSetup';
import { carColors, theme } from '../theme';
import { Button } from '../ui/Button';
import { RaceScreen } from './RaceScreen';
import { ResultsScreen } from './ResultsScreen';
import { Screen } from './Screen';
import { ShopScreen } from './ShopScreen';
import { TitleScreen } from './TitleScreen';

export function champF1(champ: Championship): F1Options {
  return champ.rules === 'f1' ? allF1 : baseHeatOnly;
}

/** Each driver's car color, the same in every race of the championship. */
export function champColor(champ: Championship, d: ChampDriver): number {
  const humans = champ.drivers.filter((x) => x.human);
  const bots = champ.drivers.filter((x) => !x.human);
  const i = d.human ? humans.indexOf(d) : humans.length + bots.indexOf(d);
  return carColors[i % carColors.length];
}

/**
 * The championship hub: standings, the next race, the shop (season), and
 * the final results when it's all over.
 */
export class ChampionshipScreen extends Screen {
  constructor(private readonly champ: Championship) {
    super();
    const c = theme.colors;
    const done = isFinished(champ);
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(c.background));

    const heading = done ? `${champ.name}: final standings` : `${champ.name} · race ${champ.next + 1} of ${champ.races.length}`;
    const title = new Text({ text: heading, style: { fontFamily: theme.font, fontSize: 50, fontWeight: '900', fill: c.text } });
    title.position.set(90, 36);
    this.addChild(title);

    this.addChild(this.table());

    const right = 1150;
    if (done) {
      const champion = standings(champ)[0];
      const trophy = this.trophy(champion);
      trophy.position.set(right + 170, 250);
      this.addChild(trophy);
      const menu = new Button({ label: 'Main menu', primary: true, width: 340, center: true, onClick: () => this.game.show(new TitleScreen()) });
      menu.position.set(right, 520);
      this.addChild(menu);
      deleteSavedChampionship();
      return;
    }

    // The next race.
    const race = champ.races[champ.next];
    const track = allTracks.find((t) => t.id === race.trackId) ?? allTracks[0];
    const grid = gridForNextRace(champ);
    const gridLine = grid ? `Grid: last race's order (${grid[0]} on pole)` : needsDraft(champ) ? 'Grid: random · upgrade draft first' : 'Grid: random';
    const info = new Text({
      text: `Next: ${track.name}\n${race.laps} lap${race.laps === 1 ? '' : 's'} · ${champ.rules === 'f1' ? `weather: ${weatherModeNames[champ.weather]}` : 'base rules'}\n${gridLine}\n\nAfter: ${champ.races
        .slice(champ.next + 1)
        .map((r) => allTracks.find((t) => t.id === r.trackId)?.name ?? r.trackId)
        .join(', ') || 'that is the last race!'}`,
      style: { fontFamily: theme.font, fontSize: 21, fill: c.textDim, wordWrap: true, wordWrapWidth: 380, lineHeight: 29 },
    });
    info.position.set(right, 130);
    this.addChild(info);

    const buttons: Button[] = [new Button({ label: 'Start race', primary: true, width: 340, center: true, onClick: () => this.startRace() })];
    if (champ.kind === 'season') buttons.push(new Button({ label: 'Shop (upgrade cards)', width: 340, center: true, onClick: () => this.game.show(new ShopScreen(champ, 0)) }));
    buttons.push(
      new Button({
        label: 'Save and quit',
        width: 340,
        center: true,
        onClick: () => {
          saveChampionship(champ);
          this.game.show(new TitleScreen());
        },
      }),
    );
    buttons.forEach((b, i) => {
      b.position.set(right, 420 + i * 80);
      this.addChild(b);
    });
    saveChampionship(champ);
  }

  private table(): Container {
    const champ = this.champ;
    const c = theme.colors;
    const box = new Container();
    const season = champ.kind === 'season';
    const cols = season ? [90, 160, 560, 680, 780, 900] : [90, 160, 560, 680, 780];
    const headers = season ? ['Pos', 'Driver', 'Points', 'Wins', 'Money', 'Cards'] : ['Pos', 'Driver', 'Points', 'Wins', 'Results'];
    headers.forEach((h, i) => {
      const t = new Text({ text: h, style: { fontFamily: theme.font, fontSize: 18, fontWeight: '700', fill: c.textDim } });
      t.position.set(cols[i], 118);
      box.addChild(t);
    });
    const list = standings(champ);
    const rowH = list.length > 14 ? 32 : 38;
    list.forEach((d, i) => {
      const y = 150 + i * rowH;
      box.addChild(new Graphics().roundRect(80, y - 4, 960, rowH - 4, 6).fill(d.human ? 0x2a1d16 : i % 2 ? 0x161b21 : 0x12161b));
      box.addChild(new Graphics().circle(176, y + rowH / 2 - 6, 7).fill(champColor(champ, d)));
      const cells = season
        ? [String(i + 1), d.name, String(d.points), String(d.wins), `$${d.money}`, String(d.deck.length)]
        : [String(i + 1), d.name, String(d.points), String(d.wins), d.places.map((p) => (p ? `P${p}` : 'OUT')).join(' ')];
      cells.forEach((text, k) => {
        const t = new Text({ text, style: { fontFamily: theme.font, fontSize: rowH > 34 ? 21 : 18, fontWeight: k < 3 ? '700' : '600', fill: d.human ? c.accent : c.text } });
        t.position.set(k === 1 ? cols[k] + 30 : cols[k], y);
        box.addChild(t);
      });
    });
    return box;
  }

  private trophy(winner: ChampDriver): Container {
    const t = new Container();
    const g = new Graphics();
    g.roundRect(-70, 120, 140, 30, 6).fill(0x5a4700);
    g.rect(-14, 70, 28, 52).fill(0xd4a90f);
    g.moveTo(-80, -60).lineTo(80, -60).lineTo(55, 40).quadraticCurveTo(0, 90, -55, 40).closePath().fill(0xf5c518);
    g.circle(-90, -20, 26).stroke({ width: 10, color: 0xf5c518 });
    g.circle(90, -20, 26).stroke({ width: 10, color: 0xf5c518 });
    t.addChild(g);
    const name = new Text({ text: `${winner.name}\nis the champion!`, style: { fontFamily: theme.font, fontSize: 30, fontWeight: '900', fill: theme.colors.text, align: 'center' } });
    name.anchor.set(0.5, 0);
    name.position.set(0, 170);
    t.addChild(name);
    return t;
  }

  onShow(): void {
    if (isFinished(this.champ)) sound.play('cheer');
  }

  private startRace(): void {
    const champ = this.champ;
    const race = champ.races[champ.next];
    const track = allTracks.find((t) => t.id === race.trackId) ?? allTracks[0];
    const humans = champ.drivers.filter((d) => d.human);
    const bots = champ.drivers.filter((d) => !d.human);
    const setup: RaceSetup = {
      track,
      laps: race.laps,
      humans: humans.map((d) => d.name),
      bots: bots.length,
      botNames: bots.map((d) => d.name),
      botProfiles: Object.fromEntries(bots.filter((d) => d.profile).map((d) => [d.name, d.profile!])),
      botSkill: champ.botSkill,
      seed: champ.seed * 1000 + champ.next,
      rules: champ.rules,
      weather: champ.weather,
      // Race 1: random grid and the upgrade draft. After that: the last race's result sets the grid.
      grid: gridForNextRace(champ) ? 'order' : 'random',
      gridOrder: gridForNextRace(champ) ?? undefined,
      upgrades: needsDraft(champ) ? 'draft' : 'off',
      upgradeCount: gpUpgrades,
      decks: Object.fromEntries(champ.drivers.map((d) => [d.name, d.deck])),
      onDrafted: (picks) => {
        for (const d of champ.drivers) d.deck = [...d.deck, ...(picks[d.name] ?? [])];
        champ.drafted = true;
        saveChampionship(champ);
      },
      onFinish: (game, rows) => {
        recordRace(
          champ,
          rows.map((r) => ({ name: r.name, place: r.place, out: r.out })),
        );
        botShopping(champ, champF1(champ), (d, offer) => new Bot(d.profile).chooseUpgrade(offer));
        saveChampionship(champ);
        const last = isFinished(champ);
        game.show(
          new ResultsScreen(`${track.name}: results`, rows, [
            { label: last ? 'Final standings' : 'Continue', primary: true, onClick: (sc) => sc.game.show(new ChampionshipScreen(champ)) },
          ], race.laps),
        );
      },
    };
    this.game.show(new RaceScreen(setup));
  }
}
