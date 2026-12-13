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

  /** Where the car is in the pit lane (0 = entry, 1 = exit), or null on track. */
  private pitT: number | null = null;

  /** Turn off the track into the pit lane, and wait at spot `t` (0 to 1). */
  async enterPitLane(t: number): Promise<void> {
    const end = this.track.pitPose(t);
    if (!end) return;
    const x = this.x;
    const y = this.y;
    const r = this.body.rotation;
    const next = this.track.pitPose(t + 0.01)!;
    const angle = Math.atan2(next.y - end.y, next.x - end.x);
    await tween(500, (k) => {
      this.position.set(lerp(x, end.x, k), lerp(y, end.y, k));
      this.body.rotation = lerp(r, angle, k);
    }, ease.inOut);
    this.pitT = t;
  }

  /**
   * Drive through the pit lane: in, stop at the pit box for the tire change,
   * then out to the track. `stop` runs while the car sits in its box.
   */
  async drivePitLane(toDistance: number, toLane: number, stop: () => Promise<void>): Promise<void> {
    const pose = (t: number) => this.track.pitPose(t);
    if (!pose(0)) {
      await stop();
      this.place(toDistance, toLane);
      return;
    }
    const follow = (from: number, to: number, ms: number) =>
      tween(
        ms,
        (t) => {
          const p = pose(lerp(from, to, t))!;
          const q = pose(Math.min(1, lerp(from, to, t) + 0.01))!;
          this.position.set(p.x, p.y);
          this.body.rotation = Math.atan2(q.y - p.y, q.x - p.x);
        },
        ease.inOut,
      );
    const start = this.pitT ?? 0;
    if (start < 0.5) await follow(start, 0.5, 900 * (0.5 - start) * 2 + 100);
    await stop();
    await follow(0.5, 1, 900);
    // Join the track at the car's spot.
    const x = this.x;
    const y = this.y;
    const end = this.track.pose(toDistance, toLane);
    await tween(260, (t) => this.position.set(lerp(x, end.x, t), lerp(y, end.y, t)));
    this.pitT = null;
    this.place(toDistance, toLane);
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
