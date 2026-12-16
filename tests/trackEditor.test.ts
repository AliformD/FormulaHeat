import { describe, expect, it } from 'vitest';
import riverside from '../src/data/tracks/riverside-park.json';
import desert from '../src/data/tracks/desert-mile.json';
import harbour from '../src/data/tracks/harbour-streets.json';
import alpine from '../src/data/tracks/alpine-ring.json';
import coastline from '../src/data/tracks/coastline.json';
import {
  autoPit,
  copyTrack,
  deleteCustomTrack,
  editorProblems,
  fixTurn,
  loadCustomTracks,
  newTrack,
  saveCustomTrack,
  switchPieceType,
  totalTurn,
  trackFromJson,
  trackSpaces,
  trackToJson,
  type TextStore,
} from '../src/engine/trackEditor';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import { Race } from '../src/engine/race';
import { allF1 } from '../src/engine/f1';
import { closeLoop, closureProblems, fitStraights, isClosed, layoutWarnings, openGap } from '../src/game/editor/layout';
import { emptyTrack, defaultPiece } from '../src/engine/trackEditor';

const builtIns = [riverside, desert, harbour, alpine, coastline] as TrackFile[];

function fakeStore(): TextStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('track editor', () => {
  it('starts with a track that is ready to race and looks right', () => {
    const t = newTrack('t1');
    expect(editorProblems(t)).toEqual([]);
    expect(layoutWarnings(t)).toEqual([]);
    expect(totalTurn(t)).toBe(360);
  });

  it('the built-in tracks pass the editor checks', () => {
    for (const t of builtIns) {
      expect(editorProblems(t), t.id).toEqual([]);
      expect(layoutWarnings(t), t.id).toEqual([]);
    }
  });

  it('a new track can be raced with the F1 rules', () => {
    const race = new Race({ track: trackDataFromFile(newTrack('t2')), cars: ['A', 'B', 'C'], laps: 1, seed: 3, f1: allF1, weather: 'dry' });
    expect(race.cars.length).toBe(3);
    expect(race.requiredStops).toBe(1);
  });

  it('finds the problems people will make', () => {
    const t = newTrack('t3');
    t.segments.splice(1, 1); // remove a corner: only 270 degrees now
    t.name = ' ';
    const problems = editorProblems(t);
    expect(problems.some((p) => p.includes('360'))).toBe(true);
    expect(problems.some((p) => p.includes('name'))).toBe(true);
    expect(editorProblems(newTrack('riverside-park'), ['riverside-park']).some((p) => p.includes('id'))).toBe(true);
  });

  it('"Fix the turn" makes the corners add up to a full circle', () => {
    const t = newTrack('t4');
    (t.segments[1] as { turn: number }).turn = 45;
    expect(totalTurn(t)).toBe(315);
    const fixed = fixTurn(t);
    expect(totalTurn(fixed)).toBe(360);
    expect(totalTurn(t)).toBe(315); // the original is not changed
  });

  it('switches a piece between straight and corner', () => {
    const corner = switchPieceType({ type: 'straight', spaces: 8 });
    expect(corner.type).toBe('corner');
    expect(corner.spaces).toBeLessThanOrEqual(6);
    expect(switchPieceType(corner)).toEqual({ type: 'straight', spaces: corner.spaces });
  });

  it('puts the pit lane around the finish line', () => {
    const t = autoPit(newTrack('t5'));
    expect(t.pit!.entryAfterSpace).toBe(trackSpaces(t) - 4);
    expect(t.pit!.exitSpace).toBeLessThan(t.pit!.entryAfterSpace);
  });

  it('saves, loads and deletes tracks', () => {
    const store = fakeStore();
    expect(loadCustomTracks(store)).toEqual([]);
    const t = newTrack('mine');
    expect(saveCustomTrack(t, store)).toBe(true);
    t.name = 'Renamed';
    saveCustomTrack(t, store); // same id: replaces
    const list = loadCustomTracks(store);
    expect(list.length).toBe(1);
    expect(list[0].name).toBe('Renamed');
    deleteCustomTrack('mine', store);
    expect(loadCustomTracks(store)).toEqual([]);
    store.data.set('formulaheat.tracks', 'not json');
    expect(loadCustomTracks(store)).toEqual([]);
  });

  it('copies a track to text and back', () => {
    const t = copyTrack(riverside as TrackFile, 'copy-1');
    const back = trackFromJson(trackToJson(t));
    expect(back).toEqual(t);
    expect(typeof trackFromJson('hello')).toBe('string');
    expect(typeof trackFromJson('{"id":"x"}')).toBe('string');
  });

  it('"Fit straights" finds a neat shape after a corner changes', () => {
    const t = newTrack('t6');
    t.segments[2] = { type: 'straight', spaces: 14 };
    t.segments[6] = { type: 'straight', spaces: 2 };
    expect(layoutWarnings(t).length).toBeGreaterThan(0);
    const fitted = fitStraights(t);
    expect(fitted).not.toBeNull();
    expect(layoutWarnings(fitted!)).toEqual([]);
    expect(trackSpaces(fitted!)).toBe(trackSpaces(t));
  });

  it('the ready-made oval is a truly closed loop (what you see is what you race)', () => {
    expect(openGap(newTrack('o'))).toBeLessThan(0.5);
    expect(isClosed(newTrack('o'))).toBe(true);
  });

  it('a new blank track is open until you join it up', () => {
    const t = emptyTrack('e');
    expect(isClosed(t)).toBe(false);
    expect(closureProblems(t).length).toBeGreaterThan(0);
    // Build a square piece by piece: turn, straight, turn, straight, turn, straight, turn, straight.
    for (let i = 0; i < 4; i++) t.segments.push(defaultPiece('corner'), { type: 'straight', spaces: i === 3 ? 4 : 6 });
    expect(Math.abs(openGap(t))).toBeGreaterThan(1.5);
    const closed = closeLoop(t)!;
    expect(closed).not.toBeNull();
    expect(isClosed(closed)).toBe(true);
    expect(closureProblems(closed)).toEqual([]);
    expect(closed.segments[0].spaces).toBeGreaterThanOrEqual(4);
    expect(closed.segments[closed.segments.length - 1].spaces).toBeGreaterThanOrEqual(4);
  });

  it('left turns turn the other way', () => {
    const left = defaultPiece('corner', true);
    expect(left.type === 'corner' && left.turn).toBe(-90);
  });

  it('every built-in track is a closed loop with no editor problems', () => {
    const files = import.meta.glob('../src/data/tracks/*.json', { eager: true, import: 'default' }) as Record<string, TrackFile>;
    for (const [path, file] of Object.entries(files)) {
      if (path.includes('test-')) continue;
      expect(editorProblems(file), path).toEqual([]);
      expect(isClosed(file), path).toBe(true);
    }
  });
});

