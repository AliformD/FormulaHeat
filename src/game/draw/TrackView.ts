import { Container, Graphics, Text } from 'pixi.js';
import { trackDataFromFile, type TrackFile } from '../../engine/trackFile';
import type { TrackData } from '../../engine/track';
import { carColors, theme } from '../theme';
import { findCrossings, hasHeight, heightAt, stretch } from './elevation';
import { drawBackdrop, drawCornerRunoff, drawSurroundings, groundColors } from './scenery';
import {
  besideTrack,
  buildGeometry,
  carPose,
  pathDistanceOfSpace,
  sampleAt,
  TRACK_WIDTH,
  type Pose,
  type TrackGeometry,
} from './trackGeometry';

/**
 * Draws a whole track from its track file: ground, run-off, asphalt, kerbs,
 * space lines, corner lines with speed signs, start/finish, grid, pit lane,
 * grandstands, and trees. Original look.
 */
export class TrackView extends Container {
  readonly file: TrackFile;
  readonly data: TrackData;
  readonly geometry: TrackGeometry;
  /** Cars go in here, so they draw on top of the track. */
  readonly carLayer = new Container();
  /** Effects (smoke, spray) go on top of cars. */
  readonly effectLayer = new Container();
  /** Weather and other overlays. */
  readonly overlayLayer = new Container();
  /** Wet track sheen, one Graphics per sector (drawn under the cars). */
  private readonly wetLayer = new Container();
  private readonly wetSectors: Graphics[] = [];
  /** Each corner's speed sign, by the space its line comes after. */
  private readonly cornerSigns = new Map<number, Container>();

  constructor(file: TrackFile) {
    super();
    this.file = file;
    this.data = trackDataFromFile(file);
    this.geometry = buildGeometry(file);
    const colors = groundColors[file.scenery?.ground ?? 'grass'];
    const backdrop = drawBackdrop(file, this.geometry, this.worldBounds);

    this.addChild(backdrop.layer);
    this.addChild(this.drawPitLane());
    if (hasHeight(file)) this.addChild(this.drawElevation(colors));
    this.addChild(this.drawRoad(colors));
    this.addChild(drawCornerRunoff(file, this.geometry));
    this.addChild(this.drawKerbs());
    this.addChild(this.drawMarkings());
    this.addChild(this.drawCorners());
    this.addChild(this.drawStartFinish());
    if (hasHeight(file)) this.addChild(this.drawBridges());
    this.addChild(drawSurroundings(file, this.geometry, this.worldBounds, backdrop.placer));
    this.addChild(this.wetLayer, this.drawSectorSigns());
    this.addChild(this.carLayer, this.effectLayer, this.overlayLayer);
  }

  /** Path distances under a bridge: [from, to] pairs. Cars there are drawn faded. */
  private underBridges: [number, number][] = [];

  /** Is a car at this race distance (in spaces) under a bridge? */
  underBridge(distance: number): boolean {
    if (this.underBridges.length === 0) return false;
    const g = this.geometry;
    const d = ((pathDistanceOfSpace(g, distance + 0.5) % g.length) + g.length) % g.length;
    return this.underBridges.some(([a, b]) => (a <= b ? d >= a && d <= b : d >= a || d <= b));
  }

  /** Where a car stands on the track. */
  pose(distance: number, lane: number): Pose {
    return carPose(this.geometry, distance, lane);
  }

