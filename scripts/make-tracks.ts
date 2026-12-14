/**
 * Makes the extra built-in tracks from rough outlines.
 *
 * Each outline is a list of corner points [x, y, speed] around the loop.
 * The corners are rounded off (slow corners tight, fast ones wide), then the
 * "draw a track" code turns the line into track pieces, and the loop is closed.
 * The shapes are loosely inspired by famous circuits, but the names and the
 * details are our own.
 *
 * Run: npx tsx scripts/make-tracks.ts            (writes src/data/tracks/*.json)
 *      npx tsx scripts/make-tracks.ts --sheet out.html   (also a picture of all of them)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { TrackFile } from '../src/engine/trackFile';
import { editorProblems, emptyTrack, fixTurn, trackSpaces } from '../src/engine/trackEditor';
import type { Segment } from '../src/engine/trackFile';
import { closeLoop, isClosed, layoutWarnings } from '../src/game/editor/layout';
import { buildGeometry, cornerRadius, SPACE_LENGTH } from '../src/game/draw/trackGeometry';

type P = { x: number; y: number };

interface Design {
  id: string;
  name: string;
  description: string;
  spaces: number;
  laps: number;
  ground: 'grass' | 'desert' | 'snow' | 'city';
  trees: number;
  /** Corner points around the loop: x, y and the corner's speed. Start on the main straight. */
  outline: [number, number, number][];
}

/** Corner radius (in spaces) that the drawing code reads back as this speed. */
const radiusFor = (speed: number) => (26 * speed + 34) / 56;

/** Round off each corner point with an arc, like a real racing line. */
function rounded(outline: [number, number, number][], scale: number): P[] {
  const pts = outline.map(([x, y, s]) => ({ x: x * scale, y: y * scale, r: radiusFor(s) }));
  const out: P[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const ux = a.x - b.x;
    const uy = a.y - b.y;
    const vx = c.x - b.x;
    const vy = c.y - b.y;
    const lu = Math.hypot(ux, uy);
    const lv = Math.hypot(vx, vy);
    const u = { x: ux / lu, y: uy / lu };
    const v = { x: vx / lv, y: vy / lv };
    const phi = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
    if (phi > Math.PI - 0.05) {
      out.push({ x: b.x, y: b.y });
      continue;
    }
    let d = b.r / Math.tan(phi / 2);
    d = Math.min(d, 0.48 * lu, 0.48 * lv);
    const r = d * Math.tan(phi / 2);
    const t1 = { x: b.x + u.x * d, y: b.y + u.y * d };
    const t2 = { x: b.x + v.x * d, y: b.y + v.y * d };
    const bis = { x: u.x + v.x, y: u.y + v.y };
    const lb = Math.hypot(bis.x, bis.y);
    const center = { x: b.x + (bis.x / lb) * (r / Math.sin(phi / 2)), y: b.y + (bis.y / lb) * (r / Math.sin(phi / 2)) };
    const a1 = Math.atan2(t1.y - center.y, t1.x - center.x);
    let a2 = Math.atan2(t2.y - center.y, t2.x - center.x);
    let da = a2 - a1;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    a2 = a1 + da;
    const steps = Math.max(4, Math.ceil(Math.abs(da) * 10));
    for (let k = 0; k <= steps; k++) {
      const ang = a1 + (da * k) / steps;
      out.push({ x: center.x + Math.cos(ang) * r, y: center.y + Math.sin(ang) * r });
    }
  }
  return out;
}

const loopLength = (pts: P[]) => pts.reduce((sum, p, i) => sum + Math.hypot(pts[(i + 1) % pts.length].x - p.x, pts[(i + 1) % pts.length].y - p.y), 0);

