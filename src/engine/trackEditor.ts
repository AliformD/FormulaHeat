import { checkTrackFile, type CornerSegment, type Segment, type TrackFile } from './trackFile';
import { clampLaps } from './race';

/**
 * The rules side of the track editor: making, changing, checking and
 * saving your own tracks. No graphics here (the editor screen draws).
 *
 * Saved tracks live in the browser (localStorage), like the season save.
 */

const STORAGE_KEY = 'formulaheat.tracks';
/** The track open in the editor right now (saved or not), so it comes back after a test drive or a quit. */
const DRAFT_KEY = 'formulaheat.editorDraft';

/** The smallest and biggest tracks the editor allows (in spaces). */
export const editorLimits = { minSpaces: 30, maxSpaces: 140, maxPieces: 30, maxPieceSpaces: 20 };

/** The speeds a corner can have, and the turn angles you can pick. */
export const cornerSpeeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const turnAngles = [-180, -150, -135, -120, -105, -90, -75, -60, -45, -30, -15, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 180];

/** Something that can hold saved text. In the browser that is localStorage; tests pass a fake one. */
export interface TextStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStore(): TextStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // Some browsers block storage (private mode).
  }
}

/** A new id for a track made in the editor. */
export function newTrackId(): string {
  return `custom-${Date.now().toString(36)}`;
}

/**
 * A blank track to build piece by piece: just the finish straight.
 * Add pieces until the end meets the start again.
 */
export function emptyTrack(id = newTrackId()): TrackFile {
  return {
    id,
    name: 'My Track',
    description: 'Made in the track editor.',
    defaultLaps: 2,
    startHeading: 0,
    segments: [{ type: 'straight', spaces: 10 }],
    scenery: { grandstands: [2, 3, 4, 5], trees: 30, ground: 'grass' },
  };
}

/** A simple ready-made track: a rounded rectangle with 4 corners (a closed loop). */
export function newTrack(id = newTrackId()): TrackFile {
  return {
    id,
    name: 'My Track',
    description: 'Made in the track editor.',
    defaultLaps: 2,
    startHeading: 0,
    segments: [
      { type: 'straight', spaces: 8 },
      { type: 'corner', spaces: 3, turn: 90, speed: 4 },
      { type: 'straight', spaces: 7 },
      { type: 'corner', spaces: 3, turn: 90, speed: 3 },
      { type: 'straight', spaces: 13 },
      { type: 'corner', spaces: 3, turn: 90, speed: 4 },
      { type: 'straight', spaces: 6 },
      { type: 'corner', spaces: 3, turn: 90, speed: 5 },
      { type: 'straight', spaces: 4 },
    ],
    pit: { entryAfterSpace: 46, exitSpace: 3, side: 'right' },
    scenery: { grandstands: [2, 3, 4, 5], trees: 30, ground: 'grass' },
  };
}

/** A deep copy, so editing never changes the original (a built-in track, say). */
export function copyTrack(file: TrackFile, newId?: string): TrackFile {
  const copy = JSON.parse(JSON.stringify(file)) as TrackFile;
  delete copy.testOnly;
  if (newId) copy.id = newId;
  return copy;
}

export function trackSpaces(file: TrackFile): number {
  return file.segments.reduce((sum, s) => sum + s.spaces, 0);
}

/** All the corners added up, in degrees. A closed loop is +360 (clockwise) or -360, a figure of eight 0. */
export function totalTurn(file: TrackFile): number {
  return file.segments.reduce((sum, s) => sum + (s.type === 'corner' ? s.turn : 0), 0);
}

/**
 * Which full turn the corners should add up to: +360 (a loop going
 * clockwise), -360 (anticlockwise), or 0 for a figure of eight (it turns
 * right a full circle and left a full circle, crossing itself on a bridge).
 */
