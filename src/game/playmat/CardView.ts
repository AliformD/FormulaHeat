import { Container, Graphics, Text } from 'pixi.js';
import type { Card } from '../../engine/cards';
import { upgradeById } from '../../engine/upgrades';
import { ease, tween } from '../anim/tween';
import { theme } from '../theme';

export const CARD_W = 92;
export const CARD_H = 132;

/**
 * One card on the playmat. Has a front and a back, and can flip.
 * Drawn with code (original design, no image files).
 * The card's middle is at (0, 0), so it turns and scales around its middle.
 */
export class CardView extends Container {
  readonly card: Card;
  private readonly front: Container;
  private readonly back: Container;
  private readonly glow = new Graphics();
  private faceUp = true;
  /** Which pile the card is drawn in (set by the playmat). */
  pile = '';
  /** Where the playmat wants this card to be. */
  home = { x: 0, y: 0, rotation: 0, scale: 1 };

  constructor(card: Card) {
    super();
    this.card = card;
    this.glow.roundRect(-CARD_W / 2 - 6, -CARD_H / 2 - 6, CARD_W + 12, CARD_H + 12, 14).stroke({ width: 5, color: 0x2f8cff });
    this.glow.visible = false;
    this.front = drawFront(card);
    this.back = drawBack();
    this.back.visible = false;
    this.addChild(this.glow, this.front, this.back);
  }

  get isFaceUp(): boolean {
    return this.faceUp;
  }

  set selected(on: boolean) {
    this.glow.visible = on;
  }

  /** Show the front or back right away. */
  setFace(up: boolean): void {
    this.faceUp = up;
    this.front.visible = up;
    this.back.visible = !up;
  }

  /** Turn the card over with a flip animation. */
  async flip(up: boolean, ms = 260): Promise<void> {
    if (up === this.faceUp) return;
    const sx = this.scale.y;
    await tween(ms / 2, (t) => (this.scale.x = sx * (1 - t)), ease.in);
    this.setFace(up);
    await tween(ms / 2, (t) => (this.scale.x = sx * t), ease.out);
  }

  /** Slide to the home spot. */
  async goHome(ms = 320): Promise<void> {
    const sx = this.x;
    const sy = this.y;
    const sr = this.rotation;
    const ss = this.scale.y;
    const h = this.home;
    await tween(
      ms,
      (t) => {
        this.position.set(sx + (h.x - sx) * t, sy + (h.y - sy) * t);
        this.rotation = sr + (h.rotation - sr) * t;
        const s = ss + (h.scale - ss) * t;
        this.scale.set(this.scale.x >= 0 ? s : -s, s);
      },
      ease.out,
    );
  }

  snapHome(): void {
    this.position.set(this.home.x, this.home.y);
    this.rotation = this.home.rotation;
    this.scale.set(this.home.scale);
  }
}

const W = CARD_W;
const H = CARD_H;

function base(color: number, border: number): Graphics {
  const g = new Graphics();
  g.roundRect(-W / 2 + 2, -H / 2 + 4, W, H, 10).fill({ color: 0x000000, alpha: 0.35 }); // shadow
  g.roundRect(-W / 2, -H / 2, W, H, 10).fill(color);
  g.roundRect(-W / 2 + 5, -H / 2 + 5, W - 10, H - 10, 7).stroke({ width: 2, color: border, alpha: 0.6 });
  return g;
}

function label(text: string, size: number, color: number, weight: '600' | '700' | '900' = '900'): Text {
  const t = new Text({ text, style: { fontFamily: theme.font, fontSize: size, fontWeight: weight, fill: color } });
  t.anchor.set(0.5);
  return t;
}

