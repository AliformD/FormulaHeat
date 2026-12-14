/**
 * The balance simulator. Plays many bot races (no graphics) and prints a report.
 *
 *   npm run sim                         (defaults: every built-in track, F1 rules, dry)
 *   npm run sim -- --track coastline --laps 3 --races 200 --weather changeable
 *   npm run sim -- --upgrades           (also compare upgrade cards)
 *   npm run sim -- --json               (print the raw numbers)
 *
 * Options: --track <id|all> --laps <n> --cars <n> --races <n> --rules f1|base
 *          --weather dry|changeable|wet|wild --skill easy|normal|hard --seed <n>
 */
import riverside from '../src/data/tracks/riverside-park.json';
import desert from '../src/data/tracks/desert-mile.json';
import harbour from '../src/data/tracks/harbour-streets.json';
import alpine from '../src/data/tracks/alpine-ring.json';
import coastline from '../src/data/tracks/coastline.json';
import { runBalance, type BalanceReport } from '../src/engine/balance';
import type { BotSkill } from '../src/engine/bot';
import { trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import type { WeatherMode } from '../src/engine/weather';

const files = [riverside, desert, harbour, alpine, coastline] as TrackFile[];
const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (name: string) => args.includes(`--${name}`);

const trackArg = opt('track', 'all');
const tracks = trackArg === 'all' ? files : files.filter((f) => f.id === trackArg);
if (tracks.length === 0) {
  console.error(`No track "${trackArg}". Try: ${files.map((f) => f.id).join(', ')}`);
  process.exit(1);
}

const reports: BalanceReport[] = [];
for (const file of tracks) {
  const started = Date.now();
  const report = runBalance({
    track: trackDataFromFile(file),
    laps: Number(opt('laps', String(file.defaultLaps ?? 2))),
    cars: Number(opt('cars', '8')),
    races: Number(opt('races', '120')),
    rules: opt('rules', 'f1') as 'f1' | 'base',
    weather: opt('weather', 'dry') as WeatherMode,
    skill: opt('skill', 'normal') as BotSkill,
    testUpgrades: flag('upgrades'),
    seed: Number(opt('seed', '1')),
  });
  reports.push(report);
  if (flag('json')) continue;
  const o = report.options;
  console.log(`\n=== ${o.track}: ${o.races} races, ${o.cars} cars, ${o.laps} laps, ${o.rules} rules, ${o.weather} weather, ${o.skill} bots (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  console.log(`Rounds per race ${report.avgRounds} · finish rate ${(report.finishRate * 100).toFixed(1)}%`);
  console.log(`Per car: spin outs ${report.perCar.spinOuts} · Heat paid ${report.perCar.heatPaid} · boosts ${report.perCar.boosts} · pit stops ${report.perCar.pitStops} · ERS uses ${report.perCar.ersUses}`);
  const r = report.perRace;
  console.log(`Per race: crashes ${r.crashes} · blowouts (out) ${r.blowoutsOut} · VSC ${r.vsc} · safety cars ${r.safetyCars} · red flags ${r.redFlags} · snow stops ${r.snowStops}`);
  if (Object.keys(report.tires).length) {
    console.log('Starting tire   avg place  wins   out');
    for (const [k, v] of Object.entries(report.tires)) console.log(`  ${k.padEnd(13)} ${v.avgPlace.toFixed(2).padStart(9)}  ${(v.winRate * 100).toFixed(1).padStart(4)}%  ${(v.outRate * 100).toFixed(1).padStart(4)}%  (n=${v.n})`);
  }
  if (Object.keys(report.stops).length) {
    console.log('Pit stops made  avg place');
    for (const [k, v] of Object.entries(report.stops)) console.log(`  ${k.padEnd(13)} ${v.avgPlace.toFixed(2).padStart(9)}  (n=${v.n})`);
  }
  if (Object.keys(report.upgrades).length) {
    console.log('Upgrade (x2)    avg place  wins');
    const rows = Object.entries(report.upgrades).sort((a, b) => a[1].avgPlace - b[1].avgPlace);
    for (const [k, v] of rows) console.log(`  ${k.padEnd(13)} ${v.avgPlace.toFixed(2).padStart(9)}  ${(v.winRate * 100).toFixed(1).padStart(4)}%  (n=${v.n})`);
  }
}
if (flag('json')) console.log(JSON.stringify(reports, null, 2));
