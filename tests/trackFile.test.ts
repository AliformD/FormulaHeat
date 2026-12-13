import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import { checkTrackFile, trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import { buildGeometry, carPose, cornerRadius, sampleAt } from '../src/game/draw/trackGeometry';

const square: TrackFile = {
  id: 'sq',
  name: 'Square',
  defaultLaps: 1,
  segments: [
    { type: 'straight', spaces: 6 },
    { type: 'corner', spaces: 2, turn: 90, speed: 3 },
    { type: 'straight', spaces: 6 },
    { type: 'corner', spaces: 2, turn: 90, speed: 3 },
    { type: 'straight', spaces: 6 },
    { type: 'corner', spaces: 2, turn: 90, speed: 3 },
    { type: 'straight', spaces: 6 },
    { type: 'corner', spaces: 3, turn: 90, speed: 3, lineAfter: 0 },
  ],
};

describe('track files', () => {
  it('counts spaces and puts corner lines in the middle of corners (or where asked)', () => {
    const data = trackDataFromFile(square);
    expect(data.spaces).toBe(33);
    expect(data.corners.map((c) => c.afterSpace)).toEqual([6, 14, 22, 30]);
  });

  it('finds mistakes', () => {
    expect(checkTrackFile(square)).toEqual([]);
    const bad: TrackFile = { ...square, segments: square.segments.slice(0, 4) };
    expect(checkTrackFile(bad).length).toBeGreaterThan(0);
    const corner1: TrackFile = { ...square, segments: [square.segments[1], ...square.segments] };
    expect(checkTrackFile(corner1).some((p) => p.includes('first piece'))).toBe(true);
  });

  it('the loop closes: the end of the track meets the start', () => {
    for (const file of [square, riverside as TrackFile]) {
      const g = buildGeometry(file);
      const start = g.samples[0];
      const end = sampleAt(g, g.length - 0.001);
      expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeLessThan(1);
    }
  });

  it('has one start point per space, in order', () => {
    const g = buildGeometry(riverside as TrackFile);
    expect(g.spaces).toBe(trackDataFromFile(riverside as TrackFile).spaces);
    for (let i = 1; i < g.spaces; i++) expect(g.spaceStarts[i]).toBeGreaterThan(g.spaceStarts[i - 1]);
  });

  it('draws slow corners tighter than fast corners', () => {
    expect(cornerRadius(2)).toBeLessThan(cornerRadius(5));
  });

  it('puts the two lanes side by side', () => {
    const g = buildGeometry(square);
    const a = carPose(g, 2, 0);
    const b = carPose(g, 2, 1);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(28, 0);
  });

  it('every track in the data folder is valid', () => {
    const files = import.meta.glob('../src/data/tracks/*.json', { eager: true, import: 'default' }) as Record<string, TrackFile>;
    for (const [path, file] of Object.entries(files)) {
      if (!('segments' in file)) continue; // number-only test tracks
      expect({ path, problems: checkTrackFile(file) }).toEqual({ path, problems: [] });
      const scales = buildGeometry(file).straightScales;
      for (const s of scales) expect(s).toBeGreaterThan(0.5);
    }
  });
});
