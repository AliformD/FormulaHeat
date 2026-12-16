import { Graphics } from 'pixi.js';
import type { Rng } from '../../engine/random';
import { carColors } from '../theme';

/**
 * City blocks seen from above: houses, flats, shops, a gas station, a
 * hospital, a school and parks. Each function draws one square block of
 * size `s` centred on (0, 0). Only simple shapes, so it is cheap to draw.
 */

export type LotKind = 'houses' | 'flats' | 'shops' | 'gas' | 'hospital' | 'school' | 'park';

const PAVEMENT = 0x8a8f96;
const CONCRETE = 0x6d737c;
const GRASS = 0x3d7a45;
const GRASS_LIGHT = 0x4f9a52;
const SHADOW = { color: 0x000000, alpha: 0.32 };

const roofTones = [0x9b4a3c, 0x6e675c, 0x5d636d, 0x7a5c48, 0x4a5059, 0x8c6d4f];
const carTones = [0xe63946, 0x2f8cff, 0xf1f1f1, 0x222222, 0xf5c518, 0x8d99ae, 0x2fbf71];

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng.next() * list.length)];
}

/** A little car seen from above (with a windscreen). */
export function drawParkedCar(g: Graphics, x: number, y: number, color: number, vertical = true): void {
  if (vertical) {
    g.roundRect(x - 6, y - 11, 12, 22, 3).fill(color);
    g.roundRect(x - 4.5, y - 7, 9, 5, 1.5).fill({ color: 0x1b2633, alpha: 0.85 });
    g.roundRect(x - 4.5, y + 5, 9, 3, 1).fill({ color: 0x1b2633, alpha: 0.6 });
  } else {
    g.roundRect(x - 11, y - 6, 22, 12, 3).fill(color);
    g.roundRect(x + 2, y - 4.5, 5, 9, 1.5).fill({ color: 0x1b2633, alpha: 0.85 });
    g.roundRect(x - 8, y - 4.5, 3, 9, 1).fill({ color: 0x1b2633, alpha: 0.6 });
  }
}

/** A round tree from above. */
function tree(g: Graphics, x: number, y: number, r: number): void {
  g.circle(x + 3, y + 4, r).fill({ color: 0x000000, alpha: 0.25 });
  g.circle(x, y, r).fill(0x2d6b36);
  g.circle(x - r * 0.3, y - r * 0.3, r * 0.55).fill({ color: GRASS_LIGHT, alpha: 0.9 });
}

/** A flat roof block with a shadow and some air-con boxes. */
function roof(g: Graphics, x: number, y: number, w: number, h: number, color: number, rng: Rng, height = 10): void {
  g.rect(x + height, y + height, w, h).fill(SHADOW);
  g.rect(x, y, w, h).fill(color);
  g.rect(x + 4, y + 4, w - 8, h - 8).stroke({ width: 2, color: 0xffffff, alpha: 0.12 });
  for (let k = 0; k < Math.floor((w * h) / 2500); k++) g.rect(x + 8 + rng.next() * (w - 26), y + 8 + rng.next() * (h - 24), 12, 10).fill(0x9aa1ab);
}

/** A house with a pitched roof (two halves, light and dark). */
function house(g: Graphics, x: number, y: number, w: number, h: number, color: number): void {
  g.rect(x + 5, y + 5, w, h).fill(SHADOW);
  g.rect(x, y, w, h / 2).fill(color);
  g.rect(x, y + h / 2, w, h / 2).fill({ color: 0x000000, alpha: 0.25 });
  g.rect(x, y + h / 2, w, h / 2).fill({ color, alpha: 0.75 });
  g.rect(x, y + h / 2 - 1, w, 2).fill({ color: 0xffffff, alpha: 0.25 });
}

