import { Container } from 'pixi.js';

/**
 * Every screen (title, race, settings...) extends this.
 * Like an abstract base class in C#.
 */
export abstract class Screen extends Container {
  /** Called every frame. `deltaMs` is the time since the last frame, in milliseconds. */
  update(_deltaMs: number): void {}
}