export function turnTarget(file: TrackFile): number {
  const now = totalTurn(file);
  let right = 0;
  let left = 0;
  for (const s of file.segments) if (s.type === 'corner') (s.turn > 0 ? (right += s.turn) : (left += s.turn));
  if (Math.abs(now) < 180 && right >= 270 && left <= -270) return 0;
  return now >= 0 ? 360 : -360;
}

/** A new piece to add: a straight, or a 90 degree corner (right unless `left`). */
export function defaultPiece(type: Segment['type'], left = false): Segment {
  return type === 'straight' ? { type: 'straight', spaces: 4 } : ({ type: 'corner', spaces: 3, turn: left ? -90 : 90, speed: 4, drawLength: 3 } as CornerSegment);
}

/** Turn a piece into the other type (keeps its length). */
export function switchPieceType(seg: Segment): Segment {
  if (seg.type === 'corner') return { type: 'straight', spaces: seg.spaces };
  const spaces = Math.max(1, Math.min(seg.spaces, 6));
  return { ...(defaultPiece('corner') as CornerSegment), spaces, drawLength: spaces };
}

/**
 * Change a corner's speed limit. The corner keeps its size on screen: the
 * speed limit never changes how big a corner looks or how many spaces it has.
 * (Older corners that were sized by their speed get their size fixed first.)
 */
export function setCornerSpeed(seg: CornerSegment, speed: number, drawnLengthNow: number): CornerSegment {
  return { ...seg, speed, drawLength: seg.drawLength ?? drawnLengthNow };
}

/**
 * Change how many spaces a piece has. A corner grows or shrinks on screen to
 * match (its speed limit stays the same).
 */
export function setPieceSpaces(seg: Segment, spaces: number, drawnLengthNow?: number): Segment {
  if (seg.type === 'straight') return { ...seg, spaces };
  const out: CornerSegment = { ...seg, spaces };
  const drawn = seg.drawLength ?? drawnLengthNow ?? seg.spaces;
  out.drawLength = Math.round(((drawn * spaces) / seg.spaces) * 100) / 100;
  if (out.lineAfter !== undefined && out.lineAfter >= spaces) delete out.lineAfter;
  return out;
}

/**
 * "Fix the turn": change the corner angles a little so they add up to a
 * full circle (360). The difference is spread over the corners, biggest
 * corners first, in steps of 15 degrees. Returns a new track.
 */
export function fixTurn(file: TrackFile): TrackFile {
  const out = copyTrack(file);
  const corners = out.segments.filter((s): s is CornerSegment => s.type === 'corner');
  if (corners.length === 0) return out;
  const now = totalTurn(out);
  const target = turnTarget(out);
  let left = target - now;
  // Biggest corners take the change first; go round until it is all used.
  const order = [...corners].sort((a, b) => Math.abs(b.turn) - Math.abs(a.turn));
  for (let guard = 0; Math.abs(left) >= 0.5 && guard < 200; guard++) {
    const c = order[guard % order.length];
    const step = Math.sign(left) * Math.min(15, Math.abs(left));
    const next = c.turn + step;
    if (next === 0 || Math.abs(next) > 180) continue;
    c.turn = next;
    left -= step;
  }
  return out;
}

/** A sensible pit lane: in on the last straight, out a few spaces after the finish line. */
export function autoPit(file: TrackFile): TrackFile {
  const out = copyTrack(file);
  const total = trackSpaces(out);
  const firstLength = out.segments[0]?.spaces ?? 4;
  out.pit = {
    entryAfterSpace: Math.max(0, total - 4),
    exitSpace: Math.max(1, Math.min(firstLength - 2, 3)),
    side: out.pit?.side ?? 'right',
  };
  return out;
}

