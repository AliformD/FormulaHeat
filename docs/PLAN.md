# FormulaHeat: full scope and build plan

Dec 12, 2026 · written by Claude for Angel

This doc has two parts.

- **Part 1, Scope:** every feature Angel asked for, split into topics and smaller subtopics.
- **Part 2, Build plan:** the phases we build in, what each phase adds, and how we test it.

The game rules live in a separate doc: `rules/heat-f1-variant-rules.md` in the project files. This plan says *when* each rule gets built. The rules doc says *how* each rule works.

Who writes the code: Claude writes all of it. Angel plays, tests, and makes the design calls.

---

## Words used in this doc

| Word | What it means |
| --- | --- |
| **Browser game** | The game runs in a web browser (Chrome, Edge, etc.). You open a link and play. Nothing to install. |
| **PixiJS** | A free code library that draws 2D graphics fast in the browser. It draws the track, cars, cards, and animations. |
| **TypeScript** | The coding language we use. It is close to C#: it has types like `int` and `string`, and classes. It turns into JavaScript, which browsers run. |
| **Rules engine** | The part of the code that knows the game rules. It has no graphics. It just says "this car moved 7 spaces and took 1 Heat." |
| **Screen / UI** | Everything you see and click: menus, buttons, the playmat, the board. UI means "user interface." |
| **Bot** | A computer driver. |
| **Hot seat** | Local multiplayer on one computer. Players take turns on the same screen. |
| **Test (automated)** | A small piece of code that checks another piece of code. Example: "a 2 printed corner taken at 4 costs 2 Heat." It runs in a second and catches bugs before you see them. |
| **Seed** | A number that controls the "random" shuffle. Same seed = same shuffle. This lets us replay a bug exactly. |
| **Data file (JSON)** | A plain text file that holds data, like a track's spaces and corners. Adding a track means adding a file, not changing code. |
| **Sprite** | A picture drawn on screen, like a car. |
| **Tween** | A smooth movement from A to B over time. Used for car and card animations. |
| **PR (pull request)** | A proposed change to the code on GitHub. You can look at it, then it gets merged (added) into the main code. |

---

# Part 1: Scope

Everything Angel asked for, grouped by topic.

## 1. Core Heat gameplay (base board game rules)

1.1 **Cards and deck**
- Speed cards (1 to 4), 0 cards, Stress cards, Heat cards.
- Draw deck, hand (7 cards), discard pile, shuffle when the deck runs out.

1.2 **Gears**
- Gears 1 to 4. Gear sets how many cards you play.
- Shift up or down one gear for free. Two gears costs 1 Heat.

1.3 **Engine and Heat**
- Heat cards sit in your engine. You pay Heat by moving it to your discard.
- Can't pay = spin out.

1.4 **Turn steps**
- Shift, play cards, reveal, move, adrenaline, react (cooldown, boost), slipstream, check corners, discard, draw.

1.5 **Movement**
- Track lanes (2 cars side by side), blocked spaces, cars in front.

1.6 **Corners**
- Printed speed limit. Pay Heat for each point over. Spin out if you can't pay.

1.7 **Spin out**
- Car stops before the corner, Stress cards added, back to gear 1.

1.8 **Stress cards**
- Flip cards from the deck until a speed card shows.

1.9 **Cooldown, Boost, Adrenaline, Slipstream**
- Cooldown: move Heat from hand back to engine.
- Boost: pay 1 Heat to flip a card for extra speed.
- Adrenaline: the last car(s) get +1 move and +1 cooldown.
- Slipstream: end next to or behind a car, move 2 more spaces.

1.10 **Laps and finish**
- Lap counting, finish line, final standings.

## 2. F1 variant rules (from the rules doc)

2.1 **Tires:** soft, medium, hard, intermediate, wet. Corner bonus. Two limits per corner.
2.2 **Tire wear:** wear as a number from 100%. Danger zone loses the corner bonus.
2.3 **Blowouts:** under 5% wear. Limp into the pits if close, out if far.
2.4 **Pit stops:** entry at exactly speed 2, pit turn, exit boost, deck refresh.
2.5 **Pit rules:** mandatory stop(s), limited tire sets per race.
2.6 **ERS battery:** 10 units, charge in corners, spend for extra spaces.
2.7 **Soft tire overtake:** pass a blocked lane if your speed is higher.
2.8 **Crashes:** what counts as a crash, how crash speed is measured.
2.9 **Safety car:** virtual safety car, full safety car, red flag restart.
2.10 **Weather:** dynamic weather that changes during the race.

