import 'pixi.js/unsafe-eval'; // Lets PixiJS run on pages with strict security rules.
import { Application, Container, Graphics } from 'pixi.js';
import { theme } from './theme';
import type { Screen } from './screens/Screen';
import { clearTweens, updateTweens } from './anim/tween';

/**
 * Owns the PixiJS app, scales the screen to fit the window,
 * and switches between screens.
 */
export class Game {
  readonly app = new Application();
  /** Everything is drawn inside this, at 1600 x 900, then scaled to fit. */
  private readonly root = new Container();
  private readonly backdrop = new Graphics();
  private current: Screen | null = null;

  async start(host: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: host,
      background: theme.colors.background,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.backdrop, this.root);

    this.app.renderer.on('resize', () => this.layout());
    this.layout();

    // The ticker runs every frame (about 60 times a second).
    this.app.ticker.add((ticker) => {
      updateTweens(ticker.deltaMS);
      this.current?.update(ticker.deltaMS);
    });
  }

  show(screen: Screen): void {
    if (this.current) {
      clearTweens();
      this.root.removeChild(this.current);
      this.current.destroy({ children: true });
    }
    this.current = screen;
    screen.game = this;
    this.root.addChild(screen);
    screen.onShow();
  }

  /** Fit the 1600 x 900 design into the window, centered, without stretching. */
  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const scale = Math.min(w / theme.designWidth, h / theme.designHeight);
    this.root.scale.set(scale);
    this.root.position.set((w - theme.designWidth * scale) / 2, (h - theme.designHeight * scale) / 2);

    this.backdrop.clear().rect(0, 0, w, h).fill(theme.colors.grass);
  }
}
