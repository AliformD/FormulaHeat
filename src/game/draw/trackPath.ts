/**
 * Math for a smooth closed loop (a track line) through a few points.
 * No graphics here, so it can be tested.
 */

export interface Point {
  x: number;
  y: number;
}

/** One point on the loop, with its direction and how far along it is. */
export interface PathSample extends Point {
  /** Direction of travel in radians (0 = pointing right). */
  angle: number;
  /** Distance from the start of the loop, in pixels. */
  distance: number;
}

export interface ClosedPath {
  samples: PathSample[];
  length: number;
}

/**
 * Builds a smooth closed loop through the control points using a
 * Catmull-Rom curve (a curve that passes through every point you give it).
 */
export function buildClosedPath(points: readonly Point[], stepsPerSegment = 24): ClosedPath {
  if (points.length < 3) throw new Error('A closed path needs at least 3 points.');

  const raw: Point[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      raw.push(catmullRom(p0, p1, p2, p3, t));
    }
  }

  const samples: PathSample[] = [];
  let distance = 0;
  for (let i = 0; i < raw.length; i++) {
    const prev = raw[(i - 1 + raw.length) % raw.length];
    const cur = raw[i];
    const nextP = raw[(i + 1) % raw.length];
    if (i > 0) distance += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    samples.push({ ...cur, angle: Math.atan2(nextP.y - prev.y, nextP.x - prev.x), distance });
  }
  const last = raw[raw.length - 1];
  const length = distance + Math.hypot(raw[0].x - last.x, raw[0].y - last.y);
  return { samples, length };
}

/** Finds the point at a distance along the loop. Wraps around past the end. */
export function pointAt(path: ClosedPath, distance: number): PathSample {
  const d = ((distance % path.length) + path.length) % path.length;
  const s = path.samples;
  // Binary search for the last sample at or before d.
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid].distance <= d) lo = mid;
    else hi = mid - 1;
  }
  const a = s[lo];
  const b = s[(lo + 1) % s.length];
  const segEnd = lo + 1 < s.length ? b.distance : path.length;
  const t = segEnd > a.distance ? (d - a.distance) / (segEnd - a.distance) : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + angleDiff(a.angle, b.angle) * t,
    distance: d,
  };
}

/** The smallest turn from angle a to angle b, between -PI and PI. */
export function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function catmullRom(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}
