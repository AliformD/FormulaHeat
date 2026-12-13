# engine/

The game rules. **No graphics code goes here.**

The engine takes the game state and a player's choice, and gives back the new
state. For example: "this car moved 7 spaces and took 1 Heat."

Because it has no graphics, we can test every rule with quick automated tests
(see `tests/`), and bots can play thousands of races to check balance.

Built so far:

- `random.ts`: seeded random numbers and shuffling (Phase 0).
