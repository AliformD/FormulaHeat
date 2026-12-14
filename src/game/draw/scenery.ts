import { Container, Graphics } from 'pixi.js';
import { createRng, type Rng } from '../../engine/random';
import type { Scenery, TrackFile } from '../../engine/trackFile';
import { besideTrack, TRACK_WIDTH, type TrackGeometry } from './trackGeometry';

/**
 * Everything around the track that isn't the road: the ground, water,
 * gravel traps, tyre walls, grandstands, buildings, car parks and trees.
 *
 * It is all drawn from simple shapes and a seeded random number generator,
 * so the same track always looks the same.
 */

type Ground = NonNullable<Scenery['ground']>;

export const groundColors: Record<Ground, { ground: number; runoff: number; dark: number; light: number }> = {
  grass: { ground: 0x1f3a24, runoff: 0x2a4a2e, dark: 0x183020, light: 0x2d5233 },
  desert: { ground: 0x7a6238, runoff: 0x8a7246, dark: 0x5f4b2a, light: 0x9a8152 },
  snow: { ground: 0xc9d3dc, runoff: 0xdde4ea, dark: 0xa4b2c0, light: 0xeef3f7 },
  city: { ground: 0x2b2f35, runoff: 0x363b42, dark: 0x22262b, light: 0x3a4048 },
};

const SAND = 0xcdb68a;
const WATER = 0x1f5f8c;

type Box = { x: number; y: number; width: number; height: number };

/** Helps place things: how far a point is from the track, and what's already there. */
class Placer {
  private readonly taken: { x: number; y: number; r: number }[] = [];
  /** Extra "no go" test, e.g. water. */
  blocked: (x: number, y: number, r: number) => boolean = () => false;

  constructor(private readonly geo: TrackGeometry) {}

  /** Distance to the middle of the track (stops early once it's under `stopBelow`). */
  trackDistance(x: number, y: number, stopBelow = 0): number {
    let near = Infinity;
    const s = this.geo.samples;
    for (let i = 0; i < s.length; i += 4) {
      const d = Math.hypot(s[i].x - x, s[i].y - y);
      if (d < near) {
        near = d;
        if (near < stopBelow) break;
      }
    }
    return near;
  }

  /** Is there room for something of radius r here, at least `fromTrack` away from the track? */
  free(x: number, y: number, r: number, fromTrack: number): boolean {
    if (this.blocked(x, y, r)) return false;
    for (const t of this.taken) if (Math.hypot(t.x - x, t.y - y) < t.r + r) return false;
    return this.trackDistance(x, y, fromTrack + r) >= fromTrack + r;
  }

  take(x: number, y: number, r: number): void {
    this.taken.push({ x, y, r });
  }

  /** The track's angle nearest to a point (so buildings can line up with the street). */
  nearestAngle(x: number, y: number): number {
    let best = Infinity;
    let angle = 0;
    for (const p of this.geo.samples) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < best) {
        best = d;
        angle = p.angle;
      }
    }
    return angle;
  }
}

