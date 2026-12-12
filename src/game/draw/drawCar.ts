import { Container, Graphics } from 'pixi.js';

/**
 * Draws a small top-down open-wheel race car with code (no image file).
 * The car points to the right. Rotate the container to turn it.
 * Original design.
 */
export function createCar(color: number): Container {
  const car = new Container();

  const shadow = new Graphics().roundRect(-17, -7, 36, 16, 6).fill({ color: 0x000000, alpha: 0.35 });
  shadow.position.set(2, 3);

  const g = new Graphics();
  // Wheels
  for (const [x, y] of [[-12, -9], [-12, 5], [8, -8], [8, 5]] as const) {
    g.roundRect(x, y, 8, 4, 1.5).fill(0x111111);
  }
  // Rear wing
  g.roundRect(-18, -8, 4, 16, 1).fill(0x1b1b1b);
  // Body
  g.roundRect(-15, -4, 26, 8, 3).fill(color);
  // Sidepods
  g.roundRect(-9, -6, 12, 12, 3).fill(color);
  // Nose
  g.poly([11, -2.5, 18, -1, 18, 1, 11, 2.5]).fill(color);
  // Front wing
  g.roundRect(15, -8, 3, 16, 1).fill(0x1b1b1b);
  // Cockpit and helmet
  g.roundRect(-4, -2.5, 8, 5, 2).fill(0x0d0d0d);
  g.circle(-1, 0, 2).fill(0xf2f2f2);

  car.addChild(shadow, g);
  return car;
}