  /**
   * Show the weather in a sector: a blue-grey sheen on the track when it's
   * wet (stronger in heavy rain), white for snow.
   */
  setSectorWeather(sector: number, sectors: number, state: 'dry' | 'light' | 'heavy' | 'snow'): void {
    while (this.wetSectors.length < sectors) {
      const g = new Graphics();
      this.wetSectors.push(g);
      this.wetLayer.addChild(g);
    }
    const g = this.wetSectors[sector];
    g.clear();
    if (state === 'dry') return;
    const geo = this.geometry;
    const from = pathDistanceOfSpace(geo, (sector * geo.spaces) / sectors);
    const to = pathDistanceOfSpace(geo, ((sector + 1) * geo.spaces) / sectors);
    const steps = Math.ceil((to - from) / 8);
    for (let k = 0; k <= steps; k++) {
      const p = sampleAt(geo, from + ((to - from) * k) / steps);
      if (k === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    }
    const color = state === 'snow' ? 0xffffff : 0x5b8fd6;
    const alpha = state === 'snow' ? 0.55 : state === 'heavy' ? 0.38 : 0.22;
    g.stroke({ width: TRACK_WIDTH + 6, color, alpha, cap: 'butt', join: 'round' });
  }

  /**
   * Show a speed check at a corner: the sign pops and a tag says how it went
   * (green = speed OK, orange = Heat paid, red = spin out). Every corner line
   * you cross gets its own check, so two corners in one move show two tags.
   */
  showCornerCheck(lineAt: number, text: string, color: number): Promise<void> {
    const after = ((lineAt % this.data.spaces) + this.data.spaces) % this.data.spaces;
    const sign = this.cornerSigns.get(after);
    if (!sign) return Promise.resolve();
    const tag = new Container();
    const label = new Text({ text, style: { fontFamily: theme.font, fontSize: 20, fontWeight: '900', fill: 0x111111 } });
    label.anchor.set(0.5);
    const w = label.width + 22;
    const bg = new Graphics().roundRect(-w / 2, -17, w, 34, 17).fill(color).stroke({ width: 3, color: 0x111111 });
    tag.addChild(bg, label);
    tag.position.set(sign.x, sign.y - 42);
    this.effectLayer.addChild(tag);
    return new Promise((resolve) => {
      const start = performance.now();
      const step = () => {
        // The race screen may be gone (race over) before the animation ends.
        if (sign.destroyed || tag.destroyed) return;
        const t = (performance.now() - start) / 1400;
        sign.scale.set(1 + 0.35 * Math.max(0, Math.sin(Math.min(1, t * 3) * Math.PI)));
        tag.alpha = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);
        tag.y = sign.y - 42 - Math.min(1, t * 4) * 10;
        if (t < 1 && !tag.destroyed) requestAnimationFrame(step);
        else {
          sign.scale.set(1);
          if (!tag.destroyed) tag.destroy({ children: true });
        }
      };
      requestAnimationFrame(step);
      setTimeout(resolve, 350);
    });
  }

