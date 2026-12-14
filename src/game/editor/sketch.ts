import { autoPit, emptyTrack, fixTurn } from '../../engine/trackEditor';
import type { Segment, TrackFile } from '../../engine/trackFile';
import { cornerRadius, SPACE_LENGTH } from '../draw/trackGeometry';
import type { Point } from '../draw/trackPath';
import { closeLoop } from './layout';

/**
 * "Draw a track": turn a freehand loop (mouse points) into track pieces.
 *
 * 1. Even out the drawing: same distance between points, then smooth the wobbles.
 * 2. Walk along it and measure how fast the direction changes (the bend).
 *    Little bend = straight, lots of bend = corner.
 * 3. Each run of straight points becomes a straight piece; each run of bend a corner.
 *    A corner's speed comes from how tight it is (tight = slow).
 * 4. Start on the longest straight (the finish), then join up the loop.
 */

export interface SketchOptions {
  /** About how many spaces long the track should be. */
  targetSpaces?: number;
}

/** Points along the drawing, evenly spaced, closed back to the start. */
function resample(points: Point[], count: number): Point[] {
  const loop = [...points, points[0]];
  const lengths = [0];
  for (let i = 1; i < loop.length; i++) lengths.push(lengths[i - 1] + Math.hypot(loop[i].x - loop[i - 1].x, loop[i].y - loop[i - 1].y));
  const total = lengths[lengths.length - 1];
  const out: Point[] = [];
  let j = 1;
  for (let k = 0; k < count; k++) {
    const d = (total * k) / count;
    while (j < lengths.length - 1 && lengths[j] < d) j++;
    const span = lengths[j] - lengths[j - 1] || 1;
    const t = (d - lengths[j - 1]) / span;
    out.push({ x: loop[j - 1].x + (loop[j].x - loop[j - 1].x) * t, y: loop[j - 1].y + (loop[j].y - loop[j - 1].y) * t });
  }
  return out;
}

/** Average each point with its neighbours (around the loop) to remove hand wobble. */
function smooth(points: Point[], passes: number, reach: number): Point[] {
  let p = points;
  const n = p.length;
  for (let pass = 0; pass < passes; pass++) {
    p = p.map((_, i) => {
      let x = 0;
      let y = 0;
      for (let k = -reach; k <= reach; k++) {
        const q = p[(i + k + n) % n];
        x += q.x;
        y += q.y;
      }
      return { x: x / (2 * reach + 1), y: y / (2 * reach + 1) };
    });
  }
  return p;
}