export const designs: Design[] = [
  {
    id: 'neon-strip',
    name: 'Neon Strip',
    description: 'A night race down the boulevard: huge straights and hard stops.',
    spaces: 68,
    laps: 2,
    ground: 'city',
    trees: 4,
    outline: [[0, 0, 9], [44, 0, 2], [44, 10, 3], [36, 14, 3], [36, 22, 4], [10, 22, 3], [-10, 22, 2], [-10, 6, 4], [-6, 0, 6]],
  },
  {
    id: 'red-sea-sprint',
    name: 'Red Sea Sprint',
    description: 'Long, thin and very fast. Flat-out kinks, a hairpin at each end.',
    spaces: 74,
    laps: 2,
    ground: 'desert',
    trees: 6,
    outline: [[0, 0, 9], [22, -3, 8], [40, 0, 8], [56, -2, 3], [60, 4, 2], [50, 12, 5], [36, 10, 8], [24, 14, 7], [10, 12, 8], [-6, 14, 3], [-12, 8, 2], [-8, 2, 4]],
  },
  {
    id: 'lone-star-ridge',
    name: 'Lone Star Ridge',
    description: 'Uphill into a hairpin, a snake of esses, then a mile-long straight.',
    spaces: 72,
    laps: 2,
    ground: 'grass',
    trees: 40,
    outline: [[0, 0, 9], [-6, -10, 2], [2, -16, 6], [8, -12, 6], [14, -17, 6], [20, -13, 5], [26, -18, 4], [34, -14, 3], [36, -8, 5], [30, -4, 8], [18, 4, 9], [6, 12, 2], [12, 16, 3], [22, 14, 3], [26, 20, 4], [8, 22, 3]],
  },
  {
    id: 'parkland-flat-out',
    name: 'Parkland Flat-Out',
    description: 'Old-school speed bowl in a royal park. Chicanes break up the straights.',
    spaces: 66,
    laps: 2,
    ground: 'grass',
    trees: 70,
    outline: [[0, 0, 9], [22, 0, 3], [25, 4, 3], [29, 4, 8], [40, 8, 4], [43, 13, 4], [44, 20, 3], [40, 24, 4], [30, 26, 9], [14, 26, 3], [10, 22, 3], [-6, 22, 6], [-12, 14, 6], [-10, 4, 7]],
  },
  {
    id: 'forest-ridge',
    name: 'Forest Ridge',
    description: 'A long run through the woods: hairpin, a famous-feeling uphill swoop, a bus-stop chicane.',
    spaces: 76,
    laps: 2,
    ground: 'grass',
    trees: 90,
    outline: [[0, 0, 9], [6, -2, 2], [10, 4, 7], [14, -4, 7], [36, -14, 9], [44, -10, 4], [46, -2, 5], [40, 4, 4], [44, 12, 6], [34, 18, 5], [22, 14, 7], [12, 18, 6], [2, 14, 3], [-2, 10, 2], [-4, 4, 3]],
  },
  {
    id: 'cliffside-streets',
    name: 'Cliffside Streets',
    description: 'Barriers everywhere. The slowest hairpin in the game and a tunnel run.',
    spaces: 52,
    laps: 3,
    ground: 'city',
    trees: 8,
    outline: [[0, 0, 7], [10, 0, 2], [16, -6, 4], [22, -8, 3], [24, -3, 1], [20, 0, 3], [26, 4, 6], [36, 6, 2], [34, 12, 2], [22, 12, 4], [12, 14, 3], [4, 10, 2], [-4, 8, 3], [-4, 2, 4]],
  },
  {
    id: 'airfield-classic',
    name: 'Airfield Classic',
    description: 'Built on an old airfield. Fast, flowing, and brave in the quick bends.',
    spaces: 70,
    laps: 2,
    ground: 'grass',
    trees: 20,
    outline: [[0, 0, 9], [12, -2, 6], [18, -8, 4], [26, -6, 7], [30, -12, 7], [40, -10, 3], [42, -2, 6], [36, 6, 8], [28, 10, 3], [18, 8, 5], [10, 14, 7], [-2, 14, 4], [-8, 8, 5], [-6, 2, 6]],
  },
  {
    id: 'valley-bowl',
    name: 'Valley Bowl',
    description: 'Anti-clockwise in a bowl: a plunging S at the start and a long climb home.',
    spaces: 60,
    laps: 2,
    ground: 'grass',
    trees: 35,
    outline: [[0, 0, 9], [-12, 2, 3], [-16, 8, 3], [-12, 14, 5], [-2, 16, 6], [6, 22, 3], [14, 18, 4], [8, 12, 3], [14, 8, 5], [22, 10, 6], [26, 4, 7], [16, -2, 8]],
  },
  {
    id: 'oasis-circuit',
    name: 'Oasis Circuit',
    description: 'Under the floodlights in the desert: hairpins, straights and big stops.',
    spaces: 64,
    laps: 2,
    ground: 'desert',
    trees: 10,
    outline: [[0, 0, 9], [20, 0, 2], [22, 6, 4], [14, 10, 4], [16, 18, 3], [30, 20, 2], [32, 12, 6], [40, 6, 3], [40, 26, 3], [10, 28, 4], [-4, 22, 5], [-6, 8, 5]],
  },
  {
    id: 'marina-lights',
    name: 'Marina Lights',
    description: 'Ninety-degree turns all night long around the bay. Bring cool cards.',
    spaces: 66,
    laps: 2,
    ground: 'city',
    trees: 12,
    outline: [[0, 0, 7], [12, 0, 3], [12, 6, 3], [20, 6, 3], [20, 0, 3], [30, 0, 4], [30, 14, 3], [22, 14, 2], [22, 20, 3], [8, 20, 3], [8, 14, 3], [0, 14, 2], [-6, 10, 4], [-6, 2, 5]],
  },
  {
    id: 'dune-coast',
    name: 'Dune Coast',
    description: 'Short and up-and-down between the sand dunes, with steep banked turns.',
    spaces: 54,
    laps: 3,
    ground: 'desert',
    trees: 14,
    outline: [[0, 0, 9], [10, 0, 3], [14, -6, 4], [10, -12, 5], [20, -16, 6], [28, -12, 4], [26, -4, 6], [32, 2, 4], [26, 10, 3], [14, 8, 6], [4, 10, 5], [-4, 6, 4]],
  },
  {
    id: 'lakeside-park',
    name: 'Lakeside Park',
    description: 'Around a lake in the city park: quick chicanes and a fast back section.',
    spaces: 62,
    laps: 2,
    ground: 'grass',
    trees: 60,
    outline: [[0, 0, 9], [10, 0, 3], [14, 4, 4], [22, 4, 7], [32, 8, 6], [36, 16, 4], [30, 22, 7], [18, 24, 8], [8, 22, 3], [2, 18, 3], [-4, 14, 5], [-6, 6, 5]],
  },
  {
    id: 'sakura-esses',
    name: 'Sakura Esses',
    description: 'A drivers’ favourite: the long esses climb, then a hairpin and a flat-out curve.',
    spaces: 74,
    laps: 2,
    ground: 'grass',
    trees: 55,
    outline: [[0, 0, 9], [10, 0, 6], [16, -6, 5], [22, -4, 6], [28, -9, 6], [34, -6, 5], [40, -10, 4], [46, -6, 2], [42, 0, 4], [36, 6, 8], [30, 14, 3], [22, 16, 9], [12, 12, 4], [4, 14, 2], [-4, 10, 7]],
  },
  {
    id: 'twisty-hollow',
    name: 'Twisty Hollow',
    description: 'Never a moment to breathe: one corner after another in a dusty hollow.',
    spaces: 58,
    laps: 3,
    ground: 'grass',
    trees: 30,
    outline: [[0, 0, 8], [12, 0, 2], [16, 6, 4], [10, 10, 3], [14, 16, 5], [22, 14, 4], [24, 6, 4], [30, 4, 3], [32, 12, 5], [28, 20, 4], [16, 22, 3], [4, 20, 4], [-4, 14, 3], [-4, 4, 4]],
  },
];

