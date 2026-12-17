import { Container, Graphics, Text } from 'pixi.js';
import { isDiscardable, isPlayable, type Card } from '../../engine/cards';
import type { CarState } from '../../engine/car';
import type { Race } from '../../engine/race';
import { cornersCrossed } from '../../engine/track';
import { theme } from '../theme';
import { sound } from '../audio/sound';
import { Button } from '../ui/Button';
import { CARD_H, CardView } from './CardView';
import { GearShifter } from './GearShifter';
import { GearPicker, type GearPerks } from './GearPicker';
import { cooldownForGear } from '../../engine/rules';
import { ease, tween, wait } from '../anim/tween';
import { CarStatus } from './CarStatus';
import { SpeedGauge } from './SpeedGauge';
import { nextCorner } from '../../engine/track';
import { compoundNames, cornerWear } from '../../engine/f1';

export const PLAYMAT_TOP = 590;

/** Where things sit on the playmat (design space 1600 x 900). */
const SPOT = {
  gear: { x: 95, y: 760 },
  engine: { x: 225, y: 770 },
  deck: { x: 345, y: 770 },
  discard: { x: 465, y: 770 },
  hand: { x: 830, y: 810 },
  play: { x: 830, y: 660 },
  supply: { x: 1650, y: 500 },
};

type Pile = 'deck' | 'hand' | 'discard' | 'engine' | 'play';

/** What the player can see while planning: a guess of the move. */
/** The box the help text must fit in (right of the speed gauge, above the buttons). */
const PREVIEW = { x: 1284, y: PLAYMAT_TOP + 112, width: 290, height: 114 };

export interface MovePreview {
  /** Corners crossed: printed speed and your limit. */
  corners: { printed: number; limit: number }[];
  speed: number;
  stress: number;
  to: number;
  heat: number;
  spinOut: boolean;
  /** Spaces to the pit entry (when pitting). */
  pitAway?: number;
}

/**
 * The player's dashboard: gear shifter, engine (Heat), draw deck, discard
 * pile, the hand of cards, and the play area. Cards slide, flip and fly
 * between piles whenever the rules move them.
 */
export class Playmat extends Container {
  private readonly views = new Map<number, CardView>();
  private readonly cardLayer = new Container();
  private readonly shifter = new GearShifter();
  private readonly counts = new Map<string, Text>();
  private readonly title: Text;
  private readonly status = new CarStatus();
  private readonly promptText: Text;
  private readonly previewText: Text;
  private readonly gauge = new SpeedGauge();
  /** The speed the player is planning (null = no cards picked yet). */
  private plannedSpeed: number | null = null;
  /** Each car's speed on its last move. */
  private readonly lastSpeed = new Map<number, number>();
  private readonly buttons = new Container();
  private car: CarState | null = null;
  private mode: 'idle' | 'gear' | 'plan' | 'discardAsk' | 'discard' = 'idle';
  private readonly gearPicker = new GearPicker();
  /** Flying ERS blocks go here (on top of everything). */
  private readonly fxLayer = new Container();
  private selected: number[] = [];
  private pickedGear = 1;
  /** The pit toggle while planning: null = can't pit this turn. */
  private pitOn: boolean | null = null;
  /** Called while planning, so the screen can show where you'd end up. */
  onPreview: ((car: CarState, preview: MovePreview | null) => void) | null = null;