const angleDiff = (a: number, b: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Total length of a drawing (as a closed loop), in its own pixels. */
export function sketchLength(points: Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/** Turn a drawing into a track. Returns null if the drawing is too small or too messy. */
export function sketchToTrack(raw: Point[], options: SketchOptions = {}): TrackFile | null {
  if (raw.length < 8 || sketchLength(raw) < 200) return null;
  const target = options.targetSpaces ?? 60;
  const N = 240;
  const pts = smooth(resample(raw, N), 3, 2);
  const total = sketchLength(pts);
  const step = total / N;
  const spacePx = total / target; // drawing pixels per track space

  // Direction at each point, and the bend (direction change per step).
  const heading = pts.map((p, i) => {
    const q = pts[(i + 1) % N];
    return Math.atan2(q.y - p.y, q.x - p.x);
  });
  const bend = heading.map((_h, i) => {
    // Look a few steps either side so one wobble isn't a corner.
    const span = 3;
    return angleDiff(heading[(i - span + N) % N], heading[(i + span) % N]) / (2 * span);
  });
  // A bend sharper than a very wide corner counts as "turning".
  const widest = cornerRadius(10) / SPACE_LENGTH * spacePx; // radius of the fastest corner, in drawing pixels
  const threshold = (step / widest) * 0.7;
  const turning = bend.map((b) => Math.abs(b) > threshold);

  // Start the walk on a straight point, so runs don't wrap around the start.
  let start = turning.findIndex((t, i) => !t && !turning[(i + N - 1) % N]);
  if (start < 0) start = 0;

  // Group into runs of straight / corner (corner runs also split when the turn direction flips).
  type Run = { corner: boolean; from: number; count: number; turn: number };
  const runs: Run[] = [];
  for (let k = 0; k < N; k++) {
    const i = (start + k) % N;
    const dir = Math.sign(bend[i]);
    const last = runs[runs.length - 1];
    const turnHere = angleDiff(heading[i], heading[(i + 1) % N]);
    if (last && last.corner === turning[i] && (!turning[i] || Math.sign(last.turn) === dir || last.turn === 0)) {
      last.count++;
      last.turn += turnHere;
    } else {
      runs.push({ corner: turning[i], from: i, count: 1, turn: turnHere });
    }
  }

  // Runs to pieces. Each piece remembers the drawing's direction at its middle.
  type Piece = { seg: Segment; dir: number };
  const pieces: Piece[] = [];
  for (const r of runs) {
    const length = r.count * step;
    const deg = Math.round(((r.turn * 180) / Math.PI) / 15) * 15;
    const dir = heading[(r.from + Math.floor(r.count / 2)) % N];
    if (r.corner && Math.abs(deg) >= 15) {
      const radiusDrawing = length / Math.abs(r.turn);
      const radiusGame = (radiusDrawing / spacePx) * SPACE_LENGTH;
      const speed = Math.max(1, Math.min(10, Math.round((radiusGame - 34) / 26)));
      const seg: Segment = { type: 'corner', spaces: Math.max(1, Math.min(8, Math.round(length / spacePx))), turn: Math.max(-180, Math.min(180, deg)), speed };
      pieces.push({ seg, dir });
    } else {
      pieces.push({ seg: { type: 'straight', spaces: Math.max(1, Math.round(length / spacePx)) }, dir });
    }
  }
  // Join neighbouring straights (keeping the longer one's direction).
  const merged: Piece[] = [];
  for (const p of pieces) {
    const last = merged[merged.length - 1];
    if (last && last.seg.type === 'straight' && p.seg.type === 'straight') {
      if (p.seg.spaces > last.seg.spaces) last.dir = p.dir;
      last.seg = { type: 'straight', spaces: last.seg.spaces + p.seg.spaces };
    } else merged.push({ seg: { ...p.seg }, dir: p.dir });
  }
  if (merged.length > 1 && merged[0].seg.type === 'straight' && merged[merged.length - 1].seg.type === 'straight') {
    const tail = merged.pop()!;
    if (tail.seg.spaces > merged[0].seg.spaces) merged[0].dir = tail.dir;
    merged[0].seg = { type: 'straight', spaces: merged[0].seg.spaces + tail.seg.spaces };
  }
  if (!merged.some((p) => p.seg.type === 'corner')) return null;

  // Long gentle bends come out as many small corners: join corners that turn the
  // same way when only a tiny straight (2 spaces or less) sits between them.
  for (let i = 0; i + 2 < merged.length; ) {
    const a = merged[i].seg;
    const mid = merged[i + 1].seg;
    const b = merged[i + 2].seg;
    if (a.type === 'corner' && mid.type === 'straight' && b.type === 'corner' && mid.spaces <= 2 && Math.sign(a.turn) === Math.sign(b.turn) && Math.abs(a.turn + b.turn) <= 180) {
      merged[i].seg = { type: 'corner', spaces: Math.min(8, a.spaces + mid.spaces + b.spaces), turn: a.turn + b.turn, speed: Math.min(a.speed, b.speed) };
      merged.splice(i + 1, 2);
    } else i++;
  }
  for (let i = 0; i + 1 < merged.length; ) {
    const a = merged[i].seg;
    const b = merged[i + 1].seg;
    if (a.type === 'corner' && b.type === 'corner' && Math.sign(a.turn) === Math.sign(b.turn) && Math.abs(a.turn + b.turn) <= 180) {
      merged[i].seg = { type: 'corner', spaces: Math.min(8, a.spaces + b.spaces), turn: a.turn + b.turn, speed: Math.min(a.speed, b.speed) };
      merged.splice(i + 1, 1);
    } else i++;
  }

  // Start on the longest straight: its first part is the finish straight, the rest is the grid at the end.
  let longest = -1;
  merged.forEach((p, i) => {
    if (p.seg.type === 'straight' && (longest < 0 || p.seg.spaces > merged[longest].seg.spaces)) longest = i;
  });
  if (longest < 0) {
    // No straights at all: put one in after the first corner, pointing the way that corner ends.
    merged.splice(1, 0, { seg: { type: 'straight', spaces: 8 }, dir: merged[0].dir + (merged[0].seg.type === 'corner' ? (merged[0].seg.turn * Math.PI) / 360 : 0) });
    longest = 1;
  }
  const headingAt = merged[longest].dir;
  const segments = merged.map((p) => p.seg);
  const ordered = [...segments.slice(longest), ...segments.slice(0, longest)];
  const finish = ordered[0];
  const half = Math.max(4, Math.round(finish.spaces / 2));
  ordered[0] = { type: 'straight', spaces: Math.max(4, finish.spaces - half) };
  ordered.push({ type: 'straight', spaces: half });

  let file: TrackFile = {
    ...emptyTrack(),
    name: 'My Drawn Track',
    description: 'Drawn by hand in the track editor.',
    startHeading: Math.round((headingAt * 180) / Math.PI / 15) * 15,
    segments: ordered.slice(0, 30),
  };
  file = fixTurn(file);
  const closed = closeLoop(file);
  if (closed) file = closed;
  return autoPit(file);
}
