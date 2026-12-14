import type { TrackFile } from '../../engine/trackFile';
import type { Point } from './trackPath';
import { sampleAt, SPACE_LENGTH, type TrackGeometry } from './trackGeometry';

/**
 * Height ("elevation") of the track. Only for looks: it lets a track cross
 * over itself on a bridge. Each piece has a height from -3 to 3 (0 = ground).
 * A piece ramps up or down from the height before it over its first 2 spaces
 * (or its first half, if it is short), then stays at its height.
 */

/** The height of each piece (0 when not set). */
export function pieceHeights(file: TrackFile): number[] {
  return file.segments.map((s) => s.height ?? 0);
}

/** Does any piece have a height? */
export function hasHeight(file: TrackFile): boolean {
  return file.segments.some((s) => (s.height ?? 0) !== 0);
}

/** Which piece a path distance is in. */
function pieceAt(geo: TrackGeometry, distance: number): number {
  const d = ((distance % geo.length) + geo.length) % geo.length;
  let lo = 0;
  let hi = geo.pieceStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (geo.pieceStarts[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The track's height at a path distance (fractions while on a ramp). */
export function heightAt(file: TrackFile, geo: TrackGeometry, distance: number): number {
  const n = file.segments.length;
  if (n === 0 || geo.pieceStarts.length !== n) return 0;
  const d = ((distance % geo.length) + geo.length) % geo.length;
  const i = pieceAt(geo, d);
  const h = file.segments[i].height ?? 0;
  const before = file.segments[(i - 1 + n) % n].height ?? 0;
  if (h === before) return h;
  const ramp = Math.min(SPACE_LENGTH * 2, geo.pieceLengths[i] / 2);
  const t = Math.min(1, (d - geo.pieceStarts[i]) / Math.max(1, ramp));
  // Smooth start and end of the ramp.
  const e = t * t * (3 - 2 * t);
  return before + (h - before) * e;
}

/** A place where the track goes over itself. */
export interface Crossing {
  /** Path distance on the part that is on top (the bridge). */
  upper: number;
  /** Path distance on the part underneath. */
  lower: number;
  at: Point;
  /** Height difference (0 = flat crossing: the cars would crash into each other). */
  difference: number;
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): Point | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + r.x * t, y: a.y + r.y * t };
}

/** Every place the middle line of the track crosses itself. */
export function findCrossings(file: TrackFile, geo: TrackGeometry): Crossing[] {
  const pts = geo.samples.filter((_, i) => i % 3 === 0);
  const n = pts.length;
  const found: Crossing[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      // An open track (in the editor) has no piece from its end back to the start.
      if (geo.gap > SPACE_LENGTH && j === n - 1) continue;
      const c = pts[j];
      const d = pts[(j + 1) % n];
      const at = segmentsCross(a, b, c, d);
      if (!at) continue;
      const ha = heightAt(file, geo, a.distance);
      const hc = heightAt(file, geo, c.distance);
      const upper = ha >= hc ? a.distance : c.distance;
      const lower = ha >= hc ? c.distance : a.distance;
      if (found.some((f) => Math.hypot(f.at.x - at.x, f.at.y - at.y) < 40)) continue;
      found.push({ upper, lower, at, difference: Math.abs(ha - hc) });
    }
  }
  return found;
}

/** Points along the track between two path distances (for drawing part of it). */
export function stretch(geo: TrackGeometry, from: number, to: number, step = 6): Point[] {
  const out: Point[] = [];
  const steps = Math.max(2, Math.ceil((to - from) / step));
  for (let k = 0; k <= steps; k++) {
    const d = from + ((to - from) * k) / steps;
    out.push(sampleAt(geo, ((d % geo.length) + geo.length) % geo.length));
  }
  return out;
}
