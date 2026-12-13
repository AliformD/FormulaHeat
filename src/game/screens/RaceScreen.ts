import { Container, Graphics, Text } from 'pixi.js';
import { SimpleBot } from '../../engine/bot';
import type { CarState } from '../../engine/car';
import { describeEvent, type RaceEvent } from '../../engine/log';
import { Race } from '../../engine/race';
import { botNames } from '../../engine/simulate';
import { ease, tween, wait } from '../anim/tween';
import { TrackView } from '../draw/TrackView';
import { PLAYMAT_TOP, Playmat, type MovePreview } from '../playmat/Playmat';
import { Camera } from '../race/Camera';
import { CarView } from '../race/CarView';
import { RaceController, type HumanSeat, type Seat } from '../race/RaceController';
import type { RaceSetup } from '../race/raceSetup';
import { carColors, theme } from '../theme';
import { Button } from '../ui/Button';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';

/**
 * The race: the track on top (with a camera), your playmat at the bottom.
 */
export class RaceScreen extends Screen implements HumanSeat {
  private readonly race: Race;
  private readonly controller: RaceController;
  private readonly track: TrackView;
  private readonly camera: Camera;
  private readonly playmat: Playmat;
  private readonly cars = new Map<number, CarView>();
  private readonly standings: Text;
  private readonly feed: Text;
  private readonly ghost = new Graphics();
  private feedLines: string[] = [];