/** Everything wrong with a track, in plain words. Empty = ready to race. */
export function editorProblems(file: TrackFile, otherIds: string[] = []): string[] {
  const problems = checkTrackFile(file);
  const total = trackSpaces(file);
  if (!file.name.trim()) problems.push('Give the track a name.');
  if (total < editorLimits.minSpaces) problems.push(`Too short: ${total} spaces (at least ${editorLimits.minSpaces}).`);
  if (total > editorLimits.maxSpaces) problems.push(`Too long: ${total} spaces (at most ${editorLimits.maxSpaces}).`);
  if (file.segments.length > editorLimits.maxPieces) problems.push(`Too many pieces (at most ${editorLimits.maxPieces}).`);
  if (!file.segments.some((s) => s.type === 'corner')) problems.push('A track needs corners.');
  if (file.segments[0]?.type === 'straight' && file.segments[0].spaces < 4) problems.push('The first straight (the finish) needs 4 or more spaces.');
  const last = file.segments[file.segments.length - 1];
  if (!last || last.type !== 'straight' || last.spaces < 4) problems.push('The last piece must be a straight of 4 or more spaces (the starting grid is there).');
  if (otherIds.includes(file.id)) problems.push('Another track already uses this id.');
  if (file.pit) {
    const { entryAfterSpace: entry, exitSpace: exit } = file.pit;
    // The pit lane must run past the finish line: entry near the end, exit near the start.
    if (!(exit < entry)) problems.push('The pit exit must come after the finish line (exit space smaller than entry space).');
  }
  return problems;
}

/** Your saved tracks. */
export function loadCustomTracks(store: TextStore | null = browserStore()): TrackFile[] {
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as TrackFile[];
    return Array.isArray(list) ? list.filter((t) => t && Array.isArray(t.segments) && typeof t.id === 'string') : [];
  } catch {
    return [];
  }
}

function writeAll(list: TrackFile[], store: TextStore | null): boolean {
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Save (or replace, by id) a track. Returns false if the browser won't save. */
export function saveCustomTrack(file: TrackFile, store: TextStore | null = browserStore()): boolean {
  const list = loadCustomTracks(store).filter((t) => t.id !== file.id);
  list.push(copyTrack(file));
  return writeAll(list, store);
}

export function deleteCustomTrack(id: string, store: TextStore | null = browserStore()): boolean {
  return writeAll(
    loadCustomTracks(store).filter((t) => t.id !== id),
    store,
  );
}

/** What the editor had open: the track, and whether it had changes that weren't saved. */
export interface EditorDraft {
  track: TrackFile;
  dirty: boolean;
}

/**
 * Keep the track that is open in the editor, even if it was never saved as a
 * track. Only one draft is kept (the one you're working on); your saved
 * tracks are separate and there is no limit on how many you save.
 */
export function saveEditorDraft(draft: EditorDraft, store: TextStore | null = browserStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(DRAFT_KEY, JSON.stringify({ track: draft.track, dirty: draft.dirty }));
    return true;
  } catch {
    return false;
  }
}

/** The track that was open in the editor last time, or null. */
export function loadEditorDraft(store: TextStore | null = browserStore()): EditorDraft | null {
  if (!store) return null;
  try {
    const raw = store.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as EditorDraft;
    if (!d || !d.track || !Array.isArray(d.track.segments) || typeof d.track.id !== 'string') return null;
    return { track: d.track, dirty: !!d.dirty };
  } catch {
    return null;
  }
}

/** Track file as text, to copy out (share it, or put it in src/data/tracks/). */
export function trackToJson(file: TrackFile): string {
  return JSON.stringify(file, null, 2);
}

/** Read a track from pasted text. Returns the track, or a reason it didn't work. */
export function trackFromJson(text: string): TrackFile | string {
  try {
    const t = JSON.parse(text) as TrackFile;
    if (!t || typeof t !== 'object' || !Array.isArray(t.segments)) return 'That is not a track file.';
    if (typeof t.id !== 'string' || typeof t.name !== 'string') return 'The track needs an id and a name.';
    t.defaultLaps = clampLaps(t.defaultLaps ?? 2);
    return t;
  } catch {
    return 'That text is not valid JSON.';
  }
}