/** The ground under everything: base colour, texture, and water. */
export function drawBackdrop(file: TrackFile, geo: TrackGeometry, world: Box): { layer: Container; placer: Placer } {
  const scenery = file.scenery ?? {};
  const ground: Ground = scenery.ground ?? 'grass';
  const colors = groundColors[ground];
  const rng = createRng(geo.spaces * 131 + 7);
  const layer = new Container();
  const g = new Graphics();
  const big = { x: world.x - 2000, y: world.y - 2000, w: world.width + 4000, h: world.height + 4000 };
  g.rect(big.x, big.y, big.w, big.h).fill(colors.ground);

  // Soft light and dark patches so the ground isn't one flat colour.
  for (let i = 0; i < 70; i++) {
    const x = world.x - 400 + rng.next() * (world.width + 800);
    const y = world.y - 400 + rng.next() * (world.height + 800);
    const r = 80 + rng.next() * 220;
    g.circle(x, y, r).fill({ color: rng.next() < 0.5 ? colors.dark : colors.light, alpha: 0.12 + rng.next() * 0.1 });
  }

  if (ground === 'grass') {
    // Mowing stripes.
    for (let x = big.x; x < big.x + big.w; x += 90) g.rect(x, big.y, 45, big.h).fill({ color: colors.dark, alpha: 0.16 });
  } else if (ground === 'desert') {
    // Wind ripples in the sand.
    for (let i = 0; i < 160; i++) {
      const x = world.x - 300 + rng.next() * (world.width + 600);
      const y = world.y - 300 + rng.next() * (world.height + 600);
      const len = 60 + rng.next() * 140;
      g.moveTo(x, y);
      for (let k = 1; k <= 8; k++) g.lineTo(x + (len * k) / 8, y + Math.sin(k * 0.9) * 6);
      g.stroke({ width: 3, color: colors.light, alpha: 0.35 });
    }
    // Rocks.
    for (let i = 0; i < 40; i++) {
      const x = world.x + rng.next() * world.width;
      const y = world.y + rng.next() * world.height;
      const r = 5 + rng.next() * 12;
      g.circle(x + 3, y + 3, r).fill({ color: 0x000000, alpha: 0.2 });
      g.circle(x, y, r).fill(0x6b5a44);
      g.circle(x - r * 0.3, y - r * 0.3, r * 0.5).fill({ color: 0x8c7860, alpha: 0.8 });
    }
  } else if (ground === 'snow') {
    // Drifts (blue-grey shadows) and sparkles.
    for (let i = 0; i < 50; i++) {
      const x = world.x + rng.next() * world.width;
      const y = world.y + rng.next() * world.height;
      g.ellipse(x, y, 60 + rng.next() * 120, 18 + rng.next() * 20).fill({ color: 0x8fa3b8, alpha: 0.18 });
    }
    for (let i = 0; i < 300; i++) {
      g.circle(world.x + rng.next() * world.width, world.y + rng.next() * world.height, 1.5).fill({ color: 0xffffff, alpha: 0.9 });
    }
  } else {
    // City: a grid of streets with pavements.
    const step = 280;
    for (let x = Math.floor(big.x / step) * step; x < big.x + big.w; x += step) {
      g.rect(x - 22, big.y, 44, big.h).fill(0x1d2025);
      g.rect(x - 1, big.y, 2, big.h).fill({ color: 0x8a8f96, alpha: 0.25 });
    }
    for (let y = Math.floor(big.y / step) * step; y < big.y + big.h; y += step) {
      g.rect(big.x, y - 22, big.w, 44).fill(0x1d2025);
      g.rect(big.x, y - 1, big.w, 2).fill({ color: 0x8a8f96, alpha: 0.25 });
    }
  }
  layer.addChild(g);

  const placer = new Placer(geo);
  const b = geo.bounds;
  const water = scenery.water;
  if (water === 'lake') {
    // Find the biggest empty spot near the track.
    let best = { x: 0, y: 0, d: 0 };
    for (let x = b.minX - 200; x <= b.maxX + 200; x += 60) {
      for (let y = b.minY - 200; y <= b.maxY + 200; y += 60) {
        const d = placer.trackDistance(x, y);
        if (d > best.d) best = { x, y, d };
      }
    }
    const r = Math.min(best.d - 150, 340);
    if (r > 80) {
      const lake = new Graphics();
      const blob = (scale: number) => {
        const pts: number[] = [];
        for (let k = 0; k < 48; k++) {
          const a = (k / 48) * Math.PI * 2;
          const rr = r * scale * (1 + 0.13 * Math.sin(3 * a + 1.3) + 0.07 * Math.sin(5 * a + 0.4));
          pts.push(best.x + Math.cos(a) * rr * 1.25, best.y + Math.sin(a) * rr * 0.85);
        }
        return pts;
      };
      lake.poly(blob(1.12)).fill(0x5a6b46);
      lake.poly(blob(1.0)).fill(WATER);
      lake.poly(blob(0.6)).fill({ color: 0x174a6e, alpha: 0.8 });
      for (let k = 0; k < 10; k++) {
        const x = best.x + (rng.next() - 0.5) * r * 1.4;
        const y = best.y + (rng.next() - 0.5) * r * 0.8;
        lake.moveTo(x, y).lineTo(x + 26, y).stroke({ width: 2, color: 0xffffff, alpha: 0.25 });
      }
      layer.addChild(lake);
      const cx = best.x;
      const cy = best.y;
      placer.blocked = (x, y, rad) => ((x - cx) / (r * 1.3 + rad + 20)) ** 2 + ((y - cy) / (r * 0.95 + rad + 20)) ** 2 < 1;
    }
  } else if (water?.startsWith('sea-')) {
    const side = water.slice(4) as 'north' | 'south' | 'east' | 'west';
    const vertical = side === 'north' || side === 'south';
    const dir = side === 'south' || side === 'east' ? 1 : -1;
    const edge = (vertical ? (dir > 0 ? b.maxY : b.minY) : dir > 0 ? b.maxX : b.minX) + dir * 170;
    const from = vertical ? world.x - 2000 : world.y - 2000;
    const to = vertical ? world.x + world.width + 2000 : world.y + world.height + 2000;
    const at = (t: number, out: number): [number, number] => {
      const wave = 22 * Math.sin(t / 230) + 10 * Math.sin(t / 97);
      return vertical ? [t, edge + dir * (out + wave)] : [edge + dir * (out + wave), t];
    };
    const band = (inner: number, outer: number) => {
      const pts: number[] = [];
      for (let t = from; t <= to; t += 40) pts.push(...at(t, inner));
      for (let t = to; t >= from; t -= 40) pts.push(...at(t, outer));
      return pts;
    };
    const sea = new Graphics();
    sea.poly(band(-60, 3000)).fill(SAND);
    sea.poly(band(0, 3000)).fill(WATER);
    sea.poly(band(140, 3000)).fill({ color: 0x174a6e, alpha: 0.7 });
    // Foam along the beach and a few waves.
    for (let t = from; t < to; t += 40) {
      const [x1, y1] = at(t, 4);
      const [x2, y2] = at(t + 40, 4);
      sea.moveTo(x1, y1).lineTo(x2, y2);
    }
    sea.stroke({ width: 5, color: 0xffffff, alpha: 0.55 });
    for (let k = 0; k < 40; k++) {
      const t = from + rng.next() * (to - from);
      const [x, y] = at(t, 40 + rng.next() * 500);
      if (vertical) sea.moveTo(x, y).lineTo(x + 30, y);
      else sea.moveTo(x, y).lineTo(x, y + 30);
      sea.stroke({ width: 2, color: 0xffffff, alpha: 0.25 });
    }
    // Some boats.
    for (let k = 0; k < 8; k++) {
      const t = (vertical ? b.minX : b.minY) + rng.next() * (vertical ? b.maxX - b.minX : b.maxY - b.minY);
      const [x, y] = at(t, 90 + rng.next() * 260);
      const boat = new Graphics();
      boat.ellipse(0, 0, 18, 7).fill(0xf4f4f4).stroke({ width: 1.5, color: 0x9aa5b1 });
      boat.rect(-6, -3, 9, 6).fill(0x3d7fd1);
      boat.position.set(x, y);
      boat.rotation = vertical ? 0 : Math.PI / 2;
      sea.addChild(boat);
    }
    layer.addChild(sea);
    placer.blocked = (x, y, rad) => ((vertical ? y : x) - (edge - dir * 70)) * dir > -rad;
  }
  return { layer, placer };
}

