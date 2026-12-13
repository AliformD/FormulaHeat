/**
 * The track, as numbers only (no drawing).
 *
 * The track is a loop of spaces numbered 0, 1, 2 ... up to `spaces - 1`.
 * Each space has 2 lanes, so 2 cars fit side by side.
 * The finish line sits just before space 0.
 *
 * A corner line sits between two spaces. `afterSpace: 9` means the corner
 * line is between space 9 and space 10. You "cross" it when you move from
 * space 9 (or earlier) to space 10 (or later).
 */

export interface Corner {
  /** The corner line is right after this space. */
  afterSpace: number;
  /** The printed speed limit. */
  speed: number;
}

export interface TrackData {
  id: string;
  name: string;
  /** How many spaces in one lap. */
  spaces: number;
  corners: Corner[];
  /** The pit lane, if the track has one (used from Phase 8). */
  pit?: { entryAfterSpace: number; exitSpace: number };
  /** Pit stops every car must make here (leave out to use the rules file). */
  mandatoryStops?: number;
}

/** A corner you cross on one move, with where it is in "race distance". */
export interface CornerCrossing {
  corner: Corner;
  /** The race distance of the space just before the corner line. */
  lineAt: number;
}

/**
 * Race distance: cars keep a single growing number for where they are.
 * Space 5 on lap 1 = 5. Space 5 on lap 2 = spaces + 5. The start grid is
 * behind the line, so its distances are below 0 (-1, -2 ...).
 * This makes "who is ahead" just "who has the bigger number".
 */
export function spaceOf(track: TrackData, distance: number): number {
  return ((distance % track.spaces) + track.spaces) % track.spaces;
}

/** All corner lines crossed when moving from `from` to `to` (race distance), in order. */
export function cornersCrossed(track: TrackData, from: number, to: number): CornerCrossing[] {
  const result: CornerCrossing[] = [];
  if (to <= from) return result;
  const firstLap = Math.floor(from / track.spaces) - 1;
  const lastLap = Math.floor(to / track.spaces) + 1;
  for (let lap = firstLap; lap <= lastLap; lap++) {
    for (const corner of track.corners) {
      const lineAt = lap * track.spaces + corner.afterSpace;
      // Crossed = started on or before the space before the line, ended past it.
      if (from <= lineAt && to >= lineAt + 1) result.push({ corner, lineAt });
    }
  }
  return result.sort((a, b) => a.lineAt - b.lineAt);
}

/** The next corner line at or ahead of `distance`, and how many spaces away it is. */
export function nextCorner(track: TrackData, distance: number): { corner: Corner; spacesAway: number } | null {
  let best: { corner: Corner; spacesAway: number } | null = null;
  for (const corner of track.corners) {
    // Spaces until you'd cross it (1 = crossing it with a 1 move).
    let away = corner.afterSpace + 1 - spaceOf(track, distance);
    if (away <= 0) away += track.spaces;
    if (!best || away < best.spacesAway) best = { corner, spacesAway: away };
  }
  return best;
}

/** Checks a track file for mistakes. Returns a list of problems (empty = all good). */
export function checkTrack(track: TrackData): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(track.spaces) || track.spaces < 10) problems.push('A track needs at least 10 spaces.');
  const seen = new Set<number>();
  for (const c of track.corners) {
    if (c.afterSpace < 0 || c.afterSpace >= track.spaces) problems.push(`Corner after space ${c.afterSpace} is off the track.`);
    if (seen.has(c.afterSpace)) problems.push(`Two corners after space ${c.afterSpace}.`);
    if (c.speed < 1) problems.push(`Corner after space ${c.afterSpace} needs a speed of 1 or more.`);
    seen.add(c.afterSpace);
  }
  return problems;
}
