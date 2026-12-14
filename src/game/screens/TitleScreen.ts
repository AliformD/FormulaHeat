import { loadChampionship } from '../../engine/championship';
import { ChampionshipSetupScreen } from './ChampionshipSetupScreen';
import { Container, Graphics, Text } from 'pixi.js';
import gameInfo from '../../data/game-info.json';
import { createCar } from '../draw/drawCar';
import { angleDiff, buildClosedPath, pointAt, type ClosedPath, type Point } from '../draw/trackPath';
import { Button } from '../ui/Button';
import { TrackEditorScreen } from './TrackEditorScreen';
import { RaceLogPage } from '../raceLog/RaceLogPage';
import { SetupScreen } from './SetupScreen';
import { RaceScreen } from './RaceScreen';
import { tutorialSetup } from '../race/raceSetup';
import { SettingsPanel } from './SettingsPanel';
import { HowToPlayScreen } from './HowToPlayScreen';
import { sound } from '../audio/sound';
import { carColors, theme } from '../theme';
import { Screen } from './Screen';

/** The shape of the circuit drawn behind the menu (design space 1600 x 900). */
const CIRCUIT: Point[] = [
  { x: 820, y: 770 }, { x: 1120, y: 780 }, { x: 1380, y: 760 }, { x: 1490, y: 670 },
  { x: 1470, y: 550 }, { x: 1350, y: 505 }, { x: 1230, y: 520 }, { x: 1150, y: 455 },
  { x: 1190, y: 360 }, { x: 1370, y: 310 }, { x: 1470, y: 210 }, { x: 1390, y: 125 },
  { x: 1170, y: 130 }, { x: 960, y: 200 }, { x: 860, y: 300 }, { x: 760, y: 380 },
  { x: 700, y: 500 }, { x: 700, y: 650 },
];

const TRACK_WIDTH = 64;
const LANE_OFFSET = 13; // Two lanes, like the board game.

interface DemoCar {
  view: Container;
  distance: number;
  speed: number; // pixels per second
  lane: number; // -1 or 1
  wobble: number;
}

export class TitleScreen extends Screen {
  private readonly path: ClosedPath;
  private readonly cars: DemoCar[] = [];
  private readonly toast: Text;
  private toastTimeMs = 0;
  private timeMs = 0;