/** Gravel traps and tyre walls on the outside of slower corners. Drawn on top of the run-off. */
export function drawCornerRunoff(file: TrackFile, geo: TrackGeometry): Graphics {
  const ground: Ground = file.scenery?.ground ?? 'grass';
  const g = new Graphics();
  const rng = createRng(geo.spaces * 17 + 1);
  let space = 0;
  for (const seg of file.segments) {
    if (seg.type === 'corner' && seg.speed <= 5) {
      const side = seg.turn > 0 ? -1 : 1;
      const last = Math.min(geo.spaces - 1, space + seg.spaces - 1);
      const from = geo.spaceStarts[space] - 20;
      const to = geo.spaceStarts[last] + geo.spaceLengths[last] + 50;
      const steps = Math.max(4, Math.ceil((to - from) / 8));
      const path = (away: number) => {
        for (let k = 0; k <= steps; k++) {
          const p = besideTrack(geo, from + ((to - from) * k) / steps, side, away);
          if (k === 0) g.moveTo(p.x, p.y);
          else g.lineTo(p.x, p.y);
        }
      };
      if (ground !== 'city') {
        // Gravel trap with a few darker stones.
        path(TRACK_WIDTH / 2 + 26);
        g.stroke({ width: 40, color: ground === 'snow' ? 0xb8b0a0 : SAND, cap: 'round', join: 'round' });
        for (let k = 0; k < steps * 3; k++) {
          const p = besideTrack(geo, from + rng.next() * (to - from), side, TRACK_WIDTH / 2 + 8 + rng.next() * 36);
          g.circle(p.x, p.y, 1.6).fill({ color: 0x7d6c4e, alpha: 0.7 });
        }
      }
      // Tyre wall (or a concrete wall in the city).
      if (ground === 'city') {
        path(TRACK_WIDTH / 2 + 30);
        g.stroke({ width: 7, color: 0xc4c9d0, cap: 'round', join: 'round' });
        path(TRACK_WIDTH / 2 + 30);
        g.stroke({ width: 2, color: 0x7d838c, cap: 'round', join: 'round' });
      } else {
        const len = to - from;
        const n = Math.floor(len / 9);
        for (let k = 0; k <= n; k++) {
          const p = besideTrack(geo, from + (len * k) / n, side, TRACK_WIDTH / 2 + 52);
          g.circle(p.x, p.y, 4.6).fill(0x1b1d21);
          g.circle(p.x, p.y, 2.4).fill(k % 6 < 3 ? 0xe63946 : 0xf1f1f1);
        }
      }
    }
    space += seg.spaces;
  }
  return g;
}

