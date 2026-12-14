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
   * Drive through the pit lane: in, stop at the pit box for the tire change
   * (`stop` runs while the car sits in its box), then on to the pit exit
   * lane, where it waits at spot `waitT` (0 to 1) to rejoin next turn.
   */
  async drivePitLane(waitT: number, stop: () => Promise<void>): Promise<void> {
    if (!this.track.pitPose(0)) {
      await stop();
      return;
    }
    const start = this.pitT ?? 0;
    if (start < 0.5) await this.followPit(start, 0.5, 900 * (0.5 - start) * 2 + 100);
    await stop();
    await this.followPit(0.5, waitT, 700);
    this.pitT = waitT;
  }

  /** Drive out of the pit exit lane onto the track, at the car's spot. */
  async leavePitLane(toDistance: number, toLane: number): Promise<void> {
    if (this.track.pitPose(0) && this.pitT !== null) {
      await this.followPit(this.pitT, 1, 400);
      const x = this.x;
      const y = this.y;
      const end = this.track.pose(toDistance, toLane);
      await tween(260, (t) => this.position.set(lerp(x, end.x, t), lerp(y, end.y, t)));
    }
    this.pitT = null;
    this.place(toDistance, toLane);
  }

  private followPit(from: number, to: number, ms: number): Promise<void> {
    return tween(
      ms,
      (t) => {
        const k = lerp(from, to, t);
        const p = this.track.pitPose(k)!;
        const q = this.track.pitPose(Math.min(1, k + 0.01))!;
        const r = k >= 0.99 ? this.track.pitPose(0.98)! : p;
        this.position.set(p.x, p.y);
        this.body.rotation = k >= 0.99 ? Math.atan2(p.y - r.y, p.x - r.x) : Math.atan2(q.y - p.y, q.x - p.x);
      },
      ease.inOut,
    );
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
    // Under a bridge the car is hidden by it: show it faded.
    this.alpha = this.track.underBridge(distance) ? 0.35 : 1;
    let da = b.angle - a.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const target = a.angle + da * lane + steer;
    if (settle >= 1) this.body.rotation = target;
    else this.body.rotation = lerp(this.body.rotation, target, settle);
  }
}
