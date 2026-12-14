/**
 * Player settings. Saved in the browser (localStorage), so they are still
 * there next time you open the game.
 */
export type BotSpeed = 'normal' | 'fast' | 'instant';
/** TV = follows the action like a race broadcast. Me = stays on your car and its next corner. Whole = the whole track. */
export type CameraMode = 'tv' | 'me' | 'whole';

export interface Settings {
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  /** 0.5 = slow, 1 = normal, 2 = fast. */
  animationSpeed: number;
  botSpeed: BotSpeed;
  /** Show the name tags over cars. */
  carTags: boolean;
  camera: CameraMode;
  /** Race music: 'shuffle' = all songs in a random order, or one song's id. */
  raceMusic: string;
}

const KEY = 'formulaheat.settings';

const defaults: Settings = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  effectsVolume: 0.8,
  animationSpeed: 1,
  botSpeed: 'fast',
  carTags: true,
  camera: 'tv',
  raceMusic: 'shuffle',
};

function load(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) } : { ...defaults };
  } catch {
    return { ...defaults };
  }
}

/** The current settings. Change a value, then call `saveSettings()`. */
export const settings: Settings = load();

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or storage full: settings just won't be remembered.
  }
}

/** How much faster bot turns animate. */
export function botSpeedFactor(): number {
  return settings.botSpeed === 'instant' ? 1000 : settings.botSpeed === 'fast' ? 3 : 1;
}