  constructor(private readonly race: Race) {
    super();
    const bg = new Graphics();
    bg.rect(0, PLAYMAT_TOP - 30, 1600, 30).fill({ color: theme.colors.panel, alpha: 0.5 });
    bg.rect(0, PLAYMAT_TOP, 1600, 900 - PLAYMAT_TOP).fill({ color: theme.colors.panel, alpha: 0.96 });
    bg.rect(0, PLAYMAT_TOP, 1600, 3).fill(theme.colors.accent);
    // Felt-like play area behind the hand.
    bg.roundRect(560, PLAYMAT_TOP + 12, 540, 120, 14).fill({ color: 0x1a2028, alpha: 0.9 });
    bg.roundRect(1150, PLAYMAT_TOP + 12, 435, 288, 14).fill({ color: 0x151a20 });
    this.addChild(bg);

    for (const [name, label] of [['engine', 'ENGINE'], ['deck', 'DECK'], ['discard', 'DISCARD']] as const) {
      const spot = SPOT[name];
      const slot = new Graphics().roundRect(-38, -55, 76, 110, 9).stroke({ width: 2, color: 0x2c333c });
      slot.position.set(spot.x, spot.y);
      const t = new Text({ text: label, style: { fontFamily: theme.font, fontSize: 14, fontWeight: '700', fill: theme.colors.textDim, letterSpacing: 2 } });
      t.anchor.set(0.5);
      t.position.set(spot.x, spot.y - 82);
      const n = new Text({ text: '0', style: { fontFamily: theme.font, fontSize: 20, fontWeight: '900', fill: theme.colors.text } });
      n.anchor.set(0.5);
      n.position.set(spot.x, spot.y + 76);
      this.counts.set(name, n);
      this.addChild(slot, t, n);
    }
    const playLabel = new Text({ text: 'PLAY AREA', style: { fontFamily: theme.font, fontSize: 13, fontWeight: '700', fill: 0x3a434e, letterSpacing: 2 } });
    playLabel.position.set(575, PLAYMAT_TOP + 18);
    this.addChild(playLabel);

    this.shifter.position.set(SPOT.gear.x, SPOT.gear.y);
    this.shifter.onPick = (g) => this.pickGear(g);
    this.addChild(this.shifter);

    const style = (size: number, color: number, weight: '400' | '600' | '700' | '900') => ({
      fontFamily: theme.font,
      fontSize: size,
      fontWeight: weight,
      fill: color,
      wordWrap: true,
      wordWrapWidth: 400,
      lineHeight: size * 1.3,
    });
    this.title = new Text({ text: '', style: style(22, theme.colors.text, '900') });
    this.title.position.set(1170, PLAYMAT_TOP + 22);
    this.lapText = new Text({ text: '', style: style(30, theme.colors.accent, '900') });
    this.lapText.position.set(34, PLAYMAT_TOP + 16);
    this.status.position.set(1390, PLAYMAT_TOP + 18);
    this.addChild(this.status);
    this.promptText = new Text({ text: '', style: style(19, theme.colors.accent, '700') });
    this.promptText.position.set(1170, PLAYMAT_TOP + 58);
    this.previewText = new Text({ text: '', style: style(17, theme.colors.text, '600') });
    this.previewText.position.set(PREVIEW.x, PREVIEW.y);
    this.promptText.style.wordWrapWidth = 214;
    this.gauge.position.set(1162, PLAYMAT_TOP + 112);
    this.gauge.visible = false;
    this.addChild(this.gauge);
    this.buttons.position.set(1170, PLAYMAT_TOP + 232);
    this.gearPicker.position.set(566 + (528 - GearPicker.width) / 2, PLAYMAT_TOP + 14);
    this.gearPicker.visible = false;
    this.gearPicker.onPick = (g) => this.pickGear(g);
    this.addChild(this.title, this.lapText, this.promptText, this.previewText, this.buttons, this.gearPicker, this.cardLayer, this.fxLayer);
  }

  /** What each gear gives this car this turn (for the gear picker). */
  private gearPerks(car: CarState): GearPerks[] {
    const options = this.race.gearOptions(car);
    const out: GearPerks[] = [];
    for (let gear = 1; gear <= this.race.rules.highestGear; gear++) {
      const option = options.find((o) => o.gear === gear);
      out.push({
        gear,
        cards: gear,
        cooldown: cooldownForGear(this.race.rules, gear),
        ers: this.race.f1.ers ? this.race.ersChargeForGear(gear) : null,
        shiftHeat: option ? option.heatCost : null,
      });
    }
    return out;
  }

