# Tracks

Nineteen tracks come with the game. Their names, shapes and look are our own.

| Track | Spaces | Corner speeds (in order) | Default laps | What it's like |
| --- | --- | --- | --- | --- |
| Riverside Park | 56 | 4, 5, 2, 4, 3, 4 | 2 | A flowing park circuit with one tight hairpin. |
| Desert Mile | 62 | 5, 2, 6, 3 | 2 | Long flat-out straights and a few big brakes. Slipstream heaven. |
| Harbour Streets | 57 | 2, 3, 3, 1, 4, 2 | 3 | Tight city streets. Slow corners, chicanes. |
| Alpine Ring | 64 | 4, 3, 5, 2, 6, 3 | 2 | A mountain circuit with a bit of everything. |
| Coastline GP | 66 | 6, 5, 7, 3, 4, 5 | 2 | Fast sweeping bends along the sea. |

### The extra 14 (added after the first playtest)

These are loosely inspired by the *shapes* of famous F1 circuits (a city strip,
a fast seaside street track, a hill-top esses-and-hairpin track, an old speed
bowl...). Names, details and art are our own. They are made by
`scripts/make-tracks.ts` from rough outlines: each outline point is a corner
with a speed, the legs between are straights, and the loop is closed by
nudging straights. Change an outline and run `npx tsx scripts/make-tracks.ts`
(add `--dry --sheet out.html` for a picture of all of them without writing files).

| Track | Spaces | Corner speeds (in order) | Default laps | What it's like |
| --- | --- | --- | --- | --- |
| Neon Strip | 66 | 2, 3, 3, 4, 2, 4, 6 | 2 | A night race down the boulevard: huge straights and hard stops. |
| Red Sea Sprint | 68 | 8, 8, 3, 2, 5, 8, 7, 8, 3, 2, 4 | 2 | Long, thin and very fast. Flat-out kinks, a hairpin at each end. |
| Lone Star Ridge | 81 | 9, 2, 6, 6, 6, 5, 4, 3, 2, 3, 3 | 2 | Uphill into a hairpin, a snake of esses, then a mile-long straight. |
| Parkland Flat-Out | 67 | 3, 3, 8, 4, 4, 3, 4, 9, 3, 3, 6, 6, 7, 9 | 2 | Old-school speed bowl in a royal park. Chicanes break up the straights. |
| Forest Ridge | 82 | 9, 4, 5, 4, 6, 5, 7, 6, 3, 2, 3, 9, 2, 7, 7 | 2 | A long run through the woods: hairpin, a famous-feeling uphill swoop, a bus-stop chicane. |
| Cliffside Streets | 55 | 4, 3, 2, 3, 2, 1, 3, 2 | 3 | Barriers everywhere. The slowest hairpin in the game and a tunnel run. |
| Airfield Classic | 76 | 6, 4, 7, 7, 3, 6, 8, 3, 5, 7, 4, 5, 9 | 2 | Built on an old airfield. Fast, flowing, and brave in the quick bends. |
| Valley Bowl | 54 | 3, 3, 5, 6, 3, 3, 6, 8 | 2 | Anti-clockwise in a bowl: a plunging S at the start and a long climb home. |
| Oasis Circuit | 64 | 4, 5, 5, 9, 2, 3, 2, 3, 3 | 2 | Under the floodlights in the desert: hairpins, straights and big stops. |
| Marina Lights | 75 | 3, 2, 3, 3, 3, 2, 4, 5, 7, 3, 3, 3, 3, 4 | 2 | Ninety-degree turns all night long around the bay. Bring cool cards. |
| Dune Coast | 58 | 6, 5, 4, 3, 4, 5, 4, 6, 4, 3 | 3 | Short and up-and-down between the sand dunes, with steep banked turns. |
| Lakeside Park | 63 | 8, 3, 5, 5, 9, 3, 4, 7, 6, 4, 7 | 2 | Around a lake in the city park: quick chicanes and a fast back section. |
| Sakura Esses | 67 | 4, 2, 7, 6, 5, 6, 6, 5, 4, 2, 4, 8, 3, 9 | 2 | A drivers’ favourite: the long esses climb, then a hairpin and a flat-out curve. |
| Twisty Hollow | 60 | 3, 4, 3, 4, 2, 3, 3, 5, 4 | 3 | Never a moment to breathe: one corner after another in a dusty hollow. |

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
