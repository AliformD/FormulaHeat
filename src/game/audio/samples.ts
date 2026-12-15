/**
 * Recorded sounds (sound files), for example made with ElevenLabs by
 * `scripts/elevenlabs-audio.ts`.
 *
 * The game works without any sound files: every sound also has a version
 * made by code. When a file exists, the game uses the file instead.
 *
 * How it finds the files: `public/audio/manifest.json` lists them, like
 *   { "sfx": { "crash": ["sfx/crash-1.mp3", "sfx/crash-2.mp3"] },
 *     "music": { "sunset-straight": "music/sunset-straight.mp3" } }
 * The generator script writes that file for you.
 */

export interface AudioManifest {
  /** Sound name -> one or more files. With more than one, a random one plays each time. */
  sfx?: Record<string, string[]>;
  /** Song id -> one file. Songs loop. */
  music?: Record<string, string>;
}

export class SampleBank {
  private readonly sfx = new Map<string, AudioBuffer[]>();
  private readonly music = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;

  /** Loads everything the manifest lists. Missing files are skipped quietly. */
  load(ctx: AudioContext): Promise<void> {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
      let manifest: AudioManifest;
      try {
        const res = await fetch(`${base}audio/manifest.json`, { cache: 'no-cache' });
        if (!res.ok) return;
        manifest = (await res.json()) as AudioManifest;
      } catch {
        return; // No sound files: the code-made sounds play.
      }
      const get = async (path: string): Promise<AudioBuffer | null> => {
        try {
          const res = await fetch(`${base}audio/${path}`);
          if (!res.ok) return null;
          return await ctx.decodeAudioData(await res.arrayBuffer());
        } catch {
          return null;
        }
      };
      const jobs: Promise<void>[] = [];
      for (const [name, files] of Object.entries(manifest.sfx ?? {})) {
        jobs.push(
          Promise.all(files.map(get)).then((list) => {
            const ok = list.filter((b): b is AudioBuffer => !!b);
            if (ok.length) this.sfx.set(name, ok);
          }),
        );
      }
      for (const [id, file] of Object.entries(manifest.music ?? {})) {
        jobs.push(
          get(file).then((b) => {
            if (b) this.music.set(id, b);
          }),
        );
      }
      await Promise.all(jobs);
    })();
    return this.loading;
  }

  /** A sound file for this name (a random one if there are several), or null. */
  sound(name: string): AudioBuffer | null {
    const list = this.sfx.get(name);
    return list ? list[Math.floor(Math.random() * list.length)] : null;
  }

  song(id: string): AudioBuffer | null {
    return this.music.get(id) ?? null;
  }
}
