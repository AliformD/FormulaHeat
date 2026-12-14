import { createRng } from '../../engine/random';
import type { TrackFile } from '../../engine/trackFile';
import { fixTurn, totalTurn, turnTarget } from '../../engine/trackEditor';
import { findCrossings, heightAt } from '../draw/elevation';
import { buildGeometry, SPACE_LENGTH, TRACK_WIDTH, type TrackGeometry } from '../draw/trackGeometry';

/**
 * Checks for how a track LOOKS (the rules don't care, but people do).
 *
 * The drawing code closes the loop by stretching or shrinking the straights.
 * A little is fine. A lot means the shape doesn't really work, and the
 * track may even cross itself.
 */

/** The closest two far-apart parts of the track come to each other, in pixels. */
export function closestApproach(g: TrackGeometry, file?: TrackFile): number {
  const s = g.samples.filter((_, i) => i % 3 === 0);
  const gap = TRACK_WIDTH * 2.2;
  let worst = Infinity;
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const along = Math.min(Math.abs(s[j].distance - s[i].distance), g.length - Math.abs(s[j].distance - s[i].distance));
      if (along < gap * 1.6) continue;
      // Parts at different heights pass over each other on a bridge: that's fine.
      if (file && Math.abs(heightAt(file, g, s[i].distance) - heightAt(file, g, s[j].distance)) >= 1) continue;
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
  if (closestApproach(g, file) < TRACK_WIDTH * 1.2) {
    warnings.push(
      findCrossings(file, g).some((c) => c.difference < 1)
        ? 'The track crosses itself at the same height. Give one part a height of 1 or more to make a bridge.'
        : 'The track touches itself. Try "Fit straights", change the corners, or give one part a height.',
    );
  }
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
    if (score < 0.6 && closestApproach(g, candidate) > TRACK_WIDTH * 1.8) best = { score, file: candidate };
  }
  return best?.file ?? null;
}

/** The most the end may miss the start (in spaces) and still count as joined up. */
export const CLOSE_ENOUGH_SPACES = 1.5;

/** How far the end of the track is from the start, in spaces, with every piece at its real size. */
export function openGap(file: TrackFile): number {
  try {
    return buildGeometry(file, SPACE_LENGTH, false).gap / SPACE_LENGTH;
  } catch {
    return Infinity;
  }
}

/** Is the track a closed loop: corners make a full circle and the end meets the start? */
export function isClosed(file: TrackFile): boolean {
  return Math.abs(totalTurn(file) - turnTarget(file)) < 0.5 && openGap(file) <= CLOSE_ENOUGH_SPACES;
}

/** Problems that stop you racing: the loop isn't joined up yet. */
export function closureProblems(file: TrackFile): string[] {
  const turn = totalTurn(file);
  const gap = openGap(file);
  const problems: string[] = [];
  if (Math.abs(turn - turnTarget(file)) >= 0.5) {
    const left = turnTarget(file) - turn;
    problems.push(`Corners turn ${Math.abs(turn)}°. You need ${Math.abs(left)}° more ${left > 0 ? 'right' : 'left'} to point back at the start.`);
  }
  if (gap > CLOSE_ENOUGH_SPACES) problems.push(`The end is ${gap.toFixed(1)} spaces from the start. Join it up (or press "Close the loop").`);
  return problems;
}

/** The finish straight and the grid straight (first and last pieces) need 4 spaces; others 1. */
function minSpaces(f: TrackFile, seg: TrackFile['segments'][number]): number {
  return seg === f.segments[0] || seg === f.segments[f.segments.length - 1] ? 4 : 1;
}

/**
 * "Close the loop": make the corners add up to a full circle, then change
 * the straight lengths (whole spaces) so the end meets the start. What you
 * see in the editor is then what you race. Returns null if it can't be done
 * by changing straights (the corners need to change too).
 */
export function closeLoop(file: TrackFile): TrackFile | null {
  let f = fixTurn(file);
  for (let round = 0; round < 8; round++) {
    const g = buildGeometry(f, SPACE_LENGTH, true);
    if (g.straightScales.some((x) => x <= 0.05)) return null;
    let changed = false;
    let k = 0;
    const segments = f.segments.map((seg) => {
      if (seg.type !== 'straight') return { ...seg };
      const scale = g.straightScales[k++];
      const spaces = Math.max(minSpaces(f, seg), Math.round(seg.spaces * scale));
      if (spaces !== seg.spaces) changed = true;
      return { ...seg, spaces };
    });
    f = { ...f, segments };
    if (!changed) break;
  }
  // Whole spaces can't be perfect: nudge straights by one space while that brings the end closer.
  let best = openGap(f);
  for (let step = 0; step < 30 && best > 0.3; step++) {
    let improved: TrackFile | null = null;
    f.segments.forEach((seg, i) => {
      if (seg.type !== 'straight') return;
      for (const d of [-1, 1]) {
        if (seg.spaces + d < minSpaces(f, seg)) continue;
        const tryF = { ...f, segments: f.segments.map((s2, j) => (j === i ? { ...s2, spaces: s2.spaces + d } : s2)) };
        const gap = openGap(tryF);
        if (gap < best - 0.01) {
          best = gap;
          improved = tryF;
        }
      }
    });
    if (!improved) break;
    f = improved;
  }
  return best <= CLOSE_ENOUGH_SPACES ? f : null;
}