/** Grandstands, buildings, car parks, tents and trees. */
export function drawSurroundings(file: TrackFile, geo: TrackGeometry, world: Box, placer: Placer): Container {
  const scenery = file.scenery ?? {};
  const ground: Ground = scenery.ground ?? 'grass';
  const layer = new Container();
  const rng = createRng(geo.spaces * 97 + 3);
  const pitSide = file.pit?.side === 'left' ? -1 : 1;

  // Grandstands on the far side from the pits, with a coloured roof.
  const roofColors = [0xff5a1f, 0x2f8cff, 0xf5c518, 0x2fbf71];
  (scenery.grandstands ?? []).forEach((space, i) => {
    const d = geo.spaceStarts[Math.min(geo.spaces - 1, space)] + geo.spaceLengths[Math.min(geo.spaces - 1, space)] / 2;
    const p = besideTrack(geo, d, -pitSide, TRACK_WIDTH / 2 + 86);
    placer.take(p.x, p.y, 40);
    const stand = new Graphics();
    const w = geo.spaceLengths[Math.min(geo.spaces - 1, space)] + 2;
    stand.rect(-w / 2 + 6, -24, w, 54).fill({ color: 0x000000, alpha: 0.3 });
    stand.rect(-w / 2, -26, w, 50).fill(0x59606b);
    for (let row = 0; row < 4; row++) stand.rect(-w / 2 + 2, -18 + row * 10, w - 4, 6).fill(row % 2 ? 0x7a8390 : 0x8f99a6);
    const fans = createRng(space * 31);
    for (let k = 0; k < 22; k++) {
      stand.circle(-w / 2 + 3 + fans.next() * (w - 6), -18 + fans.next() * 38, 1.8).fill([0xff5a1f, 0x2f8cff, 0xf5c518, 0xffffff][k % 4]);
    }
    // Roof over the back rows (away from the track).
    const back = -pitSide > 0 ? 1 : -1;
    stand.rect(-w / 2, back > 0 ? 14 : -30, w, 16).fill(roofColors[i % roofColors.length]);
    stand.rect(-w / 2, back > 0 ? 14 : -30, w, 3).fill({ color: 0xffffff, alpha: 0.35 });
    stand.position.set(p.x, p.y);
    stand.rotation = p.angle;
    layer.addChild(stand);
  });

  const spot = (min: number, max: number, r: number): { x: number; y: number } | null => {
    for (let tries = 0; tries < 60; tries++) {
      const x = world.x - 200 + rng.next() * (world.width + 400);
      const y = world.y - 200 + rng.next() * (world.height + 400);
      if (!placer.free(x, y, r, min)) continue;
      if (placer.trackDistance(x, y) > max) continue;
      return { x, y };
    }
    return null;
  };

  // Buildings: city tracks get a skyline of rooftops.
  const buildingCount = scenery.buildings ?? (ground === 'city' ? 30 : 0);
  const buildings = new Graphics();
  const roofs = [0x4a5059, 0x5d636d, 0x6e675c, 0x3e4652, 0x7a7f88, 0x58524a];
  const neon = [0xff3fa4, 0x39d0ff, 0xb46bff, 0xf5c518];
  for (let i = 0; i < buildingCount; i++) {
    const w = 60 + rng.next() * 110;
    const h = 50 + rng.next() * 90;
    const r = Math.hypot(w, h) / 2;
    const at = spot(110, 650, r);
    if (!at) continue;
    placer.take(at.x, at.y, r);
    const b = new Graphics();
    const tall = 6 + rng.next() * 14;
    b.rect(-w / 2 + tall, -h / 2 + tall, w, h).fill({ color: 0x000000, alpha: 0.35 });
    b.rect(-w / 2, -h / 2, w, h).fill(roofs[Math.floor(rng.next() * roofs.length)]);
    b.rect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10).stroke({ width: 2, color: 0xffffff, alpha: 0.12 });
    const kind = rng.next();
    if (kind < 0.15 && w > 100 && h > 90) {
      // Helipad.
      b.circle(0, 0, 26).fill(0x2f343b).stroke({ width: 3, color: 0xf5c518 });
      b.rect(-9, -12, 4, 24).fill(0xffffff);
      b.rect(5, -12, 4, 24).fill(0xffffff);
      b.rect(-9, -2, 18, 4).fill(0xffffff);
    } else if (kind < 0.35) {
      // Roof garden.
      b.rect(-w / 4, -h / 4, w / 2, h / 2).fill(0x3d7a45);
      b.circle(-w / 8, 0, 7).fill(0x4f9a52);
      b.circle(w / 8, -h / 10, 6).fill(0x4f9a52);
    } else {
      // Air-con boxes.
      for (let k = 0; k < 3; k++) b.rect(-w / 2 + 10 + rng.next() * (w - 34), -h / 2 + 10 + rng.next() * (h - 32), 14, 12).fill(0x9aa1ab);
    }
    if (ground === 'city' && rng.next() < 0.35) {
      b.rect(-w / 2, -h / 2, w, h).stroke({ width: 3, color: neon[Math.floor(rng.next() * neon.length)], alpha: 0.85 });
    }
    b.position.set(at.x, at.y);
    b.rotation = placer.nearestAngle(at.x, at.y);
    buildings.addChild(b);
  }
  layer.addChild(buildings);

  // Car parks (and a campsite on grass tracks): fans have to get here somehow.
  if (ground !== 'city') {
    const carColors = [0xe63946, 0x2f8cff, 0xf1f1f1, 0x222222, 0xf5c518, 0x8d99ae, 0x2fbf71];
    for (let lot = 0; lot < 2; lot++) {
      const at = spot(170, 600, 130);
      if (!at) break;
      placer.take(at.x, at.y, 130);
      const p = new Graphics();
      p.roundRect(-110, -70, 220, 140, 10).fill(ground === 'snow' ? 0x8e98a3 : 0x4a4f57);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 10; col++) {
          const x = -100 + col * 20;
          const y = -60 + row * 44;
          p.rect(x, y, 1.5, 34).fill({ color: 0xffffff, alpha: 0.5 });
          if (rng.next() < 0.7) p.roundRect(x + 4, y + 5, 12, 24, 3).fill(carColors[Math.floor(rng.next() * carColors.length)]);
        }
      }
      p.position.set(at.x, at.y);
      p.rotation = placer.nearestAngle(at.x, at.y);
      layer.addChild(p);
    }
    if (ground === 'grass') {
      const at = spot(170, 700, 110);
      if (at) {
        placer.take(at.x, at.y, 110);
        const camp = new Graphics();
        const tents = [0xff5a1f, 0x2f8cff, 0xf5c518, 0x2fbf71, 0xe63946, 0xb46bff];
        for (let k = 0; k < 16; k++) {
          const x = at.x + (rng.next() - 0.5) * 180;
          const y = at.y + (rng.next() - 0.5) * 140;
          const c = tents[Math.floor(rng.next() * tents.length)];
          camp.rect(x + 3, y + 3, 20, 16).fill({ color: 0x000000, alpha: 0.25 });
          camp.rect(x, y, 20, 16).fill(c);
          camp.rect(x, y, 10, 16).fill({ color: 0x000000, alpha: 0.18 });
        }
        layer.addChild(camp);
      }
    }
  }

  // Trees, in little clumps.
  const style = scenery.treeStyle ?? (ground === 'desert' ? 'palm' : ground === 'snow' ? 'pine' : 'leafy');
  const trees = new Graphics();
  const total = scenery.trees ?? 0;
  let placed = 0;
  for (let clump = 0; placed < total && clump < total * 4; clump++) {
    const center = spot(120, 900, 20);
    if (!center) continue;
    const size = 1 + Math.floor(rng.next() * 4);
    for (let k = 0; k < size && placed < total; k++) {
      const x = center.x + (k === 0 ? 0 : (rng.next() - 0.5) * 70);
      const y = center.y + (k === 0 ? 0 : (rng.next() - 0.5) * 70);
      const r = 11 + rng.next() * 12;
      if (k > 0 && !placer.free(x, y, r, 115)) continue;
      placer.take(x, y, r * 0.8);
      drawTree(trees, style, x, y, r, rng, ground === 'snow');
      placed++;
    }
  }
  layer.addChild(trees);
  return layer;
}