describe('corner speed and size are separate', () => {
  it('changing a corner speed limit never changes its spaces or its drawn shape', async () => {
    const { setCornerSpeed } = await import('../src/engine/trackEditor');
    const { buildGeometry, cornerDrawLength, SPACE_LENGTH } = await import('../src/game/draw/trackGeometry');
    for (const start of [newTrack('t'), copyTrack(riverside as TrackFile)]) {
      const i = start.segments.findIndex((s) => s.type === 'corner');
      const seg = start.segments[i] as Extract<TrackFile['segments'][number], { type: 'corner' }>;
      const before = buildGeometry(start, SPACE_LENGTH, false);
      for (const speed of [1, 10]) {
        const next = copyTrack(start);
        next.segments[i] = setCornerSpeed(seg, speed, cornerDrawLength(seg) / SPACE_LENGTH);
        const after = buildGeometry(next, SPACE_LENGTH, false);
        expect(next.segments[i].spaces).toBe(seg.spaces);
        expect(after.gap).toBeCloseTo(before.gap, 6);
        expect(after.length).toBeCloseTo(before.length, 6);
      }
    }
  });

  it('a big wide corner can have speed 1, and a tight one speed 10', () => {
    const t = newTrack('t');
    t.segments[1] = { type: 'corner', spaces: 8, turn: 90, speed: 1, drawLength: 8 };
    t.segments[3] = { type: 'corner', spaces: 1, turn: 90, speed: 10, drawLength: 1 };
    expect(editorProblems(t).filter((p) => /speed/.test(p))).toEqual([]);
  });

  it('changing a corner\'s spaces resizes it but keeps its speed limit', async () => {
    const { setPieceSpaces } = await import('../src/engine/trackEditor');
    const seg = defaultPiece('corner');
    const bigger = setPieceSpaces(seg, 6);
    expect(bigger).toMatchObject({ type: 'corner', spaces: 6, drawLength: 6, speed: 4 });
  });
});

describe('editor draft and many saved tracks', () => {
  it('keeps the open track (even unsaved) so it comes back after a test drive', async () => {
    const { saveEditorDraft, loadEditorDraft } = await import('../src/engine/trackEditor');
    const store = fakeStore();
    expect(loadEditorDraft(store)).toBeNull();
    const t = newTrack('custom-draft');
    t.name = 'Half done';
    saveEditorDraft({ track: t, dirty: true }, store);
    const back = loadEditorDraft(store)!;
    expect(back.track.name).toBe('Half done');
    expect(back.dirty).toBe(true);
    expect(loadCustomTracks(store)).toEqual([]); // a draft is not a saved track
  });

  it('saves as many tracks as you like', () => {
    const store = fakeStore();
    for (let i = 0; i < 50; i++) {
      const t = newTrack(`custom-${i}`);
      t.name = `Track ${i}`;
      expect(saveCustomTrack(t, store)).toBe(true);
    }
    expect(loadCustomTracks(store)).toHaveLength(50);
  });
});
