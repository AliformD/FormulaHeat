/**
 * How many laps a fresh set of each dry tire lasts, on every built-in track.
 *
 *   npm run tires                  (both tables, 40 bot races per track and style)
 *   npm run tires -- --races 80
 *   npm run tires -- --no-sim      (only the quick "fixed driving" table)
 *
 * Table 1, fixed driving: every corner taken the same way.
 *   gentle = at the printed speed, half = printed + half the tire bonus
 *   (soft +2, medium +1, hard +1), push = printed + the whole bonus.
 * Table 2, bot races: real races with careful, middle and pushing bots.
 * "Laps" = laps until the set is down to the blowout line.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { runBalance } from '../src/engine/balance';
import { cornerWear, defaultF1, dryCompounds, wearLapScale } from '../src/engine/f1';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';

const dir = new URL('../src/data/tracks/', import.meta.url);
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.startsWith('test-'))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as TrackFile)
  .map((f) => ({ file: f, track: trackDataFromFile(f) }))
  .sort((a, b) => a.track.corners.length - b.track.corners.length);
const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const cfg = defaultF1;
const usable = 100 - cfg.wear.blowoutBelow;
const f = (n: number) => (n >= 20 ? '20+' : n.toFixed(1)).padStart(5);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const summary = (name: string, xs: number[]) => `${name.padEnd(8)} shortest ${f(Math.min(...xs))}  middle ${f(median(xs))}  longest ${f(Math.max(...xs))}`;

console.log('\n1) FIXED DRIVING: laps a fresh set lasts');
console.log(`${'track'.padEnd(20)} corners   ${dryCompounds.map((c) => `${c} gentle/half/push`.padEnd(26)).join('')}`);
const fixed: Record<string, number[]> = {};
for (const { track } of files) {
  const scale = wearLapScale(track.corners.length, cfg);
  const cells = dryCompounds.map((c) => {
    const bonus = cfg.tires[c].cornerBonus;
    const lap = (over: number) => track.corners.reduce((s, k) => s + cornerWear(c, k.speed + over, k.speed, cfg, false, scale), 0);
    const g = usable / lap(0);
    const h = usable / lap(Math.ceil(bonus / 2));
    const p = usable / lap(bonus);
    (fixed[`${c} gentle`] ??= []).push(g);
    (fixed[`${c} half`] ??= []).push(h);
    (fixed[`${c} push`] ??= []).push(p);
    return `${f(g)} /${f(h)} /${f(p)}`.padEnd(26);
  });
  console.log(`${track.id.padEnd(20)} ${String(track.corners.length).padStart(7)}   ${cells.join('')}`);
}
for (const [k, xs] of Object.entries(fixed)) console.log(summary(k, xs));

if (!args.includes('--no-sim')) {
  const races = Number(opt('races', '40'));
  const styles: [string, number][] = [['careful', 0.15], ['middle', 0.5], ['pusher', 0.9]];
  console.log(`\n2) BOT RACES (${races} races per track and style, 8 cars, 4 laps): laps a set lasts at the rate bots wore it`);
  const all: Record<string, number[]> = {};
  console.log(`${'track'.padEnd(20)} ${styles.map(([s]) => `${s}: soft/med/hard`.padEnd(26)).join('')}`);
  for (const { file, track } of files) {
    const cells = styles.map(([style, aggression]) => {
      const r = runBalance({ track, laps: Number(opt('laps', '4')), cars: 8, races, rules: 'f1', weather: 'dry', skill: 'normal', testUpgrades: false, seed: 1, aggression });
      return dryCompounds
        .map((c) => {
          const v = r.wear[c]?.lapsPerSet ?? NaN;
          (all[`${c} ${style}`] ??= []).push(v);
          return f(v);
        })
        .join(' ')
        .padEnd(26);
    });
    console.log(`${file.id.padEnd(20)} ${cells.join('')}`);
  }
  for (const [k, xs] of Object.entries(all)) console.log(summary(k, xs));
}
