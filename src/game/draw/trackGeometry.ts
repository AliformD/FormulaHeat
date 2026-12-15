import type { TrackFile } from '../../engine/trackFile';
import type { PathSample, Point } from './trackPath';

/**
 * Turns a track file (straights and corners) into a shape we can draw.
 * Pure math, no graphics, so it can be tested.
 *
 * World units: one space is about `SPACE_LENGTH` pixels long.
 */
export const SPACE_LENGTH = 56;
export const TRACK_WIDTH = 64;
/** How far each lane is from the middle of the track. */
export const LANE_OFFSET = 14;

export interface TrackGeometry {
  samples: PathSample[];
  length: number;
  /** Path distance where each space starts. */
  spaceStarts: number[];
  /** Path length of each space (straights may be stretched a little to close the loop). */
  spaceLengths: number[];
  spaces: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** For each space: +1 if it is in a right turn, -1 in a left turn, 0 on a straight. */
  spaceTurn: number[];
  /** How much each straight was stretched to close the loop (1 = not at all). For checking. */
  straightScales: number[];
  /** Where the last piece ends, and which way it points. */
  end: Pose;
  /** How far the end is from the start, in pixels (0 when the loop is closed). */
  gap: number;
  /** Path distance where each piece (segment) starts, and how long it is. */
  pieceStarts: number[];
  pieceLengths: number[];
}

/** Where a spot on the track is, and which way it points. */
export interface Pose extends Point {
  angle: number;
}

interface Piece {
  kind: 'straight' | 'corner';
  spaces: number;
  baseLength: number;
  turn: number; // radians, + = right
}

/**
 * Lays out the track pieces. With `close` on (for racing), the straights are
 * stretched a little so the end meets the start. With it off (the track
 * editor), every piece is drawn at its real size, so you see the gap.
 */
export function buildGeometry(file: TrackFile, spaceLength = SPACE_LENGTH, close = true): TrackGeometry {
  const pieces: Piece[] = file.segments.map((s) => {
    if (s.type === 'straight') return { kind: s.type, spaces: s.spaces, baseLength: s.spaces * spaceLength, turn: 0 };
    const turn = (s.turn * Math.PI) / 180;
    return { kind: s.type, spaces: s.spaces, baseLength: cornerDrawLength(s, spaceLength), turn };
  });

  // 1. Walk the pieces once to find which way each straight points and
  //    where the corners alone take us.
  const start = ((file.startHeading ?? 0) * Math.PI) / 180;
  let heading = start;
  const straightDirs: Point[] = [];
  const straightIdx: number[] = [];
  const cornerSum = { x: 0, y: 0 };
  pieces.forEach((p, i) => {
    if (p.kind === 'straight') {
      straightDirs.push({ x: Math.cos(heading) * p.baseLength, y: Math.sin(heading) * p.baseLength });
      straightIdx.push(i);
    } else {
      const chord = arcChord(heading, p.turn, p.baseLength);
      cornerSum.x += chord.x;
      cornerSum.y += chord.y;
      heading += p.turn;
    }
  });

  // 2. The loop may not quite close. Stretch or shrink the straights as
  //    little as possible so the end meets the start (least squares).
  const scales = close ? solveStraightScales(straightDirs, cornerSum) : straightDirs.map(() => 1);
  const scaleOf = new Map(straightIdx.map((idx, k) => [idx, scales[k]]));

  // 3. Walk again, making points every few pixels.
  const samples: PathSample[] = [];
  const spaceStarts: number[] = [];
  const spaceLengths: number[] = [];
  const spaceTurn: number[] = [];
  let x = 0;
  let y = 0;
  heading = start;
  let distance = 0;
  const step = 4;
  const push = (px: number, py: number, a: number, d: number) => samples.push({ x: px, y: py, angle: a, distance: d });

  const pieceStarts: number[] = [];
  const pieceLengths: number[] = [];
  pieces.forEach((p, i) => {
    const length = p.kind === 'straight' ? p.baseLength * (scaleOf.get(i) ?? 1) : p.baseLength;
    pieceStarts.push(distance);
    pieceLengths.push(length);
    for (let s = 0; s < p.spaces; s++) {
      spaceStarts.push(distance + (length * s) / p.spaces);
      spaceLengths.push(length / p.spaces);
      spaceTurn.push(p.kind === 'corner' ? Math.sign(p.turn) : 0);
    }
    const n = Math.max(1, Math.ceil(length / step));
    if (p.kind === 'straight') {
      for (let k = 0; k < n; k++) {
        const t = (k / n) * length;
        push(x + Math.cos(heading) * t, y + Math.sin(heading) * t, heading, distance + t);
      }
      x += Math.cos(heading) * length;
      y += Math.sin(heading) * length;
    } else {
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const c = arcChord(heading, p.turn * t, length * t);
        push(x + c.x, y + c.y, heading + p.turn * t, distance + length * t);
      }
      const c = arcChord(heading, p.turn, length);
      x += c.x;
      y += c.y;
      heading += p.turn;
    }
    distance += length;
  });

  // An open track (editor) ends where it ends: add the last point so nothing wraps back to the start.
  if (!close) push(x, y, heading, distance);

  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of samples) {
    bounds.minX = Math.min(bounds.minX, s.x);
    bounds.minY = Math.min(bounds.minY, s.y);
    bounds.maxX = Math.max(bounds.maxX, s.x);
    bounds.maxY = Math.max(bounds.maxY, s.y);
  }
  const end = { x, y, angle: heading };
  return {
    samples,
    length: distance,
    spaceStarts,
    spaceLengths,
    spaces: spaceStarts.length,
    bounds,
    spaceTurn,
    straightScales: scales,
    end,
    gap: Math.hypot(x, y),
    pieceStarts,
    pieceLengths,
  };
}

