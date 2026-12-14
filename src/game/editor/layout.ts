import { createRng } from '../../engine/random';
import type { TrackFile } from '../../engine/trackFile';
import { buildGeometry, TRACK_WIDTH, type TrackGeometry } from '../draw/trackGeometry';

/**
 * Checks for how a track LOOKS (the rules don't care, but people do).
 *
 * The drawing code closes the loop by stretching or shrinking the straights.
 * A little is fine. A lot means the shape doesn't really work, and the
 * track may even cross itself.
 */

/** The closest two far-apart parts of the track come to each other, in pixels. */
export function closestApproach(g: TrackGeometry): number {
  const s = g.samples.filter((_, i) => i % 3 === 0);
  const gap = TRACK_WIDTH * 2.2;
  let worst = Infinity;
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const along = Math.min(Math.abs(s[j].distance - s[i].distance), g.length - Math.abs(s[j].distance - s[i].distance));
      if (along < gap * 1.6) continue;
      worst = Math.min(worst, Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y));
    }
  }
  return worst;
}

/** How badly the straights had to change (0 = not at all). */
export function stretchScore(g: TrackGeometry): number {
  if (g.straightScales.some((x) => x <= 0.05)) return Infinity;
  return Math.max(0, ...g.straightScales.map((x) => Math.abs(Math.log(x))));
}

/** Warnings about the shape, in plain words. Empty = looks fine. */
export function layoutWarnings(file: TrackFile): string[] {
  const warnings: string[] = [];
  if (!file.segments.some((s) => s.type === 'straight')) return ['The track needs straights to close the loop.'];
  let g: TrackGeometry;
  try {
    g = buildGeometry(file);
  } catch {
    return ['This shape cannot be drawn.'];
  }
  const stretch = stretchScore(g);
  if (stretch === Infinity) warnings.push('The straights would have to go backwards to close the loop. Try "Fit straights".');
  else if (stretch > 0.7) warnings.push('The straights are stretched a lot to close the loop. Try "Fit straights".');
  if (closestApproach(g) < TRACK_WIDTH * 1.2) warnings.push('The track crosses or touches itself. Try "Fit straights" or change the corners.');
  return warnings;
}

/**
 * "Fit straights": keep every corner, try lots of lengths for the
 * straights (same total length), and keep the one that closes the loop
 * most neatly without crossing. Returns null if nothing good was found.
 */
export function fitStraights(file: TrackFile, tries = 2500, seed = 7): TrackFile | null {
  const straights = file.segments.map((s, i) => (s.type === 'straight' ? i : -1)).filter((i) => i >= 0);
  if (straights.length < 2) return null;
  const total = file.segments.reduce((a, s) => a + s.spaces, 0);
  const cornerSpaces = file.segments.filter((s) => s.type === 'corner').reduce((a, s) => a + s.spaces, 0);
  const straightTotal = total - cornerSpaces;
  const rng = createRng(seed);
  const lastIsStraight = file.segments[file.segments.length - 1].type === 'straight';
  const make = (counts: number[]): TrackFile => ({
    ...file,
    segments: file.segments.map((s, i) => (s.type === 'straight' ? { ...s, spaces: counts[straights.indexOf(i)] } : { ...s })),
  });

  let best: { score: number; file: TrackFile } | null = null;
  const current = file.segments.filter((s) => s.type === 'straight').map((s) => s.spaces);
  for (let n = 0; n < tries; n++) {
    // Start from the track as it is, then from random lengths.
    const counts = n === 0 ? [...current] : straights.map(() => rng.int(2, 14));
    const rest = straightTotal - counts.slice(1).reduce((a, b) => a + b, 0);
    counts[0] = rest;
    if (counts[0] < 4 || counts[0] > 20) continue;
    if (lastIsStraight && counts[counts.length - 1] < 4) continue;
    const candidate = make(counts);
    const g = buildGeometry(candidate);
    const score = stretchScore(g);
    if (best && score >= best.score) continue;
    if (score < 0.6 && closestApproach(g) > TRACK_WIDTH * 1.8) best = { score, file: candidate };
  }
  return best?.file ?? null;
}
