# data/

Plain data files (JSON). No code.

Later this folder holds tracks, cards, upgrade cards, and balance numbers.
Adding a new track means adding a file here, not changing code.

- `game-info.json`: the game's name and version, shown on the title screen.
- `rules/base-rules.json`: the numbers for the base rules (hand size, Heat, cooldowns, starting deck).
- `tracks/`: the tracks. Two kinds:
  - **Number-only test tracks** (`test-*.json`): just spaces and corners.
  - **Real tracks** (like `riverside-park.json`): built from pieces, like a toy race set.
    Each piece is a `straight` (some spaces) or a `corner` (some spaces, how far it turns, and its speed limit).
    The corners must add up to a full circle (360). The drawing code makes slow corners tight and fast corners wide,
    and stretches the straights a tiny bit so the loop closes. Also: `pit` (pit lane entry and exit), `scenery`.
    To check a new track's shape: `npx tsx scripts/preview-track.ts src/data/tracks/my-track.json out.svg`.
