import { Container, Graphics, Text } from 'pixi.js';
import { SimpleBot } from '../../engine/bot';
import { cardName, isDiscardable, isPlayable, type Card } from '../../engine/cards';
import type { CarState } from '../../engine/car';
import { describeEvent, type RaceEvent } from '../../engine/log';
import { Race } from '../../engine/race';
import { botNames } from '../../engine/simulate';
import { wait } from '../anim/tween';
import { TrackView } from '../draw/TrackView';
import { CarView } from '../race/CarView';
import { RaceController, type HumanSeat, type Seat } from '../race/RaceController';
import type { RaceSetup } from '../race/raceSetup';
import { carColors, theme } from '../theme';
import { Button } from '../ui/Button';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';

const PANEL_X = 1180;

/**
 * Phase 2 race screen: the drawn track, cars that drive, and a simple side
 * panel with buttons to play your turn. (The real card table comes in Phase 3.)
 */
export class RaceScreen extends Screen implements HumanSeat {
  private readonly race: Race;
  private readonly controller: RaceController;
  private readonly track: TrackView;
  private readonly cars = new Map<number, CarView>();
  private readonly panel = new Container();
  private readonly info: Text;
  private readonly feed: Text;
  private readonly prompt: Text;
  private readonly handLayer = new Container();
  private readonly gearButtons: Button[] = [];
  private readonly actionButtons = new Container();
  private feedLines: string[] = [];
  private selected = new Set<number>();
  private pickedGear = 1;
  private mode: 'idle' | 'plan' | 'discard' = 'idle';
  private human: CarState | null = null;

  constructor(private readonly setup: RaceSetup) {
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

    // Fit the track into the left part of the screen.
    const world = new Container();
    const mask = new Graphics().rect(0, 0, PANEL_X, theme.designHeight).fill(0xffffff);
    world.addChild(this.track);
    world.mask = mask;
    const b = this.track.worldBounds;
    const scale = Math.min(PANEL_X / b.width, theme.designHeight / b.height);
    this.track.scale.set(scale);
    this.track.position.set((PANEL_X - b.width * scale) / 2 - b.x * scale, (theme.designHeight - b.height * scale) / 2 - b.y * scale);
    this.addChild(world, mask);

    // The side panel.
    const bg = new Graphics().rect(PANEL_X, 0, theme.designWidth - PANEL_X, theme.designHeight).fill(theme.colors.panel);
    this.panel.addChild(bg);
    const text = (size: number, y: number, color: number = theme.colors.text, weight: '400' | '600' | '700' = '600') => {
      const t = new Text({ text: '', style: { fontFamily: theme.font, fontSize: size, fontWeight: weight, fill: color, wordWrap: true, wordWrapWidth: 380, lineHeight: size * 1.35 } });
      t.position.set(PANEL_X + 20, y);
      this.panel.addChild(t);
      return t;
    };
    this.info = text(18, 16);
    this.prompt = text(20, 300, theme.colors.accent, '700');
    this.feed = text(15, 640, theme.colors.textDim, '400');

    this.handLayer.position.set(PANEL_X + 20, 420);
    this.panel.addChild(this.handLayer);

    for (let g = 1; g <= 4; g++) {
      const button = new Button({ label: `Gear ${g}`, width: 88, height: 44, fontSize: 18, center: true, onClick: () => this.pickGear(g) });
      button.position.set(PANEL_X + 20 + (g - 1) * 96, 360);
      this.gearButtons.push(button);
      this.panel.addChild(button);
    }
    this.actionButtons.position.set(PANEL_X + 20, 560);
    this.panel.addChild(this.actionButtons);

    const quit = new Button({ label: 'Quit', width: 90, height: 38, fontSize: 16, center: true, onClick: () => this.game.show(new TitleScreen()) });
    quit.position.set(theme.designWidth - 110, 14);
    this.panel.addChild(quit);

    this.addChild(this.panel);
    this.refresh();
  }

  onShow(): void {
    void this.runRace();
  }

  private async runRace(): Promise<void> {
    await wait(400);
    while (!this.race.isOver && !this.destroyed) {
      await this.controller.playRound();
    }
    if (!this.destroyed) this.showResults();
  }

  // ---------------------------------------------------------------------
  // HumanSeat: the player's choices
  // ---------------------------------------------------------------------