export /** Turn the outline straight into track pieces: each point is a corner, the legs between are straights. */
function piecesFrom(d: Design, scale: number): { segments: Segment[]; heading: number } {
  const pts = d.outline;
  const n = pts.length;
  const dirs = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    return Math.atan2(q[1] - p[1], q[0] - p[0]);
  });
  const legs = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    return Math.hypot(q[0] - p[0], q[1] - p[1]) * scale;
  });
  // Corner i sits at point i, turning from leg i-1 to leg i.
  const corners = pts.map((p, i) => {
    let t = dirs[i] - dirs[(i - 1 + n) % n];
    while (t > Math.PI) t -= Math.PI * 2;
    while (t < -Math.PI) t += Math.PI * 2;
    const r = cornerRadius(p[2]);
    return { turn: t, speed: p[2], r, cut: r * Math.tan(Math.abs(t) / 2) };
  });
  // Start in the middle of the longest leg.
  let longest = 0;
  legs.forEach((l, i) => { if (l > legs[longest]) longest = i; });
  const segs: Segment[] = [];
  const straightOf = (i: number) => (legs[i] - corners[i].cut - corners[(i + 1) % n].cut) / SPACE_LENGTH;
  const whole = straightOf(longest);
  const first = Math.max(4, Math.round(whole / 2));
  segs.push({ type: 'straight', spaces: first });
  for (let k = 1; k <= n; k++) {
    const ci = (longest + k) % n;
    const c = corners[ci];
    const deg = Math.round((c.turn * 180) / Math.PI / 15) * 15;
    if (deg !== 0) {
      const spaces = Math.max(1, Math.min(8, Math.round((c.r * Math.abs(c.turn)) / SPACE_LENGTH)));
      const prev = segs[segs.length - 1];
      if (prev.type === 'corner' && Math.sign(prev.turn) === Math.sign(deg)) {
        segs[segs.length - 1] = { ...prev, turn: prev.turn + deg, spaces: Math.min(8, prev.spaces + spaces), speed: Math.min(prev.speed, c.speed) };
      } else segs.push({ type: 'corner', spaces, turn: deg, speed: c.speed });
    }
    if (k < n) {
      const st = Math.round(straightOf(ci));
      if (st >= 1) segs.push({ type: 'straight', spaces: st });
    }
  }
  segs.push({ type: 'straight', spaces: Math.max(4, Math.round(whole - first)) });
  return { segments: segs, heading: Math.round((dirs[longest] * 180) / Math.PI / 15) * 15 };
}

