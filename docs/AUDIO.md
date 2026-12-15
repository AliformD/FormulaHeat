# Game audio

The game has two kinds of sound:

1. **Sounds made by code** (always there). The browser builds every sound
   from simple waves and noise while you play: no files, no licenses.
   - `src/game/audio/sound.ts`: engines, crashes, weather, cards, buttons.
   - `src/game/audio/music.ts`: the songs, written as notes and chords.
2. **Recorded sound files** (optional), for example made with ElevenLabs.
   If a file exists, the game plays it instead of the code-made sound.
   Anything without a file keeps its code-made sound, so nothing breaks.

## What plays when

| Moment | Sound |
| --- | --- |
| Menus | "Pit Wall" (calm) |
| Race | A shuffled playlist: Sunset Straight, Redline Funk, Neon Paddock, Blue Horizon |
| Leader starts the last lap | "Final Lap Fever" (184 BPM, faster than every race song). 1-lap races start with it. |
| Car moves | V10 engine: revs climb through the gears, a "crack" on each gear change |
| Start lights | Engines revving on the grid |
| Crash | Screech, deep impact, metal ringing, tumbling, debris, with echo |
| Rain | Hiss, wash and low roar layers, drops around you, tyre spray on engines; storms add wind gusts and far-off thunder |
| Snow | Cold gusting wind |

## Making the sounds with ElevenLabs

`scripts/elevenlabs-audio.ts` asks ElevenLabs for every sound and song, saves
them in `public/audio/`, and writes `public/audio/manifest.json` (the list
the game reads). The prompts for each sound and song are at the top of that
file: change the words there to change what you get.

It needs:
- An ElevenLabs account with an **API key** (elevenlabs.io, profile, API Keys).
  Music needs a paid plan.
- Internet access to `api.elevenlabs.io`.

Run it in the project folder:

```
ELEVENLABS_API_KEY=your-key npx tsx scripts/elevenlabs-audio.ts
```

Useful extras:
- `--only crash,engineLoop` makes only those.
- `--force` makes files again even if they exist.
- `--sfx-only` or `--music-only`.

Then listen. If one is bad, delete its file and run again with `--only`.

### Names the game looks for

Sounds (`public/audio/sfx/`): `engineLoop` (a steady V10 at about 15,000 rpm,
looped; the game speeds it up and slows it down to follow the revs), `rev`,
`whoosh`, `crash`, `pop`, `skid`, `squeal`, `pitGun`, `cheer`, `thunder`,
`rainLight`, `rainHeavy`, `wind`. Any other name from `SoundName` in
`sound.ts` works too.

Songs (`public/audio/music/`): `sunset-straight`, `redline-funk`,
`neon-paddock`, `blue-horizon`, `final-lap-fever`, `pit-wall`.

## Adding a code-made song

Add an entry to `songs` in `music.ts`. Chords are names like `Fmaj7`, melodies
are notes like `A5:4` (note A, octave 5, 4 sixteenths long). Every melody bar
must add up to 16; `npm test` checks that for you.