function drawTree(g: Graphics, style: NonNullable<Scenery['treeStyle']>, x: number, y: number, r: number, rng: Rng, snowy: boolean): void {
  g.circle(x + 5, y + 6, r).fill({ color: 0x000000, alpha: 0.25 });
  if (style === 'pine') {
    // A star of dark needles, layered.
    for (const [scale, color] of [[1, 0x2a6340], [0.7, 0x367a50], [0.4, 0x4a8f62]] as const) {
      const pts: number[] = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const rr = r * scale * (k % 2 ? 0.6 : 1);
        pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.poly(pts).fill(color);
    }
    if (snowy) for (let k = 0; k < 4; k++) g.circle(x + (rng.next() - 0.5) * r, y + (rng.next() - 0.5) * r, r * 0.18).fill({ color: 0xffffff, alpha: 0.85 });
  } else if (style === 'palm') {
    g.circle(x, y, 3).fill(0x6b4f2e);
    const turn = rng.next() * Math.PI;
    for (let k = 0; k < 7; k++) {
      const a = turn + (k / 7) * Math.PI * 2;
      const tip = { x: x + Math.cos(a) * r * 1.2, y: y + Math.sin(a) * r * 1.2 };
      const side = { x: -Math.sin(a) * r * 0.22, y: Math.cos(a) * r * 0.22 };
      const mid = { x: x + Math.cos(a) * r * 0.55, y: y + Math.sin(a) * r * 0.55 };
      g.poly([x, y, mid.x + side.x, mid.y + side.y, tip.x, tip.y, mid.x - side.x, mid.y - side.y]).fill(k % 2 ? 0x3f8a3c : 0x4fa24a);
    }
    g.circle(x, y, 3.5).fill(0x7a5a33);
  } else {
    const [dark, mid, light] = style === 'blossom' ? [0xc2577f, 0xe58fb0, 0xffd0e2] : [0x245c2e, 0x2d6b36, 0x4f9a52];
    g.circle(x, y, r).fill(dark);
    g.circle(x - r * 0.25, y - r * 0.2, r * 0.75).fill(mid);
    g.circle(x - r * 0.35, y - r * 0.35, r * 0.4).fill({ color: light, alpha: 0.8 });
  }
}