  async planTurn(car: CarState): Promise<{ gear: number; cardIds: number[] }> {
    this.human = car;
    this.mode = 'plan';
    this.selected.clear();
    const options = this.race.gearOptions(car);
    this.pickedGear = options.some((o) => o.gear === car.gear) ? car.gear : options[0].gear;
    this.refresh();
    await this.waitFor(['Go']);
    this.mode = 'idle';
    const cardIds = [...this.selected];
    this.selected.clear();
    this.refresh();
    return { gear: this.pickedGear, cardIds };
  }

  async askBoost(car: CarState): Promise<boolean> {
    this.human = car;
    this.prompt.text = `Boost? Pay 1 Heat to flip for extra speed. (Speed now ${this.race.turnOf(car).speed})`;
    return (await this.waitFor(['Boost', 'No boost'])) === 'Boost';
  }

  async askSlipstream(car: CarState): Promise<boolean> {
    this.human = car;
    this.prompt.text = 'Slipstream? Move 2 more spaces for free. (It does not raise your speed.)';
    return (await this.waitFor(['Slipstream', 'No thanks'])) === 'Slipstream';
  }

  async askDiscard(car: CarState): Promise<number[]> {
    this.human = car;
    this.mode = 'discard';
    this.selected.clear();
    this.refresh();
    this.prompt.text = 'Discard? Pick cards to throw away (not Heat or Stress), then press Done.';
    await this.waitFor(['Done']);
    this.mode = 'idle';
    const ids = [...this.selected];
    this.selected.clear();
    this.refresh();
    return ids;
  }

  private waitFor(labels: string[]): Promise<string> {
    this.actionButtons.removeChildren().forEach((c) => c.destroy());
    return new Promise((resolve) => {
      labels.forEach((label, i) => {
        const b = new Button({
          label,
          width: 180,
          height: 50,
          fontSize: 20,
          center: true,
          primary: i === 0,
          onClick: () => {
            if (label === 'Go' && !this.planReady()) return;
            this.actionButtons.removeChildren().forEach((c) => c.destroy());
            this.prompt.text = '';
            resolve(label);
          },
        });
        b.position.set(i * 192, 0);
        this.actionButtons.addChild(b);
      });
      this.refresh();
    });
  }

  private planReady(): boolean {
    return this.selected.size === this.pickedGear;
  }

  private pickGear(gear: number): void {
    if (this.mode !== 'plan' || !this.human) return;
    if (!this.race.gearOptions(this.human).some((o) => o.gear === gear)) return;
    this.pickedGear = gear;
    // Too many cards picked for the new gear? Drop the extras.
    while (this.selected.size > gear) this.selected.delete([...this.selected].pop()!);
    this.refresh();
  }

  private toggleCard(card: Card): void {
    if (this.mode === 'plan') {
      if (!isPlayable(card) && this.human!.hand.some(isPlayable)) return;
      if (this.selected.has(card.id)) this.selected.delete(card.id);
      else if (this.selected.size < this.pickedGear) this.selected.add(card.id);
    } else if (this.mode === 'discard') {
      if (!isDiscardable(card)) return;
      if (this.selected.has(card.id)) this.selected.delete(card.id);
      else this.selected.add(card.id);
    }
    this.refresh();
  }

  // ---------------------------------------------------------------------
  // RaceAnimator: showing what happens
  // ---------------------------------------------------------------------

  async turnStarts(car: CarState): Promise<void> {
    for (const [id, view] of this.cars) view.highlighted = id === car.id || this.controller.isHuman(this.race.cars[id - 1]);
    this.refresh();
  }

  async turnEnds(_car: CarState): Promise<void> {
    this.refresh();
    await wait(120);
  }

  async roundEnds(): Promise<void> {
    this.refresh();
  }

  async showEvent(event: RaceEvent, car: CarState | undefined): Promise<void> {
    const line = describeEvent(event, this.race.track.spaces);
    if (line) {
      this.feedLines.push(line);
      this.feedLines = this.feedLines.slice(-9);
      this.feed.text = this.feedLines.join('\n');
    }
    const view = car ? this.cars.get(car.id) : undefined;
    if (!view) return;
    switch (event.type) {
      case 'move':
      case 'adrenaline':
      case 'boost':
      case 'slipstream':
        await view.drive(event.to, event.lane);
        break;
      case 'spinout':
        await view.spinTo(event.backTo, event.lane);
        break;
      case 'finish':
        await wait(300);
        break;
    }
    this.refresh();
  }

  // ---------------------------------------------------------------------
  // Drawing the panel
  // ---------------------------------------------------------------------

