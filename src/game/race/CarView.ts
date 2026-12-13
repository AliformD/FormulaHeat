import { Container, Graphics, Text } from 'pixi.js';
import { ease, lerp, tween } from '../anim/tween';
import { createCar } from '../draw/drawCar';
import type { TrackView } from '../draw/TrackView';
import { theme } from '../theme';

/** One car on the track. Knows how to drive smoothly from space to space. */
export class CarView extends Container {
  readonly body: Container;
  private readonly tag: Container;
  private readonly ring = new Graphics();
  /** The race position this car is drawn at. */
  distance = 0;
  lane = 0;

  constructor(
    private readonly track: TrackView,
    readonly color: number,
    label: string,
  ) {
    super();
    this.ring.circle(0, 0, 26).stroke({ width: 3, color: 0xffffff, alpha: 0.9 });
    this.ring.visible = false;
    this.body = createCar(color);
    this.body.scale.set(1.15);

    this.tag = new Container();
    const text = new Text({ text: label, style: { fontFamily: theme.font, fontSize: 13, fontWeight: '700', fill: 0xffffff } });
    text.anchor.set(0.5);
    const bg = new Graphics().roundRect(-text.width / 2 - 6, -10, text.width + 12, 20, 6).fill({ color: 0x000000, alpha: 0.6 });
    const stripe = new Graphics().roundRect(-text.width / 2 - 6, -10, 4, 20, 2).fill(color);
    this.tag.addChild(bg, stripe, text);
    this.tag.position.set(0, -30);

    this.addChild(this.ring, this.body, this.tag);
  }

  /** Show a white ring around the car (used for "this is you" or "whose turn"). */
  set highlighted(on: boolean) {
    this.ring.visible = on;
  }

  /** Show or hide the name tag. */
  set showTag(on: boolean) {
    this.tag.visible = on;
  }

  /** Put the car on a spot, with no animation. */
  place(distance: number, lane: number): void {
    this.distance = distance;
    this.lane = lane;
    this.applyPose(distance, lane, 0);
  }

  /** Drive smoothly to a new spot, space by space. */
  async drive(toDistance: number, toLane: number, msPerSpace = 120): Promise<void> {
    const from = this.distance;
    const fromLane = this.lane;
    const spaces = Math.abs(toDistance - from);
    const duration = Math.max(260, spaces * msPerSpace);
    await tween(
      duration,
      (t) => {
        const laneT = ease.inOut(Math.min(1, t * 1.4));
        // A little steer while changing lanes.
        const steer = Math.sin(laneT * Math.PI) * (toLane - fromLane) * 0.25;
        this.applyPose(lerp(from, toDistance, t), lerp(fromLane, toLane, laneT), steer);
      },
      ease.inOut,
    );
    this.distance = toDistance;
    this.lane = toLane;
  }

  /** Spin round and slide back (a spin out). */
  async spinTo(toDistance: number, toLane: number): Promise<void> {
    const from = this.distance;
    const fromLane = this.lane;
    await tween(
      900,
      (t) => {
        this.applyPose(lerp(from, toDistance, t), lerp(fromLane, toLane, t), 0);
        this.body.rotation += Math.PI * 4 * (1 - t) * 0.05 + 0.02;
      },
      ease.out,
    );
    await tween(200, (t) => this.applyPose(toDistance, toLane, 0, t));
    this.distance = toDistance;
    this.lane = toLane;
  }

  /** Little shake (used for a blowout, crash, or failed move). */
  async shake(): Promise<void> {
    const x = this.body.x;
    await tween(400, (t) => {
      this.body.x = x + Math.sin(t * Math.PI * 10) * 4 * (1 - t);
    });
    this.body.x = x;
  }

  private applyPose(distance: number, lane: number, steer: number, settle = 1): void {
    const a = this.track.pose(distance, 0);
    const b = this.track.pose(distance, 1);
    this.position.set(lerp(a.x, b.x, lane), lerp(a.y, b.y, lane));
    let da = b.angle - a.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const target = a.angle + da * lane + steer;
    if (settle >= 1) this.body.rotation = target;
    else this.body.rotation = lerp(this.body.rotation, target, settle);
  }
}