## 3. Weather and forecast

3.1 **Weather types:** sunny, overcast, light rain, heavy rain, thunderstorm, snow or ice.
3.2 **Effects:** rain lowers corner limits by 2 or 3. Thunderstorm is heavy rain plus extra risk (to be designed).
3.3 **Snow or ice:** the race stops (red flag) until it passes. Then it restarts.
3.4 **Moving rain:** rain can hit part of the track first.
3.5 **Forecast:** players see what is coming 1 to 2 laps ahead.
3.6 **Weather setting:** random, fixed, or off when you set up a race.

## 4. Tracks (boards)

4.1 **Track data format:** spaces, lanes, corners, speed limits, pit lane, start grid, finish line. One data file per track.
4.2 **Swappable tracks:** pick a track in the race setup. Adding a track = adding a file.
4.3 **Five starting tracks:** same number of spaces and same corner speeds as the real Heat boards. Original names and original art.
4.4 **Realistic look:** the shape of a corner matches its speed. Fast corners are gentle sweeps. Slow corners are tight hairpins or chicanes.
4.5 **Track art:** top-down view, asphalt, kerbs, grass, run-off, pit building, grandstands, trees.
4.6 **Track editor (later):** a tool to draw new tracks and save them as data files.

## 5. Cars and the board view

5.1 **Car sprites:** top-down cars in team colors, one per racer. Original designs.
5.2 **Car animations:** cars drive smoothly along the track, turn with the corners, slow into corners.
5.3 **Effects:** spin out spin, smoke on blowouts, spray in the rain, sparks on crashes.
5.4 **Camera:** shows the whole board when needed. Pans and zooms to the car whose turn it is. Follows a car while it moves.
5.5 **Manual camera:** player can drag and zoom to look around.
5.6 **Race info on screen:** positions, lap counter, gaps, tire and wear, ERS, weather icon.

## 6. Playmat and cards (the player's dashboard)

Modeled on how a Heat playmat works, with an original look.

