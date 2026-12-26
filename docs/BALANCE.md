# Balance notes (Phase 14)

The balance simulator plays lots of bot-only races very fast (no graphics)
and counts what happened. Use it after changing any number in
`src/data/rules/f1-rules.json` or `src/data/cards/upgrades.json`.

## How to run it

```
npm run sim                                  # every track, 60 races each
npm run sim -- --track harbour-streets --races 200
npm run sim -- --upgrades                    # compare the upgrade cards
npm run sim -- --weather wet --laps 3 --cars 10
npm run sim -- --rules base                  # plain Heat rules, no F1 extras
npm run sim -- --json                        # raw numbers for a spreadsheet
```

Options: `--track <id|all>`, `--laps`, `--cars`, `--races`, `--rules f1|base`,
`--weather dry|changeable|wet|wild`, `--skill easy|normal|hard`, `--seed`,
`--upgrades`, `--json`.

To be fair, every bot gets the same "middle" personality, and the thing
being tested (starting tire, upgrade card) is handed out in turn, so each
one gets the same number of chances. "avg place" is the average finishing
place (lower is better, 4.5 is the middle of an 8-car field).

## What the first runs found, and what changed

**Bots drove into crashes.** Three causes, all fixed:
- A soft-tire overtake could push a car past the end of its move into a
  corner it never planned to reach. Now an overtake can't jump into a corner.
- The adrenaline extra space could do the same. Now it is skipped if it
  would make you spin (you still get the extra cooldown).
- The corner bonus from your tires could change in the middle of a turn
  (tires wearing into the danger zone during the move). Now the bonus you
  had at the start of the turn counts for the whole turn.
- Bots now never pick a move (or a pit entry) that would be a crash, unless
  every choice they have is a crash (engine empty and no slow cards).

Crashes on Harbour Streets went from about 1.0 per race to about 0.6.

**Harvest (upgrade card) was far too strong:** cars with 2 Harvest cards
won 60% of races. Now it gives +1 battery (was +3) and is worth 1 (was 2).
**Nitro** went 7 → 8 and **Smooth Line** 3 → 4 because they were the weakest.

## Results after tuning (120 races per track, 8 cars, dry)

| Starting tire | avg place | wins | out of race |
|---|---|---|---|
| Hard   | about 4.9 | 9% | 3–5% |
| Medium | about 4.0 | 18% | 2–10% |
| Soft   | about 4.6 | 11% | 3–11% |

Medium start is the best for bots. That is mostly strategy, not the tire
numbers: you only get one set of each, so a medium starter can switch to
fresh softs for the end of the race, while a soft starter has to finish on
mediums or hards. Changing the wear rates (we tried soft 2.4–3.0, medium
2.0–2.6, hard 0.9–1.2) barely moved this, so the numbers stay as in the
rules doc. One pit stop is right: cars that missed their stop or stopped
twice finish far back.

Upgrade cards (Harbour Streets, 2 copies each, 150 races):
Harvest, Cool Head and Turbo are the strongest (avg place 3.3–3.7),
Late Braking, Nitro, Pit Board and Smooth Line the weakest (5.0–5.4).
These are bot results: people may use the "weak" ones better.

## Things to try when you playtest

- If soft tires feel useless, raise `tires.soft.pitExitBoost` or lower
  `tires.soft.wearRate` in `f1-rules.json`.
- If crashes feel too common, raise `safetyCar.crashOverLimit` (now 6).
- Card numbers are in `upgrades.json` (`value`, `effects`, `price`).

## Tire wear over the printed speed (playtest, Dec 2026)

Angel's rule: the tire bonus (soft +4, medium +2, hard +1) means no Heat until you pass printed speed + bonus, but going over the printed speed must eat a lot of tire, so you can't keep doing it.

Wear per corner = wearRate x (1 + overFactor x points over printed ^ overPower), with overFactor 1.0 and overPower 1.5 (was linear: 1 x points). Soft at the full +4 now loses about 27% in one corner (was 15%). To make it hurt more or less, change `overFactor` in `src/data/rules/f1-rules.json`.

Bots value tire wear a bit more now (base weight 0.3 - 0.14 x aggression), and still avoid a blowout on a sloppy turn.

Sim, all 20 tracks, before -> after: soft starters win 17.7% -> 14.6%, medium 12.1% -> 14.1%, hard 7.8% -> 8.8%. Heat paid per car about halves (bots slow down for corners more). Blowouts per race 0.32 -> 0.42. Races about 0.75 rounds longer.

## Tire balance audit (Dec 17 2026)

Angel's playtests: the soft didn't pay off, the medium was too good, the
hard never seemed to wear. Targets: soft 1-3 laps (never much more than 3),
medium about 2 laps when pushed and 5-6 when driven gently, hard 6+ laps.

New tool: `npm run tires` prints how many laps a fresh set lasts on every
track (with fixed driving, and in bot races with careful, middle and
pushing bots). `npm run tires -- --no-sim` is the quick version.

What we found:
- Tracks have 4 to 15 corners a lap, and wear was per corner, so the same
  tire lasted almost 4 times longer on Desert Mile (4 corners) than on Forest
  Ridge (15). Lap targets couldn't work.
- The hard was too close to the medium: pushing bots got only 3.5 laps from it.
- Races are 2-3 laps, so a gentle hard never got near worn out.
- Bots blew their tires when a Stress card came out high.

What changed (all numbers in `src/data/rules/f1-rules.json`):
- **Soft `overWearRelief: 1`:** for each point over the printed speed, the
  soft takes 1 less wear. +2 over: 11.5% → 9.5%; +4 over: 27% → 23%.
- **Hard `wearRate` 1.2 → 0.6:** the hard now lasts 6+ laps even when pushed.
- **Wear per lap, not per corner (`refCornersPerLap: 9`):** each corner's wear
  is multiplied by 9 / (corners on the track), kept between 0.75 and 1.25.
  So tires last about the same number of laps on every track. 0 = off.
- **More sets for long races (`extraSetEveryLaps: 6`):** 1 more set of each
  tire for every 6 laps past 4. 10 laps = 3 sets, 60 laps = 11.
- Bots check for a blowout if their Stress cards come out high, and expect a
  soft to wear faster (people push softs).
- A car that crashes is not also counted as a blowout.

Sim, all 20 tracks, 60 races each, 3 laps, before → after:
starting soft avg place 4.70 → 4.46, medium 4.22 → 4.48, hard 4.58 → 4.56
(the three are now almost even). Blowouts 0.33 → 0.12 per race. Heat paid
per car 7.2 → 10.3 (tires are cheaper, so bots push harder), spin outs per
car 0.11 → 0.16.