function drawFront(card: Card): Container {
  const c = new Container();
  if (card.special) return drawSpecial(card);
  switch (card.kind) {
    case 'speed':
    case 'upgrade': {
      const gold = card.kind === 'upgrade';
      c.addChild(base(gold ? 0xf5c518 : 0xf4f5f7, gold ? 0x8a6d00 : 0x9aa3ae));
      // A little speedometer: an arc with as many lit blocks as the value.
      const g = new Graphics();
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        const a0 = Math.PI * (1.15 + (i / steps) * 0.7);
        const a1 = Math.PI * (1.15 + ((i + 0.8) / steps) * 0.7);
        const lit = i < card.value;
        g.arc(0, 8, 32, a0, a1).stroke({ width: 7, color: lit ? theme.colors.accent : 0xc9ced6, cap: 'butt' });
      }
      c.addChild(g);
      const big = label(String(card.value), 56, 0x15181c);
      big.position.set(0, 18);
      c.addChild(big);
      for (const [x, y, r] of [[-W / 2 + 15, -H / 2 + 17, 0], [W / 2 - 15, H / 2 - 17, Math.PI]] as const) {
        const small = label(String(card.value), 18, 0x15181c);
        small.position.set(x, y);
        small.rotation = r;
        c.addChild(small);
      }
      if (gold) {
        const tag = label('UPGRADE', 11, 0x5a4700, '700');
        tag.position.set(0, -H / 2 + 16);
        c.addChild(tag);
      }
      break;
    }
    case 'heat': {
      c.addChild(base(0xe8501a, 0xffd0b8));
      const flame = new Graphics();
      flame.poly([0, -34, 18, -4, 14, 18, 0, 28, -14, 18, -18, -4]).fill(0xffb21f);
      flame.poly([0, -12, 9, 6, 0, 18, -9, 6]).fill(0xfff1c2);
      flame.position.set(0, -4);
      c.addChild(flame);
      const t = label('HEAT', 18, 0xffffff);
      t.position.set(0, H / 2 - 20);
      c.addChild(t);
      break;
    }
    case 'stress': {
      c.addChild(base(0x6d3fc4, 0xd9c8ff));
      const swirl = new Graphics();
      for (let i = 0; i < 3; i++) swirl.circle(0, -6, 12 + i * 9).stroke({ width: 3, color: 0xd9c8ff, alpha: 0.7 - i * 0.2 });
      c.addChild(swirl);
      const q = label('?', 40, 0xffffff);
      q.position.set(0, -6);
      c.addChild(q);
      const t = label('STRESS', 16, 0xffffff);
      t.position.set(0, H / 2 - 20);
      c.addChild(t);
      break;
    }
  }
  return c;
}

/** A special upgrade card: teal, with its name, speed and what it does. */
function drawSpecial(card: Card): Container {
  const c = new Container();
  const def = upgradeById(card.special!);
  const tierColor = [0x1fb5a8, 0x1fb5a8, 0x2f8cff, 0xb36bff][def?.tier ?? 1];
  c.addChild(base(0x0f3b40, tierColor));
  const band = new Graphics().roundRect(-W / 2 + 5, -H / 2 + 5, W - 10, 24, 6).fill(tierColor);
  c.addChild(band);
  const name = new Text({ text: def?.name ?? card.special!, style: { fontFamily: theme.font, fontSize: 12, fontWeight: '900', fill: 0x06181a } });
  name.anchor.set(0.5);
  name.position.set(0, -H / 2 + 17);
  if (name.width > W - 14) name.scale.set((W - 14) / name.width);
  c.addChild(name);
  const big = label(String(card.value), 44, 0xffffff);
  big.position.set(0, -10);
  c.addChild(big);
  const text = new Text({
    text: def?.text ?? '',
    style: { fontFamily: theme.font, fontSize: 10, fontWeight: '600', fill: 0xd8f6f3, wordWrap: true, wordWrapWidth: W - 14, align: 'center', lineHeight: 12 },
  });
  text.anchor.set(0.5, 0);
  text.position.set(0, 18);
  c.addChild(text);
  return c;
}

function drawBack(): Container {
  const c = new Container();
  const g = new Graphics();
  g.roundRect(-W / 2 + 2, -H / 2 + 4, W, H, 10).fill({ color: 0x000000, alpha: 0.35 });
  g.roundRect(-W / 2, -H / 2, W, H, 10).fill(0x1d232b);
  g.roundRect(-W / 2 + 6, -H / 2 + 6, W - 12, H - 12, 7).stroke({ width: 2, color: theme.colors.accent });
  // Diagonal racing stripes.
  for (let i = -3; i <= 3; i++) g.moveTo(-W / 2 + 10, i * 18 + 10).lineTo(W / 2 - 10, i * 18 - 20);
  g.stroke({ width: 3, color: theme.colors.accent, alpha: 0.25 });
  c.addChild(g);
  const t = label('FH', 30, theme.colors.accent);
  t.style.fontStyle = 'italic';
  c.addChild(t);
  return c;
}
