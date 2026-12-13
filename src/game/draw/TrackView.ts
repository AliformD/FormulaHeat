import { Container, Graphics, Text } from 'pixi.js';
import { createRng } from '../../engine/random';
import { trackDataFromFile, type TrackFile } from '../../engine/trackFile';
import type { TrackData } from '../../engine/track';
import { theme } from '../theme';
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

const groundColors = {
  grass: { ground: 0x1f3a24, runoff: 0x2a4a2e, dark: 0x183020 },
  desert: { ground: 0x6b5634, runoff: 0x7d6740, dark: 0x5a4829 },
  snow: { ground: 0xc9d3dc, runoff: 0xdde4ea, dark: 0xaab6c1 },
  city: { ground: 0x2b2f35, runoff: 0x363b42, dark: 0x22262b },
};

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

  constructor(file: TrackFile) {
    super();
    this.file = file;
    this.data = trackDataFromFile(file);
    this.geometry = buildGeometry(file);
    const colors = groundColors[file.scenery?.ground ?? 'grass'];

    this.addChild(this.drawGround(colors));
    this.addChild(this.drawPitLane());
    this.addChild(this.drawRoad(colors));
    this.addChild(this.drawKerbs());
    this.addChild(this.drawMarkings());
    this.addChild(this.drawCorners());
    this.addChild(this.drawStartFinish());
    this.addChild(this.drawScenery());
    this.addChild(this.wetLayer, this.drawSectorSigns());
    this.addChild(this.carLayer, this.effectLayer, this.overlayLayer);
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

  private drawGround(colors: (typeof groundColors)['grass']): Graphics {
    const b = this.worldBounds;
    const g = new Graphics();
    g.rect(b.x - 2000, b.y - 2000, b.width + 4000, b.height + 4000).fill(colors.ground);
    // Mowing stripes, for a bit of texture.
    const rng = createRng(11);
    for (let x = b.x - 2000; x < b.x + b.width + 2000; x += 90) {
      g.rect(x, b.y - 2000, 45, b.height + 4000).fill({ color: colors.dark, alpha: 0.18 + rng.next() * 0.05 });
    }
    return g;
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
    const grid = new Graphics();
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

    // Pit boxes and the garage building along the straight part.
    const boxes = new Graphics();
    const building = new Graphics();
    const midFrom = from + ramp * 1.5;
    const midTo = to - ramp * 1.5;
    for (let d = midFrom; d < midTo; d += 34) {
      const p = besideTrack(geo, d, side, away + 22);
      const b = new Graphics().rect(-14, -5, 28, 10).fill({ color: 0xffffff, alpha: 0.5 });
      b.position.set(p.x, p.y);
      b.rotation = p.angle;
      boxes.addChild(b);
      const q = besideTrack(geo, d, side, away + 52);
      const r = new Graphics().rect(-17, -16, 34, 32).fill(0x4a5059).stroke({ width: 2, color: 0x2b3036 });
      r.position.set(q.x, q.y);
      r.rotation = q.angle;
      building.addChild(r);
    }
    layer.addChild(boxes, building);
    return layer;
  }

  private drawScenery(): Container {
    const layer = new Container();
    const geo = this.geometry;
    const scenery = this.file.scenery ?? {};
    const pitSide = this.file.pit?.side === 'left' ? -1 : 1;

    // Grandstands on the far side from the pits.
    for (const space of scenery.grandstands ?? []) {
      const d = pathDistanceOfSpace(geo, space + 0.5);
      const p = besideTrack(geo, d, -pitSide, TRACK_WIDTH / 2 + 80);
      const stand = new Graphics();
      stand.rect(-28, -22, 56, 44).fill(0x59606b);
      for (let row = 0; row < 4; row++) stand.rect(-26, -20 + row * 11, 52, 6).fill(row % 2 ? 0x7a8390 : 0x8f99a6);
      // Little dots for fans.
      const rng = createRng(space * 31);
      for (let k = 0; k < 18; k++) {
        stand.circle(-24 + rng.next() * 48, -18 + rng.next() * 38, 1.8).fill([0xff5a1f, 0x2f8cff, 0xf5c518, 0xffffff][k % 4]);
      }
      stand.position.set(p.x, p.y);
      stand.rotation = p.angle;
      layer.addChild(stand);
    }

    // Trees: random spots, but not on or near the track.
    const rng = createRng(this.data.spaces * 97 + 3);
    const b = this.worldBounds;
    const trees = new Graphics();
    let placed = 0;
    for (let tries = 0; tries < (scenery.trees ?? 0) * 20 && placed < (scenery.trees ?? 0); tries++) {
      const x = b.x + rng.next() * b.width;
      const y = b.y + rng.next() * b.height;
      let near = Infinity;
      for (let i = 0; i < geo.samples.length; i += 6) {
        near = Math.min(near, Math.hypot(geo.samples[i].x - x, geo.samples[i].y - y));
        if (near < 150) break;
      }
      if (near < 150) continue;
      const r = 12 + rng.next() * 12;
      trees.circle(x + 4, y + 5, r).fill({ color: 0x000000, alpha: 0.25 });
      trees.circle(x, y, r).fill(scenery.ground === 'snow' ? 0x2f5a3f : 0x2d6b36);
      trees.circle(x - r * 0.3, y - r * 0.3, r * 0.55).fill({ color: 0x4f9a52, alpha: 0.6 });
      placed++;
    }
    layer.addChild(trees);
    return layer;
  }
}