  /**
   * ERS charge: blue battery blocks pop up in the middle of the screen and
   * fly into the battery bar, which fills up as they land.
   */
  async animateErsGain(car: CarState, amount: number): Promise<void> {
    if (this.car !== car || amount <= 0 || !this.race.f1.ers) return;
    const before = car.ers - amount;
    this.status.refresh(this.race, car, before);
    const start = { x: 800, y: 300 };
    const label = new Text({ text: `⚡ +${amount} ERS`, style: { fontFamily: theme.font, fontSize: 40, fontWeight: '900', fill: 0x39d0ff, stroke: { color: 0x002235, width: 6 } } });
    label.anchor.set(0.5);
    label.position.set(start.x, start.y - 70);
    this.fxLayer.addChild(label);
    void tween(250, (t) => label.scale.set(0.5 + t * 0.5), ease.out);
    const flights: Promise<void>[] = [];
    for (let i = 0; i < amount; i++) {
      const target = this.status.cellCenter(this.race, before + i);
      const tx = this.status.x + target.x;
      const ty = this.status.y + target.y;
      const block = new Graphics();
      block.circle(0, 0, 36).fill({ color: 0x39d0ff, alpha: 0.2 });
      block.roundRect(-22, -15, 44, 30, 7).fill(0x39d0ff).stroke({ width: 3, color: 0xbff0ff });
      block.roundRect(-16, -10, 14, 6, 3).fill({ color: 0xffffff, alpha: 0.5 });
      const sx = start.x + (i - (amount - 1) / 2) * 60;
      block.position.set(sx, start.y);
      block.scale.set(0);
      this.fxLayer.addChild(block);
      flights.push(
        (async () => {
          await tween(220, (t) => block.scale.set(t * 1.2), ease.out);
          await wait(250 + i * 140);
          sound.play('charge');
          // Curve up and over into the battery cell.
          await tween(
            520,
            (t) => {
              block.position.set(sx + (tx - sx) * t, start.y + (ty - start.y) * t - Math.sin(t * Math.PI) * 120);
              block.scale.set(1.2 - 0.7 * t);
              block.rotation = t * Math.PI;
            },
            ease.inOut,
          );
          block.destroy();
          this.status.refresh(this.race, car, before + i + 1);
        })(),
      );
    }
    await Promise.all(flights);
    await tween(250, (t) => (label.alpha = 1 - t), ease.in);
    label.destroy();
    this.status.refresh(this.race, car);
  }

  /** The lap the shown car is on, big, under its name. */
  private readonly lapText: Text;

  get shownCar(): CarState | null {
    return this.car;
  }

  /** Show a car's cards. If it's a different car, jump there without animation. */
  async show(car: CarState, animate = true): Promise<void> {
    if (this.car !== car) {
      this.car = car;
      for (const v of this.views.values()) v.destroy();
      this.views.clear();
      this.cardLayer.removeChildren();
      animate = false;
    }
    await this.sync(animate);
  }

