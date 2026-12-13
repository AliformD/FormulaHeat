import { Game } from './game/Game';
import { TitleScreen } from './game/screens/TitleScreen';
import { theme } from './game/theme';

/** The starting point of the game. The browser runs this first. Like `Main()` in C#. */
async function main(): Promise<void> {
  // Wait for the font (but never more than 2 seconds), so titles don't flash in a fallback font.
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load(`900 96px ${theme.font}`),
        document.fonts.load(`700 26px ${theme.font}`),
        document.fonts.load(`600 26px ${theme.font}`),
      ]),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  } catch {
    // No web font? The fallback font is fine.
  }

  const host = document.getElementById('game');
  if (!host) throw new Error('Missing #game element in index.html');

  const game = new Game();
  await game.start(host);
  game.show(new TitleScreen());

  document.getElementById('loading')?.remove();
}

main().catch((error: unknown) => {
  console.error(error);
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = 'The game could not start. Try a different browser.';
});
