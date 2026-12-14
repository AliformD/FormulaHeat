import { describe, expect, it } from 'vitest';
import { editorProblems } from '../src/engine/trackEditor';
import { isClosed, layoutWarnings } from '../src/game/editor/layout';
import { sketchToTrack } from '../src/game/editor/sketch';
import { createRng } from '../src/engine/random';

const rng = createRng(4);
const wobble = () => (rng.next() - 0.5) * 6;

/** Points along a polygon, like a shaky hand drawing it. */
function drawPolygon(corners: [number, number][], step = 0.03) {
  const pts: { x: number; y: number }[] = [];
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length];
    for (let t = 0; t < 1; t += step) pts.push({ x: ax + (bx - ax) * t + wobble(), y: ay + (by - ay) * t + wobble() });
  });
  return pts;
}

describe('draw a track', () => {
  it('turns a drawn rectangle into a closed track with 4 corners', () => {
    const t = sketchToTrack(drawPolygon([[0, 0], [600, 0], [600, 300], [0, 300]]))!;
    expect(t).not.toBeNull();
    expect(isClosed(t)).toBe(true);
    expect(t.segments.filter((s) => s.type === 'corner').length).toBe(4);
    expect(editorProblems(t)).toEqual([]);
    expect(layoutWarnings(t)).toEqual([]);
  });

  it('keeps left and right turns (an L shape has one corner the other way)', () => {
    const t = sketchToTrack(drawPolygon([[0, 0], [0, 400], [500, 400], [500, 250], [200, 250], [200, 0]]))!;
    expect(isClosed(t)).toBe(true);
    const turns = t.segments.filter((s) => s.type === 'corner').map((s) => (s.type === 'corner' ? Math.sign(s.turn) : 0));
    expect(turns.filter((d) => d > 0).length).toBe(1);
    expect(turns.filter((d) => d < 0).length).toBe(5);
  });

  it('makes about as many spaces as asked', () => {
    const t = sketchToTrack(drawPolygon([[0, 0], [600, 0], [600, 300], [0, 300]]), { targetSpaces: 80 })!;
    const spaces = t.segments.reduce((a, s) => a + s.spaces, 0);
    expect(spaces).toBeGreaterThan(65);
    expect(spaces).toBeLessThan(95);
  });

  it('one grid square = one space: a 20 x 10 square loop is about 60 spaces', () => {
    const sq = 36;
    const t = sketchToTrack(drawPolygon([[0, 0], [20 * sq, 0], [20 * sq, 10 * sq], [0, 10 * sq]], 0.02), { spacePx: sq })!;
    expect(isClosed(t)).toBe(true);
    const spaces = t.segments.reduce((a, s) => a + s.spaces, 0);
    expect(spaces).toBeGreaterThan(50);
    expect(spaces).toBeLessThan(66);
    expect(t.segments.every((s) => s.spaces <= 20)).toBe(true);
  });

  it('a bigger drawing makes a longer track (no rescaling)', () => {
    const sq = 36;
    const small = sketchToTrack(drawPolygon([[0, 0], [16 * sq, 0], [16 * sq, 8 * sq], [0, 8 * sq]], 0.02), { spacePx: sq })!;
    const big = sketchToTrack(drawPolygon([[0, 0], [32 * sq, 0], [32 * sq, 14 * sq], [0, 14 * sq]], 0.02), { spacePx: sq })!;
    const len = (t: typeof small) => t.segments.reduce((a, s) => a + s.spaces, 0);
    expect(len(big)).toBeGreaterThan(len(small) + 25);
  });

  it('gives up on a scribble that is too small', () => {
    expect(sketchToTrack([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 0 }])).toBeNull();
  });
});