function makeTrack(d: Design): TrackFile | null {
  let scale = 60;
  let file: TrackFile | null = null;
  for (let i = 0; i < 6; i++) {
    const { segments, heading } = piecesFrom(d, scale);
    const base: TrackFile = { ...emptyTrack(), segments, startHeading: heading };
    const total = trackSpaces(base);
    file = base;
    if (Math.abs(total - d.spaces) <= 1) break;
    scale *= d.spaces / total;
  }
  if (!file) return null;
  const closed = closeLoop(fixTurn(file));
  if (!closed) return null;
  const spaces = trackSpaces(closed);
  return {
    ...closed,
    id: d.id,
    name: d.name,
    description: d.description,
    defaultLaps: d.laps,
    scenery: { grandstands: [2, 3, 4, 5].filter((s) => s < (closed.segments[0]?.spaces ?? 4)), trees: d.trees, ground: d.ground },
    pit: { entryAfterSpace: spaces - 4, exitSpace: 3, side: 'left' },
  };
}

const sheetArg = process.argv.indexOf('--sheet');
const only = process.argv.includes('--dry');
let svgs = '';
for (const d of designs) {
  const t = makeTrack(d);
  if (!t) {
    console.log(d.id, 'FAILED');
    continue;
  }
  const problems = [...editorProblems(t), ...layoutWarnings(t)];
  const corners = t.segments.filter((s) => s.type === 'corner').map((s) => (s.type === 'corner' ? s.speed : 0));
  console.log(`${d.id.padEnd(20)} ${trackSpaces(t)} spaces, ${corners.length} corners [${corners.join(',')}] closed=${isClosed(t)} ${problems.length ? 'PROBLEMS ' + problems.join(' | ') : ''}`);
  // Keep scenery that was set by hand in the existing file (water, tree style, buildings, tree count).
  const path = `src/data/tracks/${d.id}.json`;
  if (existsSync(path)) {
    const old = JSON.parse(readFileSync(path, 'utf8')) as TrackFile;
    t.scenery = { ...t.scenery, ...old.scenery, grandstands: t.scenery?.grandstands };
  }
  if (!only) writeFileSync(`src/data/tracks/${d.id}.json`, JSON.stringify(t, null, 2) + '\n');
  if (sheetArg > 0) {
    const g = buildGeometry(t);
    const { minX, minY, maxX, maxY } = g.bounds;
    const pad = 60;
    const pts = g.samples.map((s) => `${(s.x - minX + pad).toFixed(0)},${(s.y - minY + pad).toFixed(0)}`).join(' ');
    svgs += `<div style="display:inline-block;margin:6px;text-align:center;color:#ddd;font:14px sans-serif"><svg viewBox="0 0 ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}" width="360" height="260" style="background:#17241c"><polygon points="${pts}" fill="none" stroke="#5a616b" stroke-width="60" stroke-linejoin="round"/><circle cx="${-minX + pad}" cy="${-minY + pad}" r="30" fill="#fff"/></svg><br>${d.name} (${trackSpaces(t)})</div>`;
  }
}
if (sheetArg > 0) writeFileSync(process.argv[sheetArg + 1], `<html><body style="background:#111">${svgs}</body></html>`);