  constructor() {
    super();
    this.path = buildClosedPath(CIRCUIT, 30);

    this.addChild(this.drawTrack());

    const carLayer = new Container();
    this.addChild(carLayer);
    carColors.forEach((color, i) => {
      const view = createCar(color);
      view.scale.set(1.25);
      carLayer.addChild(view);
      this.cars.push({ view, distance: -i * 58, speed: 230, lane: i % 2 === 0 ? -1 : 1, wobble: i * 1.7 });
    });

    this.addChild(this.drawMenu());

    this.toast = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 22, fontWeight: '600', fill: theme.colors.text },
    });
    this.toast.anchor.set(0.5);
    this.toast.position.set(1090, theme.designHeight - 40);
    this.toast.alpha = 0;
    this.addChild(this.toast);
  }

  onShow(): void {
    sound.playMusic('menu');
    const saved = loadChampionship();
    if (saved && saved.next < saved.races.length) this.showToast(`You have a saved ${saved.name.toLowerCase()}. Open ${saved.kind === 'gp' ? 'Grand Prix' : 'Season'} to continue it.`);
  }

  update(deltaMs: number): void {
    this.timeMs += deltaMs;
    const dt = deltaMs / 1000;
    for (const car of this.cars) {
      // Slow down in tight corners, speed up on straights.
      const ahead = pointAt(this.path, car.distance + 60);
      const here = pointAt(this.path, car.distance);
      const bend = Math.abs(angleDiff(here.angle, ahead.angle));
      const target = car.speed * (1 - Math.min(bend, 1.2) * 0.45) + Math.sin(this.timeMs / 900 + car.wobble) * 12;
      car.distance += target * dt;

      const p = pointAt(this.path, car.distance);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      car.view.position.set(p.x + nx * LANE_OFFSET * car.lane, p.y + ny * LANE_OFFSET * car.lane);
      car.view.rotation = p.angle;
    }

    if (this.toastTimeMs > 0) {
      this.toastTimeMs -= deltaMs;
      this.toast.alpha = Math.min(1, this.toastTimeMs / 300);
    }
  }

  /** Opens the Phase 1 race log page on top of the title screen. */
  private openRaceLog(): void {
    this.visible = false;
    new RaceLogPage(() => {
      this.visible = true;
    });
  }

  private showToast(message: string): void {
    this.toast.text = message;
    this.toastTimeMs = 2200;
    this.toast.alpha = 1;
  }

  private drawTrack(): Container {
    const layer = new Container();
    const s = this.path.samples;
    const c = theme.colors;

    const strokeLoop = (g: Graphics, width: number, color: number) => {
      g.moveTo(s[0].x, s[0].y);
      for (let i = 1; i < s.length; i++) g.lineTo(s[i].x, s[i].y);
      g.closePath();
      g.stroke({ width, color, join: 'round' });
    };

    // Run-off area, white edge line, then asphalt on top.
    const road = new Graphics();
    strokeLoop(road, TRACK_WIDTH + 40, 0x1d2b22);
    strokeLoop(road, TRACK_WIDTH + 6, c.trackEdge);
    strokeLoop(road, TRACK_WIDTH, c.asphalt);
    layer.addChild(road);

    // Kerbs: red and white blocks on the outside of tight bends.
    const kerbs = new Graphics();
    for (let i = 0; i < s.length; i++) {
      const prev = s[(i - 3 + s.length) % s.length];
      const next = s[(i + 3) % s.length];
      const turn = angleDiff(prev.angle, next.angle);
      if (Math.abs(turn) < 0.12) continue;
      const side = turn > 0 ? -1 : 1; // outside of the bend
      const nx = -Math.sin(s[i].angle) * side;
      const ny = Math.cos(s[i].angle) * side;
      const r = TRACK_WIDTH / 2 + 3;
      kerbs.circle(s[i].x + nx * r, s[i].y + ny * r, 4.5).fill(Math.floor(i / 2) % 2 === 0 ? c.kerbRed : c.kerbWhite);
    }
    layer.addChild(kerbs);

    // Dashed line between the two lanes.
    const dashes = new Graphics();
    for (let d = 0; d < this.path.length; d += 26) {
      const a = pointAt(this.path, d);
      const b = pointAt(this.path, d + 12);
      dashes.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    dashes.stroke({ width: 2, color: 0xffffff, alpha: 0.35 });
    layer.addChild(dashes);

    // Checkered start / finish line.
    const start = pointAt(this.path, 0);
    const flag = new Graphics();
    const sq = 8;
    const rows = TRACK_WIDTH / sq;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < 2; col++) {
        flag.rect(col * sq - sq, r * sq - TRACK_WIDTH / 2, sq, sq).fill((r + col) % 2 === 0 ? 0xffffff : 0x111111);
      }
    }
    flag.position.set(start.x, start.y);
    flag.rotation = start.angle;
    layer.addChild(flag);

    return layer;
  }

  private drawMenu(): Container {
    const menu = new Container();
    const c = theme.colors;

    // Dark panel on the left, fading into the track.
    const panel = new Graphics();
    panel.rect(0, 0, 560, theme.designHeight).fill({ color: c.panel, alpha: 0.92 });
    for (let i = 0; i < 12; i++) {
      panel.rect(560 + i * 10, 0, 10, theme.designHeight).fill({ color: c.panel, alpha: 0.85 * (1 - i / 12) });
    }
    panel.rect(0, 0, 8, theme.designHeight).fill(c.accent);
    menu.addChild(panel);

    const left = 90;
    const title1 = new Text({
      text: 'FORMULA',
      style: { fontFamily: theme.font, fontSize: 96, fontWeight: '900', fill: c.text, letterSpacing: 2 },
    });
    title1.position.set(left - 4, 110);
    const title2 = new Text({
      text: 'HEAT',
      style: { fontFamily: theme.font, fontSize: 132, fontWeight: '900', fill: c.accent, fontStyle: 'italic' },
    });
    title2.position.set(left - 6, 178);
    const tagline = new Text({
      text: gameInfo.tagline,
      style: { fontFamily: theme.font, fontSize: 26, fontWeight: '600', fill: c.textDim },
    });
    tagline.position.set(left, 330);
    menu.addChild(title1, title2, tagline);

    const buttons = [
      new Button({ height: 52, label: 'Single race', primary: true, onClick: () => this.game.show(new SetupScreen()) }),
      new Button({ height: 52, label: 'Tutorial race', onClick: () => this.game.show(new RaceScreen(tutorialSetup())) }),
      new Button({ height: 52, label: 'Grand Prix', onClick: () => this.game.show(new ChampionshipSetupScreen('gp')) }),
      new Button({ height: 52, label: 'Season', onClick: () => this.game.show(new ChampionshipSetupScreen('season')) }),
      new Button({ height: 52, label: 'Settings', onClick: () => this.addChild(new SettingsPanel(() => {})) }),
      new Button({ height: 52, label: 'Track editor', onClick: () => this.game.show(new TrackEditorScreen()) }),
      new Button({ height: 52, label: 'How to play', onClick: () => this.game.show(new HowToPlayScreen()) }),
      new Button({ height: 52, label: 'Test race (rules log)', onClick: () => this.openRaceLog() }),
    ];
    buttons.forEach((b, i) => {
      b.position.set(left, 378 + i * 57);
      menu.addChild(b);
    });

    const footer = new Text({
      text: `Early build  ·  v${gameInfo.version}  ·  Phase ${gameInfo.phase}`,
      style: { fontFamily: theme.font, fontSize: 18, fill: c.textDim },
    });
    footer.position.set(left, theme.designHeight - 60);
    menu.addChild(footer);

    return menu;
  }
}
