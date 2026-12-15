/**
 * Makes the game's recorded sounds and songs with ElevenLabs.
 *
 * You need an ElevenLabs API key (elevenlabs.io > your profile > API Keys).
 * Then run, in the project folder:
 *
 *   ELEVENLABS_API_KEY=your-key npx tsx scripts/elevenlabs-audio.ts
 *
 * Options:
 *   --only crash,engineLoop   make only these (sound names or song ids)
 *   --force                   make them again even if the file is already there
 *   --sfx-only / --music-only
 *
 * Files go in public/audio/ and public/audio/manifest.json lists them. The
 * game picks them up by itself; anything missing keeps its code-made sound.
 * Listen to each file: if one is bad, delete it and run again with --only.
 *
 * The prompts never name real artists, games or songs: ElevenLabs refuses
 * those, and we want our own music anyway.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const audioDir = join(root, 'public', 'audio');
const manifestPath = join(audioDir, 'manifest.json');
const API = 'https://api.elevenlabs.io/v1';

interface Sfx {
  name: string;
  /** How many versions to make (a random one plays each time). */
  count: number;
  seconds: number;
  loop?: boolean;
  text: string;
}

const STYLE = 'Late-1990s Japanese racing video game soundtrack, instrumental only.';

/** Sound effects. `name` matches the sound names in src/game/audio/sound.ts. */
const sfx: Sfx[] = [
  { name: 'engineLoop', count: 1, seconds: 6, loop: true, text: 'Onboard recording of a 3.0 litre V10 Formula 1 racing engine held at a steady very high 15000 rpm, a piercing high-pitched scream with a deep raspy bass growl underneath, powerful and loud, no gear changes, no tyre noise, no music' },
  { name: 'rev', count: 2, seconds: 2, text: 'V10 Formula 1 car on the starting grid, driver blips the throttle hard twice, screaming high revs then drop, deep bass, no music' },
  { name: 'whoosh', count: 2, seconds: 2, text: 'V10 Formula 1 car flies past the camera at 300 km/h, loud screaming engine with strong doppler pitch drop, close and powerful' },
  { name: 'crash', count: 3, seconds: 3, text: 'Formula 1 race car crashes into a tyre barrier at high speed: short tyre screech, a huge deep bass impact, carbon fibre shattering, metal scraping, bits of debris bouncing away' },
  { name: 'pop', count: 2, seconds: 1.5, text: 'Racing car tyre blowout at speed: a sharp loud bang, then shredded rubber flapping against the bodywork' },
  { name: 'skid', count: 2, seconds: 2, text: 'Race car spins out: long tyre skid screech, then gravel spraying as it slides off the track' },
  { name: 'squeal', count: 2, seconds: 1, text: 'Short racing tyre squeal, car pushed too fast through a corner' },
  { name: 'pitGun', count: 1, seconds: 1, text: 'Formula 1 pit stop pneumatic wheel gun, four fast rattling bursts' },
  { name: 'cheer', count: 1, seconds: 3, text: 'Big grandstand crowd at a race track cheering and applauding as the winner crosses the line, air horns' },
  { name: 'thunder', count: 3, seconds: 5, text: 'Close lightning strike: a sharp crack of thunder followed by a long deep rolling rumble' },
  { name: 'rainLight', count: 1, seconds: 12, loop: true, text: 'Steady light rain falling on a race track and asphalt, soft and even, no thunder, no wind' },
  { name: 'rainHeavy', count: 1, seconds: 12, loop: true, text: 'Heavy downpour on a race track, dense rain hammering asphalt and metal, water splashing, no thunder' },
  { name: 'wind', count: 1, seconds: 12, loop: true, text: 'Cold howling wind gusting across an open race track in a snowstorm, no rain' },
];

interface Track {
  id: string;
  seconds: number;
  text: string;
}

