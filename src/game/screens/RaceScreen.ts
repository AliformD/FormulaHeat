import { Container, Graphics, Text } from 'pixi.js';
import { Bot, makeProfile } from '../../engine/bot';
import { allF1, baseHeatOnly, compoundColors, compoundNames, type Compound } from '../../engine/f1';
import { createRng, type Rng } from '../../engine/random';
import type { CarState } from '../../engine/car';
import type { RaceEvent } from '../../engine/log';
import { TurnPanel } from '../race/TurnPanel';
import { showRaceLog } from '../race/raceLogOverlay';
import { Race } from '../../engine/race';
import { botNames } from '../../engine/simulate';
import { animationSettings, ease, tween, wait } from '../anim/tween';
import { botSpeedFactor, saveSettings, settings, type BotSpeed, type CameraMode } from '../settings';
import { cornersCrossed, nextCorner } from '../../engine/track';
import { TrackView } from '../draw/TrackView';
import { PLAYMAT_TOP, Playmat, type MovePreview } from '../playmat/Playmat';
import { Camera } from '../race/Camera';
import { Coach } from '../race/Coach';
import { Leaderboard } from '../race/Leaderboard';
import { RainOverlay } from '../race/RainOverlay';
import { randomOffer } from '../../engine/upgrades';
import { Draft } from '../../engine/draft';
import { DraftPanel } from '../race/DraftPanel';
import { createCar } from '../draw/drawCar';
import { SECTORS, weatherIcons } from '../../engine/weather';
import { CarView } from '../race/CarView';
import { RaceController, type HumanSeat, type Seat } from '../race/RaceController';
import type { RaceSetup } from '../race/raceSetup';
import { carColors, theme } from '../theme';
import { Button } from '../ui/Button';
import { Screen } from './Screen';
import { TitleScreen } from './TitleScreen';
import { sound } from '../audio/sound';
import { ResultsScreen, resultRows } from './ResultsScreen';
import { SettingsPanel } from './SettingsPanel';
import { newSeed } from '../race/raceSetup';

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
  private readonly standings: Leaderboard;
  private readonly turnPanel: TurnPanel;
  private readonly rain = new RainOverlay(theme.designWidth, PLAYMAT_TOP);
  private readonly weatherText: Text;
  private readonly weatherPanel = new Graphics();
  /** The safety car (shown only while it is out). */
  private readonly safetyCar = new Container();
  private readonly scLight = new Graphics();
  private readonly flagText: Text;
  private readonly flagPanel = new Graphics();
  private readonly ghost = new Graphics();
  /** In hot seat: the human whose cards may be shown right now. */
  private privateOwner: CarState | null = null;
  private readonly curtain = new Container();
  private activeCar: CarState | null = null;
  private readonly speedButton: Button;
  private cameraButton!: Button;
  /** The human car the "Me" camera stays on (the last one that played, in hot seat). */
  private myCarId: number | null = null;
  private readonly colors = new Map<number, number>();
  private readonly seats: Map<number, Seat>;
  private pausePanel: Container | null = null;
  /** Each car's speed on its last move (picks the engine sound: speeding up, steady or slowing). */
  private readonly lastSpeed = new Map<number, number>();
  /** Tutorial only: the coach with tips. */
  private readonly coach: Coach | null;
  private humanTurns = 0;
  private readonly keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.togglePause();
  };

  constructor(readonly setup: RaceSetup) {
    super();
    const bots = setup.botNames ?? botNames.filter((n) => !setup.humans.includes(n)).slice(0, setup.bots);
    const gridRng = createRng(setup.seed + 5);
    let names: string[];
    switch (setup.grid ?? 'random') {
      case 'humans-front':
        names = [...setup.humans, ...gridRng.shuffle(bots)];
        break;
      case 'humans-back':
        names = [...gridRng.shuffle(bots), ...setup.humans];
        break;
      case 'order': {
        // Grand Prix / season: the last race's result. Anyone missing goes to the back.
        const all = [...setup.humans, ...bots];
        const order = (setup.gridOrder ?? []).filter((n) => all.includes(n));
        names = [...order, ...all.filter((n) => !order.includes(n))];
        break;
      }
      default:
        names = gridRng.shuffle([...setup.humans, ...bots]);
    }
    this.track = new TrackView(setup.track);
    this.race = new Race({
      track: this.track.data,
      cars: names,
      laps: setup.laps,
      seed: setup.seed,
      f1: setup.rules === 'f1' ? allF1 : baseHeatOnly,
      weather: setup.rules === 'f1' ? (setup.weather ?? 'dry') : 'dry',
    });
    // Test hook (only with ?watch in the address): lets a test script reach the race.
    if (new URLSearchParams(location.search).has('watch')) (window as unknown as { fhRace?: Race }).fhRace = this.race;

    const seats = new Map<number, Seat>();
    const rng = createRng(setup.seed + 17);
    this.race.cars.forEach((car, i) => {
      const isHuman = setup.humans.includes(car.name);
      seats.set(car.id, isHuman ? { kind: 'human', seat: this } : { kind: 'bot', driver: new Bot(setup.botProfiles?.[car.name] ?? makeProfile(setup.botSkill, rng), setup.seed * 31 + i) });
      // Humans keep the first colors (orange, blue...) so they are easy to spot.
      const colorIndex = isHuman ? setup.humans.indexOf(car.name) : setup.humans.length + bots.indexOf(car.name);
      const view = new CarView(this.track, carColors[colorIndex % carColors.length], car.name);
      view.showTag = settings.carTags;
      this.colors.set(car.id, carColors[colorIndex % carColors.length]);
      view.place(car.distance, car.lane);
      view.highlighted = isHuman;
      this.track.carLayer.addChild(view);
      this.cars.set(car.id, view);
    });
    this.seats = seats;
    this.controller = new RaceController(this.race, seats, this);

    this.camera = new Camera(theme.designWidth, PLAYMAT_TOP, this.track.worldBounds);
    this.camera.world.addChild(this.track);
    this.track.overlayLayer.addChild(this.ghost);
    this.addChild(this.camera);
    this.addChild(this.rain);

    // Standings (top left) and a log of what just happened (top right).
    this.standings = new Leaderboard(this.race, this.colors, setup.humans, PLAYMAT_TOP - 24);
    this.standings.position.set(12, 12);
    // What the car whose turn it is does, step by step.
    this.turnPanel = new TurnPanel(440, 214);
    this.turnPanel.position.set(theme.designWidth - 452, 12);
    this.addChild(this.standings, this.turnPanel);
    this.weatherText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 16, fontWeight: '600', fill: theme.colors.text, lineHeight: 22 } });
    this.weatherText.position.set(396, 64);
    this.addChild(this.weatherPanel, this.weatherText);
    this.flagText = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 20, fontWeight: '900', fill: 0x0b0e12 } });
    this.flagText.position.set(396, 124);
    this.addChild(this.flagPanel, this.flagText);
    const scBody = createCar(0xf5c518);
    scBody.scale.set(1.15);
    this.scLight.rect(-3, -9, 6, 18).fill(0xff9500);
    this.safetyCar.addChild(scBody, this.scLight);
    this.safetyCar.visible = false;
    this.track.carLayer.addChild(this.safetyCar);

    const quit = new Button({ label: 'Quit', width: 80, height: 36, fontSize: 16, center: true, onClick: () => this.quit() });
    quit.position.set(theme.designWidth - 452 - 92, 14);
    const whole = new Button({ label: '', width: 140, height: 36, fontSize: 16, center: true, onClick: () => this.cycleCamera() });
    this.cameraButton = whole;
    this.cycleCamera(false);
    whole.position.set(theme.designWidth - 452 - 92 - 152, 14);
    const pause = new Button({ label: 'Pause', width: 90, height: 36, fontSize: 16, center: true, onClick: () => this.togglePause() });
    pause.position.set(theme.designWidth - 452 - 92 - 152 - 202 - 102, 14);
    this.addChild(pause);
    const log = new Button({ label: 'Log', width: 80, height: 36, fontSize: 16, center: true, onClick: () => this.openLog() });
    log.position.set(theme.designWidth - 452 - 92 - 152 - 202 - 102 - 92, 14);
    this.addChild(log);
    this.speedButton = new Button({ label: '', width: 190, height: 36, fontSize: 16, center: true, onClick: () => this.cycleBotSpeed() });
    this.speedButton.position.set(theme.designWidth - 452 - 92 - 152 - 202, 14);
    this.addChild(quit, whole, this.speedButton);
    this.cycleBotSpeed(false);

    this.playmat = new Playmat(this.race);
    this.playmat.enableClicks();
    this.playmat.onPreview = (car, p) => this.drawGhost(car, p);
    this.addChild(this.playmat, this.curtain);
    this.coach = setup.tutorial ? new Coach(theme.designWidth / 2 + 120, 120) : null;
    if (this.coach) this.addChild(this.coach);
    this.refreshStandings();
  }

  private get hotSeat(): boolean {
    return this.setup.humans.length > 1;
  }

  private cycleBotSpeed(step = true): void {
    const order: BotSpeed[] = ['normal', 'fast', 'instant'];
    if (step) {
      settings.botSpeed = order[(order.indexOf(settings.botSpeed) + 1) % order.length];
      saveSettings();
    }
    this.speedButton.label = `Bot turns: ${settings.botSpeed}`;
    this.applySpeed();
  }

  private applySpeed(): void {
    const bot = this.activeCar && !this.controller.isHuman(this.activeCar);
    animationSettings.speed = settings.animationSpeed * (bot ? botSpeedFactor() : 1);
  }

  /**
   * Hot seat: before a human sees their cards, cover the playmat and ask
   * the right player to take the computer.
   */
  private async passTo(car: CarState): Promise<void> {
    if (!this.hotSeat || this.privateOwner === car) {
      this.privateOwner = car;
      return;
    }
    this.playmat.visible = false;
    const bg = new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x0b0e12, alpha: 0.94 });
    const msg = new Text({
      text: `Pass to ${car.name}`,
      style: { fontFamily: theme.font, fontSize: 64, fontWeight: '900', fill: theme.colors.text },
    });
    msg.anchor.set(0.5);
    msg.position.set(theme.designWidth / 2, 360);
    const sub = new Text({
      text: 'Everyone else, look away! Your cards are hidden until you press the button.',
      style: { fontFamily: theme.font, fontSize: 24, fill: theme.colors.textDim },
    });
    sub.anchor.set(0.5);
    sub.position.set(theme.designWidth / 2, 440);
    this.curtain.addChild(bg, msg, sub);
    await new Promise<void>((resolve) => {
      const b = new Button({ label: `I'm ${car.name}`, primary: true, width: 320, center: true, onClick: resolve });
      b.position.set((theme.designWidth - 320) / 2, 500);
      this.curtain.addChild(b);
    });
    this.curtain.removeChildren().forEach((c) => c.destroy());
    this.privateOwner = car;
    await this.playmat.show(car, false);
    this.playmat.visible = true;
  }

  onShow(): void {
    const first = this.race.cars.find((c) => this.controller.isHuman(c)) ?? this.race.cars[0];
    void this.playmat.show(first, false);
    window.addEventListener('keydown', this.keyHandler);
    sound.onSongStart = (name) => this.showSongName(name);
    sound.playMusic(this.race.laps === 1 ? 'final' : 'race');
    void this.runRace();
  }

  destroy(options?: Parameters<Container['destroy']>[0]): void {
    sound.stopRain();
    sound.onSongStart = null;
    window.removeEventListener('keydown', this.keyHandler);
    animationSettings.paused = false;
    animationSettings.speed = settings.animationSpeed;
    super.destroy(options);
  }

  private quit(): void {
    sound.stopRain();
    this.game.show(new TitleScreen());
  }

  /** Pause: freezes every animation (so the race waits) and shows a menu. */
  private togglePause(): void {
    if (this.pausePanel) {
      this.pausePanel.destroy({ children: true });
      this.pausePanel = null;
      animationSettings.paused = false;
      return;
    }
    animationSettings.paused = true;
    const panel = new Container();
    const shade = new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x000000, alpha: 0.65 });
    shade.eventMode = 'static';
    const title = new Text({ text: 'Paused', style: { fontFamily: theme.font, fontSize: 64, fontWeight: '900', fill: theme.colors.text } });
    title.anchor.set(0.5);
    title.position.set(theme.designWidth / 2, 230);
    panel.addChild(shade, title);
    const items: [string, () => void][] = [
      ['Resume', () => this.togglePause()],
      ['Settings', () => {
        const sp = new SettingsPanel(() => {
          for (const v of this.cars.values()) v.showTag = settings.carTags;
          this.cycleBotSpeed(false);
        });
        panel.addChild(sp);
      }],
      ['Restart race', () => this.game.show(new RaceScreen(this.setup))],
    ];
    const toEditor = this.setup.backToEditor;
    if (toEditor) {
      items.push(['Back to the track editor', () => {
        sound.stopRain();
        toEditor(this.game);
      }]);
    }
    items.push(['Quit to menu', () => this.quit()]);
    items.forEach(([label, onClick], i) => {
      const b = new Button({ label, width: 360, center: true, primary: i === 0, onClick });
      b.position.set((theme.designWidth - 360) / 2, 300 + i * 82);
      panel.addChild(b);
    });
    this.pausePanel = panel;
    this.addChild(panel);
  }

  /**
   * Before the start: upgrade cards. Season decks come ready-made. Otherwise
   * each player picks from a few random offers (or gets random ones), and
   * bots pick their own.
   */
  private async pickUpgrades(): Promise<void> {
    const mode = this.setup.upgrades ?? 'off';
    const count = this.setup.upgradeCount ?? 2;
    const rng = createRng(this.setup.seed * 13 + 5);
    for (const car of this.race.cars) {
      const own = this.setup.decks?.[car.name];
      if (own) {
        this.race.addUpgrades(car, own);
        continue;
      }
      if (mode === 'off' || mode === 'draft') continue;
      const seat = this.seats.get(car.id)!;
      const ids: string[] = [];
      for (let i = 0; i < count; i++) {
        const offer = randomOffer(rng, this.race.f1, 3, 3, ids);
        if (offer.length === 0) break;
        if (seat.kind === 'bot') {
          ids.push((seat.driver as Bot).chooseUpgrade(offer).id);
        } else if (mode === 'random') {
          ids.push(offer[0].id);
        } else {
          if (i === 0) {
            await this.passTo(car);
            await this.playmat.show(car, false);
          }
          const answer = await this.playmat.ask(
            `Pick upgrade ${i + 1} of ${count}`,
            offer.map((u) => `${u.name} (speed ${u.value}): ${u.text}`).join('\n'),
            offer.map((u) => u.name),
          );
          ids.push((offer.find((u) => u.name === answer) ?? offer[0]).id);
        }
      }
      this.race.addUpgrades(car, ids);
    }
    if (mode === 'draft') await this.runDraft(count, rng);
    if (this.playmat.shownCar) await this.playmat.sync(false);
  }

  /**
   * Snake draft: one table of upgrade cards, everyone picks in turn. The
   * back of the grid picks first (it helps the cars that start behind).
   */
  private async runDraft(rounds: number, rng: Rng): Promise<void> {
    const pickers = [...this.race.cars].reverse().map((c) => c.name);
    const draft = new Draft(rng, this.race.f1, pickers, rounds, 3);
    const carOf = (name: string) => this.race.cars.find((c) => c.name === name)!;
    const panel = new DraftPanel(
      draft,
      (name) => this.colors.get(carOf(name).id) ?? 0xffffff,
      (name) => this.seats.get(carOf(name).id)?.kind === 'human',
    );
    this.addChild(panel);
    await panel.run((name, offer) => {
      const seat = this.seats.get(carOf(name).id);
      return seat?.kind === 'bot' ? (seat.driver as Bot).chooseUpgrade(offer) : offer[0];
    }, this.controller.humanCount === 0 ? 120 : 450);
    panel.destroy({ children: true });
    for (const car of this.race.cars) this.race.addUpgrades(car, draft.picks[car.name] ?? []);
    this.setup.onDrafted?.(draft.picks);
  }

  /** Before the start: every player picks tires. Bots pick by personality. */
  private async pickStartingTires(): Promise<void> {
    for (const car of this.race.cars) {
      const seat = this.seats.get(car.id)!;
      if (seat.kind === 'bot') {
        this.race.setStartingTire(car, (seat.driver as Bot).startingTire(this.race));
        continue;
      }
      await this.passTo(car);
      await this.playmat.show(car, false);
      const wet = !!this.race.weather && this.race.weather.wetSectors(1) > 0;
      const options: Compound[] = this.race.weather ? (wet ? ['inter', 'wet', 'medium', 'soft'] : ['soft', 'medium', 'hard', 'inter']) : ['soft', 'medium', 'hard'];
      await this.coach?.tip('tires');
      const answer = await this.playmat.ask(
        'Pick your starting tires',
        wet
          ? 'It is raining! Intermediate: cancels light rain. Wet: cancels heavy rain. Dry tires lose their bonus in the rain.'
          : 'Soft: +4 in corners, wears fast, can overtake. Medium: +2. Hard: +1, lasts longest.' + (this.race.weather ? ' Check the forecast (top).' : ''),
        options.map((c) => compoundNames[c]),
      );
      this.race.setStartingTire(car, options.find((c) => compoundNames[c] === answer)!);
      await this.playmat.sync(false);
    }
    this.refreshStandings();
  }

  /** Five red lights, then go! */
  private async startLights(): Promise<void> {
    const box = new Container();
    const bg = new Graphics().roundRect(-190, -50, 380, 100, 20).fill({ color: 0x0b0e12, alpha: 0.92 });
    box.addChild(bg);
    const lights: Graphics[] = [];
    for (let i = 0; i < 5; i++) {
      const l = new Graphics().circle(0, 0, 26).fill(0x2a1010);
      l.position.set(-140 + i * 70, 0);
      lights.push(l);
      box.addChild(l);
    }
    box.position.set(theme.designWidth / 2, 240);
    this.addChild(box);
    for (let i = 0; i < 5; i++) {
      await wait(450);
      lights[i].clear().circle(0, 0, 26).fill(0xff2a1a);
      sound.play('lightBeep');
      sound.play('rev');
    }
    await wait(700);
    for (const l of lights) l.clear().circle(0, 0, 26).fill(0x2ec27e);
    sound.play('goBeep');
    await wait(500);
    box.destroy({ children: true });
  }

  update(deltaMs: number): void {
    this.standings.tick(deltaMs);
    this.camera.update();
    this.rain.update();
    this.updateSafetyCar();
  }

  private async runRace(): Promise<void> {
    await this.camera.showAll(false);
    await this.coach?.tip('welcome');
    await this.pickUpgrades();
    if (this.race.f1.tires) await this.pickStartingTires();
    await this.startLights();
    while (!this.race.isOver && !this.destroyed) {
      await this.controller.playRound();
    }
    if (!this.destroyed) this.showResults();
  }

  // ---------------------------------------------------------------------
  // HumanSeat
  // ---------------------------------------------------------------------

  async planTurn(car: CarState): Promise<{ gear: number; cardIds: number[]; pit?: boolean }> {
    this.activeCar = car;
    this.turnPanel.start(car.name, this.colors.get(car.id) ?? 0xffffff, car.gear, this.controller.isHuman(car));
    // Everyone picks gear and cards before anyone moves, so show this car's plan first.
    for (let i = this.race.events.length - 1; i >= 0; i--) {
      const e = this.race.events[i];
      if (e.type === 'round') break;
      if (e.type === 'plan' && e.car === car.name) {
        this.turnPanel.add(e);
        break;
      }
    }
    this.applySpeed();
    await this.passTo(car);
    await this.focusOn(car);
    if (this.coach) await this.coachPlan(car);
    return this.playmat.plan(car);
  }

  async choosePit(car: CarState): Promise<{ compound: Compound; refreshDeck: boolean }> {
    await this.passTo(car);
    await this.playmat.show(car);
    await this.coach?.tip('pitstop');
    const race = this.race;
    const options = (race.isWet(car) ? (['inter', 'wet', 'soft', 'medium', 'hard'] as Compound[]) : (['soft', 'medium', 'hard', 'inter', 'wet'] as Compound[])).filter(
      (c) => car.tireSets[c] > 0,
    ).slice(0, 4);
    let compound = race.bestSetLeft(car);
    if (options.length > 0) {
      const label = (c: Compound) => `${compoundNames[c]} (${car.tireSets[c]})`;
      const answer = await this.playmat.ask(
        '🔧 Pit stop: pick tires',
        `Your ${compoundNames[car.tire.compound]} tires are at ${Math.round(car.tire.wear)}%. Number = sets left. Soft gives the biggest pit exit boost.`,
        options.map(label),
      );
      compound = options.find((c) => label(c) === answer) ?? compound;
    }
    let refreshDeck = false;
    if (car.discard.length > 0) {
      const heat = car.discard.filter((c) => c.kind === 'heat').length;
      const answer = await this.playmat.ask(
        'Fresh deck?',
        `Shuffle your discard pile (${car.discard.length} cards, ${heat} Heat) back into your deck. Heat cards in it come back too.`,
        ['Shuffle in', 'No thanks'],
      );
      refreshDeck = answer === 'Shuffle in';
    }
    return { compound, refreshDeck };
  }

  /** Tutorial: tips before a human plans a turn. */
  private async coachPlan(car: CarState): Promise<void> {
    const coach = this.coach!;
    this.humanTurns++;
    if (this.humanTurns === 1) {
      await coach.tip('plan');
      await coach.tip('corners');
    } else if (this.humanTurns === 3 || car.hand.some((c) => c.kind === 'heat')) {
      await coach.tip('heat');
    }
    const r = this.race;
    if (r.requiredStops > car.pitStops && r.canPit(car) && r.track.pit) {
      const lapPos = car.distance % r.track.spaces;
      if (r.lapOf(car) >= 1 || lapPos > r.track.spaces * 0.55) await coach.tip('pit');
    }
  }

  async askBoost(car: CarState): Promise<boolean> {
    const speed = this.race.turnOf(car).speed;
    await this.coach?.tip('boost');
    // Show where a boost could land you: +1 to +4 spaces (the card is a surprise).
    const turn = this.race.turnOf(car);
    this.drawLanding(
      car,
      [1, 2, 3, 4].map((v) => ({ spaces: v, speed: speed + v, label: `+${v}` })),
      turn.startDistance,
    );
    const answer = await this.playmat.ask(
      'Boost?',
      `Pay 1 Heat to flip cards until a speed card shows, and add it to your speed (now ${speed}). The rings show where +1 to +4 would land you: green = fine, orange = pays Heat, red = spin out.`,
      ['Boost', 'No boost'],
    );
    this.drawLanding(car, []);
    return answer === 'Boost';
  }

  /** A warning when extra free spaces would carry a car past more corner lines. */
  private cornerWarning(car: CarState, spaces: number): string {
    const turn = this.race.turnOf(car);
    const before = this.race.heatForCorners(car, turn.startDistance, car.distance, turn.speed);
    const after = this.race.heatForCorners(car, turn.startDistance, car.distance + spaces, turn.speed);
    const newLines = cornersCrossed(this.race.track, car.distance, car.distance + spaces).length;
    if (after > car.engine.length) return ` ⚠ That takes you past a corner line too fast: you would SPIN OUT.`;
    if (after > before) return ` ⚠ That takes you past a corner line: +${after - before} Heat.`;
    if (newLines > 0) return ' It takes you past a corner line, but your speed is OK there.';
    return '';
  }

  async askSlipstream(car: CarState): Promise<boolean> {
    await this.coach?.tip('slipstream');
    const spaces = this.race.slipstreamSpaces(car);
    this.drawLanding(car, [{ spaces, speed: this.race.turnOf(car).speed }], this.race.turnOf(car).startDistance);
    const answer = await this.playmat.ask(
      'Slipstream?',
      `A car is right next to you or just ahead. Move ${spaces} more spaces for free. Your speed for corners stays ${this.race.turnOf(car).speed}.${this.cornerWarning(car, spaces)}`,
      ['Slipstream', 'No thanks'],
    );
    this.drawLanding(car, []);
    return answer === 'Slipstream';
  }

  async askErs(car: CarState, cost: number, spaces: number): Promise<boolean> {
    const turn = this.race.turnOf(car);
    await this.coach?.tip('ers');
    const warn = this.cornerWarning(car, spaces);
    this.drawLanding(car, [{ spaces, speed: turn.speed }], turn.startDistance);
    const answer = await this.playmat.ask(
      `Deploy ERS? (battery ${car.ers})`,
      `Spend ${cost} battery to move ${spaces} more spaces. Your speed for corners stays ${turn.speed}.${warn}`,
      ['Deploy', 'Save it'],
    );
    this.drawLanding(car, []);
    return answer === 'Deploy';
  }

  async askDiscard(car: CarState): Promise<number[]> {
    await this.passTo(car);
    await this.coach?.tip('discard');
    return this.playmat.discard(car);
  }

  // ---------------------------------------------------------------------
  // RaceAnimator
  // ---------------------------------------------------------------------

  async turnStarts(car: CarState): Promise<void> {
    this.activeCar = car;
    this.turnPanel.start(car.name, this.colors.get(car.id) ?? 0xffffff, car.gear, this.controller.isHuman(car));
    // Everyone picks gear and cards before anyone moves, so show this car's plan first.
    for (let i = this.race.events.length - 1; i >= 0; i--) {
      const e = this.race.events[i];
      if (e.type === 'round') break;
      if (e.type === 'plan' && e.car === car.name) {
        this.turnPanel.add(e);
        break;
      }
    }
    this.applySpeed();
    for (const [id, view] of this.cars) view.highlighted = id === car.id;
    if (this.controller.isHuman(car)) {
      await this.passTo(car);
      await this.playmat.show(car);
    }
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
    this.turnPanel.add(event);
    if (event.type === 'weather') {
      if (event.state === 'heavy') sound.play('thunder');
      this.refreshWeather();
      await wait(250);
      return;
    }
    if (event.type === 'incident') {
      const what = event.kind === 'sc'
        ? ['SAFETY CAR', 'An incident on track. The safety car comes out next round.', 0xf5c518]
        : ['RED FLAG', 'The race stops. Everyone lines up and restarts.', 0xff3b30];
      await this.banner(what[0] as string, what[1] as string, what[2] as number, 2000);
      this.refreshFlag();
      return;
    }
    if (event.type === 'safetyCarOut') {
      this.refreshFlag();
      await Promise.all([
        this.deploySafetyCar(),
        this.banner('SAFETY CAR', 'No overtaking. Front row moves 2, the rest up to 5. Decks shuffled, gear 1, batteries full.', 0xf5c518, 2600),
      ]);
      return;
    }
    if (event.type === 'safetyCarEnding') {
      this.refreshFlag();
      await this.banner('SAFETY CAR IN THIS LAP', 'Get ready: racing starts again next round!', 0xf5c518, 1800);
      return;
    }
    if (event.type === 'bunch') {
      this.refreshFlag();
      await Promise.all(
        event.moves.map((m) => {
          const c = this.race.cars.find((x) => x.name === m.car);
          const v = c ? this.cars.get(c.id) : undefined;
          return v ? v.drive(m.to, m.lane, 60) : Promise.resolve();
        }),
      );
      return;
    }
    if (event.type === 'redFlag') {
      await this.banner('RED FLAG RESTART', 'Lined up in order. Gear 1, engines cooled, fresh tires.', 0xff3b30, 2200);
      for (const c of this.race.cars) this.cars.get(c.id)?.place(c.distance, c.lane);
      this.refreshFlag();
      return;
    }
    if (event.type === 'greenFlag') {
      await this.retireSafetyCar();
      this.refreshFlag();
      await this.banner('GREEN FLAG', 'Racing again!', 0x2ec27e, 1200);
      return;
    }
    if (event.type === 'raceStopped') {
      this.refreshWeather();
      await this.banner('RACE STOPPED', event.reason === 'snow' ? 'Snow on the track. The order now is the result.' : event.reason);
      return;
    }
    const view = car ? this.cars.get(car.id) : undefined;
    const mine = car && this.playmat.shownCar === car;
    if (mine) await this.playmat.sync();
    if (!view || !car) return;

    switch (event.type) {
      case 'move':
        this.bubble(view, `${event.speed}`, 0xffffff);
        sound.engine(event.speed, Math.max(0.3, (Math.abs(event.to - event.from) * 0.12) / animationSettings.speed), this.lastSpeed.get(car.id));
        this.lastSpeed.set(car.id, event.speed);
        await this.drive(view, event.to, event.lane);
        break;
      case 'adrenaline':
        this.bubble(view, '+1 adrenaline', 0x2f8cff);
        await this.drive(view, event.to, event.lane);
        if (this.controller.isHuman(car)) await this.coach?.tip('adrenaline');
        break;
      case 'boost':
        this.bubble(view, `Boost +${event.got}`, theme.colors.accent);
        sound.play('boost');
        await this.drive(view, event.to, event.lane);
        break;
      case 'slipstream':
        this.bubble(view, 'Slipstream', 0x2f8cff);
        sound.play('whoosh');
        await this.drive(view, event.to, event.lane);
        break;
      case 'corner':
        if (event.lineAt !== undefined) {
          const ok = event.heatPaid === 0;
          const printed = event.printed ?? event.limit;
          const lim = printed === event.limit ? `${event.limit}` : `${printed}${event.limit > printed ? '+' : '−'}${Math.abs(event.limit - printed)}`;
          const text = ok ? `${event.speed} ≤ ${lim} ✓` : `${event.speed} > ${lim}: -${event.heatPaid} Heat`;
          const check = this.track.showCornerCheck(event.lineAt, text, ok ? 0x2ec27e : 0xffb21f);
          if (settings.botSpeed !== 'instant' || this.controller.isHuman(car)) await check;
        }
        if (event.heatPaid > 0) {
          this.bubble(view, `-${event.heatPaid} Heat`, 0xffb21f);
          sound.play('squeal');
          sound.play('heat');
          if (this.controller.isHuman(car)) await this.coach?.tip('cornerHeat');
        }
        break;
      case 'spinout':
        if (event.lineAt !== undefined) void this.track.showCornerCheck(event.lineAt, `${event.speed} > ${event.limit}: SPIN!`, 0xff3b30);
        this.bubble(view, 'SPIN OUT!', 0xff3b30);
        sound.play('skid');
        if (this.shouldFollow(view, view.distance, view.distance) || settings.camera === 'tv') this.camera.follow(() => view.position);
        await view.spinTo(event.backTo, event.lane);
        if (this.controller.isHuman(car)) await this.coach?.tip('spin');
        break;
      case 'overtake':
        this.bubble(view, 'Overtake!', 0xe8322b);
        sound.play('whoosh');
        await this.drive(view, event.to, event.lane);
        break;
      case 'blowout':
        this.bubble(view, 'BLOWOUT!', 0xff3b30);
        sound.play('pop');
        this.smoke(view);
        await view.shake();
        break;
      case 'limp':
        await view.drive(event.to, event.lane, 400);
        if (car.pitState === 'inPit') await view.enterPitLane(this.pitSlot(car));
        break;
      case 'out':
        this.bubble(view, 'OUT', 0xff3b30);
        await tween(600, (t) => (view.alpha = 1 - t * 0.75));
        view.showTag = false;
        break;
      case 'skip':
        this.bubble(view, 'In the pits', 0xf5c518);
        break;
      case 'pitEntry':
        // (The move itself is shown by the 'move' event that follows.)
        this.bubble(view, 'Box, box!', 0xf5c518);
        break;
      case 'pitLimit':
        // Made it into the pit lane.
        if (event.heatPaid > 0) {
          this.bubble(view, `Pit limit -${event.heatPaid} Heat`, 0xffb21f);
          sound.play('heat');
        }
        await view.enterPitLane(this.pitSlot(car));
        break;
      case 'pitStop': {
        if (this.shouldFollow(view, view.distance, view.distance) || settings.camera === 'tv') this.camera.follow(() => view.position);
        const crew = event.crew ?? 'normal';
        await view.drivePitLane(this.exitSlot(car), async () => {
          this.bubble(view, `${compoundNames[event.compound as Compound]} tires`, compoundColors[event.compound as Compound]);
          sound.play('pitGun');
          await wait(crew === 'great' ? 150 : 250);
          sound.play('pitGun');
          if (crew === 'slow' || crew === 'bad') {
            await wait(400);
            this.bubble(view, crew === 'bad' ? 'Stuck wheel nut!' : 'Slow stop', crew === 'bad' ? 0xff3b30 : 0xffb21f);
            await wait(crew === 'bad' ? 1200 : 700);
            sound.play('pitGun');
          } else if (crew === 'great') {
            this.bubble(view, 'Great stop!', 0x2ec27e);
          }
          await wait(450);
          if (event.refreshed) sound.play('shuffle');
        });
        view.distance = event.to;
        view.lane = event.lane;
        this.refreshStandings();
        break;
      }
      case 'pitRejoin':
        await view.leavePitLane(event.at, car.lane);
        break;
      case 'exitBoost':
        this.bubble(view, `Pit exit +${event.spaces}`, 0x2ec27e);
        await this.drive(view, event.to, event.lane);
        break;
      case 'penalty':
        this.bubble(view, 'Penalty!', 0xff3b30);
        break;
      case 'upgrade':
        this.bubble(view, `✨ ${event.name}`, 0x1fb5a8);
        sound.play('boost');
        break;
      case 'crash':
        this.bubble(view, 'CRASH!', 0xff3b30);
        sound.play('crash');
        if (this.shouldFollow(view, view.distance, view.distance) || settings.camera === 'tv') this.camera.follow(() => view.position);
        this.smoke(view);
        this.smoke(view);
        await view.spinTo(view.distance, view.lane);
        await view.shake();
        break;
      case 'ers':
        this.bubble(view, `⚡ ERS +${event.spaces}`, 0x39d0ff);
        sound.play('boost');
        this.ersTrail(view);
        await this.drive(view, event.to, event.lane);
        break;
      case 'ersCharge':
        this.bubble(view, `🔋 +${event.amount}`, 0x39d0ff);
        // Your own charge gets the big animation: blocks fly into the battery bar.
        if (car && this.controller.isHuman(car) && this.playmat.shownCar === car) await this.playmat.animateErsGain(car, event.amount);
        else sound.play('charge');
        break;
      case 'lap': {
        const final = event.lap === event.of;
        const human = this.controller.isHuman(car);
        const leader = this.race.raceOrder()[0] === car;
        // The leader starts the last lap: switch to the faster final-lap song.
        if (final && (leader || human)) sound.playMusic('final');
        this.bubble(view, final ? 'FINAL LAP' : `Lap ${event.lap}`, final ? 0xf5c518 : 0xffffff);
        if (human || (leader && this.controller.humanCount === 0)) {
          await this.lapFlash(final ? 'FINAL LAP' : `LAP ${event.lap} / ${event.of}`, human ? `${car.name} starts lap ${event.lap} of ${event.of}` : `${car.name} leads`, final);
        } else if (leader) {
          void this.lapFlash(final ? 'FINAL LAP' : `LAP ${event.lap} / ${event.of}`, `${car.name} leads`, final, 1300);
        }
        if (human) await this.playmat.sync(false);
        break;
      }
      case 'finish':
        this.bubble(view, `P${event.place}!`, 0x2ec27e);
        if (this.controller.isHuman(car) || event.place === 1) sound.play('cheer');
        await wait(500);
        if (this.controller.isHuman(car)) await this.coach?.tip('finish');
        break;
    }
  }

  // ---------------------------------------------------------------------

  /** A waiting spot in the pit exit lane, in a queue near the exit. */
  private exitSlot(car: CarState): number {
    const others = this.race.cars.filter((c) => c !== car && c.pitState === 'pitExit').length;
    return Math.max(0.6, 0.93 - others * 0.07);
  }

  /** A waiting spot in the pit lane, so cars in the pits don't sit on top of each other. */
  private pitSlot(car: CarState): number {
    const others = this.race.cars.filter((c) => c !== car && c.pitState === 'inPit').length;
    return Math.min(0.45, 0.08 + others * 0.07);
  }

  private async drive(view: CarView, to: number, lane: number): Promise<void> {
    this.camera.follow(this.shouldFollow(view, view.distance, to) ? () => view.position : null);
    await view.drive(to, lane);
  }

  // ---------------------------------------------------------------------
  // Camera director
  // ---------------------------------------------------------------------

  private cycleCamera(step = true): void {
    const order: CameraMode[] = ['tv', 'me', 'whole'];
    if (step) {
      settings.camera = order[(order.indexOf(settings.camera) + 1) % order.length];
      saveSettings();
      this.camera.resetManual();
    }
    this.cameraButton.label = `Camera: ${{ tv: 'TV', me: 'Me', whole: 'Whole' }[settings.camera]}`;
    if (step) {
      if (settings.camera !== 'tv') void this.camera.setShot(0, 1, 600);
      if (settings.camera === 'whole') void this.camera.showAll();
      else void this.frameCarAndCorner(this.myCar());
    }
  }

  /** The car the "Me" camera watches: your car (in hot seat, whoever played last), or the leader if nobody is human. */
  private myCar(): CarState {
    const mine = this.race.cars.find((c) => c.id === this.myCarId) ?? this.race.cars.find((c) => this.setup.humans.includes(c.name));
    return mine ?? this.race.raceOrder()[0] ?? this.race.cars[0];
  }

  /** Is this move worth watching on TV? Humans, the front, battles and overtakes are. */
  private shouldFollow(view: CarView, from: number, to: number): boolean {
    const car = this.race.cars.find((c) => this.cars.get(c.id) === view);
    if (!car || this.camera.manual) return false;
    if (settings.camera === 'whole') return false;
    if (settings.camera === 'me') return car === this.myCar();
    if (this.controller.isHuman(car)) return true;
    const others = this.race.cars.filter((c) => c !== car && this.race.isRacing(c));
    const passes = others.some((c) => c.distance > from && c.distance <= to);
    const close = others.some((c) => Math.abs(c.distance - to) <= 2);
    const front = this.race.raceOrder().indexOf(car) < 3;
    const seen = this.camera.isInView(view.x, view.y, 60);
    return passes || close || front || seen;
  }

  /**
   * Pick a TV shot: [turn, tilt]. About a third are straight down; the rest
   * turn up to 25 degrees and tilt the view like a camera on a crane.
   */
  private tvShot(): [number, number] {
    const r = Math.random();
    if (r < 0.3) return [0, 1];
    const angle = (Math.random() - 0.5) * 0.85;
    const tilt = 0.68 + Math.random() * 0.22;
    return [angle, tilt];
  }

  /** Show a car and the next corner it is heading for. */
  private async frameCarAndCorner(car: CarState, ms = 450): Promise<void> {
    const view = this.cars.get(car.id);
    if (!view) return;
    const points = [{ x: view.x, y: view.y }];
    // (On the starting grid the distance is below 0: count from the finish line.)
    const base = Math.max(0, car.distance);
    const next = nextCorner(this.race.track, base);
    const ahead = next && next.spacesAway <= 14 ? base + next.spacesAway + 1 : car.distance + 9;
    const p = this.track.pose(ahead, car.lane);
    points.push({ x: p.x, y: p.y });
    await this.camera.frameAll(points, 1.15, ms, 160, 370);
  }

  private async focusOn(car: CarState): Promise<void> {
    const view = this.cars.get(car.id)!;
    this.camera.follow(null);
    if (this.controller.isHuman(car)) this.myCarId = car.id;
    if (this.camera.manual) return;
    switch (settings.camera) {
      case 'whole':
        void this.camera.setShot(0, 1);
        return;
      case 'me':
        void this.camera.setShot(0, 1);
        await this.frameCarAndCorner(this.myCar());
        return;
      case 'tv':
        // A new TV shot for each car: often a turned, tilted "crane" view.
        void this.camera.setShot(...this.tvShot());
        // Your turn: your car and your next corner. A bot: go there only if it is worth watching.
        if (this.controller.isHuman(car)) await this.frameCarAndCorner(car);
        else if (this.shouldFollow(view, car.distance, car.distance) && !this.camera.isInView(view.x, view.y, 120)) {
          await this.camera.lookAt(view.x, view.y, Math.max(this.camera.fitZoom(), 0.9), true, 400);
        }
        return;
    }
  }

  /** A big message across the race view for a moment. */
  /** The full race log, grouped by round and driver. */
  private openLog(): void {
    const byName = new Map<string, number>();
    for (const c of this.race.cars) byName.set(c.name, this.colors.get(c.id) ?? 0xffffff);
    showRaceLog(this.race.events, this.race.track.spaces, byName);
  }

  /** "♪ Song name" in the corner for a few seconds when a new song starts. */
  private showSongName(name: string): void {
    if (this.destroyed) return;
    const t = new Text({ text: `♪  ${name}`, style: { fontFamily: theme.font, fontSize: 22, fontWeight: '900', fill: theme.colors.text, stroke: { color: 0x000000, width: 5 } } });
    t.position.set(24, PLAYMAT_TOP - 44);
    this.addChild(t);
    void tween(4000, (k) => (t.alpha = k < 0.1 ? k * 10 : k > 0.8 ? (1 - k) * 5 : 1)).then(() => t.destroy());
  }

  /** A big "LAP 2 / 3" flash at the top of the screen. */
  private async lapFlash(title: string, detail: string, final: boolean, ms = 1600): Promise<void> {
    const color = final ? 0xf5c518 : 0xffffff;
    const box = new Container();
    const t = new Text({ text: title, style: { fontFamily: theme.font, fontSize: 64, fontWeight: '900', fill: color, stroke: { color: 0x000000, width: 8 } } });
    t.anchor.set(0.5);
    const d = new Text({ text: detail, style: { fontFamily: theme.font, fontSize: 22, fontWeight: '700', fill: theme.colors.text, stroke: { color: 0x000000, width: 5 } } });
    d.anchor.set(0.5);
    d.y = 52;
    const w = Math.max(t.width, d.width) + 80;
    box.addChild(new Graphics().roundRect(-w / 2, -54, w, 130, 20).fill({ color: 0x0b0e12, alpha: 0.75 }).stroke({ width: 3, color: final ? 0xf5c518 : theme.colors.accent }));
    box.addChild(t, d);
    box.position.set(theme.designWidth / 2, 190);
    this.addChild(box);
    sound.play(final ? 'cheer' : 'whoosh');
    await tween(250, (k) => {
      box.scale.set(0.6 + 0.4 * k);
      box.alpha = k;
    }, ease.out);
    await wait(ms);
    await tween(250, (k) => (box.alpha = 1 - k));
    box.destroy({ children: true });
  }

  private async banner(title: string, detail: string, color = 0xff3b30, ms = 2600): Promise<void> {
    const box = new Container();
    box.addChild(new Graphics().roundRect(-420, -80, 840, 160, 22).fill({ color: 0x0b0e12, alpha: 0.92 }).stroke({ width: 4, color }));
    const t = new Text({ text: title, style: { fontFamily: theme.font, fontSize: 56, fontWeight: '900', fill: color } });
    t.anchor.set(0.5);
    t.y = -24;
    const d = new Text({ text: detail, style: { fontFamily: theme.font, fontSize: 22, fill: theme.colors.text } });
    d.anchor.set(0.5);
    d.y = 40;
    box.addChild(t, d);
    box.position.set(theme.designWidth / 2, PLAYMAT_TOP / 2);
    this.addChild(box);
    sound.play('siren');
    await wait(ms);
    box.destroy({ children: true });
  }

  /** Weather on the track, the rain overlay, the rain sound and the forecast panel. */
  private refreshWeather(): void {
    const w = this.race.weather;
    if (!w) return;
    const round = Math.max(1, this.race.round);
    for (let s = 0; s < SECTORS; s++) this.track.setSectorWeather(s, SECTORS, w.at(round, s));
    const now = Array.from({ length: SECTORS }, (_, s) => `S${s + 1} ${weatherIcons[w.at(round, s)]}`).join('   ');
    const roundsPerLap = Math.max(4, Math.round(this.race.track.spaces / 7));
    const ahead = this.race.f1Config.weather.forecastLaps * roundsPerLap;
    const items = w.forecast(round, ahead).slice(0, 3);
    const fc = items.length === 0 ? 'no change expected' : items.map((i) => `${weatherIcons[i.state]} ${i.sector === null ? 'all' : `S${i.sector + 1}`} in ${i.inRounds}`).join(' · ');
    this.weatherText.text = `Weather  ${now}\nForecast: ${fc} (rounds)`;
    this.weatherPanel.clear().roundRect(384, 58, Math.max(300, this.weatherText.width + 24), 54, 10).fill({ color: theme.colors.panel, alpha: 0.82 });
    // Rain where the camera is looking: the active car's sector.
    const focus = this.activeCar ?? this.race.raceOrder()[0];
    const state = focus ? w.atDistance(round, focus.distance) : 'dry';
    const strength = state === 'heavy' ? 1 : state === 'light' ? 0.45 : state === 'snow' ? 1 : 0;
    this.rain.set(strength, state === 'snow');
    sound.weather(state);
  }

  /** The safety car box at the top, and the safety car on the track. */
  private refreshFlag(): void {
    const n = this.race.neutral;
    const out = !!n?.started;
    if (!this.scDriving) this.safetyCar.visible = out;
    if (!out || !n) {
      this.flagText.text = '';
      this.flagPanel.clear();
      return;
    }
    this.flagText.text = n.endAnnounced ? 'SAFETY CAR IN THIS LAP · racing next round' : 'SAFETY CAR · no overtaking · front row 2, others up to 5';
    this.flagPanel.clear().roundRect(384, 118, this.flagText.width + 24, 36, 8).fill(0xf5c518);
  }

  /** True while the safety car drives out of (or into) the pit lane on its own. */
  private scDriving = false;
  /** Where the safety car is along the track (race distance in spaces) while it follows the field. */
  private scDistance = 0;

  /** Put the safety car on the track at a race distance, pointing the way of travel. */
  private placeSafetyCar(distance: number): void {
    const p = this.track.pose(distance, 0);
    const q = this.track.pose(distance, 1);
    this.safetyCar.position.set((p.x + q.x) / 2, (p.y + q.y) / 2);
    this.safetyCar.children[0].rotation = p.angle;
    this.scLight.rotation = p.angle;
  }

  /**
   * The safety car comes out of the pit exit (or from just behind the
   * leader if there is no pit lane) and drives round to the front of the pack.
   */
  private async deploySafetyCar(): Promise<void> {
    const leader = this.race.raceOrder()[0];
    const view = leader ? this.cars.get(leader.id) : undefined;
    if (!view) return;
    const target = view.distance + 1.6;
    const n = this.race.track.spaces;
    const pit = this.race.track.pit;
    // Start from the pit exit, a little behind the leader on the same lap.
    let from = pit ? Math.floor(target / n) * n + pit.exitSpace : target - 6;
    while (from > target) from -= n;
    if (target - from > n * 0.75) from = target - 6;
    this.scDriving = true;
    this.safetyCar.visible = true;
    const ms = Math.min(2400, 300 + (target - from) * 60);
    await tween(ms, (t) => this.placeSafetyCar(from + (target - from) * t), ease.inOut);
    this.scDistance = target;
    this.scDriving = false;
  }

  /** At the green flag the safety car pulls off into the pit lane (or just speeds away). */
  private async retireSafetyCar(): Promise<void> {
    if (!this.safetyCar.visible) return;
    this.scDriving = true;
    const from = this.scDistance;
    const n = this.race.track.spaces;
    const pit = this.race.track.pit;
    let to = from + 6;
    if (pit) {
      let entry = Math.floor(from / n) * n + pit.entryAfterSpace + 1;
      while (entry < from) entry += n;
      if (entry - from <= n * 0.6) to = entry;
    }
    await tween(Math.min(1800, 300 + (to - from) * 50), (t) => {
      this.placeSafetyCar(from + (to - from) * t);
      this.safetyCar.alpha = t < 0.8 ? 1 : (1 - t) * 5;
    }, ease.in);
    this.safetyCar.visible = false;
    this.safetyCar.alpha = 1;
    this.scDriving = false;
  }

  /** The safety car drives just ahead of the leader, lights flashing. */
  private updateSafetyCar(): void {
    if (!this.safetyCar.visible) return;
    this.scLight.tint = Math.floor(performance.now() / 250) % 2 === 0 ? 0xff9500 : 0x2f8cff;
    if (this.scDriving) return;
    const leader = this.race.raceOrder()[0];
    const view = leader ? this.cars.get(leader.id) : undefined;
    if (!view) return;
    // Glide along the track (not in a straight line across the grass) to just ahead of the leader.
    const want = view.distance + 1.6;
    this.scDistance += (want - this.scDistance) * 0.08;
    if (Math.abs(want - this.scDistance) > 12) this.scDistance = want;
    this.placeSafetyCar(this.scDistance);
  }

  /** Blue sparks behind a car using ERS. */
  private ersTrail(view: CarView): void {
    for (let i = 0; i < 14; i++) {
      void wait(i * 40).then(() => {
        if (this.destroyed) return;
        const spark = new Graphics().circle(0, 0, 3 + Math.random() * 3).fill({ color: 0x39d0ff, alpha: 0.9 });
        spark.position.set(view.x + (Math.random() - 0.5) * 10, view.y + (Math.random() - 0.5) * 10);
        this.track.effectLayer.addChild(spark);
        void tween(500, (t) => {
          spark.alpha = 0.9 * (1 - t);
          spark.scale.set(1 - t * 0.6);
        }).then(() => spark.destroy());
      });
    }
  }

  /** A puff of smoke at a car (blowouts, crashes). */
  private smoke(view: CarView): void {
    for (let i = 0; i < 10; i++) {
      const puff = new Graphics().circle(0, 0, 8 + Math.random() * 8).fill({ color: 0x9aa3ae, alpha: 0.7 });
      puff.position.set(view.x, view.y);
      this.track.effectLayer.addChild(puff);
      const dx = (Math.random() - 0.5) * 70;
      const dy = (Math.random() - 0.5) * 70;
      void tween(900 + Math.random() * 500, (t) => {
        puff.position.set(view.x + dx * t, view.y + dy * t - 20 * t);
        puff.scale.set(1 + t * 1.5);
        puff.alpha = 0.7 * (1 - t);
      }).then(() => puff.destroy());
    }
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

  /**
   * Rings on the track where an extra move (boost, slipstream, ERS) would
   * land the car, coloured by what the corners would cost at that speed.
   * Pass an empty list to clear them.
   */
  private drawLanding(car: CarState, items: { spaces: number; speed: number; label?: string }[], startDistance = car.distance): void {
    this.ghost.clear();
    this.ghost.removeChildren().forEach((c) => c.destroy());
    for (const item of items) {
      const to = car.distance + item.spaces;
      const heat = this.race.heatForCorners(car, startDistance, to, item.speed);
      const color = heat > car.engine.length ? 0xff3b30 : heat > 0 ? 0xffb21f : 0x2ec27e;
      const p = this.track.pose(to, car.lane);
      this.ghost.circle(p.x, p.y, 20).fill({ color, alpha: 0.18 }).stroke({ width: 4, color });
      if (item.label) {
        const t = new Text({ text: item.label, style: { fontFamily: theme.font, fontSize: 18, fontWeight: '900', fill: 0xffffff, stroke: { color: 0x000000, width: 4 } } });
        t.anchor.set(0.5);
        t.position.set(p.x, p.y);
        this.ghost.addChild(t);
      } else this.ghost.circle(p.x, p.y, 6).fill(color);
    }
    if (items.length) void this.camera.frameAll([this.cars.get(car.id)!.position, ...items.map((i) => this.track.pose(car.distance + i.spaces, car.lane))], 1.15, 350, 160, 370);
  }

  /** Shows where the planned move would end, on the track. */
  private drawGhost(car: CarState, preview: MovePreview | null): void {
    this.ghost.clear();
    this.ghost.removeChildren().forEach((c) => c.destroy());
    if (!preview) return;
    const color = preview.spinOut ? 0xff3b30 : preview.heat > 0 ? 0xffb21f : 0x2ec27e;
    const p = this.track.pose(preview.to, car.lane);
    this.ghost.circle(p.x, p.y, 22).stroke({ width: 4, color });
    this.ghost.circle(p.x, p.y, 6).fill(color);
  }

  private refreshStandings(): void {
    this.refreshWeather();
    this.refreshFlag();
    this.standings.setActive(this.activeCar);
  }

  private showResults(): void {
    this.camera.follow(null);
    sound.stopRain();
    const rows = resultRows(this.race.cars, this.colors, this.setup.humans);
    if (this.setup.onFinish) {
      this.setup.onFinish(this.game, rows);
      return;
    }
    this.game.show(
      new ResultsScreen(`${this.setup.track.name}: results`, rows, [
        { label: 'Race again', primary: true, onClick: (sc) => sc.game.show(new RaceScreen({ ...this.setup, seed: newSeed() })) },
        { label: 'Main menu', onClick: (sc) => sc.game.show(new TitleScreen()) },
      ]),
    );
  }

}
