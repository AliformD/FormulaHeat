# Tracks

Five tracks come with the game. Their names, shapes and look are our own.

| Track | Spaces | Corner speeds (in order) | Default laps | What it's like |
| --- | --- | --- | --- | --- |
| Riverside Park | 56 | 4, 5, 2, 4, 3, 4 | 2 | A flowing park circuit with one tight hairpin. |
| Desert Mile | 62 | 5, 2, 6, 3 | 2 | Long flat-out straights and a few big brakes. Slipstream heaven. |
| Harbour Streets | 54 | 2, 3, 3, 1, 4, 2 | 3 | Tight city streets. Slow corners, chicanes. |
| Alpine Ring | 64 | 4, 3, 5, 2, 6, 3 | 2 | A mountain circuit with a bit of everything. |
| Coastline GP | 66 | 6, 5, 7, 3, 4, 5 | 2 | Fast sweeping bends along the sea. |

## Matching the real boards

The plan says the five tracks should have the **same number of spaces and the
same corner speeds** as the Heat boards you own. We didn't have photos of the
boards yet, so the numbers above are our **best estimates** of a typical board
(50 to 70 spaces, 4 to 6 corners, speeds 1 to 7).

To match a board:

1. Count the spaces on the board, and write down each corner's speed and how
   many spaces come before it.
2. Open the track file in `src/data/tracks/` and change the `spaces` of the
   straights and the `speed` of the corners.
3. The corners must still turn 360 degrees in total. The drawing code
   stretches the straights a little so the loop closes.
4. Check the shape: `npx tsx scripts/preview-track.ts src/data/tracks/my-track.json out.svg`.
   Or let the helper pick good straight lengths:
   `npx tsx scripts/design-track.ts in.json <total spaces> out.json`.

Or send Claude photos of the boards and it will do this for you.

From Phase 15 on, you can also build tracks in the track editor.
