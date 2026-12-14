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