  /** Small "S1, S2, S3" signs where each weather sector starts. */
  private drawSectorSigns(sectors = 3): Container {
    const layer = new Container();
    const geo = this.geometry;
    for (let s = 0; s < sectors; s++) {
      const d = pathDistanceOfSpace(geo, (s * geo.spaces) / sectors);
      const p = besideTrack(geo, d, -1, TRACK_WIDTH / 2 + 22);
      const line = new Graphics();
      const a = besideTrack(geo, d, -1, TRACK_WIDTH / 2);
      const b = besideTrack(geo, d, -1, TRACK_WIDTH / 2 + 10);
      line.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 3, color: 0x39d0ff });
      const label = new Text({ text: `S${s + 1}`, style: { fontFamily: theme.font, fontSize: 15, fontWeight: '900', fill: 0x39d0ff, stroke: { color: 0x000000, width: 4 } } });
      label.anchor.set(0.5);
      label.position.set(p.x, p.y);
      layer.addChild(line, label);
    }
    return layer;
  }

  /**
   * A point along the pit lane: t = 0 at the entry, t = 1 at the exit.
   * Null if this track has no pit lane.
   */
  pitPose(t: number): Pose | null {
    const pit = this.file.pit;
    if (!pit) return null;
    const geo = this.geometry;
    const side = pit.side === 'right' ? 1 : -1;
    const away = TRACK_WIDTH / 2 + 46;
    const from = pathDistanceOfSpace(geo, pit.entryAfterSpace + 1);
    let to = pathDistanceOfSpace(geo, pit.exitSpace);
    if (to <= from) to += geo.length;
    const ramp = Math.min(70, (to - from) / 4);
    const d = from + (to - from) * Math.max(0, Math.min(1, t));
    const fade = Math.max(0, Math.min(1, (d - from) / ramp, (to - d) / ramp));
    return besideTrack(geo, d, side, away * fade + (TRACK_WIDTH / 4) * (1 - fade));
  }

  /** A box around the whole track, with some room around it. */
  get worldBounds(): { x: number; y: number; width: number; height: number } {
    const b = this.geometry.bounds;
    const pad = 140;
    return { x: b.minX - pad, y: b.minY - pad, width: b.maxX - b.minX + pad * 2, height: b.maxY - b.minY + pad * 2 };
  }

  private strokeLoop(g: Graphics, width: number, color: number, alpha = 1): void {
    const s = this.geometry.samples;
    g.moveTo(s[0].x, s[0].y);
    for (let i = 1; i < s.length; i++) g.lineTo(s[i].x, s[i].y);
    g.closePath();
    g.stroke({ width, color, alpha, join: 'round', cap: 'round' });
  }

  private drawRoad(colors: (typeof groundColors)['grass']): Graphics {
    const g = new Graphics();
    this.strokeLoop(g, TRACK_WIDTH + 70, colors.runoff); // run-off area
    this.strokeLoop(g, TRACK_WIDTH + 8, theme.colors.trackEdge); // white edge line
    this.strokeLoop(g, TRACK_WIDTH, theme.colors.asphalt);
    // Darker racing line in the middle, like rubber on a real track.
    this.strokeLoop(g, TRACK_WIDTH * 0.45, 0x2a2e35, 0.6);
    return g;
  }

  /**
   * Height, for looks: raised parts throw a shadow, lowered parts sit in a
   * cutting with darker walls. Drawn under the road.
   */
  private drawElevation(colors: (typeof groundColors)['grass']): Graphics {
    const g = new Graphics();
    const geo = this.geometry;
    const s = geo.samples;
    const step = 3;
    for (let i = 0; i < s.length; i += step) {
      const a = s[i];
      const b = s[Math.min(s.length - 1, i + step)];
      const h = heightAt(this.file, geo, a.distance);
      if (h > 0.05) {
        const dx = h * 7;
        const dy = h * 10;
        g.moveTo(a.x + dx, a.y + dy).lineTo(b.x + dx, b.y + dy).stroke({ width: TRACK_WIDTH + 10, color: colors.dark, cap: 'round' });
      } else if (h < -0.05) {
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: TRACK_WIDTH + 34 + 6 * -h, color: mix(colors.dark, 0x000000, 0.12 * -h), cap: 'round' });
      }
    }
    return g;
  }

  /** Where the track goes over itself, draw the top part again as a bridge, on top of the part below. */
  private drawBridges(): Container {
    const layer = new Container();
    const geo = this.geometry;
    const c = theme.colors;
    for (const x of findCrossings(this.file, geo)) {
      if (x.difference < 0.5) continue;
      const span = TRACK_WIDTH * 1.9;
      const wrap = (d: number) => ((d % geo.length) + geo.length) % geo.length;
      this.underBridges.push([wrap(x.lower - TRACK_WIDTH * 0.8), wrap(x.lower + TRACK_WIDTH * 0.8)]);
      const pts = stretch(geo, x.upper - span, x.upper + span);
      const line = (g: Graphics, width: number, color: number, dx = 0, dy = 0) => {
        g.moveTo(pts[0].x + dx, pts[0].y + dy);
        for (const p of pts.slice(1)) g.lineTo(p.x + dx, p.y + dy);
        g.stroke({ width, color, cap: 'butt', join: 'round' });
      };
      const h = heightAt(this.file, geo, x.upper);
      const g = new Graphics();
      // Shadow on the road below, then the bridge deck with grey guard rails.
      line(g, TRACK_WIDTH + 12, 0x15181c, Math.min(3, x.difference) * 6, Math.min(3, x.difference) * 9);
      line(g, TRACK_WIDTH + 18, 0x8f969f);
      line(g, TRACK_WIDTH + 10, 0xc9ced4);
      line(g, TRACK_WIDTH + 8, c.trackEdge);
      line(g, TRACK_WIDTH, c.asphalt);
      line(g, TRACK_WIDTH * 0.45, 0x2b2f36);
      // Rail posts.
      for (let d = x.upper - span + 8; d < x.upper + span; d += 16) {
        for (const side of [1, -1]) {
          const p = besideTrack(geo, ((d % geo.length) + geo.length) % geo.length, side, TRACK_WIDTH / 2 + 6);
          g.circle(p.x, p.y, 2.2).fill(0x5d636b);
        }
      }
      // Space lines and the lane dashes on the deck.
      for (let i = 0; i < geo.spaces; i++) {
        const d = geo.spaceStarts[i];
        const along = Math.abs(((d - x.upper + geo.length * 1.5) % geo.length) - geo.length / 2);
        if (along > span) continue;
        const a = besideTrack(geo, d, -1, TRACK_WIDTH / 2 - 3);
        const b = besideTrack(geo, d, 1, TRACK_WIDTH / 2 - 3);
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 1.5, color: 0xffffff, alpha: 0.22 });
      }
      for (let d = x.upper - span; d < x.upper + span - 10; d += 22) {
        const a = sampleAt(geo, ((d % geo.length) + geo.length) % geo.length);
        const b = sampleAt(geo, (((d + 10) % geo.length) + geo.length) % geo.length);
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 2, color: 0xffffff, alpha: 0.3 });
      }
      layer.addChild(g);
      // A small height tag, like a bridge sign.
      const tag = new Text({ text: `▲${Math.round(h)}`, style: { fontFamily: theme.font, fontSize: 13, fontWeight: '800', fill: 0xffffff } });
      const side = besideTrack(geo, x.upper, 1, TRACK_WIDTH / 2 + 22);
      tag.anchor.set(0.5);
      tag.position.set(side.x, side.y);
      tag.alpha = 0.7;
      layer.addChild(tag);
    }
    return layer;
  }

  private drawKerbs(): Graphics {
    const g = new Graphics();
    const geo = this.geometry;
    const c = theme.colors;
    for (let i = 0; i < geo.spaces; i++) {
      const turn = geo.spaceTurn[i];
      if (turn === 0) continue;
      const start = geo.spaceStarts[i];
      const len = geo.spaceLengths[i];
      // Kerbs on both edges of a corner: outside and inside.
      for (const side of [1, -1]) {
        const blocks = Math.max(2, Math.round(len / 9));
        for (let k = 0; k < blocks; k++) {
          const p = besideTrack(geo, start + ((k + 0.5) * len) / blocks, side, TRACK_WIDTH / 2 + 2);
          const block = new Graphics();
          block.rect(-len / blocks / 2, -4, len / blocks, 8).fill(k % 2 === 0 ? c.kerbRed : c.kerbWhite);
          block.position.set(p.x, p.y);
          block.rotation = p.angle;
          g.addChild(block);
        }
      }
    }
    return g;
  }

  private drawMarkings(): Graphics {
    const g = new Graphics();
    const geo = this.geometry;
    // Lines across the track at the start of each space (like board spaces).
    for (let i = 0; i < geo.spaces; i++) {
      const a = besideTrack(geo, geo.spaceStarts[i], -1, TRACK_WIDTH / 2 - 3);
      const b = besideTrack(geo, geo.spaceStarts[i], 1, TRACK_WIDTH / 2 - 3);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    g.stroke({ width: 1.5, color: 0xffffff, alpha: 0.22 });
    // Dashed line between the two lanes.
    for (let d = 0; d < geo.length; d += 22) {
      const a = sampleAt(geo, d);
      const b = sampleAt(geo, d + 10);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    g.stroke({ width: 2, color: 0xffffff, alpha: 0.3 });
    return g;
  }

  private drawCorners(): Container {
    const layer = new Container();
    const geo = this.geometry;
    for (const corner of this.data.corners) {
      const d = pathDistanceOfSpace(geo, corner.afterSpace + 1);
      const turn = geo.spaceTurn[corner.afterSpace] || 1;
      // The corner line, in red, across the track.
      const a = besideTrack(geo, d, -1, TRACK_WIDTH / 2);
      const b = besideTrack(geo, d, 1, TRACK_WIDTH / 2);
      const line = new Graphics().moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 4, color: 0xff3b30 });
      layer.addChild(line);

      // The speed sign, on the outside of the corner.
      const signPos = besideTrack(geo, d, -turn, TRACK_WIDTH / 2 + 46);
      const sign = new Container();
      const bg = new Graphics();
      bg.circle(0, 0, 21).fill(0xffffff);
      bg.circle(0, 0, 21).stroke({ width: 5, color: 0xe0281c });
      const label = new Text({
        text: String(corner.speed),
        style: { fontFamily: theme.font, fontSize: 24, fontWeight: '900', fill: 0x111111 },
      });
      label.anchor.set(0.5);
      sign.addChild(bg, label);
      sign.position.set(signPos.x, signPos.y);
      layer.addChild(sign);
      this.cornerSigns.set(corner.afterSpace, sign);
    }
    return layer;
  }

  private drawStartFinish(): Container {
    const layer = new Container();
    const geo = this.geometry;
    // Checkered finish line at the start of space 0.
    const start = sampleAt(geo, 0);
    const flag = new Graphics();
    const sq = 8;
    const rows = TRACK_WIDTH / sq;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < 2; col++) {
        flag.rect(col * sq - sq, r * sq - TRACK_WIDTH / 2, sq, sq).fill((r + col) % 2 === 0 ? 0xffffff : 0x111111);
      }
    }
    flag.position.set(start.x, start.y);
    flag.rotation = start.angle;
    layer.addChild(flag);

    // Grid boxes behind the line.
    const grid = new Container();
    for (let i = 0; i < 12; i++) {
      const p = carPose(geo, -1 - Math.floor(i / 2), i % 2);
      const box = new Graphics();
      box.moveTo(14, -9).lineTo(20, -9).lineTo(20, 9).lineTo(14, 9).stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
      box.position.set(p.x, p.y);
      box.rotation = p.angle;
      grid.addChild(box);
    }
    layer.addChild(grid);
    return layer;
  }

  private drawPitLane(): Container {
    const layer = new Container();
    const pit = this.file.pit;
    if (!pit) return layer;
    const geo = this.geometry;
    const side = pit.side === 'right' ? 1 : -1;
    const away = TRACK_WIDTH / 2 + 46;
    const from = pathDistanceOfSpace(geo, pit.entryAfterSpace + 1);
    let to = pathDistanceOfSpace(geo, pit.exitSpace);
    if (to <= from) to += geo.length;

    const lane = new Graphics();
    const steps = Math.ceil((to - from) / 6);
    const ramp = Math.min(70, (to - from) / 4);
    for (let k = 0; k <= steps; k++) {
      const d = from + ((to - from) * k) / steps;
      // Ease in and out of the pit lane at the ends.
      const fade = Math.min(1, (d - from) / ramp, (to - d) / ramp);
      const p = besideTrack(geo, d, side, away * Math.max(0, fade) + (TRACK_WIDTH / 4) * (1 - Math.max(0, fade)));
      if (k === 0) lane.moveTo(p.x, p.y);
      else lane.lineTo(p.x, p.y);
    }
    lane.stroke({ width: 40, color: theme.colors.trackEdge, join: 'round', cap: 'round' });
    layer.addChild(lane);
    const inner = lane.clone();
    inner.clear();
    for (let k = 0; k <= steps; k++) {
      const d = from + ((to - from) * k) / steps;
      const fade = Math.min(1, (d - from) / ramp, (to - d) / ramp);
      const p = besideTrack(geo, d, side, away * Math.max(0, fade) + (TRACK_WIDTH / 4) * (1 - Math.max(0, fade)));
      if (k === 0) inner.moveTo(p.x, p.y);
      else inner.lineTo(p.x, p.y);
    }
    inner.stroke({ width: 34, color: 0x3a3f47, join: 'round', cap: 'round' });
    layer.addChild(inner);

    // Pit boxes and team garages along the straight part. Each team has a
    // garage in its colour, with tyre stacks, crew and a painted box.
    const boxes = new Container();
    const building = new Container();
    const midFrom = from + ramp * 1.5;
    const midTo = to - ramp * 1.5;
    // The pit wall between the track and the pit lane, with a striped top.
    const wall = new Graphics();
    const wallSteps = Math.max(2, Math.ceil((midTo - midFrom) / 10));
    for (let k = 0; k <= wallSteps; k++) {
      const p = besideTrack(geo, midFrom + ((midTo - midFrom) * k) / wallSteps, side, away - 26);
      if (k === 0) wall.moveTo(p.x, p.y);
      else wall.lineTo(p.x, p.y);
    }
    wall.stroke({ width: 6, color: 0xd9dde2, cap: 'round' });
    for (let d = midFrom; d < midTo; d += 24) {
      const p = besideTrack(geo, d, side, away - 26);
      wall.circle(p.x, p.y, 2).fill(0xe63946);
    }
    // Speed-limit line down the middle of the pit lane.
    for (let d = midFrom; d < midTo; d += 22) {
      const p = besideTrack(geo, d, side, away);
      const dash = new Graphics().rect(-6, -1, 12, 2).fill({ color: 0xffffff, alpha: 0.35 });
      dash.position.set(p.x, p.y);
      dash.rotation = p.angle;
      boxes.addChild(dash);
    }
    boxes.addChild(wall);
    let team = 0;
    for (let d = midFrom; d < midTo; d += 34, team++) {
      const color = carColors[team % carColors.length];
      const p = besideTrack(geo, d, side, away + 22);
      const b = new Graphics();
      b.rect(-14, -6, 28, 12).fill({ color, alpha: 0.35 }).stroke({ width: 1.5, color: 0xffffff, alpha: 0.7 });
      // Crew waiting in the box.
      for (const [x, y] of [[-10, -4], [10, -4], [-10, 4], [10, 4]]) b.circle(x, y, 1.8).fill(color);
      b.position.set(p.x, p.y);
      b.rotation = p.angle;
      boxes.addChild(b);
      const q = besideTrack(geo, d, side, away + 54);
      const r = new Graphics();
      // Garage: dark roof, team-colour door facing the pit lane, logo dot, tyre stack.
      r.rect(-15, -16 + 4, 34, 32).fill({ color: 0x000000, alpha: 0.3 });
      r.rect(-17, -16, 34, 32).fill(0x3e444d).stroke({ width: 2, color: 0x2b3036 });
      r.rect(-17, side > 0 ? -16 : 12, 34, 4).fill(color);
      r.circle(0, 0, 5).fill(color).stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });
      for (let t = 0; t < 3; t++) r.circle(-12 + t * 5, side > 0 ? -21 : 21, 2.4).fill(0x1b1d21).stroke({ width: 1, color: 0x5a6370 });
      r.position.set(q.x, q.y);
      r.rotation = q.angle;
      building.addChild(r);
    }
    // A long roof behind the garages (the paddock), with flags on top.
    const roofSteps = Math.max(2, Math.ceil((midTo - midFrom) / 10));
    const roofLine = new Graphics();
    for (let k = 0; k <= roofSteps; k++) {
      const p = besideTrack(geo, midFrom - 10 + ((midTo - midFrom + 20) * k) / roofSteps, side, away + 82);
      if (k === 0) roofLine.moveTo(p.x, p.y);
      else roofLine.lineTo(p.x, p.y);
    }
    roofLine.stroke({ width: 20, color: 0x59606b, cap: 'round' });
    building.addChildAt(roofLine, 0);
    layer.addChild(boxes, building);
    layer.addChild(this.drawPitSigns(side));
    return layer;
  }

  /**
   * Make the pit entrance easy to spot: the entry space is painted yellow
   * with "PIT" on it, a yellow line marks where you turn in, and signs say
   * PIT IN and PIT OUT.
   */
  private drawPitSigns(side: number): Container {
    const layer = new Container();
    const pit = this.file.pit!;
    const geo = this.geometry;
    const space = pit.entryAfterSpace;
    const start = geo.spaceStarts[space];
    const len = geo.spaceLengths[space];
    const paint = new Graphics();
    const steps = 6;
    for (let k = 0; k <= steps; k++) {
      const p = sampleAt(geo, start + (len * k) / steps);
      if (k === 0) paint.moveTo(p.x, p.y);
      else paint.lineTo(p.x, p.y);
    }
    paint.stroke({ width: TRACK_WIDTH - 6, color: 0xf5c518, alpha: 0.28, cap: 'butt' });
    // Yellow and black stripes along the pit-side edge, for the two spaces before the entry.
    for (let d = start - geo.spaceLengths[(space - 1 + geo.spaces) % geo.spaces]; d < start + len; d += 10) {
      const p = besideTrack(geo, d, side, TRACK_WIDTH / 2 + 6);
      const stripe = new Graphics().rect(-5, -4, 10, 8).fill(Math.round(d / 10) % 2 ? 0xf5c518 : 0x111111);
      stripe.position.set(p.x, p.y);
      stripe.rotation = p.angle;
      paint.addChild(stripe);
    }
    // The turn-in line at the end of the entry space.
    const a = besideTrack(geo, start + len, -1, TRACK_WIDTH / 2);
    const b = besideTrack(geo, start + len, 1, TRACK_WIDTH / 2);
    paint.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 5, color: 0xf5c518 });
    layer.addChild(paint);
    const mid = sampleAt(geo, start + len / 2);
    const word = new Text({ text: 'PIT', style: { fontFamily: theme.font, fontSize: 22, fontWeight: '900', fill: 0xf5c518 } });
    word.anchor.set(0.5);
    word.alpha = 0.85;
    word.position.set(mid.x, mid.y);
    word.rotation = mid.angle + Math.PI / 2;
    layer.addChild(word);

    const sign = (d: number, text: string, color: number) => {
      const p = besideTrack(geo, d, side, TRACK_WIDTH / 2 + 92);
      const c = new Container();
      const t = new Text({ text, style: { fontFamily: theme.font, fontSize: 18, fontWeight: '900', fill: 0x111111 } });
      t.anchor.set(0.5);
      const w = t.width + 18;
      c.addChild(new Graphics().roundRect(-w / 2, -15, w, 30, 6).fill(color).stroke({ width: 3, color: 0x111111 }), t);
      c.position.set(p.x, p.y);
      layer.addChild(c);
    };
    sign(start + len / 2, 'PIT IN ➜', 0xf5c518);
    sign(pathDistanceOfSpace(geo, pit.exitSpace) + 20, 'PIT OUT', 0x2ec27e);
    return layer;
  }
}

/** Blend two colours: t = 0 gives a, t = 1 gives b. */
function mix(a: number, b: number, t: number): number {
  const ch = (c: number, shift: number) => (c >> shift) & 0xff;
  const m = (shift: number) => Math.round(ch(a, shift) + (ch(b, shift) - ch(a, shift)) * Math.min(1, t));
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
