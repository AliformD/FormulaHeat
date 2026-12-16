import { Container, Graphics, type FederatedPointerEvent, type FederatedWheelEvent } from 'pixi.js';
import { ease, lerp, tween } from '../anim/tween';

/**
 * Looks at part of the world (the track) through a window on the screen.
 * It can show the whole track, zoom in on a spot, follow a car, and let the
 * player drag and scroll to look around.
 */
export class Camera extends Container {
  readonly world = new Container();
  /** Squashes the picture up and down for the tilted "bird's-eye" TV shots. */
  private readonly lens = new Container();
  /** Turn of the picture (radians) and tilt (1 = straight down, smaller = more side-on). */
  private shotAngle = 0;
  private tilt = 1;
  private readonly frame: Graphics;
  private zoom = 1;
  private center = { x: 0, y: 0 };
  private dragging: { x: number; y: number; cx: number; cy: number } | null = null;
  /** True after the player moved the camera by hand. Auto camera waits until they press "auto". */
  manual = false;
  private following: (() => { x: number; y: number }) | null = null;

  constructor(
    private readonly viewW: number,
    private readonly viewH: number,
    private readonly worldBounds: { x: number; y: number; width: number; height: number },
  ) {
    super();
    this.frame = new Graphics().rect(0, 0, viewW, viewH).fill({ color: 0x000000, alpha: 0.001 });
    const mask = new Graphics().rect(0, 0, viewW, viewH).fill(0xffffff);
    this.lens.addChild(this.world);
    this.addChild(this.frame, this.lens, mask);
    this.lens.mask = mask;
    this.showAll(false);

    this.eventMode = 'static';
    this.on('pointerdown', (e: FederatedPointerEvent) => {
      const p = this.toLocal(e.global);
      this.dragging = { x: p.x, y: p.y, cx: this.center.x, cy: this.center.y };
    });
    this.on('globalpointermove', (e: FederatedPointerEvent) => {
      if (!this.dragging) return;
      const p = this.toLocal(e.global);
      const dx = p.x - this.dragging.x;
      const dy = p.y - this.dragging.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.manual = true;
      if (!this.manual) return;
      const w = this.screenToWorldDelta(dx, dy);
      this.center = { x: this.dragging.cx - w.x, y: this.dragging.cy - w.y };
      this.apply();
    });
    const stop = () => (this.dragging = null);
    this.on('pointerup', stop);
    this.on('pointerupoutside', stop);
    this.on('wheel', (e: FederatedWheelEvent) => {
      this.manual = true;
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      this.zoom = Math.max(this.fitZoom() * 0.8, Math.min(3, this.zoom * factor));
      this.apply();
    });
  }

  /** The zoom that shows the whole track. */
  fitZoom(): number {
    const b = this.worldBounds;
    return Math.min(this.viewW / b.width, this.viewH / b.height);
  }

  /** Show the whole track. */
  async showAll(animate = true): Promise<void> {
    const b = this.worldBounds;
    await this.lookAt(b.x + b.width / 2, b.y + b.height / 2, this.fitZoom(), animate);
  }

  /** Move the camera to look at a point. */
  async lookAt(x: number, y: number, zoom: number, animate = true, ms = 500): Promise<void> {
    if (!animate) {
      this.center = { x, y };
      this.zoom = zoom;
      this.apply();
      return;
    }
    const from = { ...this.center };
    const fromZoom = this.zoom;
    await tween(
      ms,
      (t) => {
        this.center = { x: lerp(from.x, x, t), y: lerp(from.y, y, t) };
        this.zoom = lerp(fromZoom, zoom, t);
        this.apply();
      },
      ease.inOut,
    );
  }

  /** Keep a moving thing in view (call `update` every frame). Pass null to stop. */
  follow(target: (() => { x: number; y: number }) | null): void {
    this.following = target;
  }

  update(): void {
    if (!this.following || this.manual) return;
    const p = this.following();
    // Smoothly catch up with the target.
    this.center = { x: lerp(this.center.x, p.x, 0.12), y: lerp(this.center.y, p.y, 0.12) };
    this.apply();
  }

  /** Back to the automatic camera. */
  resetManual(): void {
    this.manual = false;
  }

  /** Where a world point shows on screen. */
  toScreen(x: number, y: number): { x: number; y: number } {
    const r = this.rotate(x - this.center.x, y - this.center.y, this.shotAngle);
    return { x: this.viewW / 2 + r.x * this.zoom, y: this.viewH / 2 + r.y * this.zoom * this.tilt };
  }

  /** Is this world point on screen (with a margin in screen pixels)? */
  isInView(x: number, y: number, margin = 80): boolean {
    const p = this.toScreen(x, y);
    return p.x > margin && p.x < this.viewW - margin && p.y > margin && p.y < this.viewH - margin;
  }

  /**
   * A TV shot: turn the picture a little and tilt it, like a camera up on
   * a crane instead of straight above. (0, 1) is the normal top-down view.
   */
  async setShot(angle: number, tilt: number, ms = 1400): Promise<void> {
    const fromA = this.shotAngle;
    const fromT = this.tilt;
    if (Math.abs(fromA - angle) < 0.001 && Math.abs(fromT - tilt) < 0.001) return;
    await tween(
      ms,
      (t) => {
        this.shotAngle = lerp(fromA, angle, t);
        this.tilt = lerp(fromT, tilt, t);
        this.apply();
      },
      ease.inOut,
    );
  }

  private rotate(x: number, y: number, a: number): { x: number; y: number } {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: x * c - y * s, y: x * s + y * c };
  }

  /** A drag of (dx, dy) screen pixels, as a move in the world. */
  private screenToWorldDelta(dx: number, dy: number): { x: number; y: number } {
    return this.rotate(dx / this.zoom, dy / (this.zoom * this.tilt), -this.shotAngle);
  }

  /** Move and zoom so all these points fit on screen (zoom kept between the whole-track zoom and maxZoom). */
  async frameAll(points: { x: number; y: number }[], maxZoom = 1.2, ms = 450, pad = 220, insetLeft = 0): Promise<void> {
    if (points.length === 0) return;
    // Work in the turned picture's directions, so a turned shot still fits.
    const turned = points.map((p) => this.rotate(p.x, p.y, this.shotAngle));
    const xs = turned.map((p) => p.x);
    const ys = turned.map((p) => p.y * this.tilt);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    // insetLeft: screen pixels on the left covered by something (the standings), so keep the points right of it.
    const fit = Math.min((this.viewW - insetLeft) / (maxX - minX + pad * 2), this.viewH / (maxY - minY + pad * 2));
    const zoom = Math.max(this.fitZoom(), Math.min(maxZoom, fit));
    const mid = this.rotate((minX + maxX) / 2 - insetLeft / 2 / zoom, (minY + maxY) / 2 / this.tilt, -this.shotAngle);
    await this.lookAt(mid.x, mid.y, zoom, true, ms);
  }

  get currentZoom(): number {
    return this.zoom;
  }

  private apply(): void {
    this.lens.position.set(this.viewW / 2, this.viewH / 2);
    this.lens.scale.set(1, this.tilt);
    this.world.pivot.set(this.center.x, this.center.y);
    this.world.position.set(0, 0);
    this.world.rotation = this.shotAngle;
    this.world.scale.set(this.zoom);
  }
}
