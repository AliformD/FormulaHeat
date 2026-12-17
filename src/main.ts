import { Game } from './game/Game';
import { TitleScreen } from './game/screens/TitleScreen';
import { RaceScreen } from './game/screens/RaceScreen';
import type { WeatherMode } from './engine/weather';
import { clampLaps } from './engine/race';
import { allTracks, defaultSetup } from './game/race/raceSetup';
import { theme } from './game/theme';
import { sound } from './game/audio/sound';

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

  // Browsers only allow sound after a click or key press.
  const unlock = () => sound.unlock();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  const game = new Game();
  await game.start(host);
  // Test hook: add ?watch to the page address to jump straight into a bots-only race.
  const params = new URLSearchParams(location.search);
  if (params.has('watch')) {
    const setup = defaultSetup();
    setup.humans = Array.from({ length: Number(params.get('humans') ?? 0) }, (_, i) => `Player ${i + 1}`);
    setup.bots = Number(params.get('bots') ?? 7);
    setup.laps = clampLaps(Number(params.get('laps') ?? 2));
    setup.weather = (params.get('weather') as WeatherMode | null) ?? 'changeable';
    setup.track = allTracks[Number(params.get('track') ?? 0)] ?? allTracks[0];
    const upgrades = params.get('upgrades');
    if (upgrades === 'off' || upgrades === 'pick' || upgrades === 'draft' || upgrades === 'random') setup.upgrades = upgrades;
    game.show(new RaceScreen(setup));
  } else {
    game.show(new TitleScreen());
  }

  document.getElementById('loading')?.remove();
}

main().catch((error: unknown) => {
  console.error(error);
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = 'The game could not start. Try a different browser.';
});
