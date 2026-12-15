# engine/

The game rules. **No graphics code goes here.**

The engine takes the game state and a player's choice, and gives back the new
state. For example: "this car moved 7 spaces and took 1 Heat."

Because it has no graphics, we can test every rule with quick automated tests
(see `tests/`), and bots can play thousands of races to check balance.

## Files

| File | What it does |
| --- | --- |
| `random.ts` | Seeded random numbers and shuffling. Same seed = same race. |
| `cards.ts` | What a card is (speed, upgrade, Heat, Stress) and small card helpers. |
| `rules.ts` | Reads the rule numbers from `src/data/rules/base-rules.json`. |
| `track.ts` | The track as numbers: spaces, corners, and "which corners did I cross?". |
| `car.ts` | Everything about one car: position, gear, deck, hand, discard, engine. |
| `race.ts` | **The rules.** The `Race` class runs rounds and every turn step. |
| `bot.ts` | `SimpleBot`: picks legal moves and tries not to spin out. |
| `log.ts` | Race events, and turning them into plain English lines. |
| `simulate.ts` | Runs a whole bot race with no graphics. |

## A turn, step by step

Everyone does step 1 first (face down). Then each car does steps 2 to 7, leader first.

1. **Plan:** shift gears (1 free, 2 costs 1 Heat), pick as many cards as your gear.
2. **Reveal and move:** add up the cards. Stress cards flip from the deck until a speed card (1 to 4) shows. Move. If your space is full, stop behind. Then **adrenaline** for the last car only: +1 space (not +1 speed: corners are checked at your card speed) and +1 cooldown.
3. **React:** cooldown (gear 1 = 3, gear 2 = 1, gears 3-4 = 0) moves Heat from your hand to the engine. With F1 rules the ERS battery charges the same way, by gear (gear 1 +3, gear 2 +1). **Boost**: pay 1 Heat, flip until a speed card, add it to your speed.
4. **Slipstream:** a car beside you or right in front? Move 2 more spaces. This doesn't raise your speed, and can't carry you over the finish line. (Then ERS, with F1 rules.)
5. **Corners:** for every corner line crossed, pay 1 Heat per point over the limit. This is always the LAST thing, after every move. Can't pay = **spin out**: lose all the Heat left in your engine, back to the space before the corner, gear 1, Stress cards (1 in gear 1-2, 2 in gear 3-4) into your hand.
6. **Discard:** played cards go to the discard pile. You may throw away cards too (not Heat or Stress).
7. **Draw** back up to 7 cards. Empty deck = shuffle the discard pile into a new deck.

All the numbers (hand size, Heat in the engine, cooldowns, deck list) live in
`src/data/rules/base-rules.json`.