/**
 * How long a corner is drawn, in pixels. Editor corners: from `drawLength`
 * (their spaces), so the speed limit doesn't change the look. Built-in
 * tracks: from the speed (slow = tight, fast = wide sweep).
 */
export function cornerDrawLength(s: { turn: number; speed: number; drawLength?: number }, spaceLength = SPACE_LENGTH): number {
  if (s.drawLength !== undefined) return s.drawLength * spaceLength;
  return cornerRadius(s.speed) * (spaceLength / SPACE_LENGTH) * Math.abs((s.turn * Math.PI) / 180);
}

/** How wide a corner is drawn, from its speed limit (built-in tracks). Slow corners are tight. */
export function cornerRadius(speed: number): number {
  return 34 + speed * 26;
}

/** Where you end up (relative) after driving an arc that turns `turn` radians over `length`. */
function arcChord(heading: number, turn: number, length: number): Point {
  if (Math.abs(turn) < 1e-9) return { x: Math.cos(heading) * length, y: Math.sin(heading) * length };
  const r = length / turn; // signed radius
  return {
    x: r * (Math.sin(heading + turn) - Math.sin(heading)),
    y: -r * (Math.cos(heading + turn) - Math.cos(heading)),
  };
}

/**
 * Finds a scale for each straight, as close to 1 as possible, so that
 * sum(scale_i * dir_i) + cornerSum = 0 (the loop closes).
 */
function solveStraightScales(dirs: Point[], cornerSum: Point): number[] {
  const n = dirs.length;
  if (n < 2) return dirs.map(() => 1);
  // Want A s = b, with A = [dirs as columns], b = -cornerSum. Start from s = 1.
  let rx = -cornerSum.x;
  let ry = -cornerSum.y;
  for (const d of dirs) {
    rx -= d.x;
    ry -= d.y;
  }
  // s = 1 + A^T (A A^T)^-1 r
  let a = 0, b = 0, c = 0; // A A^T = [[a, b], [b, c]]
  for (const d of dirs) {
    a += d.x * d.x;
    b += d.x * d.y;
    c += d.y * d.y;
  }
  const det = a * c - b * b;
  if (Math.abs(det) < 1e-9) return dirs.map(() => 1);
  const ux = (c * rx - b * ry) / det;
  const uy = (-b * rx + a * ry) / det;
  return dirs.map((d) => 1 + d.x * ux + d.y * uy);
}

/** The point on the path at a distance (wraps around). */
export function sampleAt(g: TrackGeometry, distance: number): PathSample {
  const d = ((distance % g.length) + g.length) % g.length;
  const s = g.samples;
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid].distance <= d) lo = mid;
    else hi = mid - 1;
  }
  const p = s[lo];
  const q = s[(lo + 1) % s.length];
  const end = lo + 1 < s.length ? q.distance : g.length;
  const t = end > p.distance ? (d - p.distance) / (end - p.distance) : 0;
  let da = q.angle - p.angle;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, angle: p.angle + da * t, distance: d };
}

/** Path distance of a race position (space number, can have a fraction; 0.5 = middle of space 0). */
export function pathDistanceOfSpace(g: TrackGeometry, space: number): number {
  const n = g.spaces;
  const lap = Math.floor(space / n);
  const local = space - lap * n;
  const i = Math.floor(local);
  const f = local - i;
  return lap * g.length + g.spaceStarts[i] + f * g.spaceLengths[i];
}

/**
 * Where a car stands: `distance` is race distance (whole spaces), `lane` 0 or 1.
 * Cars stand in the middle of their space. `offset` slides the spot along
 * (used while a car is moving between spaces).
 */
export function carPose(g: TrackGeometry, distance: number, lane: number, sideOffset = 0): Pose {
  const s = sampleAt(g, pathDistanceOfSpace(g, distance + 0.5));
  const off = (lane === 0 ? -LANE_OFFSET : LANE_OFFSET) + sideOffset;
  return { x: s.x - Math.sin(s.angle) * off, y: s.y + Math.cos(s.angle) * off, angle: s.angle };
}

/** A point beside the track at a path distance: `side` +1 = right of travel, -1 = left. */
export function besideTrack(g: TrackGeometry, pathDistance: number, side: number, away: number): Pose {
  const s = sampleAt(g, pathDistance);
  return { x: s.x - Math.sin(s.angle) * away * side, y: s.y + Math.cos(s.angle) * away * side, angle: s.angle };
}
