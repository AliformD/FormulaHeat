import { describe, expect, it } from 'vitest';
import { finalLapSong, menuSong, noteNumber, parseBar, parseChord, songs } from '../src/game/audio/music';

const all = [...songs, finalLapSong, menuSong];

describe('music', () => {
  it('reads notes and chords', () => {
    expect(noteNumber('C4')).toBe(60);
    expect(noteNumber('A4')).toBe(69);
    expect(noteNumber('Bb5')).toBe(82);
    expect(noteNumber('C#6')).toBe(85);
    expect(parseChord('C').notes).toEqual([60, 64, 67]);
    expect(parseChord('Em7').root).toBe(4);
    expect(parseChord('F#m7b5').notes.length).toBe(4);
  });

  it('has 4 race songs and a faster final-lap song', () => {
    expect(songs.length).toBeGreaterThanOrEqual(4);
    for (const s of songs) expect(finalLapSong.bpm).toBeGreaterThan(s.bpm);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
  });

  it('every song plays 1 to 2.5 minutes of music before it repeats', () => {
    for (const song of all) {
      const bars = song.form.slice(song.loopFrom).reduce((a, e) => a + song.blocks[e.block].chords.length, 0);
      const seconds = (bars * 4 * 60) / song.bpm;
      expect(seconds, song.name).toBeGreaterThanOrEqual(75);
      expect(seconds, song.name).toBeLessThanOrEqual(150);
    }
  });

  for (const song of all) {
    it(`${song.name}: every bar is written correctly`, () => {
      for (const p of [song.kick, song.snare, song.hat, song.open, song.clap, song.bass, song.comp, song.arp]) {
        if (p !== undefined) expect(p.length).toBe(16);
      }
      expect(song.loopFrom).toBeLessThan(song.form.length);
      for (const entry of song.form) expect(song.blocks[entry.block]).toBeDefined();
      for (const [name, block] of Object.entries(song.blocks)) {
        for (const bar of block.chords) for (const c of bar.split(/\s+/)) expect(() => parseChord(c), `${name}: ${c}`).not.toThrow();
        if (!block.melody) continue;
        expect(block.melody.length, `block ${name}`).toBe(block.chords.length);
        block.melody.forEach((bar, i) => {
          const notes = parseBar(bar);
          const total = notes.reduce((a, [, , len]) => a + len, 0);
          expect(total, `${song.name} block ${name} bar ${i + 1}: "${bar}"`).toBe(16);
          for (const [, n] of notes) if (n !== null) expect(n).toBeGreaterThanOrEqual(55), expect(n).toBeLessThanOrEqual(96);
        });
      }
    });
  }
});
