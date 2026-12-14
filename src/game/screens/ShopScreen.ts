import { Container, Graphics, Text } from 'pixi.js';
import { buy, maxDeckUpgrades, saveChampionship, sell, shopOffer, unlockedTier, type Championship } from '../../engine/championship';
import { upgradeById } from '../../engine/upgrades';
import { sound } from '../audio/sound';
import { CardView } from '../playmat/CardView';
import { theme } from '../theme';
import { Button } from '../ui/Button';
import { ChampionshipScreen, champF1 } from './ChampionshipScreen';
import { Screen } from './Screen';

/**
 * The season shop. One human player at a time: buy upgrade cards with your
 * prize money, or sell cards you don't want (for half the price).
 */
export class ShopScreen extends Screen {
  private readonly body = new Container();
  private message = '';

  /** `player` = which human player (0 = Player 1) is shopping. */
  constructor(
    private readonly champ: Championship,
    private readonly player: number,
  ) {
    super();
    this.addChild(new Graphics().rect(0, 0, theme.designWidth, theme.designHeight).fill(theme.colors.background));
    this.addChild(this.body);
    this.draw();
  }

  private get humans() {
    return this.champ.drivers.filter((d) => d.human);
  }

  private draw(): void {
    this.body.removeChildren().forEach((c) => c.destroy({ children: true }));
    const c = theme.colors;
    const me = this.humans[this.player];
    const title = new Text({ text: `Shop · ${me.name}`, style: { fontFamily: theme.font, fontSize: 50, fontWeight: '900', fill: c.text } });
    title.position.set(90, 36);
    const money = new Text({
      text: `Money: $${me.money}    Upgrades in deck: ${me.deck.length}/${maxDeckUpgrades}    Cards up to tier ${unlockedTier(this.champ)} unlocked`,
      style: { fontFamily: theme.font, fontSize: 22, fontWeight: '700', fill: c.accent },
    });
    money.position.set(90, 104);
    this.body.addChild(title, money);

    // For sale.
    const forSale = new Text({ text: 'For sale (new cards every race)', style: { fontFamily: theme.font, fontSize: 22, fontWeight: '700', fill: c.textDim } });
    forSale.position.set(90, 160);
    this.body.addChild(forSale);
    const offer = shopOffer(this.champ, me, champF1(this.champ));
    offer.forEach((u, i) => {
      const x = 160 + i * 200;
      const card = new CardView({ id: -1 - i, kind: 'upgrade', value: u.value, special: u.id });
      card.scale.set(1.25);
      card.position.set(x, 300);
      const owned = me.deck.filter((id) => id === u.id).length;
      const b = new Button({
        label: `Buy $${u.price}`,
        width: 150,
        height: 46,
        fontSize: 19,
        center: true,
        primary: me.money >= u.price,
        onClick: () => {
          const why = buy(me, u.id);
          if (why) {
            this.message = why;
          } else {
            this.message = `Bought ${u.name}. It goes into your deck for the next race.`;
            sound.play('cardPlace');
            saveChampionship(this.champ);
          }
          this.draw();
        },
      });
      b.position.set(x - 75, 400);
      const note = new Text({ text: owned ? `You have ${owned}` : '', style: { fontFamily: theme.font, fontSize: 16, fill: c.textDim } });
      note.anchor.set(0.5, 0);
      note.position.set(x, 452);
      this.body.addChild(card, b, note);
    });

    // Your deck.
    const yours = new Text({ text: 'Your upgrade cards (click one to sell it for half price)', style: { fontFamily: theme.font, fontSize: 22, fontWeight: '700', fill: c.textDim } });
    yours.position.set(90, 500);
    this.body.addChild(yours);
    if (me.deck.length === 0) {
      const none = new Text({ text: 'None yet.', style: { fontFamily: theme.font, fontSize: 20, fill: c.textDim } });
      none.position.set(90, 545);
      this.body.addChild(none);
    }
    me.deck.forEach((id, i) => {
      const card = new CardView({ id: -100 - i, kind: 'upgrade', value: upgradeById(id)?.value ?? 0, special: id });
      card.position.set(140 + i * 104, 630);
      card.eventMode = 'static';
      card.cursor = 'pointer';
      card.on('pointertap', () => {
        const name = upgradeById(id)?.name ?? id;
        sell(me, i);
        this.message = `Sold ${name}.`;
        sound.play('cardSlide');
        saveChampionship(this.champ);
        this.draw();
      });
      this.body.addChild(card);
    });

    const msg = new Text({ text: this.message, style: { fontFamily: theme.font, fontSize: 20, fill: c.text } });
    msg.position.set(90, 720);
    this.body.addChild(msg);

    const last = this.player >= this.humans.length - 1;
    const done = new Button({
      label: last ? 'Done' : `Next: ${this.humans[this.player + 1].name}`,
      primary: true,
      width: 300,
      center: true,
      onClick: () => this.game.show(last ? new ChampionshipScreen(this.champ) : new ShopScreen(this.champ, this.player + 1)),
    });
    done.position.set(90, 780);
    this.body.addChild(done);
  }
}