  constructor(readonly setup: RaceSetup) {
    super();
    const names = [...setup.humans, ...botNames.filter((n) => !setup.humans.includes(n)).slice(0, setup.bots)];
    this.track = new TrackView(setup.track);
    this.race = new Race({ track: this.track.data, cars: names, laps: setup.laps, seed: setup.seed });

    const seats = new Map<number, Seat>();
    this.race.cars.forEach((car, i) => {
      const isHuman = i < setup.humans.length;
      seats.set(car.id, isHuman ? { kind: 'human', seat: this } : { kind: 'bot', driver: new SimpleBot() });
      const view = new CarView(this.track, carColors[i % carColors.length], car.name);
      view.place(car.distance, car.lane);
      view.highlighted = isHuman;
      this.track.carLayer.addChild(view);
      this.cars.set(car.id, view);
    });
    this.controller = new RaceController(this.race, seats, this);

    this.camera = new Camera(theme.designWidth, PLAYMAT_TOP, this.track.worldBounds);
    this.camera.world.addChild(this.track);
    this.track.overlayLayer.addChild(this.ghost);
    this.addChild(this.camera);

    // Standings (top left) and a log of what just happened (top right).
    const hud = new Graphics();
    hud.roundRect(12, 12, 250, 40 + this.race.cars.length * 24, 12).fill({ color: theme.colors.panel, alpha: 0.82 });
    hud.roundRect(theme.designWidth - 452, 12, 440, 172, 12).fill({ color: theme.colors.panel, alpha: 0.82 });
    this.addChild(hud);
    this.standings = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 17, fontWeight: '600', fill: theme.colors.text, lineHeight: 24 } });
    this.standings.position.set(26, 20);
    this.feed = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 15, fill: theme.colors.textDim, lineHeight: 20, wordWrap: true, wordWrapWidth: 410 },
    });
    this.feed.position.set(theme.designWidth - 438, 22);
    this.addChild(this.standings, this.feed);

    const quit = new Button({ label: 'Quit', width: 80, height: 36, fontSize: 16, center: true, onClick: () => this.game.show(new TitleScreen()) });
    quit.position.set(theme.designWidth - 452 - 92, 14);
    const whole = new Button({ label: 'Whole track', width: 140, height: 36, fontSize: 16, center: true, onClick: () => this.camera.showAll() });
    whole.position.set(theme.designWidth - 452 - 92 - 152, 14);
    this.addChild(quit, whole);

    this.playmat = new Playmat(this.race);
    this.playmat.enableClicks();
    this.playmat.onPreview = (car, p) => this.drawGhost(car, p);
    this.addChild(this.playmat);
    this.refreshStandings();
  }

  onShow(): void {
    const first = this.race.cars[0];
    void this.playmat.show(first, false);
    void this.runRace();
  }

  update(): void {
    this.camera.update();
  }

  private async runRace(): Promise<void> {
    await wait(300);
    while (!this.race.isOver && !this.destroyed) {
      await this.controller.playRound();
    }
    if (!this.destroyed) this.showResults();
  }

  // ---------------------------------------------------------------------
  // HumanSeat
  // ---------------------------------------------------------------------

  async planTurn(car: CarState): Promise<{ gear: number; cardIds: number[] }> {
    await this.focusOn(car);
    return this.playmat.plan(car);
  }

  async askBoost(car: CarState): Promise<boolean> {
    const speed = this.race.turnOf(car).speed;
    const answer = await this.playmat.ask('Boost?', `Pay 1 Heat to flip cards until a speed card shows, and add it to your speed (now ${speed}). Careful near corners!`, ['Boost', 'No boost']);
    return answer === 'Boost';
  }

  async askSlipstream(car: CarState): Promise<boolean> {
    void car;
    const answer = await this.playmat.ask('Slipstream?', 'A car is right next to you or just ahead. Move 2 more spaces for free. Your speed stays the same for corners.', ['Slipstream', 'No thanks']);
    return answer === 'Slipstream';
  }

  async askDiscard(car: CarState): Promise<number[]> {
    return this.playmat.discard(car);
  }

  // ---------------------------------------------------------------------
  // RaceAnimator
  // ---------------------------------------------------------------------

  async turnStarts(car: CarState): Promise<void> {
    for (const [id, view] of this.cars) view.highlighted = id === car.id;
    if (this.controller.isHuman(car)) await this.playmat.show(car);
    else this.playmat.setStatus(`${car.name} is driving...`);
    await this.focusOn(car);
  }

  async turnEnds(car: CarState): Promise<void> {
    if (this.playmat.shownCar === car) await this.playmat.sync();
    this.refreshStandings();
    await wait(80);
  }

  async roundEnds(): Promise<void> {
    this.refreshStandings();
  }

  async showEvent(event: RaceEvent, car: CarState | undefined): Promise<void> {
    const line = describeEvent(event, this.race.track.spaces);
    if (line && event.type !== 'round') {
      this.feedLines.push(line);
      this.feedLines = this.feedLines.slice(-7);
      this.feed.text = this.feedLines.join('\n');
    }
    const view = car ? this.cars.get(car.id) : undefined;
    const mine = car && this.playmat.shownCar === car;
    if (mine) await this.playmat.sync();
    if (!view || !car) return;

    switch (event.type) {
      case 'move':
        this.bubble(view, `${event.speed}`, 0xffffff);
        await this.drive(view, event.to, event.lane);
        break;
      case 'adrenaline':
        this.bubble(view, '+1 adrenaline', 0x2f8cff);
        await this.drive(view, event.to, event.lane);
        break;
      case 'boost':
        this.bubble(view, `Boost +${event.got}`, theme.colors.accent);
        await this.drive(view, event.to, event.lane);
        break;
      case 'slipstream':
        this.bubble(view, 'Slipstream', 0x2f8cff);
        await this.drive(view, event.to, event.lane);
        break;
      case 'corner':
        if (event.heatPaid > 0) this.bubble(view, `-${event.heatPaid} Heat`, 0xffb21f);
        break;
      case 'spinout':
        this.bubble(view, 'SPIN OUT!', 0xff3b30);
        this.camera.follow(() => view.position);
        await view.spinTo(event.backTo, event.lane);
        break;
      case 'finish':
        this.bubble(view, `P${event.place}!`, 0x2ec27e);
        await wait(500);
        break;
    }
  }

  // ---------------------------------------------------------------------

  private async drive(view: CarView, to: number, lane: number): Promise<void> {
    this.camera.follow(() => view.position);
    await view.drive(to, lane);
  }

  private async focusOn(car: CarState): Promise<void> {
    const view = this.cars.get(car.id)!;
    this.camera.follow(null);
    if (!this.camera.manual) await this.camera.lookAt(view.x, view.y, Math.max(this.camera.fitZoom(), 0.9), true, 450);
  }

  /** A little floating label above a car. */
  private bubble(view: CarView, text: string, color: number): void {
    const t = new Text({ text, style: { fontFamily: theme.font, fontSize: 22, fontWeight: '900', fill: color, stroke: { color: 0x000000, width: 5 } } });
    t.anchor.set(0.5);
    t.position.set(view.x, view.y - 44);
    this.track.effectLayer.addChild(t);
    void tween(
      1300,
      (p) => {
        t.y = view.y - 44 - p * 40;
        t.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      },
      ease.out,
    ).then(() => t.destroy());
  }

  /** Shows where the planned move would end, on the track. */
  private drawGhost(car: CarState, preview: MovePreview | null): void {
    this.ghost.clear();
    if (!preview) return;
    const color = preview.spinOut ? 0xff3b30 : preview.heat > 0 ? 0xffb21f : 0x2ec27e;
    const p = this.track.pose(preview.to, car.lane);
    this.ghost.circle(p.x, p.y, 22).stroke({ width: 4, color });
    this.ghost.circle(p.x, p.y, 6).fill(color);
  }

  private refreshStandings(): void {
    const race = this.race;
    const finished = race.cars.filter((c) => c.finished).sort((a, b) => a.place - b.place);
    const rows = [...finished, ...race.raceOrder()].map(
      (c, i) => `${i + 1}. ${c.name}  ${c.finished ? '🏁' : `· L${race.lapOf(c)} · G${c.gear}`}`,
    );
    this.standings.text = `Round ${race.round} · ${race.laps} laps\n${rows.join('\n')}`;
  }

  private showResults(): void {
    this.camera.follow(null);
    const n = this.race.cars.length;
    const box = new Container();
    const h = 130 + n * 34;
    const bg = new Graphics().roundRect(0, 0, 560, h, 16).fill({ color: theme.colors.panel, alpha: 0.96 });
    bg.roundRect(0, 0, 560, h, 16).stroke({ width: 3, color: theme.colors.accent });
    const title = new Text({ text: 'Race results', style: { fontFamily: theme.font, fontSize: 34, fontWeight: '900', fill: theme.colors.text } });
    title.position.set(28, 18);
    const lines = [...this.race.cars]
      .sort((a, b) => a.place - b.place)
      .map((c) => `${c.place}.  ${c.name}   ·  spin outs ${c.stats.spinOuts}  ·  Heat paid ${c.stats.heatPaid}`)
      .join('\n');
    const list = new Text({ text: lines, style: { fontFamily: theme.font, fontSize: 20, fill: theme.colors.text, lineHeight: 34 } });
    list.position.set(32, 76);
    const back = new Button({ label: 'Back to title', width: 200, height: 46, fontSize: 18, center: true, primary: true, onClick: () => this.game.show(new TitleScreen()) });
    back.position.set(340, 22);
    box.addChild(bg, title, list, back);
    box.position.set((theme.designWidth - 560) / 2, 60);
    this.addChild(box);
  }
}
