import { describe, expect, it } from 'vitest';
import crossover from '../src/data/tracks/crossover-park.json';
import { checkTrackFile, type TrackFile } from '../src/engine/trackFile';
import { totalTurn, turnTarget } from '../src/engine/trackEditor';
import { findCrossings, heightAt } from '../src/game/draw/elevation';
import { isClosed, layoutWarnings } from '../src/game/editor/layout';
import { buildGeometry } from '../src/game/draw/trackGeometry';

const track = crossover as TrackFile;

describe('height and bridges (looks only)', () => {
  it('a figure of eight turns 0 degrees and is a valid, closed track', () => {
    expect(totalTurn(track)).toBe(0);
    expect(turnTarget(track)).toBe(0);
    expect(checkTrackFile(track)).toEqual([]);
    expect(isClosed(track)).toBe(true);
  });

  it('finds the crossing, with the raised straight on top', () => {
    const geo = buildGeometry(track);
    const crossings = findCrossings(track, geo);
    expect(crossings.length).toBe(1);
    expect(crossings[0].difference).toBe(2);
    expect(heightAt(track, geo, crossings[0].upper)).toBe(2);
    expect(heightAt(track, geo, crossings[0].lower)).toBe(0);
  });

  it('crossing on a bridge is fine; crossing at the same height is a warning', () => {
    expect(layoutWarnings(track)).toEqual([]);
    const flat: TrackFile = { ...track, segments: track.segments.map((s) => ({ ...s, height: undefined })) };
    expect(layoutWarnings(flat).join(' ')).toContain('same height');
  });

  it('a height outside -3 to 3 is a mistake', () => {
    const bad: TrackFile = { ...track, segments: track.segments.map((s, i) => (i === 2 ? { ...s, height: 5 } : s)) };
    expect(checkTrackFile(bad).join(' ')).toContain('height');
  });
});
