import { describe, expect, it } from 'vitest';
import { angleDiff, buildClosedPath, pointAt } from '../src/game/draw/trackPath';

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

describe('track path math', () => {
  it('passes through the first control point', () => {
    const path = buildClosedPath(square);
    expect(pointAt(path, 0).x).toBeCloseTo(0);
    expect(pointAt(path, 0).y).toBeCloseTo(0);
  });

  it('wraps around after one full lap', () => {
    const path = buildClosedPath(square);
    const a = pointAt(path, 10);
    const b = pointAt(path, 10 + path.length);
    expect(b.x).toBeCloseTo(a.x);
    expect(b.y).toBeCloseTo(a.y);
  });

  it('has a sensible length for a 100 x 100 loop', () => {
    const { length } = buildClosedPath(square);
    expect(length).toBeGreaterThan(300);
    expect(length).toBeLessThan(450);
  });

  it('needs at least 3 points', () => {
    expect(() => buildClosedPath(square.slice(0, 2))).toThrow();
  });

  it('finds the shortest turn between two angles', () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(Math.PI * 0.9, -Math.PI * 0.9)).toBeCloseTo(Math.PI * 0.2);
  });
});