  /** Move every card view to where the rules say the card is now. */
  async sync(animate = true): Promise<void> {
    const car = this.car;
    if (!car) return;
    this.title.text = `${car.name}'s car`;
    const lap = this.race.lapOf(car);
    this.lapText.text = car.finished ? 'FINISHED' : lap === this.race.laps && this.race.laps > 1 ? `FINAL LAP  ${lap}/${this.race.laps}` : `LAP ${lap}/${this.race.laps}`;
    this.lapText.style.fill = lap === this.race.laps && !car.finished ? 0xf5c518 : theme.colors.accent;
    const where = this.locate(car);
    const moves: Promise<void>[] = [];
    let delay = 0;
    const seen = new Set<number>();

    // Lots of cards moving at once (a reshuffle)? One shuffle sound instead of many slides.
    const movers = where.filter(([card, pile]) => this.views.get(card.id)?.pile !== pile).length;
    const quiet = movers > 6;
    if (animate && quiet) sound.play('shuffle');
    for (const [card, pile, index, count] of where) {
      seen.add(card.id);
      let view = this.views.get(card.id);
      const isNew = !view;
      if (!view) {
        view = new CardView(card);
        view.eventMode = 'static';
        view.cursor = 'pointer';
        this.views.set(card.id, view);
        this.cardLayer.addChild(view);
        const start = isNew && animate ? SPOT.supply : this.homeFor(pile, index, count, card);
        view.position.set(start.x, start.y);
        view.setFace(pile !== 'deck');
      }
      const v = view;
      const oldPile = v.pile;
      v.pile = pile;
      const home = this.homeFor(pile, index, count, card);
      v.home = home;
      v.selected = this.selected.includes(card.id);
      const faceUp = pile !== 'deck';
      if (!animate) {
        v.setFace(faceUp);
        v.snapHome();
        continue;
      }
      const moved = oldPile !== pile || isNew;
      const d = moved ? delay : 0;
      if (moved) delay += 70;
      moves.push(
        (async () => {
          if (d) await wait(d);
          if (moved) this.cardLayer.addChild(v); // on top while flying
          if (moved && !quiet) sound.play(pile === 'play' ? 'cardPlace' : 'cardSlide');
          if (v.isFaceUp !== faceUp && !quiet) sound.play('cardFlip');
          const flip = v.isFaceUp !== faceUp ? v.flip(faceUp) : Promise.resolve();
          await Promise.all([v.goHome(moved ? 380 : 200), flip]);
        })(),
      );
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        v.destroy();
        this.views.delete(id);
      }
    }
    // Keep the drawing order sensible: piles under the hand, hand left to right.
    const order: Pile[] = ['deck', 'engine', 'discard', 'play', 'hand'];
    const sorted = [...where].sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]) || a[2] - b[2]);
    if (!animate) sorted.forEach(([card]) => this.cardLayer.addChild(this.views.get(card.id)!));

    this.status.refresh(this.race, car);
    this.refreshGauge();
    this.counts.get('engine')!.text = String(car.engine.length);
    this.counts.get('deck')!.text = String(car.deck.length);
    this.counts.get('discard')!.text = String(car.discard.length);
    await Promise.all(moves);
    if (animate) sorted.forEach(([card]) => this.cardLayer.addChild(this.views.get(card.id)!));
    if (this.mode !== 'plan' && this.mode !== 'gear') await this.shifter.moveTo(car.gear, animate);
  }

  // ---------------------------------------------------------------------
  // Asking the player
  // ---------------------------------------------------------------------

  /**
   * The player's turn plan, in two steps:
   *   1. pick a gear (you can look at your cards, but not pick them yet)
   *   2. pick that many cards, then Go (or go back and change gear)
   */
  async plan(car: CarState): Promise<{ gear: number; cardIds: number[]; pit: boolean }> {
    await this.show(car);
    this.selected = [];
    const options = this.race.gearOptions(car);
    this.pickedGear = options.some((o) => o.gear === car.gear) ? car.gear : options[0].gear;
    this.shifter.setAllowed(options.map((o) => o.gear), new Map(options.map((o) => [o.gear, o.heatCost])));
    await this.shifter.moveTo(this.pickedGear);
    // The pit button is there whenever you can pit. It remembers your choice:
    // once on, it stays on until your car turns into the pits.
    this.pitOn = this.race.canPit(car) ? car.pitRequest : null;

    for (;;) {
      await this.pickGearStep(car);
      const go = await this.pickCardsStep();
      if (go) break;
    }
    const pit = (this.pitOn as boolean | null) === true;
    this.pitOn = null;
    this.mode = 'idle';
    this.gearPicker.hide();
    this.shifter.setAllowed([], new Map());
    const cardIds = [...this.selected];
    this.selected = [];
    this.plannedSpeed = null;
    this.onPreview?.(car, null);
    this.setPrompt('');
    this.setPreview('');
    this.setButtons([]);
    return { gear: this.pickedGear, cardIds, pit };
  }

  /** Step 1: the gear. Resolves when the player locks it in. */
  private async pickGearStep(car: CarState): Promise<void> {
    this.mode = 'gear';
    this.selected = [];
    this.plannedSpeed = null;
    this.refreshGauge();
    this.onPreview?.(car, null);
    this.gearPicker.show(this.gearPerks(car), this.pickedGear);
    this.updateGearText();
    void this.sync();
    await new Promise<void>((resolve) => this.setButtons([{ label: 'Lock gear', primary: true, onClick: resolve }]));
    this.gearPicker.hide();
  }

  private updateGearText(): void {
    const car = this.car!;
    this.setPrompt('Step 1: pick a gear');
    const lines = [
      'Look at your cards, then pick a gear. You play as many cards as your gear.',
      `Low gears cool the engine${this.race.f1.ers ? ' and charge the ERS battery' : ''}. High gears go faster.`,
    ];
    const option = this.race.gearOptions(car).find((o) => o.gear === this.pickedGear);
    if (option?.heatCost) lines.push(`Jumping 2 gears costs ${option.heatCost} Heat.`);
    this.setPreview(lines.join('\n'));
  }

  /** Step 2: the cards. Resolves true for Go, false to go back to the gear step. */
  private async pickCardsStep(): Promise<boolean> {
    this.mode = 'plan';
    this.updatePlanText();
    return new Promise<boolean>((resolve) => {
      const buttons = () => {
        const list: { label: string; primary?: boolean; onClick: () => void }[] = [
          { label: 'Go!', primary: true, onClick: () => this.selected.length === this.pickedGear && resolve(true) },
          { label: '◀ Change gear', onClick: () => resolve(false) },
        ];
        if (this.pitOn !== null) {
          list.push({
            label: this.pitOn ? '🔧 Pit: YES' : 'Pit: no',
            primary: this.pitOn,
            onClick: () => {
              this.pitOn = !this.pitOn;
              buttons();
              this.updatePlanText();
            },
          });
        }
        this.setButtons(list);
      };
      buttons();
    });
  }

  /**
   * The discard step. First a clear yes/no question, so it can't be clicked
   * past by habit. "Yes" lets you pick cards (and you can still change your mind).
   */
  async discard(car: CarState): Promise<number[]> {
    await this.show(car);
    if (!car.hand.some(isDiscardable)) return [];
    for (;;) {
      this.mode = 'discardAsk';
      this.setPrompt('Discard cards?');
      this.setPreview('Discard step: you may throw away cards from your hand before you draw back up to 7 (not Heat or Stress).');
      const want = await new Promise<boolean>((resolve) =>
        this.setButtons([
          { label: 'Yes, discard', primary: true, onClick: () => resolve(true) },
          { label: 'No, keep all', onClick: () => resolve(false) },
        ]),
      );
      if (!want) break;
      this.mode = 'discard';
      this.selected = [];
      this.setPrompt('Pick cards to discard');
      this.setPreview('Click cards (not Heat or Stress), then press "Throw away". Changed your mind? You don\'t have to discard.');
      const done = await new Promise<boolean>((resolve) =>
        this.setButtons([
          { label: 'Throw away', primary: true, onClick: () => resolve(true) },
          { label: 'Changed my mind', onClick: () => resolve(false) },
        ]),
      );
      if (done) break;
      this.selected = [];
      void this.sync();
    }
    this.mode = 'idle';
    const ids = [...this.selected];
    this.selected = [];
    this.setPrompt('');
    this.setPreview('');
    this.setButtons([]);
    return ids;
  }

  /** Ask a question with buttons. Resolves with the label pressed. */
  async ask(prompt: string, detail: string, labels: string[]): Promise<string> {
    this.setPrompt(prompt);
    this.setPreview(detail);
    const answer = await new Promise<string>((resolve) =>
      this.setButtons(labels.map((label, i) => ({ label, primary: i === 0, onClick: () => resolve(label) }))),
    );
    this.setPrompt('');
    this.setPreview('');
    this.setButtons([]);
    return answer;
  }

  /** Show a message with no buttons (like "Vega is driving..."). */
  setStatus(prompt: string, detail = ''): void {
    if (this.mode !== 'idle') return;
    this.setPrompt(prompt);
    this.setPreview(detail);
  }

  // ---------------------------------------------------------------------

  /**
   * Sets the help text and shrinks it until it fits its box, so it never runs
   * under the buttons. If it still doesn't fit at the smallest size, the last
   * lines are cut (the most important lines come first).
   */
  private setPreview(text: string): void {
    const t = this.previewText;
    const wide = !this.gauge.visible;
    const x = wide ? 1170 : PREVIEW.x;
    const width = wide ? 404 : PREVIEW.width;
    t.position.set(x, PREVIEW.y);
    t.style.wordWrapWidth = width;
    let lines = text.split('\n');
    for (;;) {
      for (const size of [17, 16, 15, 14, 13]) {
        t.style.fontSize = size;
        t.style.lineHeight = Math.round(size * 1.25);
        t.text = lines.join('\n');
        if (t.height <= PREVIEW.height) return;
      }
      if (lines.length <= 1) return;
      lines = lines.slice(0, -1);
    }
  }

  /** The orange step text under the car name (2 lines at most). */
  private setPrompt(text: string): void {
    const t = this.promptText;
    for (const size of [19, 17, 15]) {
      t.style.fontSize = size;
      t.style.lineHeight = Math.round(size * 1.25);
      t.text = text;
      if (t.height <= 50) return;
    }
  }

  /** Redraw the speedometer: the planned speed, or the speed of the last turn. */
  private refreshGauge(): void {
    const car = this.car;
    if (!car || car.finished) {
      this.gauge.visible = false;
      return;
    }
    this.gauge.visible = true;
    const next = nextCorner(this.race.track, car.distance);
    const limit = next ? this.race.cornerLimit(car, next.corner) : null;
    const cornerText = next ? `corner in ${next.spacesAway}` : '';
    if (this.plannedSpeed !== null) {
      this.gauge.set(this.plannedSpeed, 'PLANNED', limit, cornerText);
    } else {
      const turn = this.race.turnIfAny(car);
      if (turn && turn.plannedCards.length > 0) this.lastSpeed.set(car.id, turn.speed);
      const last = this.lastSpeed.get(car.id) ?? null;
      this.gauge.set(last, last === null ? 'SPEED' : 'LAST MOVE', limit, cornerText);
    }
  }

  private setButtons(list: { label: string; primary?: boolean; onClick: () => void }[]): void {
    this.buttons.removeChildren().forEach((c) => c.destroy());
    if (list.length > 2) {
      // More choices than fit here: a 2 x 2 grid in the (empty) play area instead.
      const areaX = 566 - this.buttons.x;
      const areaY = PLAYMAT_TOP + 12 - this.buttons.y;
      list.forEach((b, i) => {
        const button = new Button({ label: b.label, width: 262, height: 50, fontSize: 19, center: true, primary: b.primary, onClick: b.onClick });
        button.position.set(areaX + (i % 2) * 272, areaY + Math.floor(i / 2) * 58);
        this.buttons.addChild(button);
      });
      return;
    }
    list.forEach((b, i) => {
      const button = new Button({ label: b.label, width: 196, height: 52, fontSize: 21, center: true, primary: b.primary, onClick: b.onClick });
      button.position.set(i * 210, 0);
      this.buttons.addChild(button);
    });
  }

  private pickGear(gear: number): void {
    if ((this.mode !== 'plan' && this.mode !== 'gear') || !this.car) return;
    if (!this.race.gearOptions(this.car).some((o) => o.gear === gear)) return;
    this.pickedGear = gear;
    while (this.selected.length > gear) this.selected.pop();
    void this.shifter.moveTo(gear);
    if (this.mode === 'gear') {
      this.gearPicker.setPicked(gear);
      this.updateGearText();
    } else this.updatePlanText();
    void this.sync();
  }

  private clickCard(card: Card): void {
    const car = this.car;
    if (!car || !car.hand.includes(card)) return;
    if (this.mode === 'plan') {
      const playableCount = car.hand.filter(isPlayable).length;
      if (!isPlayable(card) && playableCount >= this.pickedGear) return;
      const i = this.selected.indexOf(card.id);
      if (i >= 0) this.selected.splice(i, 1);
      else if (this.selected.length < this.pickedGear) this.selected.push(card.id);
      this.updatePlanText();
    } else if (this.mode === 'discard') {
      if (!isDiscardable(card)) return;
      const i = this.selected.indexOf(card.id);
      if (i >= 0) this.selected.splice(i, 1);
      else this.selected.push(card.id);
    } else return;
    void this.sync();
  }

  private updatePlanText(): void {
    const car = this.car!;
    const option = this.race.gearOptions(car).find((o) => o.gear === this.pickedGear);
    const need = this.pickedGear - this.selected.length;
    this.setPrompt(need > 0 ? `Step 2: pick ${need} card${need > 1 ? 's' : ''}` : `Gear ${this.pickedGear}: ready. Press Go!`);
    const cards = car.hand.filter((c) => this.selected.includes(c.id));
    const preview = this.previewOf(car, cards, option?.heatCost ?? 0);
    this.plannedSpeed = cards.length > 0 ? preview.speed : null;
    this.refreshGauge();
    const lines: string[] = [];
    if (option?.heatCost) lines.push(`Shifting 2 gears costs ${option.heatCost} Heat.`);
    const cap = this.race.speedCap(car);
    if (cap !== null) {
      lines.push(this.race.isFrontRow(car) ? `🟨 Safety car: you're in the front row, you move exactly ${cap}. A low gear cools your engine!` : `🟨 Safety car: up to ${cap} spaces, and no passing the car ahead. A low gear cools your engine!`);
    }
    if (car.pitState === 'pitExit') {
      lines.push(`🔧 Leaving the pits: the first ${car.pitLane} spaces of your move drive down the pit lane.${car.exitBoost > 0 ? ` Then +${car.exitBoost} pit exit boost.` : ''}`);
    }
    if (this.pitOn) {
      const limit = this.race.f1Config.pits.entrySpeed;
      const away = this.race.spacesToPitEntry(car) ?? 0;
      const reaches = cards.length > 0 && preview.to - car.distance >= away;
      lines.push(
        reaches
          ? `🔧 This move reaches the pit entry (${away} spaces away): you turn in. Pit limit ${limit}: each speed point over costs 1 Heat.`
          : `🔧 Pit: YES stays on. You turn in on the first move that reaches the pit entry (${away} spaces away).`,
      );
    }
    if (cards.length > 0) {
      // The speed itself is on the gauge. Only the extras go here.
      if (preview.stress) lines.push(`+ ${preview.stress} Stress card${preview.stress > 1 ? 's' : ''}: speed unknown until flipped.`);
      if (this.race.turnOf(car).hasAdrenaline) lines.push('Adrenaline: +1 space (not speed).');
      // Most important first: if the text has to be cut, this line stays.
      if (preview.heat > 0) lines.unshift(preview.spinOut ? `⚠ Too fast! Corners cost ${preview.heat} Heat, you have ${car.engine.length - (option?.heatCost ?? 0)}: SPIN OUT.` : `Corners cost ${preview.heat} Heat.`);
      if (this.race.f1.tires && preview.corners.length > 0) {
        const wear = preview.corners.reduce((s, c) => s + cornerWear(car.tire.compound, preview.speed, c.printed, this.race.f1Config, this.race.isWet(car)), 0);
        const limits = preview.corners.map((c) => `${c.printed}→${c.limit}`).join(', ');
        lines.push(`Corner limit with ${compoundNames[car.tire.compound]}: ${limits}. Tires wear about ${Math.round(wear)}%.`);
      }
      if (this.race.f1.ers) {
        const charge = Math.min(this.race.ersChargeForGear(this.pickedGear), this.race.f1Config.ers.capacity - car.ers);
        lines.push(charge > 0 ? `Gear ${this.pickedGear} charges the battery +${charge}.` : `Gear ${this.pickedGear} doesn't charge the battery (only gears 1 and 2 do).`);
      }
    }
    this.setPreview(lines.join('\n'));
    this.onPreview?.(car, cards.length > 0 ? preview : null);
  }

  /** Guess the move from the picked cards (Stress counted as 0, adrenaline as +1 space). */
  private previewOf(car: CarState, cards: Card[], shiftHeat: number): MovePreview {
    const extra = this.race.turnOf(car).hasAdrenaline ? this.race.rules.adrenaline.extraSpaces : 0;
    const cap = this.race.speedCap(car);
    let speed = cards.reduce((s, c) => s + (c.kind === 'stress' || c.kind === 'heat' ? 0 : c.value), 0);
    if (cap !== null) speed = Math.min(speed, cap);
    const stress = cards.filter((c) => c.kind === 'stress').length;
    // Adrenaline moves you 1 more space, but doesn't add to your speed for corners.
    let to = car.distance + (cap !== null ? Math.min(speed + extra, cap) : speed + extra);
    // Leaving the pits: the pit lane uses the first spaces, then the exit boost adds some.
    if (car.pitState === 'pitExit') to = car.distance + Math.max(0, to - car.distance - car.pitLane) + car.exitBoost;
    const pitAway = this.pitOn ? (this.race.spacesToPitEntry(car) ?? undefined) : undefined;
    const reachesPit = pitAway !== undefined && to - car.distance + stress >= pitAway;
    if (reachesPit) to = car.distance + pitAway;
    const crossed = cornersCrossed(this.race.track, car.distance, to);
    let heat = this.race.heatForCorners(car, car.distance, to, speed);
    if (reachesPit) heat += Math.max(0, speed - this.race.f1Config.pits.entrySpeed);
    const corners = crossed.map((x) => ({ printed: x.corner.speed, limit: this.race.cornerLimit(car, x.corner) }));
    return { speed, stress, to, heat, corners, spinOut: heat > car.engine.length - shiftHeat, pitAway };
  }

  /** Every card of the car, with the pile it is in and its place in that pile. */
  private locate(car: CarState): [Card, Pile, number, number][] {
    const out: [Card, Pile, number, number][] = [];
    const add = (cards: Card[], pile: Pile) => cards.forEach((c, i) => out.push([c, pile, i, cards.length]));
    const turn = this.race.round > 0 ? this.raceTurn(car) : null;
    add(car.deck, 'deck');
    add(car.discard, 'discard');
    add(car.engine, 'engine');
    add(car.hand, 'hand');
    add([...(turn?.step === 'reveal' ? turn.plannedCards : []), ...car.played], 'play');
    return out;
  }

  private raceTurn(car: CarState) {
    try {
      return this.race.turnOf(car);
    } catch {
      return null;
    }
  }

  private homeFor(pile: Pile, index: number, count: number, card: Card): CardView['home'] {
    switch (pile) {
      case 'deck':
        return { x: SPOT.deck.x - Math.min(index, 12) * 0.4, y: SPOT.deck.y - Math.min(index, 12) * 0.6, rotation: 0, scale: 0.78 };
      case 'discard':
        return { x: SPOT.discard.x + ((index * 7) % 5) - 2, y: SPOT.discard.y - Math.min(index, 12) * 0.6, rotation: (((index * 37) % 9) - 4) * 0.012, scale: 0.78 };
      case 'engine':
        return { x: SPOT.engine.x - Math.min(index, 12) * 0.4, y: SPOT.engine.y + 4 - Math.min(index, 12) * 3, rotation: 0, scale: 0.78 };
      case 'play': {
        const gap = 74;
        return { x: SPOT.play.x + (index - (count - 1) / 2) * gap, y: SPOT.play.y, rotation: 0, scale: 0.7 };
      }
      case 'hand': {
        const gap = Math.min(84, 520 / Math.max(1, count - 1));
        const mid = (count - 1) / 2;
        const lifted = this.selected.includes(card.id);
        const offset = index - mid;
        return {
          x: SPOT.hand.x + offset * gap,
          y: SPOT.hand.y + Math.abs(offset) * Math.abs(offset) * 2.2 - (lifted ? 34 : 0),
          rotation: offset * 0.035,
          scale: 1,
        };
      }
    }
  }

  /** Cards in the hand can be clicked. Hooked up once, using the card layer. */
  enableClicks(): void {
    this.cardLayer.eventMode = 'static';
    this.cardLayer.on('pointertap', (e) => {
      let t: Container | null = e.target as Container;
      while (t && !(t instanceof CardView)) t = t.parent;
      if (t instanceof CardView) this.clickCard(t.card);
    });
    this.cardLayer.on('pointerover', (e) => {
      let t: Container | null = e.target as Container;
      while (t && !(t instanceof CardView)) t = t.parent;
      if (t instanceof CardView && this.car?.hand.includes(t.card) && this.mode !== 'idle') t.y = t.home.y - 12;
    });
    this.cardLayer.on('pointerout', (e) => {
      let t: Container | null = e.target as Container;
      while (t && !(t instanceof CardView)) t = t.parent;
      if (t instanceof CardView && this.car?.hand.includes(t.card)) t.y = t.home.y;
    });
  }
}

export { CARD_H };
