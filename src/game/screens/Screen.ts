import { Container } from 'pixi.js';
import type { Game } from '../Game';

/**
 * Every screen (title, race, settings...) extends this.
 * Like an abstract base class in C#.
 */
export abstract class Screen extends Container {
  /** The game that shows this screen. Set when the screen is shown. Use it to switch screens. */
  game!: Game;

  /** Called once, right after the screen is put on show. */
  onShow(): void {}

  /** Called every frame. `deltaMs` is the time since the last frame, in milliseconds. */
  update(_deltaMs: number): void {}
}
