/**
 * Draws a track file to an SVG picture, so we can check its shape.
 * Run: npx tsx scripts/preview-track.ts src/data/tracks/some-track.json out.svg
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { checkTrackFile, trackDataFromFile, type TrackFile } from '../src/engine/trackFile';
import { buildGeometry, pathDistanceOfSpace, sampleAt, TRACK_WIDTH } from '../src/game/draw/trackGeometry';

const [, , input, output] = process.argv;
const file = JSON.parse(readFileSync(input, 'utf8')) as TrackFile;
const problems = checkTrackFile(file);
const g = buildGeometry(file);
const data = trackDataFromFile(file);
console.log(file.name, 'spaces', data.spaces, 'corners', data.corners.map((c) => `${c.afterSpace}:${c.speed}`).join(' '));
console.log('straight scales', g.straightScales.map((s) => s.toFixed(2)).join(' '));
if (problems.length) console.log('PROBLEMS', problems);
const pad = 80;
const { minX, minY, maxX, maxY } = g.bounds;
const w = maxX - minX + pad * 2;
const h = maxY - minY + pad * 2;
const pts = g.samples.map((s) => `${(s.x - minX + pad).toFixed(1)},${(s.y - minY + pad).toFixed(1)}`).join(' ');
let marks = '';
for (const c of data.corners) {
  const s = sampleAt(g, pathDistanceOfSpace(g, c.afterSpace + 1));
  marks += `<circle cx="${s.x - minX + pad}" cy="${s.y - minY + pad}" r="10" fill="red"/><text x="${s.x - minX + pad + 14}" y="${s.y - minY + pad - 14}" font-size="28" fill="white">${c.speed}</text>`;
}
const s0 = sampleAt(g, 0);
marks += `<circle cx="${s0.x - minX + pad}" cy="${s0.y - minY + pad}" r="12" fill="white"/>`;
writeFileSync(
  output,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${Math.round(Math.min(880, (960 * w) / h))}" height="${Math.round(Math.min(960, (880 * h) / w))}"><rect width="100%" height="100%" fill="#17241c"/><polygon points="${pts}" fill="none" stroke="#30353d" stroke-width="${TRACK_WIDTH}" stroke-linejoin="round"/><polygon points="${pts}" fill="none" stroke="#888" stroke-width="2"/>${marks}</svg>`,
);