export function drawLot(kind: LotKind, s: number, rng: Rng): Graphics {
  const g = new Graphics();
  const h = s / 2;
  // Pavement edge around every block.
  g.rect(-h, -h, s, s).fill(PAVEMENT);
  switch (kind) {
    case 'houses': {
      g.rect(-h + 6, -h + 6, s - 12, s - 12).fill(GRASS);
      const n = s > 150 ? 3 : 2;
      const cell = (s - 12) / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const x = -h + 6 + i * cell;
          const y = -h + 6 + j * cell;
          // Garden fence, house, driveway, and sometimes a pool.
          g.rect(x + 1, y + 1, cell - 2, cell - 2).stroke({ width: 1, color: 0xd8d2c0, alpha: 0.4 });
          house(g, x + cell * 0.18, y + cell * 0.18, cell * 0.5, cell * 0.42, pick(rng, roofTones));
          g.rect(x + cell * 0.72, y + cell * 0.18, cell * 0.14, cell * 0.7).fill(0x9a9ea5);
          if (rng.next() < 0.6) drawParkedCar(g, x + cell * 0.79, y + cell * 0.62, pick(rng, carTones));
          if (rng.next() < 0.3) g.roundRect(x + cell * 0.2, y + cell * 0.68, cell * 0.36, cell * 0.2, 4).fill(0x4fc3f7);
          else tree(g, x + cell * 0.3, y + cell * 0.78, 6);
        }
      }
      break;
    }
    case 'flats': {
      roof(g, -h + 10, -h + 10, s - 20, s * 0.42, pick(rng, roofTones), rng, 16);
      roof(g, -h + 10, h - 10 - s * 0.34, s * 0.55, s * 0.34, pick(rng, roofTones), rng, 14);
      g.rect(h - 10 - s * 0.32, h - 10 - s * 0.34, s * 0.32, s * 0.34).fill(GRASS);
      tree(g, h - 10 - s * 0.16, h - 10 - s * 0.17, 10);
      break;
    }
    case 'shops': {
      // A supermarket with a car park in front.
      g.rect(-h + 6, -h + 6, s - 12, s - 12).fill(0x4a4f57);
      roof(g, -h + 10, -h + 10, s - 20, s * 0.38, 0xb8bec6, rng, 8);
      g.rect(-h + 10, -h + 10 + s * 0.38 - 6, s - 20, 6).fill(pick(rng, [0xe63946, 0x2f8cff, 0x2ec27e, 0xff9f1c]));
      for (let x = -h + 18; x < h - 18; x += 16) {
        for (const y of [-h + s * 0.58, -h + s * 0.8]) {
          g.rect(x - 1, y - 12, 1.5, 24).fill({ color: 0xffffff, alpha: 0.45 });
          if (rng.next() < 0.6) drawParkedCar(g, x + 7, y, pick(rng, carTones));
        }
      }
      break;
    }
    case 'gas': {
      // Concrete forecourt, a canopy over the pumps, a little shop and a price sign.
      g.rect(-h + 6, -h + 6, s - 12, s - 12).fill(CONCRETE);
      g.rect(-h + 6, -h + 6, s - 12, 3).fill({ color: 0xffffff, alpha: 0.3 });
      const cw = s * 0.62;
      const ch = s * 0.34;
      const cx = -h + 16;
      const cy = -h + 22;
      for (let k = 0; k < 4; k++) {
        const px = cx + (cw / 5) * (k + 1);
        g.roundRect(px - 4, cy + ch / 2 - 7, 8, 14, 2).fill(0xd9dde2);
        if (k % 2 === 0) drawParkedCar(g, px + 12, cy + ch / 2, pick(rng, carTones));
      }
      // Canopy (see-through so the pumps show).
      g.rect(cx + 8, cy + 8, cw, ch).fill({ color: 0x000000, alpha: 0.2 });
      g.rect(cx, cy, cw, ch).fill({ color: 0xf4f4f4, alpha: 0.82 });
      const stripe = pick(rng, [0xe63946, 0x2ec27e, 0x2f8cff, 0xf5c518]);
      g.rect(cx, cy, cw, 7).fill(stripe);
      g.rect(cx, cy + ch - 7, cw, 7).fill(stripe);
      // The shop and a car wash.
      roof(g, -h + 14, h - 14 - s * 0.28, s * 0.42, s * 0.28, 0x8a8f96, rng, 8);
      g.rect(h - 14 - s * 0.28, h - 14 - s * 0.36, s * 0.28, s * 0.36).fill(0x4fa3d1).stroke({ width: 2, color: 0xffffff, alpha: 0.4 });
      // Price sign on a pole.
      g.rect(h - 22, -h + 12, 12, 26).fill(stripe).stroke({ width: 1.5, color: 0xffffff });
      break;
    }
    case 'hospital': {
      g.rect(-h + 6, -h + 6, s - 12, s - 12).fill(0x9aa1ab);
      // An H-shaped white building with a red cross on the roof.
      const w = s * 0.7;
      const x0 = -w / 2;
      const y0 = -h + 14;
      const wing = w * 0.26;
      const tall = s * 0.55;
      for (const [x, y, ww, hh] of [[x0, y0, wing, tall], [x0 + w - wing, y0, wing, tall], [x0, y0 + tall * 0.36, w, tall * 0.28]] as const) {
        g.rect(x + 14, y + 14, ww, hh).fill(SHADOW);
      }
      for (const [x, y, ww, hh] of [[x0, y0, wing, tall], [x0 + w - wing, y0, wing, tall], [x0, y0 + tall * 0.36, w, tall * 0.28]] as const) {
        g.rect(x, y, ww, hh).fill(0xf2f4f7);
      }
      g.rect(-5, y0 + tall * 0.5 - 15, 10, 30).fill(0xe63946);
      g.rect(-15, y0 + tall * 0.5 - 5, 30, 10).fill(0xe63946);
      // Helipad on one wing.
      const hx = x0 + wing / 2;
      const hy = y0 + tall * 0.17;
      g.circle(hx, hy, Math.min(14, wing * 0.4)).fill(0x2f343b).stroke({ width: 2, color: 0xf5c518 });
      // Ambulances by the door.
      for (let k = 0; k < 2; k++) {
        const ax = -16 + k * 30;
        const ay = h - 26;
        g.roundRect(ax - 8, ay - 13, 16, 26, 3).fill(0xffffff);
        g.rect(ax - 8, ay - 2, 16, 4).fill(0xe63946);
        g.rect(ax - 3, ay - 12, 6, 3).fill(0x39d0ff);
      }
      break;
    }
    case 'school': {
      g.rect(-h + 6, -h + 6, s - 12, s - 12).fill(GRASS);
      // L-shaped brick building.
      roof(g, -h + 10, -h + 10, s * 0.5, s * 0.2, 0xa0523d, rng, 10);
      roof(g, -h + 10, -h + 10, s * 0.18, s * 0.55, 0xa0523d, rng, 10);
      // Sports field with a running track.
      const fx = -h + s * 0.32;
      const fy = -h + s * 0.36;
      const fw = s * 0.6;
      const fh = s * 0.52;
      g.roundRect(fx, fy, fw, fh, fh / 2).fill(0xb5523b);
      g.roundRect(fx + 8, fy + 8, fw - 16, fh - 16, (fh - 16) / 2).fill(0x4f9a52);
      g.rect(fx + fw / 2 - 1, fy + 10, 2, fh - 20).fill({ color: 0xffffff, alpha: 0.7 });
      g.circle(fx + fw / 2, fy + fh / 2, 7).stroke({ width: 1.5, color: 0xffffff, alpha: 0.7 });
      // Yellow school buses.
      for (let k = 0; k < 2; k++) {
        const bx = -h + 18 + k * 18;
        const by = h - 34;
        g.roundRect(bx - 6, by - 18, 12, 36, 3).fill(0xf5c518);
        g.rect(bx - 5, by - 16, 10, 4).fill({ color: 0x1b2633, alpha: 0.8 });
      }
      break;
    }
    case 'park': {
      g.rect(-h + 6, -h + 6, s - 12, s - 12).fill(GRASS);
      // A winding path, a pond, a playground and lots of trees.
      g.moveTo(-h + 6, -h * 0.2).bezierCurveTo(-h * 0.2, -h * 0.8, h * 0.2, h * 0.8, h - 6, h * 0.25).stroke({ width: 7, color: 0xd8c9a3 });
      g.ellipse(h * 0.35, -h * 0.4, s * 0.16, s * 0.11).fill(0x1f5f8c).stroke({ width: 3, color: 0x5a6b46 });
      g.roundRect(-h * 0.7, h * 0.25, s * 0.2, s * 0.16, 4).fill(0xd9a066);
      g.circle(-h * 0.7 + s * 0.06, h * 0.25 + s * 0.08, 4).fill(0xe63946);
      g.rect(-h * 0.7 + s * 0.12, h * 0.25 + s * 0.03, 3, s * 0.1).fill(0x2f8cff);
      for (let k = 0; k < 9; k++) {
        const x = (rng.next() - 0.5) * (s - 30);
        const y = (rng.next() - 0.5) * (s - 30);
        if (Math.hypot(x - h * 0.35, y + h * 0.4) < s * 0.2) continue;
        tree(g, x, y, 7 + rng.next() * 7);
      }
      break;
    }
  }
  return g;
}

/**
 * Which blocks a town gets: the special buildings first (so every town has
 * a gas station, hospital, school and park), then a mix of the rest.
 */
export function townLots(count: number, rng: Rng): LotKind[] {
  const special: LotKind[] = ['gas', 'park', 'school', 'hospital', 'shops'];
  const common: LotKind[] = ['houses', 'houses', 'flats', 'houses', 'flats', 'shops', 'park'];
  const out: LotKind[] = [];
  for (let i = 0; i < count; i++) out.push(i < special.length ? special[i] : pick(rng, common));
  return rng.shuffle(out);
}

/** Fan shirt colours: the cars' team colours, plus some white and black. */
export const fanColors: readonly number[] = [...carColors.slice(0, 10), 0xffffff, 0x222222];
