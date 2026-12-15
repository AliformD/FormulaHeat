import type { Corner, TrackData } from './track';

/**
 * A track file, as saved in `src/data/tracks/`.
 *
 * A track is built from pieces ("segments") laid end to end, like a toy race set:
 *   - a straight of N spaces
 *   - a corner of N spaces that turns by some angle, with a speed limit
 *
 * The rules only need the spaces and corners. The drawing code uses the
 * same pieces to draw the track. On built-in tracks a slow corner (small
 * speed) is drawn tight and a fast one as a wide sweep. Corners made in the
 * track editor are drawn from their spaces instead (see `drawLength`), so the
 * speed limit and the size are separate choices.
 */
export interface TrackFile {
  id: string;
  name: string;
  /** One line about the track, shown in race setup. */
  description?: string;
  /** Laps used when you don't pick a number. */
  defaultLaps: number;
  /** The track pieces, in driving order. The finish line is at the start of the first piece. */
  segments: Segment[];
  /** The pit lane. Runs next to the track from the entry to the exit, past the finish line. */
  pit?: PitLane;
  /** Which way the first straight points, in degrees (0 = right, 90 = down). */
  startHeading?: number;
  /** Stuff drawn around the track. */
  scenery?: Scenery;
  /** Pit stops every car must make here (leave out to use the rules file: 1). */
  mandatoryStops?: number;
  /** True if this is one of the made-up number-only test tracks. */
  testOnly?: boolean;
}

export type Segment = StraightSegment | CornerSegment;

export interface StraightSegment {
  type: 'straight';
  spaces: number;
  /** How high this piece is, -3 to 3 (0 = ground). Only for looks: bridges and dips. */
  height?: number;
}

export interface CornerSegment {
  type: 'corner';
  spaces: number;
  /** How far it turns in degrees. Positive = turns right, negative = turns left. */
  turn: number;
  /** The printed speed limit. */
  speed: number;
  /** Which space of this corner the corner line comes after (0 = first). Default: the middle. */
  lineAfter?: number;
  /**
   * How long the corner is DRAWN, in spaces (only for looks). Corners made in
   * the track editor set this to their spaces, so the speed limit never changes
   * how big a corner looks. Left out (the built-in tracks): the size comes from
   * the speed, slow = tight.
   */
  drawLength?: number;
  /** How high this piece is, -3 to 3 (0 = ground). Only for looks: bridges and dips. */
  height?: number;
}

export interface PitLane {
  /** You enter the pit lane from this space (the entry is at the end of it). */
  entryAfterSpace: number;
  /** You come back onto the track at this space. */
  exitSpace: number;
  /** Which side of the track the pit lane is on. */
  side: 'left' | 'right';
}

export interface Scenery {
  /** Grandstands along these spaces (by space number). */
  grandstands?: number[];
  /** Trees: how many, spread around. */
  trees?: number;
  /** Ground color theme. */
  ground?: 'grass' | 'desert' | 'snow' | 'city';
  /** Water near the track: a lake in a big empty spot, or the sea along one side. */
  water?: 'lake' | 'sea-north' | 'sea-south' | 'sea-east' | 'sea-west';
  /** What the trees look like (default depends on the ground). */
  treeStyle?: 'leafy' | 'pine' | 'palm' | 'blossom';
  /** Buildings around the track (city tracks get some anyway). */
  buildings?: number;
}

/** Turns a track file into the numbers the rules need. */
export function trackDataFromFile(file: TrackFile): TrackData {
  const corners: Corner[] = [];
  let space = 0;
  for (const seg of file.segments) {
    if (seg.type === 'corner') {
      const lineAfter = seg.lineAfter ?? Math.ceil(seg.spaces / 2) - 1;
      corners.push({ afterSpace: space + lineAfter, speed: seg.speed });
    }
    space += seg.spaces;
  }
  return {
    id: file.id,
    name: file.name,
    spaces: space,
    corners,
    pit: file.pit ? { entryAfterSpace: file.pit.entryAfterSpace, exitSpace: file.pit.exitSpace } : undefined,
    mandatoryStops: file.mandatoryStops,
  };
}

/** Checks a track file for mistakes. Returns a list of problems (empty = all good). */
export function checkTrackFile(file: TrackFile): string[] {
  const problems: string[] = [];
  if (file.segments.length < 2) problems.push('A track needs at least 2 pieces.');
  if (file.segments[0]?.type !== 'straight') problems.push('The first piece must be a straight (the finish line is there).');
  let turn = 0;
  let total = 0;
  file.segments.forEach((seg, i) => {
    if (!Number.isInteger(seg.spaces) || seg.spaces < 1) problems.push(`Piece ${i + 1} needs 1 or more spaces.`);
    if (seg.height !== undefined && (!Number.isInteger(seg.height) || Math.abs(seg.height) > 3)) problems.push(`Piece ${i + 1}: height must be a whole number from -3 to 3.`);
    total += seg.spaces;
    if (seg.type === 'corner') {
      turn += seg.turn;
      if (seg.speed < 1 || seg.speed > 12) problems.push(`Corner ${i + 1} needs a speed from 1 to 12.`);
      if (seg.drawLength !== undefined && !(seg.drawLength > 0)) problems.push(`Corner ${i + 1}: drawn length must be more than 0.`);
      if (seg.lineAfter !== undefined && (seg.lineAfter < 0 || seg.lineAfter >= seg.spaces)) {
        problems.push(`Corner ${i + 1}: the corner line must be inside the corner.`);
      }
    }
  });
  // A loop turns a full circle (360 degrees). A figure of eight turns 0 (it goes over itself on a bridge).
  if (Math.abs(Math.abs(turn) - 360) > 0.5 && Math.abs(turn) > 0.5) problems.push(`The corners must turn a full circle (360 degrees) in total, or 0 for a figure of eight. Now: ${turn}.`);
  if (file.pit) {
    const p = file.pit;
    if (p.entryAfterSpace < 0 || p.entryAfterSpace >= total) problems.push('The pit entry is off the track.');
    if (p.exitSpace < 0 || p.exitSpace >= total) problems.push('The pit exit is off the track.');
  }
  return problems;
}
