/**
 * Helper for making new tracks: keeps the corners of a track file, and tries
 * many lengths for the straights until the loop closes neatly (straights
 * barely stretched) and the track doesn't cross itself.
 * Run: npx tsx scripts/design-track.ts in.json targetSpaces [out.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { TrackFile } from '../src/engine/trackFile';
import { buildGeometry, TRACK_WIDTH } from '../src/game/draw/trackGeometry';
import { createRng } from '../src/engine/random';

const [, , input, targetArg, output] = process.argv;
const file = JSON.parse(readFileSync(input, 'utf8')) as TrackFile;
const target = Number(targetArg);
const straights = file.segments.map((s, i) => (s.type === 'straight' ? i : -1)).filter((i) => i >= 0);
const cornerSpaces = file.segments.filter((s) => s.type === 'corner').reduce((a, s) => a + s.spaces, 0);
const rng = createRng(7);

function crosses(f: TrackFile): number {
  const g = buildGeometry(f);
  const s = g.samples.filter((_, i) => i % 3 === 0);
  let worst = Infinity;
  const gap = TRACK_WIDTH * 2.2;
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const along = Math.min(Math.abs(s[j].distance - s[i].distance), g.length - Math.abs(s[j].distance - s[i].distance));
      if (along < gap * 1.6) continue;
      worst = Math.min(worst, Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y));
    }
  }
  return worst;
}

let best: { score: number; counts: number[] } | null = null;
for (let iter = 0; iter < 30000; iter++) {
  const counts = straights.map(() => rng.int(2, 14));
  // The first straight (the finish straight) takes whatever spaces are left.
  counts[0] = target - cornerSpaces - counts.slice(1).reduce((a, b) => a + b, 0);
  if (counts[0] < 9 || counts[0] > 16) continue;
  // The grid sits on the last straight, so keep it long enough.
  if (file.segments[file.segments.length - 1].type === 'straight' && counts[counts.length - 1] < 4) continue;
  const f: TrackFile = { ...file, segments: file.segments.map((s, i) => (s.type === 'straight' ? { ...s, spaces: counts[straights.indexOf(i)] } : s)) };
  const g = buildGeometry(f);
  const score = Math.max(...g.straightScales.map((x) => Math.abs(Math.log(Math.max(x, 0.01)))));
  if (best && score >= best.score) continue;
  if (score < 0.5 && crosses(f) > TRACK_WIDTH * 1.8) best = { score, counts };
}
if (!best) {
  console.log('No good layout found.');
  process.exit(1);
}
const final: TrackFile = { ...file, segments: file.segments.map((s, i) => (s.type === 'straight' ? { ...s, spaces: best!.counts[straights.indexOf(i)] } : s)) };
const g = buildGeometry(final);
console.log('score', best.score.toFixed(3), 'scales', g.straightScales.map((x) => x.toFixed(2)).join(' '), 'straights', best.counts.join(' '));
if (output) writeFileSync(output, JSON.stringify(final, null, 2) + '\n');
