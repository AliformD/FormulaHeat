import { Container, Graphics, type FederatedPointerEvent, type FederatedWheelEvent } from 'pixi.js';
import { ease, lerp, tween } from '../anim/tween';

/**
 * Looks at part of the world (the track) through a window on the screen.
 * It can show the whole track, zoom in on a spot, follow a car, and let the
 * player drag and scroll to look around.
 */
export class Camera extends Container {
  readonly world = new Container();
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
    this.addChild(this.frame, this.world, mask);
    this.world.mask = mask;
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
      this.center = { x: this.dragging.cx - dx / this.zoom, y: this.dragging.cy - dy / this.zoom };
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

  get currentZoom(): number {
    return this.zoom;
  }

  private apply(): void {
    this.world.scale.set(this.zoom);
    this.world.position.set(this.viewW / 2 - this.center.x * this.zoom, this.viewH / 2 - this.center.y * this.zoom);
  }
}
