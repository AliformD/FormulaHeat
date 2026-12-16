import { Container, Graphics } from 'pixi.js';
import { createRng, type Rng } from '../../engine/random';
import type { Scenery, TrackFile } from '../../engine/trackFile';
import { besideTrack, pathDistanceOfSpace, TRACK_WIDTH, type TrackGeometry } from './trackGeometry';
import { drawLot, drawParkedCar, fanColors, townLots } from './cityLots';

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

  // Keep the pit lane and garages clear of trees and buildings.
  if (file.pit) {
    let from = pathDistanceOfSpace(geo, file.pit.entryAfterSpace + 1);
    let to = pathDistanceOfSpace(geo, file.pit.exitSpace);
    if (to <= from) to += geo.length;
    for (let d = from; d <= to; d += 30) {
      const p = besideTrack(geo, d % geo.length, pitSide, TRACK_WIDTH / 2 + 90);
      placer.take(p.x, p.y, 62);
    }
  }

  // Grandstands: the ones the track file asks for, plus stands on the outside
  // of most corners and along the long straights, like a real circuit.
  const stands: { d: number; side: number; away: number; len: number }[] = [];
  for (const space of scenery.grandstands ?? []) {
    const i = Math.min(geo.spaces - 1, space);
    stands.push({ d: geo.spaceStarts[i] + geo.spaceLengths[i] / 2, side: -pitSide, away: TRACK_WIDTH / 2 + 86, len: geo.spaceLengths[i] + 2 });
  }
  let at = 0;
  file.segments.forEach((seg, k) => {
    const start = geo.pieceStarts[k];
    const len = geo.pieceLengths[k];
    if (seg.type === 'corner' && Math.abs(seg.turn) >= 30) {
      // Outside of the corner, behind the gravel and tyre wall.
      const outside = seg.turn > 0 ? -1 : 1;
      stands.push({ d: start + len / 2, side: outside, away: TRACK_WIDTH / 2 + (seg.speed <= 5 ? 118 : 84), len: Math.min(150, Math.max(70, len * 0.7)) });
    } else if (seg.type === 'straight' && seg.spaces >= 7 && k !== 0) {
      stands.push({ d: start + len * 0.5, side: -pitSide, away: TRACK_WIDTH / 2 + 80, len: Math.min(170, len * 0.45) });
    }
    at += seg.spaces;
  });
  stands.forEach((st, i) => {
    const p = besideTrack(geo, st.d, st.side, st.away);
    const r = st.len / 2;
    // Skip a stand that would sit on the track, the pits or another stand.
    if (!placer.free(p.x, p.y, Math.min(r, 34), st.away - 38)) return;
    placer.take(p.x, p.y, r);
    const stand = drawGrandstand(st.len, st.side > 0 ? 1 : -1, createRng(geo.spaces * 7 + i * 131), i);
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

  // City tracks: the blocks between the streets are filled with houses,
  // flats, shops, gas stations, hospitals, schools and parks.
  if (ground === 'city') {
    const step = 280;
    const size = step - 44 - 12;
    const cells: { x: number; y: number }[] = [];
    for (let x = Math.floor((world.x - 300) / step) * step + step / 2; x < world.x + world.width + 300; x += step) {
      for (let y = Math.floor((world.y - 300) / step) * step + step / 2; y < world.y + world.height + 300; y += step) {
        if (placer.free(x, y, size * 0.62, 60)) cells.push({ x, y });
      }
    }
    const kinds = townLots(cells.length, rng);
    cells.forEach((c, i) => {
      placer.take(c.x, c.y, size * 0.72);
      const lot = drawLot(kinds[i], size, rng);
      lot.position.set(c.x, c.y);
      layer.addChild(lot);
    });
  }

  // Other tracks get a small town in one empty spot near the circuit.
  if (ground !== 'city') {
    const town = findTownSpot(placer, geo, world);
    if (town) {
      const block = 150;
      const street = 30;
      const step = block + street;
      const n = Math.max(2, Math.min(4, Math.floor((town.r * 2) / step)));
      const half = (n * step) / 2;
      const roads = new Graphics();
      const color = ground === 'snow' ? 0x6f7882 : 0x2c3036;
      for (let k = 0; k <= n; k++) {
        const o = -half + k * step - street / 2;
        roads.rect(town.x - half - street, town.y + o, n * step + street, street).fill(color);
        roads.rect(town.x + o, town.y - half - street, street, n * step + street).fill(color);
        roads.rect(town.x - half - street, town.y + o + street / 2 - 1, n * step + street, 2).fill({ color: 0xffffff, alpha: 0.25 });
        roads.rect(town.x + o + street / 2 - 1, town.y - half - street, 2, n * step + street).fill({ color: 0xffffff, alpha: 0.25 });
      }
      const slots: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const x = town.x - half + i * step + step / 2;
          const y = town.y - half + j * step + step / 2;
          if (placer.free(x, y, block * 0.7, 70)) slots.push({ x, y });
        }
      }
      if (slots.length >= 3) {
        layer.addChild(roads);
        const kinds = townLots(slots.length, rng);
        slots.forEach((c, i) => {
          placer.take(c.x, c.y, block * 0.75);
          const lot = drawLot(kinds[i], block, rng);
          lot.position.set(c.x, c.y);
          layer.addChild(lot);
        });
      } else roads.destroy();
    }
  }

  // Extra buildings some tracks ask for (rooftops lined up with the track).
  const buildingCount = ground === 'city' ? 0 : (scenery.buildings ?? 0);
  const buildings = new Graphics();
  const roofs = [0x4a5059, 0x5d636d, 0x6e675c, 0x3e4652, 0x7a7f88, 0x58524a];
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
    for (let k = 0; k < 3; k++) b.rect(-w / 2 + 10 + rng.next() * (w - 34), -h / 2 + 10 + rng.next() * (h - 32), 14, 12).fill(0x9aa1ab);
    b.position.set(at.x, at.y);
    b.rotation = placer.nearestAngle(at.x, at.y);
    buildings.addChild(b);
  }
  layer.addChild(buildings);

  // Car parks (and a campsite on grass tracks): fans have to get here somehow.
  if (ground !== 'city') {
    for (let lot = 0; lot < 2; lot++) {
      const at = spot(170, 600, 130);
      if (!at) break;
      placer.take(at.x, at.y, 130);
      const p = drawCarPark(ground, rng);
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
  // Grass, forest and snow tracks get a lot more trees (forests around the circuit).
  const total = Math.round((scenery.trees ?? 0) * (ground === 'grass' || ground === 'snow' ? 2.2 : 1.3));
  let placed = 0;
  for (let clump = 0; placed < total && clump < total * 4; clump++) {
    const center = spot(120, clump % 3 === 0 ? 1500 : 900, 20);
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

/** The biggest empty spot near the track for a small town, or null. */
function findTownSpot(placer: Placer, geo: TrackGeometry, world: Box): { x: number; y: number; r: number } | null {
  const b = geo.bounds;
  let best: { x: number; y: number; r: number } | null = null;
  for (let x = b.minX - 500; x <= b.maxX + 500; x += 80) {
    for (let y = b.minY - 500; y <= b.maxY + 500; y += 80) {
      if (x < world.x - 200 || y < world.y - 200 || x > world.x + world.width + 200 || y > world.y + world.height + 200) continue;
      const d = placer.trackDistance(x, y);
      const r = Math.min(d - 140, 400);
      if (r < 190 || !placer.free(x, y, r * 0.6, 60)) continue;
      if (!best || r > best.r) best = { x, y, r };
    }
  }
  return best;
}

/** A grandstand: concrete steps, seats, fans in team colours, flags and a roof. */
function drawGrandstand(len: number, back: number, rng: Rng, index: number): Graphics {
  const g = new Graphics();
  const w = len;
  const depth = 54;
  const y0 = -depth / 2;
  // Shadow and concrete frame.
  g.rect(-w / 2 + 7, y0 + 7 * back, w, depth).fill({ color: 0x000000, alpha: 0.32 });
  g.rect(-w / 2, y0, w, depth).fill(0x4d545e);
  // Rows of seats, front (near the track) to back.
  const rows = 5;
  const rowH = (depth - 16) / rows;
  const seat = [0x2f6fb0, 0xd8342a, 0x3a3f47, 0x2e8b57][index % 4];
  for (let r = 0; r < rows; r++) {
    const y = back > 0 ? y0 + 3 + r * rowH : y0 + depth - 13 - (r + 1) * rowH;
    g.rect(-w / 2 + 3, y, w - 6, rowH - 2).fill(r % 2 ? seat : (seat & 0xfefefe) >> 1);
    // Fans: a shirt (team colour) and a head.
    for (let x = -w / 2 + 6; x < w / 2 - 4; x += 5.5) {
      if (rng.next() < 0.22) continue;
      const fy = y + rowH / 2 - 1;
      g.circle(x, fy, 2.2).fill(fanColors[Math.floor(rng.next() * fanColors.length)]);
      g.circle(x, fy - 1.4, 1.1).fill([0xf1c27d, 0xc68642, 0x8d5524, 0xffdbac][Math.floor(rng.next() * 4)]);
    }
  }
  // Flags waving at the front.
  for (let x = -w / 2 + 10; x < w / 2 - 6; x += 26) {
    const fy = back > 0 ? y0 + 2 : y0 + depth - 2;
    const c = fanColors[Math.floor(rng.next() * 10)];
    g.poly([x, fy, x + 9, fy - 3 * back, x, fy - 7 * back]).fill(c);
  }
  // Roof over the back rows, with pillars.
  const roofY = back > 0 ? y0 + depth - 14 : y0;
  g.rect(-w / 2 - 2, roofY, w + 4, 14).fill([0xff5a1f, 0x2f8cff, 0xf5c518, 0x2fbf71, 0xe9edf2][index % 5]);
  g.rect(-w / 2 - 2, roofY + (back > 0 ? 0 : 11), w + 4, 3).fill({ color: 0xffffff, alpha: 0.4 });
  for (let x = -w / 2 + 12; x < w / 2; x += 30) g.rect(x - 1, roofY + 3, 2, 8).fill({ color: 0x000000, alpha: 0.35 });
  // Big screen on long stands.
  if (w > 120) {
    const sy = back > 0 ? y0 + depth + 4 : y0 - 16;
    g.rect(-18, sy, 36, 12).fill(0x111418).stroke({ width: 1.5, color: 0x8c96a3 });
    g.rect(-15, sy + 2, 30, 8).fill({ color: 0x39d0ff, alpha: 0.6 });
  }
  return g;
}

/** A car park: lines, parked cars with windscreens, lamps, a hedge and a ticket booth. */
function drawCarPark(ground: Ground, rng: Rng): Graphics {
  const p = new Graphics();
  const carColors = [0xe63946, 0x2f8cff, 0xf1f1f1, 0x222222, 0xf5c518, 0x8d99ae, 0x2fbf71];
  // Hedge border.
  p.roundRect(-118, -78, 236, 156, 14).fill(ground === 'snow' ? 0x9fb0a6 : 0x2d6b36);
  p.roundRect(-110, -70, 220, 140, 10).fill(ground === 'snow' ? 0x8e98a3 : 0x4a4f57);
  // Driving lane down the middle and an entrance.
  p.rect(-110, -8, 220, 16).fill({ color: 0x000000, alpha: 0.12 });
  for (let x = -100; x < 100; x += 20) p.rect(x, -1, 10, 2).fill({ color: 0xf5c518, alpha: 0.7 });
  p.rect(98, -10, 20, 20).fill(ground === 'snow' ? 0x8e98a3 : 0x4a4f57);
  p.rect(84, -24, 12, 12).fill(0xd9dde2).stroke({ width: 1, color: 0x6d737c });
  for (const row of [-1, 1]) {
    for (let col = 0; col < 10; col++) {
      const x = -100 + col * 20;
      const y = row < 0 ? -64 : 12;
      p.rect(x, y, 1.5, 52).fill({ color: 0xffffff, alpha: 0.5 });
      for (const yy of [y + 13, y + 39]) if (rng.next() < 0.72) drawParkedCar(p, x + 10, yy, carColors[Math.floor(rng.next() * carColors.length)]);
    }
  }
  // Lamp posts with a soft glow.
  for (const [x, y] of [[-110, -70], [110, -70], [-110, 70], [110, 70], [0, -70], [0, 70]]) {
    p.circle(x, y, 10).fill({ color: 0xfff2b3, alpha: 0.15 });
    p.circle(x, y, 3).fill(0xfff2b3);
  }
  // A few fans walking to the track.
  for (let k = 0; k < 8; k++) p.circle(-100 + rng.next() * 200, -4 + rng.next() * 8, 2).fill(fanColors[Math.floor(rng.next() * fanColors.length)]);
  return p;
}