  private refresh(): void {
    const race = this.race;
    const me = this.human ?? race.cars[0];
    const order = race.raceOrder();
    const standings = [...race.cars.filter((c) => c.finished).sort((a, b) => a.place - b.place), ...order]
      .map((c, i) => `${i + 1}. ${c.name}${c.finished ? ' (finished)' : ` · lap ${race.lapOf(c)}`}`)
      .join('\n');
    this.info.text =
      `${this.setup.track.name} · Round ${race.round}\n${standings}\n\n` +
      `${me.name}: gear ${me.gear} · engine Heat ${me.engine.length} · deck ${me.deck.length} · discard ${me.discard.length}`;

    if (this.mode === 'plan') {
      const total = me.hand.filter((c) => this.selected.has(c.id)).reduce((s, c) => s + (c.kind === 'stress' ? 0 : c.value), 0);
      const stress = me.hand.filter((c) => this.selected.has(c.id) && c.kind === 'stress').length;
      this.prompt.text = `Pick a gear, then ${this.pickedGear} card${this.pickedGear > 1 ? 's' : ''}. Speed: ${total}${stress ? ` + ${stress} Stress` : ''}`;
    }

    const options = this.mode === 'plan' ? race.gearOptions(me).map((o) => o.gear) : [];
    this.gearButtons.forEach((b, i) => {
      const gear = i + 1;
      b.enabled = options.includes(gear);
      b.picked = this.mode === 'plan' ? this.pickedGear === gear : me.gear === gear;
      const cost = this.mode === 'plan' ? race.gearOptions(me).find((o) => o.gear === gear)?.heatCost : 0;
      b.label = cost ? `Gear ${gear} (1🔥)` : `Gear ${gear}`;
    });

    this.handLayer.removeChildren().forEach((c) => c.destroy());
    me.hand.forEach((card, i) => {
      const tile = cardTile(card, this.selected.has(card.id));
      tile.position.set((i % 7) * 54, Math.floor(i / 7) * 74);
      tile.eventMode = 'static';
      tile.cursor = 'pointer';
      tile.on('pointertap', () => this.toggleCard(card));
      this.handLayer.addChild(tile);
    });
  }

  private showResults(): void {
    const box = new Container();
    const bg = new Graphics().roundRect(0, 0, 520, 120 + this.race.cars.length * 34, 16).fill({ color: theme.colors.panel, alpha: 0.95 });
    bg.roundRect(0, 0, 520, 120 + this.race.cars.length * 34, 16).stroke({ width: 3, color: theme.colors.accent });
    const title = new Text({ text: 'Race results', style: { fontFamily: theme.font, fontSize: 34, fontWeight: '900', fill: theme.colors.text } });
    title.position.set(28, 18);
    const lines = [...this.race.cars].sort((a, b) => a.place - b.place).map((c) => `${c.place}.  ${c.name}`).join('\n');
    const list = new Text({ text: lines, style: { fontFamily: theme.font, fontSize: 22, fill: theme.colors.text, lineHeight: 34 } });
    list.position.set(32, 72);
    const back = new Button({ label: 'Back to title', width: 200, height: 46, fontSize: 18, center: true, primary: true, onClick: () => this.game.show(new TitleScreen()) });
    back.position.set(300, 18 + 10);
    box.addChild(bg, title, list, back);
    box.position.set((PANEL_X - 520) / 2, 140);
    this.addChild(box);
  }
}

/** A small card for the Phase 2 panel. */
function cardTile(card: Card, selected: boolean): Container {
  const c = new Container();
  const colors: Record<Card['kind'], number> = { speed: 0xf2f2f2, upgrade: 0xf5c518, heat: 0xff5a1f, stress: 0x8f5bd6 };
  const g = new Graphics();
  g.roundRect(0, 0, 48, 68, 6).fill(colors[card.kind]);
  if (selected) g.roundRect(-3, -3, 54, 74, 8).stroke({ width: 4, color: 0x2f8cff });
  const t = new Text({
    text: card.kind === 'speed' || card.kind === 'upgrade' ? cardName(card) : card.kind === 'heat' ? '🔥' : 'S',
    style: { fontFamily: theme.font, fontSize: card.kind === 'speed' || card.kind === 'upgrade' ? 30 : 24, fontWeight: '900', fill: card.kind === 'speed' || card.kind === 'upgrade' ? 0x111111 : 0xffffff },
  });
  t.anchor.set(0.5);
  t.position.set(24, 34);
  c.addChild(g, t);
  if (selected) c.y -= 6;
  return c;
}
