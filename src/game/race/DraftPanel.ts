import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import type { Draft, DraftSlot } from '../../engine/draft';
import type { UpgradeDef } from '../../engine/upgrades';
import { ease, tween, wait } from '../anim/tween';
import { sound } from '../audio/sound';
import { CARD_H, CARD_W, CardView } from '../playmat/CardView';
import { theme } from '../theme';

/**
 * The upgrade draft, shown before the race: all the cards lie face up on
 * the table, and racers take turns picking one (snake order). Bots pick
 * on their own after a short pause; players click a card.
 */
export class DraftPanel extends Container {
  private readonly cards = new Map<number, CardView>();
  private readonly tags = new Map<number, Container>();
  private readonly title: Text;
  private readonly prompt: Text;
  private readonly info: Text;
  private readonly orderRow = new Container();
  private clicked: ((slot: number) => void) | null = null;

  constructor(
    private readonly draft: Draft,
    private readonly colorOf: (name: string) => number,
    private readonly isHuman: (name: string) => boolean,
  ) {
    super();
    const bg = new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill({ color: 0x0b0e12, alpha: 0.95 });
    bg.eventMode = 'static';
    this.title = new Text({ text: 'Upgrade draft', style: { fontFamily: theme.font, fontSize: 44, fontWeight: '900', fill: theme.colors.text } });
    this.title.position.set(60, 24);
    const how = new Text({
      text: 'Take turns picking one card from the table. Snake order: whoever picks last in a round picks first in the next.',
      style: { fontFamily: theme.font, fontSize: 19, fill: theme.colors.textDim },
    });
    how.position.set(60, 82);
    this.prompt = new Text({ text: '', style: { fontFamily: theme.font, fontSize: 28, fontWeight: '800', fill: theme.colors.accent } });
    this.prompt.position.set(60, 700);
    this.info = new Text({
      text: 'Point at a card to read what it does.',
      style: { fontFamily: theme.font, fontSize: 21, fill: theme.colors.text, wordWrap: true, wordWrapWidth: 1480, lineHeight: 28 },
    });
    this.info.position.set(60, 746);
    this.orderRow.position.set(60, 122);
    this.addChild(bg, this.title, how, this.orderRow, this.prompt, this.info);
    this.layoutTable();
    this.refresh();
  }

  /** Lay the cards out in rows, centred. */
  private layoutTable(): void {
    const table = this.draft.table;
    const perRow = Math.min(10, Math.max(5, Math.ceil(table.length / 2)));
    const gapX = CARD_W + 46;
    const gapY = CARD_H + 64;
    const rows = Math.ceil(table.length / perRow);
    const top = 190 + CARD_H / 2 + (rows === 1 ? gapY / 2 : 0);
    table.forEach((slot, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, table.length - row * perRow);
      const x = theme.designWidth / 2 + ((i % perRow) - (inRow - 1) / 2) * gapX;
      const y = top + row * gapY;
      const view = new CardView({ id: -1000 - i, kind: 'upgrade', value: slot.card.value, special: slot.card.id });
      view.position.set(x, y);
      view.eventMode = 'static';
      view.cursor = 'pointer';
      view.hitArea = new Rectangle(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H);
      view.on('pointerover', () => this.describe(slot.card));
      view.on('pointertap', () => {
        if (!slot.takenBy && this.clicked) this.clicked(slot.slot);
      });
      this.cards.set(slot.slot, view);
      this.addChild(view);
    });
  }

  private describe(card: UpgradeDef): void {
    this.info.text = `${card.name} (speed ${card.value}): ${card.text}`;
  }

  /** The pick order along the top: who has picked, whose turn it is. */
  private refresh(): void {
    this.orderRow.removeChildren().forEach((c) => c.destroy({ children: true }));
    const pickers = Object.keys(this.draft.picks).length || 1;
    const round = Math.min(this.draft.round, Math.ceil(this.draft.order.length / pickers));
    this.title.text = this.draft.done ? 'Upgrade draft: done!' : `Upgrade draft · round ${round} of ${Math.ceil(this.draft.order.length / pickers)}`;
    const start = Math.min(this.draft.order.length - 1, Math.floor(this.draft.turn / pickers) * pickers);
    const slice = this.draft.order.slice(start, start + pickers);
    let x = 0;
    slice.forEach((name, k) => {
      const i = start + k;
      const now = i === this.draft.turn;
      const done = i < this.draft.turn;
      const label = new Text({ text: name, style: { fontFamily: theme.font, fontSize: 17, fontWeight: now ? '900' : '700', fill: done ? 0x6b7480 : theme.colors.text } });
      const w = label.width + 26;
      const chip = new Graphics().roundRect(0, 0, w, 34, 8).fill(now ? 0x3a2a10 : 0x1a1f26).stroke({ width: now ? 3 : 1, color: now ? theme.colors.accent : this.colorOf(name) });
      label.position.set(13, 7);
      chip.addChild(label);
      chip.position.set(x, 0);
      x += w + 8;
      this.orderRow.addChild(chip);
    });
    const who = this.draft.current;
    this.prompt.text = !who ? '' : this.isHuman(who) ? `${who}: your pick! Click a card.` : `${who} is picking...`;
    this.prompt.style.fill = who && this.isHuman(who) ? theme.colors.accent : theme.colors.textDim;
  }

  /** Show a taken card: faded, with the picker's name on it. */
  private async markTaken(slot: DraftSlot): Promise<void> {
    const view = this.cards.get(slot.slot);
    if (!view) return;
    sound.play('cardPlace');
    const y = view.y;
    await tween(220, (t) => {
      view.y = y - 18 * Math.sin(t * Math.PI);
      view.scale.set(1 + 0.12 * Math.sin(t * Math.PI));
    }, ease.out);
    view.alpha = 0.35;
    view.cursor = 'default';
    const name = slot.takenBy ?? '';
    const label = new Text({ text: name, style: { fontFamily: theme.font, fontSize: 14, fontWeight: '800', fill: 0xffffff } });
    const tag = new Graphics().roundRect(-label.width / 2 - 8, -12, label.width + 16, 24, 6).fill(this.colorOf(name));
    label.anchor.set(0.5);
    tag.addChild(label);
    tag.position.set(view.x, view.y + CARD_H / 2 + 18);
    this.tags.set(slot.slot, tag);
    this.addChild(tag);
  }

  /** Run the whole draft. Bots use `botChoose`; players click. */
  async run(botChoose: (name: string, offer: UpgradeDef[]) => UpgradeDef, botDelayMs = 450): Promise<void> {
    while (!this.draft.done) {
      const who = this.draft.current!;
      let slot: number;
      if (this.isHuman(who)) {
        slot = await new Promise<number>((resolve) => (this.clicked = resolve));
        this.clicked = null;
      } else {
        await wait(botDelayMs);
        const offer = this.draft.available.map((s) => s.card);
        const choice = botChoose(who, offer);
        slot = this.draft.available.find((s) => s.card === choice)?.slot ?? this.draft.available[0].slot;
      }
      const taken = this.draft.pick(slot);
      this.describe(taken.card);
      this.info.text = `${who} takes ${this.info.text}`;
      await this.markTaken(taken);
      this.refresh();
    }
    await wait(900);
  }
}
