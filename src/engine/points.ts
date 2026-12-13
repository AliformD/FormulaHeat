/** Points for each finishing place (F1 style: 25 for a win, down to 1 for 10th). */
export const pointsTable = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export function pointsFor(place: number): number {
  return pointsTable[place - 1] ?? 0;
}

/** The fewest rounds a car needed for one lap (0 = no full lap yet). */
export function bestLap(lapRounds: number[]): number {
  return lapRounds.length ? Math.min(...lapRounds) : 0;
}
