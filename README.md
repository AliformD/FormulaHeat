# FormulaHeat

A top-down 2D racing board game for the web browser, built on the rules of a
card-driven racing board game with an F1-style twist (tires, pit stops, ERS,
weather, safety car).

**Current version: Beta Release 1.0.** See the [release notes](CHANGELOG.md).

The full plan is in [docs/PLAN.md](docs/PLAN.md).

## How the project is laid out

| Folder | What goes in it |
| --- | --- |
| `src/engine/` | The game rules. No graphics. Easy to test. |
| `src/game/` | Everything you see: screens, drawing, buttons, animations. |
| `src/data/` | Data files (JSON): tracks, cards, settings. No code. |
| `src/assets/` | Pictures and sounds. |
| `tests/` | Automated tests that check the code. |
| `docs/` | The plan and other notes. |
| `index.html` | The web page the game runs in. |
| `src/main.ts` | Where the game starts (like `Main()` in C#). |

The big rule: **`engine/` never uses graphics code.** The screens ask the
engine what happens, then animate it.

## What works so far

- **Phase 0:** title screen.
- **Phase 1:** the rules engine for base Heat, with tests. Click **Test race (rules log)** on the title screen to watch bots race and read the log.
- **Phase 2:** tracks are drawn from track files (straights and corners). Click **Single race** to race one bot on Riverside Park, with cars that drive space by space.
- **Phase 3:** the playmat: gear stick, engine, deck, discard, your hand of cards, and the play area. Cards slide, flip and fly between piles. While you pick cards, a ring on the track shows where you'd end up and what the corners will cost.
- **Phase 4:** race setup screen. Up to 4 human players (hot seat, with a "pass to" screen that hides your cards) and up to 20 bots. Bots have a skill level (easy, normal, hard), a personality (careful to pusher) and make mistakes now and then. The camera follows the action. Bot turns can be normal, fast or instant.
- **Phase 5:** menus, settings (volumes, animation speed, bot speed, name tags, fullscreen; saved in the browser), How to play pages, pause menu (Esc), start lights, a results screen with points and fastest lap, starting grid options, and sound: engines, tire squeal, cards, clicks, crowd, and music. Every sound is made by code (no sound files).
- **Phase 6:** five tracks: Riverside Park, Desert Mile, Harbour Streets, Alpine Ring and Coastline GP. See [docs/TRACKS.md](docs/TRACKS.md).
- **Phase 7:** F1 rules part 1: tires (soft, medium, hard, intermediate, wet), tire wear from the printed corner speed, the danger zone, blowouts (limp into the pits if close, out if far), and the soft tire overtake. Pick your tires before the start. All numbers are in `src/data/rules/f1-rules.json`.
- **Phase 8:** pit stops. Switch on **Pit: YES** while planning: it stays on, and the first move that reaches the pit entry turns in (pit speed limit 2: each point over costs 1 Heat; extra movement is lost). You pick new tires straight away and may shuffle your discard pile back into your deck, then wait one full turn in the pit box. The turn after, the pit lane uses the first spaces of your move, then you get an exit boost (soft +3, medium +2, hard +1). Every car must stop at least once or drops behind the cars that did. Bots plan their stops.
- **Phase 9:** ERS battery (10 units, start with 4). Take a corner under its printed speed: +4. At it: +2. Over: nothing. Once a turn, after slipstream, you may deploy: right after a corner (your move went through one) it costs 2 for +3 spaces; anywhere else 5 for +4. Like slipstream, ERS spaces don't raise your speed for corners. Battery shows on the playmat and in the standings.
- **Phase 10:** weather. Pick Dry, Changeable, Wet start or Wild (snow possible) on the setup screen. The track has 3 sectors (S1, S2, S3); rain arrives in one sector and moves on, so part of the track can be wet. Light rain: corner limits -2, heavy: -3, and dry tires lose their bonus. Intermediates cancel 2, wets cancel 3 (never faster than dry tires in the dry). The forecast (top of the screen) shows changes about 2 laps ahead. Snow stops the race: the order at that moment is the result. Rain falls on screen, the wet track shines, and you hear it. Bots switch tires for the weather.
- **Phase 11:** crashes and the safety car. A spin out 6 or more over the corner limit is a crash: the car is out. Crashes and blowouts bring out the virtual safety car (crash speed under 10: max speed 4 for 2 rounds), the safety car (10 to 15: the field bunches up behind the leader, max speed 5 for 3 rounds, pitting costs less time) or a red flag (16+: everyone lines up, gear 1, engines cooled, fresh tires, then a restart). A yellow safety car with flashing lights leads the pack.
- **Phase 12:** upgrade cards. 11 special cards of our own design (teal cards with their name and what they do), in `src/data/cards/upgrades.json`: speed-for-Heat trade-offs (Turbo, Nitro), cooling (Brake Bias, Cool Head), grip (Late Braking), Drafting, Gamble, and F1 cards for tires (Smooth Line, Push Lap), ERS (Harvest) and pits (Pit Board). Before a single race each player picks 2 from small random offers (or gets 2 random, or none: set it on the setup screen). Bots pick and play them too.
- **Phase 13:** Grand Prix and season mode (title screen). Grand Prix: 2 to 5 races in a row with F1 points; everyone gets 2 random upgrade cards. Season: 4 to 12 races, points and prize money (100 for a win, 15 for taking part). Between races, each player visits the shop: 4 cards for sale, buy with prize money, sell for half price, up to 10 upgrades in a deck. Better cards unlock a third and two thirds of the way in. Bots race with the same names, colors and personalities all season and shop too. The season saves after every race (in the browser) and can be continued later. A trophy for the champion at the end.
- **Phase 14:** balance simulator. `npm run sim` plays hundreds of bot races in seconds and prints how each starting tire, pit plan and upgrade card did (see `docs/BALANCE.md`). Fixes from it: overtakes and adrenaline can no longer push a car into a corner it didn't plan for, the tire corner bonus is fixed for the whole turn, bots avoid crashing on the way into the pits, and Harvest/Nitro/Smooth Line cards were rebalanced.
- **Phase 15:** track editor (title screen). Build a track from pieces: straights and corners (spaces, how far it turns, speed limit), and see it drawn as you go. Start from a new track or a copy of a built-in one. "Fix the turn" makes the corners add up to a full circle, "Fit straights" finds straight lengths that close the loop neatly. Problems are listed in plain words. Pick the pit lane side, ground and laps. Save it (kept in your browser) and it appears in every track list; "Test drive" races it against 3 bots and comes back to the editor. "Copy as text" / "Paste a track" let you share a track or keep it as a file (the same format as `src/data/tracks/`). The race setup screen now shows a small map of the picked track.
- **Phase 16:** polish. A **Tutorial race** on the title screen: 2 laps against 3 easy bots, with a coach who explains each thing the first time it happens (gears and cards, corners, Heat and cooling, boost, slipstream, ERS, the pit stop, discarding, spin outs, adrenaline). The results screen now has a podium with the top 3 cars, and confetti when you make the podium. Speed check with 20 bots: the game's own code uses under 1% of the time per frame; the rest is drawing, which a normal computer's graphics card handles easily.

## Tools used

- **TypeScript**: the coding language. Close to C#, but it runs in the browser.
- **PixiJS**: draws the 2D graphics fast.
- **Vite**: runs the game while we work on it and packs it up for the web.
- **Vitest**: runs the automated tests.

## How to play it

FormulaHeat is a web page game. It runs in a web browser (Chrome, Edge,
Firefox or Safari) on Windows, Mac or Linux. Nothing has to be installed to
*play* it. You only need extra tools to run it from this code on your own
computer.

### Play it on your computer from this code

You do this once:

1. Install **Node.js**: go to https://nodejs.org, download the **LTS** version
   (it must be 22.12 or newer), and install it with the normal settings.
2. Open this folder in Visual Studio Code (File > Open Folder) or Visual Studio
   (File > Open > Folder).
3. Open a terminal inside the editor:
   - Visual Studio Code: **Terminal > New Terminal**
   - Visual Studio: **View > Terminal**
4. Type this and press Enter. It downloads the libraries the game uses (into a
   `node_modules` folder). It takes a minute.

   ```
   npm install
   ```

Every time you want to play:

1. In the terminal, type this and press Enter:

   ```
   npm run dev
   ```

2. It prints a link like `http://localhost:5173/`. Hold Ctrl and click it, or
   copy it into your browser. The game opens.
3. To stop the game, click in the terminal and press **Ctrl + C**.

`localhost` means "this computer": the game is only on your machine, nobody
else can see it.

### Make a finished copy you can put anywhere

```
npm run build
```

This packs the whole game into the `dist/` folder: one `index.html` plus an
`assets` folder. That folder **is** the game. To try the finished copy, run
`npm run preview` and open the link it prints.

Double-clicking `dist/index.html` does **not** work: browsers block game code
opened straight from a file. The folder has to be served by a web server.
Some free ways to put it online:

- **GitHub Pages** (this repository can host it for free),
- **itch.io** (upload `dist/` as a zip, pick "HTML" as the kind of project),
- **Netlify** or **Cloudflare Pages** (drag the `dist/` folder onto their page).

### What it needs

- **To play:** a modern browser. A mouse (or a touch screen) and a keyboard for
  the Esc pause menu. Sound works after your first click. Settings and saved
  seasons and tracks are kept in that browser on that computer.
- **To run it from the code:** Node.js 22.12 or newer. `npm install` gets the
  rest: PixiJS (the graphics library the game uses) and the tools Vite,
  TypeScript, Vitest and tsx. No other programs, no internet while you play.

### Platforms

Any computer with a modern browser. Phones and tablets can open the page too,
but the screen layout is made for a computer (1600 x 900), so a big screen
plays best. There is no app store version: it would need an extra wrapper
(like Electron for a desktop app). That can be added later.

## Commands

You need [Node.js](https://nodejs.org) installed. Then, in this folder:

| Command | What it does |
| --- | --- |
| `npm install` | Downloads the tools and libraries (do this once). |
| `npm run dev` | Starts the game on your computer. Open the link it prints. |
| `npm test` | Runs all the tests. |
| `npm run build` | Checks the types and packs the game into the `dist/` folder. |