/** Songs. `id` matches the song ids in src/game/audio/music.ts. */
const music: Track[] = [
  { id: 'sunset-straight', seconds: 120, text: `${STYLE} Upbeat bright jazz-fusion at 152 BPM in C major, slap bass, electric piano chords, soaring brassy synth lead with a catchy hook melody, tight drums. Energetic, happy, easy on the ears. Made to loop: the ending leads straight back into the start.` },
  { id: 'redline-funk', seconds: 120, text: `${STYLE} Funk-rock at 142 BPM in D minor, groovy slap bass riff, punchy brass stabs, wah guitar, bluesy synth lead with a memorable hook, driving drums. Energetic and catchy. Made to loop: the ending leads straight back into the start.` },
  { id: 'neon-paddock', seconds: 120, text: `${STYLE} Big beat rock at 162 BPM in E minor, crunchy power-chord guitars, pounding breakbeat drums, pumping bass, a catchy lead guitar melody. Fast, exciting, adrenaline. Made to loop: the ending leads straight back into the start.` },
  { id: 'blue-horizon', seconds: 120, text: `${STYLE} Smooth melodic jazz-fusion at 134 BPM in A flat major, warm electric piano, fretless bass, singing wind-synth lead with a sweet catchy melody, light crisp drums. Uplifting and relaxed but still driving. Made to loop: the ending leads straight back into the start.` },
  { id: 'final-lap-fever', seconds: 90, text: `${STYLE} Very fast, intense final-lap music at 184 BPM in A major, rising key change in the chorus, racing slap bass, rapid drums, triumphant brass synth lead with a catchy hook, maximum excitement and speed. Made to loop: the ending leads straight back into the start.` },
  { id: 'pit-wall', seconds: 90, text: `${STYLE} Calm menu music at 96 BPM in C major, laid-back electric piano, soft groove, gentle bass, relaxed and cool. Made to loop: the ending leads straight back into the start.` },
];

interface Manifest {
  sfx: Record<string, string[]>;
  music: Record<string, string>;
}

function readManifest(): Manifest {
  if (!existsSync(manifestPath)) return { sfx: {}, music: {} };
  const m = JSON.parse(readFileSync(manifestPath, 'utf8')) as Partial<Manifest>;
  return { sfx: m.sfx ?? {}, music: m.music ?? {} };
}

async function call(path: string, body: unknown, key: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify(body),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const text = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      console.log(`  busy (${res.status}), trying again in ${attempt * 5}s...`);
      await new Promise((r) => setTimeout(r, attempt * 5000));
      continue;
    }
    throw new Error(`ElevenLabs said ${res.status}: ${text.slice(0, 400)}`);
  }
}

async function main(): Promise<void> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    console.error('No API key. Run it like this:\n  ELEVENLABS_API_KEY=your-key npx tsx scripts/elevenlabs-audio.ts');
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyArg = args.find((a) => a.startsWith('--only'));
  const only = onlyArg ? (onlyArg.includes('=') ? onlyArg.split('=')[1] : args[args.indexOf(onlyArg) + 1]).split(',') : null;
  const wanted = (name: string) => !only || only.includes(name);
  mkdirSync(join(audioDir, 'sfx'), { recursive: true });
  mkdirSync(join(audioDir, 'music'), { recursive: true });
  const manifest = readManifest();
  const save = () => writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  let failed = 0;

  if (!args.includes('--music-only')) {
    for (const s of sfx.filter((x) => wanted(x.name))) {
      const files: string[] = [];
      for (let i = 1; i <= s.count; i++) {
        const rel = `sfx/${s.name}-${i}.mp3`;
        const file = join(audioDir, rel);
        if (!existsSync(file) || force) {
          console.log(`Sound: ${s.name} (${i}/${s.count})`);
          try {
            const body: Record<string, unknown> = { text: s.text, duration_seconds: s.seconds, prompt_influence: 0.5 };
            if (s.loop) body.loop = true;
            writeFileSync(file, await call('/sound-generation', body, key));
          } catch (e) {
            console.error(`  failed: ${(e as Error).message}`);
            failed++;
            continue;
          }
        }
        files.push(rel);
      }
      if (files.length) manifest.sfx[s.name] = files;
      save();
    }
  }

  if (!args.includes('--sfx-only')) {
    for (const m of music.filter((x) => wanted(x.id))) {
      const rel = `music/${m.id}.mp3`;
      const file = join(audioDir, rel);
      if (!existsSync(file) || force) {
        console.log(`Song: ${m.id} (this one takes a minute)`);
        try {
          writeFileSync(file, await call('/music', { prompt: m.text, music_length_ms: m.seconds * 1000, force_instrumental: true }, key));
        } catch (e) {
          console.error(`  failed: ${(e as Error).message}`);
          failed++;
          continue;
        }
      }
      manifest.music[m.id] = rel;
      save();
    }
  }

  console.log(failed ? `Done, but ${failed} failed (see above). Run again to retry those.` : 'Done! Start the game to hear them.');
}

void main();