6.1 **Gear shifter:** shows your gear, lets you shift.
6.2 **Hand:** your 7 cards, fanned out.
6.3 **Play area:** where you place the cards you play.
6.4 **Draw deck and discard pile.**
6.5 **Engine:** your Heat cards.
6.6 **F1 additions:** tire set and wear bar, ERS battery meter, tire sets left.
6.7 **Card animations:** shuffle, draw, place, flip, discard, Heat moving in and out, Stress flipping.
6.8 **Clear feedback:** preview your move before you confirm it (how far you'll go, Heat cost, wear cost).

## 7. Players and bots

7.1 **Up to 4 local human players** (hot seat). A "pass to next player" screen hides your hand from others.
7.2 **Bots:** pick 1 up to 20 bots (8 to 20 is the fun range for big fields).
7.3 **Bot skill levels:** easy, normal, hard.
7.4 **Bots make mistakes:** they sometimes misjudge their hand and spin out, like humans do.
7.5 **Bot personalities:** some push hard, some play safe, different tire plans.
7.6 **Fast bot turns:** with 20 bots, bot turns must be quick. Option to speed up or skip bot animations.

## 8. Upgrade and special cards

8.1 **Upgrade cards:** cards you add to your deck that do something special. Like the Heat upgrade module, but our own designs.
8.2 **Balanced trade-off cards:** "gain something here, lose something there."
8.3 **F1 themed cards:** cards that touch tires, ERS, pit stops.
8.4 **Card pool:** a data file of all cards, so new cards are easy to add.
8.5 **Single race use:** option to draft or pick upgrades before a single race.

## 9. Game modes

9.1 **Single race:** choose track, number of laps, number of human players, number of bots, bot skill, weather (random, fixed, off), starting grid order.
9.2 **Grand Prix:** a few races back to back with points.
9.3 **Season mode:**
- A set number of races.
- Points and a standings table.
- Money earned based on how you finish.
- A shop between races to buy upgrade cards.
- Deck building: your deck grows over the season.
- Unlocks: better cards unlock as you progress.
- Save and continue later.

## 10. Menus and settings

10.1 **Main menu:** single race, Grand Prix, season, settings, quit.
10.2 **Race setup screen** (see 9.1).
10.3 **Pause menu:** resume, settings, restart, quit to menu.
10.4 **Settings:** master, music, and effects volume. Animation speed. Bot turn speed. Screen options (fullscreen).
10.5 **Results screen:** finishing order, fastest lap, points.
10.6 **How to play:** a short help screen that explains the F1 rules.
10.7 Settings and seasons are saved in the browser, so they are still there next time.

## 11. Sound

11.1 **Car sounds:** engine sounds that rise with speed, tire squeal on corners, blowout pop.
11.2 **Card sounds:** shuffle, draw, place, flip.
11.3 **UI sounds:** clicks, menu moves.
11.4 **Race sounds:** start lights, crowd, rain, thunder, safety car siren.
11.5 **Music:** menu music and race music, with its own volume.
11.6 All sounds will be free-to-use (license-free) or made by us.

## 12. Behind the scenes (what keeps it bug-free)

12.1 **Rules engine separated from graphics,** so the rules can be tested alone.
12.2 **Automated tests** for every rule.
12.3 **Seeded randomness,** so any bug can be replayed exactly.
12.4 **Balance simulator:** bots race many times with no graphics to check if one tire or plan is always best.
12.5 **Debug tools:** a hidden panel to jump to a lap, change weather, give a car Heat, etc. Makes testing fast.
12.6 **Publishing:** each new version is put online as a private web page link for Angel.

---

# Part 2: Build plan

## How we build

- **Foundation first.** The rules engine and track system come first. Everything else sits on top.
- **Every phase ends playable.** At the end of each phase, Angel gets a new link and can play the game.
- **Every rule gets tests.** No phase is done until its tests pass.
- **One phase = one or a few PRs.** Angel can see each change on GitHub.
- **Rules come from the rules doc.** If a rule is not decided yet, we use the proposed number and mark it so it is easy to change later.
- **Numbers live in one settings file.** Tire bonus, wear, ERS costs, etc. are all in one place, so balancing doesn't mean changing code.

## The tools (tech stack)

| Tool | What it does |
| --- | --- |
| TypeScript | The language (close to C#). |
| PixiJS | Draws everything on screen. |
| Vite | Builds the game into files a browser can run. |
| Vitest | Runs the automated tests. |
| Howler.js | Plays sound and music. |
| GSAP (or Pixi's own tweens) | Smooth animations. |

## Phase overview

| # | Phase | What you can do at the end |
| --- | --- | --- |
| 0 | Project setup | Open a link and see a title screen. |
| 1 | Rules engine (base Heat) | Watch a text race between bots. All base rules tested. |
| 2 | Track system and first track | See a real track drawn, cars moving on it. Race 1 bot. |
| 3 | Playmat and cards | Play a full race with the real card table and animations. |
| 4 | Full field, bots, and camera | Race 1 to 4 humans vs up to 20 bots, camera follows the action. |
| 5 | Menus, settings, and sound | Full menus, race setup, sound and music. Feels like a real game. |
| 6 | Five tracks | Pick from 5 tracks. |
| 7 | Tires, wear, blowouts, soft overtake | Pick tires, manage wear, risk blowouts. |
| 8 | Pit stops | Pit for new tires, mandatory stops, deck refresh. |
| 9 | ERS battery | Charge and spend ERS. |
| 10 | Weather and forecast | Random weather, forecast, rain tires, snow stops. |
| 11 | Crashes and safety car | VSC, full safety car, red flag. |
| 12 | Upgrade and special cards | Add special cards to your deck. |
| 13 | Grand Prix and season mode | Points, money, shop, deck building, saving. |
| 14 | Balance simulator and tuning | Bots test tire and pit plans. Numbers get tuned. |
| 15 | Track editor | Draw and save your own tracks. |
| 16 | Final polish | Effects, extra sounds, tutorial, smoothing rough edges. |

This order follows the build order in the rules doc (base Heat, more cars, tires, pits, ERS, weather and safety car). The difference: the look (track, playmat, camera, menus) comes early. That way every later rule is built straight into the real game screen, not a test screen.

---

## Phase 0: Project setup

**Goal:** a working base to build on.

- Set up the project with TypeScript, PixiJS, Vite, and Vitest.
- Folder layout: `engine/` (rules, no graphics), `game/` (screens and drawing), `data/` (tracks, cards, settings), `assets/` (art, sounds), `tests/`.
- Publish a first version as a private link.
- Short README that explains how the project is laid out.

**Playable result:** open the link, see a title screen.

## Phase 1: Rules engine (base Heat)

**Goal:** all base Heat rules working and tested, with no graphics yet.

- Cards, deck, hand, discard, shuffle (seeded).
- Gears and shifting.
- Engine and Heat, paying Heat.
- Turn order and all turn steps (scope 1.4).
- Movement, lanes, blocked spaces.
- Corners, Heat cost, spin out.
- Stress cards.
- Cooldown, Boost, Adrenaline, Slipstream.
- Laps and finish.
- A simple bot that makes legal moves.
- A test track made only of numbers (no drawing).
- Tests for every rule.

**Playable result:** a text log of a full race between bots. Angel can read it and check the rules feel right.

## Phase 2: Track system and first track

**Goal:** the track data format and the drawing of a track.

- Track data file format: spaces, 2 lanes, corners and speeds, pit lane, start grid, finish line.
- Track drawing: top-down asphalt, kerbs, grass, corner markers with speed limits, start/finish line, pit lane.
- Corner shapes match corner speeds (scope 4.4).
- Car sprites (original designs, team colors).
- Cars move space by space with smooth animation and turn with the track.
- Simple buttons to play a turn (the real playmat comes in Phase 3).

**Playable result:** race 1 human vs 1 bot on one real-looking track.

## Phase 3: Playmat and cards

**Goal:** the player's dashboard, close to how a Heat playmat works.

- Gear shifter, hand, play area, deck, discard, engine.
- Card art (original): speed, 0, Stress, Heat.
- Animations: shuffle, draw, place, flip, discard, Heat in and out, Stress flips.
- Move preview before you confirm (spaces, Heat cost).
- Turn prompts: what step you are on, what you can do.
- Undo before you confirm your cards.

**Playable result:** a full race that feels like playing Heat.

## Phase 4: Full field, bots, and camera

**Goal:** big races and a camera that keeps up.

- Up to 4 human players (hot seat) with a "pass the device" screen.
- Up to 20 bots, with any mix of humans and bots.
- Better bots: skill levels, mistakes, personalities.
- Fast bot turns, option to speed up or skip their animations.
- Camera: whole-board view, pan to the active car, follow moving cars, manual drag and zoom.
- Race info panel: positions, laps, gaps.
- Results screen.

**Playable result:** a 20 car race with friends and bots.

## Phase 5: Menus, settings, and sound

**Goal:** it feels like a finished game, not a prototype.

- Main menu, race setup screen, pause menu, results flow.
- Settings: volumes, animation speed, bot speed, fullscreen. Saved in the browser.
- Car sounds: engine, corner squeal.
- Card sounds, UI sounds, start lights, crowd.
- Menu and race music.
- Smooth screen transitions.

**Playable result:** start the game, set up a race from the menu, race with sound, go back to the menu.

## Phase 6: Five tracks

**Goal:** 5 tracks to pick from.

- 5 tracks with the same space counts and corner speeds as real Heat boards.
- Original names, original layouts drawn to fit the corner speeds.
- Each track gets its own scenery and colors.
- Track picker with a preview in race setup.
- Tests that each track is valid (no broken lanes, pit lane connects, etc.).

**Needed from Angel:** the space count and corner speeds for each Heat board you want copied (photos of the boards work). See "Open items" below.

**Playable result:** pick any of 5 tracks.

## Phase 7: Tires, wear, blowouts, soft overtake

**Goal:** the first F1 layer.

- Pick starting tires in race setup.
- Tire corner bonus and the two limits on every corner.
- Wear as a number, wear per corner, danger zone.
- Blowouts with limp-in or out of the race.
- Soft tire overtake.
- Playmat: tire icon, wear bar, tire sets left.
- Effects: smoke on blowouts, tire squeal on hard corners.
- Bots learn to manage tires.

**Playable result:** tire choice and wear matter.

## Phase 8: Pit stops

**Goal:** pit strategy.

- Pit entry at exactly speed 2, the pit turn, pit exit boost.
- Pick new tires in the pit.
- Deck refresh in the pit.
- Mandatory stop(s), limited tire sets per race (scales with laps).
- Pit lane animation and a pit crew effect.
- Bots plan their stops.

**Playable result:** full race with pit strategy.

## Phase 9: ERS battery

**Goal:** battery management.

- Charge in corners, spend for extra spaces (one spend per turn).
- ERS meter on the playmat, with a preview of what you can spend.
- Bots use ERS.

**Playable result:** ERS on top of everything else.

## Phase 10: Weather and forecast

**Goal:** dynamic weather.

- Weather types: sunny, overcast, light rain, heavy rain, thunderstorm, snow or ice.
- Rain lowers corner limits. Rain moves in over part of the track first.
- Intermediate and wet tires.
- Forecast panel showing 1 to 2 laps ahead.
- Snow or ice stops the race until it passes, then restarts.
- Weather setting in race setup: random, fixed, or off.
- Visuals: clouds, rain, wet track shine, spray behind cars, lightning. Rain and thunder sounds.
- Bots react to the forecast.

**Playable result:** races where the weather changes the strategy.

## Phase 11: Crashes and safety car

**Goal:** crashes and catch-up.

- Crash rules and crash speed.
- Virtual safety car, full safety car, red flag with restart.
- Blowouts can bring out the safety car.
- Cheaper pit stops under the safety car.
- Safety car sprite, flags on screen, siren sound, crash effects.

**Playable result:** chaos that keeps the field close.

## Phase 12: Upgrade and special cards

**Goal:** more variety in decks.

- Card pool data file.
- First set of upgrade cards and trade-off cards (our own designs).
- F1 themed cards for tires, ERS, and pits.
- Card art and effects.
- Option to pick upgrades before a single race.
- Bots use upgrade cards.

**Playable result:** decks that play differently.

## Phase 13: Grand Prix and season mode

**Goal:** a long-term game.

- Grand Prix: a few races, points, standings.
- Season: set number of races, points, money from results.
- Shop between races to buy upgrade cards.
- Deck building, unlocks.
- Save and continue a season.
- Standings and season results screens.

**Playable result:** play a full season.

## Phase 14: Balance simulator and tuning

**Goal:** fair numbers.

- Run many bot races with no graphics.
- Reports: win rate by tire plan, pit plan, upgrade cards.
- Tune the open numbers (wear, pit exit boost, safety car speeds, rain tire wear).
- Update the rules doc with the final numbers.

Note: we can also run small simulations earlier, as soon as each rule lands (from Phase 7 on).

**Playable result:** the same game, better balanced.

## Phase 15: Track editor

**Goal:** make your own tracks.

- Draw the track path, set lanes and space count.
- Place corners and speed limits, pit lane, start grid.
- Pick scenery.
- Check the track is valid, then test drive it.
- Save and load track files.

**Playable result:** draw a track and race on it.

## Phase 16: Final polish

**Goal:** make it shine.

- Extra effects and animations.
- A tutorial race.
- Speed checks with 20+ cars.
- Fix anything rough from playtesting.

---

## Open items

These don't block the first phases. Each one is needed by the phase shown.

| Item | Needed by |
| --- | --- |
| Space counts and corner speeds for the Heat boards to copy (photos are fine). Which 5 boards? | Phase 6 |
| Wear numbers and danger zone range | Phase 7 (use proposed numbers, tune in Phase 14) |
| One or two mandatory stops per track | Phase 8 |
| Pit exit boost sizes | Phase 8 (after playtesting) |
| Thunderstorm: what does it add over heavy rain? | Phase 10 |
| What counts as a crash, and crash speeds for each safety car level | Phase 11 |
| Rain tire wear and rain sets per race | Phase 10 |
| Season length, points system, prices | Phase 13 |

## Where the game will live

Each phase is published as a private web page link. Angel opens the link in a browser to play. The code lives in this GitHub repo.
