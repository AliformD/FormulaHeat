/**
 * Music made by code (no sound files needed): a small "band" of drums,
 * bass, keyboards, a lead melody and more, all built from Web Audio
 * oscillators and noise, playing songs written as data.
 *
 * The style: upbeat late-90s racing game music. Jazz-fusion and funk-rock
 * with bright chords, slap bass, brassy lead synths and short, catchy
 * melodies that loop well. All songs are original.
 *
 * If a song file exists for a song id (see samples.ts / docs/AUDIO.md),
 * the file plays instead of the code-made version.
 *
 * HOW A SONG IS WRITTEN
 * - chords: one chord name per bar, like 'Fmaj7', 'G7', 'Em7', 'Bb', 'C#m7'.
 *   Two in one bar: 'Dm7 G7' (each gets half the bar).
 * - melody: one string per bar. Each note is NAME+OCTAVE:LENGTH, the length
 *   counted in 16th notes (4 = one beat, 16 = a whole bar). '.' is a rest.
 *   Example: 'A5:4 G5:2 F5:2 .:8' (the lengths add up to 16).
 * - drums / bass / comp: 16 steps per bar. See the Pattern comments below.
 * - blocks are named pieces (intro 'I', verse 'A', chorus 'B'...). The form
 *   says which block plays, which instruments join in, and the song then
 *   loops from `loopFrom`.
 *
 * To add a song: add an entry to `songs` below. A test checks every bar adds up.
 */

export type Part = 'kick' | 'snare' | 'hat' | 'open' | 'clap' | 'bass' | 'comp' | 'pad' | 'arp' | 'lead' | 'riser';

/** Which instrument sounds a song uses. */
export type Feel = 'fusion' | 'funk' | 'rock' | 'smooth' | 'chill';

export interface Block {
  chords: string[];
  /** One string per bar (optional: blocks without a melody are for the band only). */
  melody?: string[];
}

export interface FormEntry {
  block: string;
  parts: Part[];
}

export interface Song {
  id: string;
  name: string;
  bpm: number;
  feel: Feel;
  /** 0 = straight, 0.1-0.2 = a little shuffle/groove on the off 16ths. */
  swing?: number;
  /** 16-step drum patterns: x = hit, o = softer hit, . = rest. */
  kick: string;
  snare: string;
  hat: string;
  open?: string;
  clap?: string;
  /** Bass: r = root, o = root up an octave (a "pop" on slap bass), f = fifth, s = the 7th, . = rest. */
  bass: string;
  /** Keyboard / guitar chord hits: x = short stab, h = held to the next hit, . = rest. */
  comp: string;
  /** Arpeggio: chord notes per step (0 = lowest), '.' = rest. */
  arp?: string;
  blocks: Record<string, Block>;
  form: FormEntry[];
  /** After playing the whole form once, it repeats from this entry. */
  loopFrom: number;
}

const full: Part[] = ['kick', 'snare', 'hat', 'open', 'clap', 'bass', 'comp', 'pad', 'lead'];
const verse: Part[] = ['kick', 'snare', 'hat', 'bass', 'comp', 'lead'];

export const songs: Song[] = [
  {
    // Bright jazz-fusion: the "IV-V-iii-vi" chord loop, slap bass, a soaring lead.
    id: 'sunset-straight',
    name: 'Sunset Straight',
    bpm: 152,
    feel: 'fusion',
    kick: 'x.....x.x.....x.',
    snare: '....x.......x...',
    hat: 'x.o.x.o.x.o.x.o.',
    open: '..............x.',
    clap: '............x...',
    bass: 'r..o..r.r.o..ro.',
    comp: 'x.....x...x...x.',
    arp: '0123321001233210',
    blocks: {
      I: { chords: ['Fmaj7', 'G7', 'Em7', 'Am7'] },
      A: {
        chords: ['Fmaj7', 'G7', 'Em7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'C7'],
        melody: [
          'A5:3 G5:1 A5:2 C6:2 .:2 A5:2 G5:2 F5:2',
          'G5:6 D5:2 F5:4 G5:4',
          'E5:3 D5:1 E5:2 G5:2 .:2 E5:2 D5:2 B4:2',
          'C5:8 .:4 A4:2 C5:2',
          'D5:3 C5:1 D5:2 F5:2 .:2 A5:2 G5:2 F5:2',
          'G5:6 F5:2 E5:2 D5:2 B4:4',
          'C5:2 E5:2 G5:2 B5:6 .:4',
          'Bb5:3 A5:1 G5:4 E5:4 .:4',
        ],
      },
      B: {
        chords: ['Fmaj7', 'G', 'Em7', 'A7', 'Dm7', 'G7', 'C', 'C7'],
        melody: [
          'C6:2 C6:2 A5:2 C6:4 D6:2 C6:2 A5:2',
          'B5:4 G5:2 D6:6 .:4',
          'B5:2 B5:2 G5:2 B5:4 D6:2 B5:2 G5:2',
          'C#6:6 A5:2 E5:4 G5:4',
          'F5:2 A5:2 D6:4 C6:2 A5:2 F5:4',
          'G5:2 B5:2 D6:4 F6:4 D6:4',
          'E6:8 D6:2 C6:2 G5:4',
          'C6:4 .:4 Bb5:2 G5:2 E5:4',
        ],
      },
      A2: {
        chords: ['Fmaj7', 'G7', 'Em7', 'Am7', 'Dm7', 'G7', 'Em7 A7', 'Dm7 G7'],
        melody: [
          'A5:3 G5:1 A5:2 C6:2 .:2 A5:2 G5:2 F5:2',
          'G5:6 D5:2 F5:4 G5:4',
          'E5:3 D5:1 E5:2 G5:2 .:2 E5:2 D5:2 B4:2',
          'C5:8 .:4 A4:2 C5:2',
          'F5:3 E5:1 F5:2 A5:2 .:2 D6:2 C6:2 A5:2',
          'B5:6 A5:2 G5:2 F5:2 D5:4',
          'E5:2 G5:2 B5:4 C#6:4 E6:4',
          'F5:4 A5:4 B5:4 D6:4',
        ],
      },
      C: { chords: ['Dm7', 'Em7', 'Fmaj7', 'G7'] },
      S: {
        chords: ['Am7', 'D7', 'Gmaj7', 'Cmaj7', 'F#m7b5', 'B7', 'Em7', 'Dm7 G7'],
        melody: [
          'E5:2 G5:2 A5:2 C6:2 E6:4 D6:2 C6:2',
          'A5:2 F#5:2 D5:2 F#5:2 A5:4 C6:4',
          'B5:6 A5:2 G5:2 F#5:2 G5:4',
          'E5:8 G5:4 B5:4',
          'A5:2 C6:2 E6:4 D6:2 C6:2 A5:4',
          'D#6:6 B5:2 F#5:4 A5:4',
          'G5:2 B5:2 E6:4 D6:2 B5:2 G5:4',
          'F5:2 A5:2 D6:4 B5:4 G5:4',
        ],
      },
    },
    form: [
      { block: 'I', parts: ['kick', 'hat', 'bass', 'comp'] },
      { block: 'A', parts: verse },
      { block: 'B', parts: full },
      { block: 'A2', parts: [...verse, 'open'] },
      { block: 'B', parts: full },
      { block: 'C', parts: ['kick', 'hat', 'bass', 'arp', 'pad', 'riser'] },
      { block: 'S', parts: [...verse, 'open', 'pad'] },
      { block: 'B', parts: full },
      { block: 'B', parts: [...full, 'arp'] },
    ],
    loopFrom: 1,
  },
  {
    // Funk-rock: a groovy D minor riff, brass stabs, a bluesy lead.
    id: 'redline-funk',
    name: 'Redline Funk',
    bpm: 142,
    feel: 'funk',
    swing: 0.1,
    kick: 'x..x..x...x.....',
    snare: '....x..o....x...',
    hat: 'xoxoxoxoxoxoxoxo',
    open: '......x.......x.',
    bass: 'r.ro..r.s.r.o.fo',
    comp: '..x..x....x..x..',
    blocks: {
      I: { chords: ['Dm7', 'G7', 'Dm7', 'G7'] },
      A: {
        chords: ['Dm7', 'G7', 'Dm7', 'G7', 'Bbmaj7', 'C7', 'Dm7', 'A7'],
        melody: [
          '.:2 D5:1 F5:1 G5:2 A5:4 G5:2 F5:2 D5:2',
          'F5:2 G5:4 .:2 B4:2 D5:2 F5:4',
          '.:2 D5:1 F5:1 G5:2 A5:4 C6:2 A5:2 G5:2',
          'A5:2 G5:6 .:8',
          'D6:3 C6:1 Bb5:2 A5:2 F5:4 D5:4',
          'E5:3 F5:1 G5:2 Bb5:4 G5:2 E5:4',
          'F5:2 E5:2 D5:4 A4:2 C5:2 D5:4',
          'C#5:4 E5:4 G5:4 A5:4',
        ],
      },
      B: {
        chords: ['Gm7', 'C7', 'Fmaj7', 'Bbmaj7', 'Em7b5', 'A7', 'Dm7', 'Dm7'],
        melody: [
          'D6:2 D6:2 Bb5:2 D6:4 F6:2 D6:2 C6:2',
          'Bb5:6 G5:2 E5:4 G5:4',
          'A5:2 A5:2 C6:2 F6:4 E6:2 C6:2 A5:2',
          'D6:8 .:4 C6:2 Bb5:2',
          'G5:2 Bb5:2 D6:4 C6:2 Bb5:2 G5:4',
          'A5:2 C#6:2 E6:4 G6:4 E6:4',
          'F6:6 E6:2 D6:4 A5:4',
          'D6:4 .:8 A5:2 C6:2',
        ],
      },
      A2: {
        chords: ['Dm7', 'G7', 'Dm7', 'G7', 'Bbmaj7', 'C7', 'Dm7 G7', 'A7'],
        melody: [
          '.:2 D5:1 F5:1 G5:2 A5:4 G5:2 F5:2 D5:2',
          'F5:2 G5:4 .:2 B4:2 D5:2 F5:4',
          '.:2 D5:1 F5:1 G5:2 A5:4 C6:2 A5:2 G5:2',
          'A5:2 G5:6 .:8',
          'F5:3 G5:1 A5:2 Bb5:2 D6:4 C6:4',
          'Bb5:3 A5:1 G5:2 E5:2 C5:4 E5:4',
          'D5:2 F5:2 A5:4 B5:4 D6:4',
          'C#6:4 A5:2 G5:2 E5:4 C#5:4',
        ],
      },
      C: { chords: ['Bbmaj7', 'C7', 'Dm7', 'A7'] },
      S: {
        chords: ['Gm7', 'Gm7', 'Dm7', 'Dm7', 'Gm7', 'C7', 'Fmaj7', 'A7'],
        melody: [
          '.:2 G5:1 Bb5:1 D6:2 F6:4 D6:2 C6:2 Bb5:2',
          'D6:2 Bb5:2 G5:4 .:4 F5:2 G5:2',
          '.:2 A5:1 C6:1 D6:2 F6:4 E6:2 D6:2 C6:2',
          'A5:8 .:4 D6:2 E6:2',
          'F6:3 D6:1 Bb5:2 G5:2 Bb5:4 D6:4',
          'E6:3 C6:1 Bb5:2 G5:2 E5:4 G5:4',
          'A5:2 C6:2 F6:4 E6:2 C6:2 A5:4',
          'C#6:4 E6:4 G6:4 A6:4',
        ],
      },
    },
    form: [
      { block: 'I', parts: ['kick', 'snare', 'hat', 'bass'] },
      { block: 'A', parts: verse },
      { block: 'B', parts: full },
      { block: 'C', parts: ['kick', 'snare', 'hat', 'bass', 'comp', 'riser'] },
      { block: 'A2', parts: [...verse, 'open'] },
      { block: 'B', parts: full },
      { block: 'S', parts: [...verse, 'open', 'clap'] },
      { block: 'C', parts: ['kick', 'hat', 'bass', 'pad', 'riser'] },
      { block: 'B', parts: full },
    ],
    loopFrom: 1,
  },
  {
    // Big-beat rock: power chords, pounding drums, a guitar-like lead.
    id: 'neon-paddock',
    name: 'Neon Paddock',
    bpm: 162,
    feel: 'rock',
    kick: 'x.......x.x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    open: '..............x.',
    clap: '....x.......x...',
    bass: 'r.r.r.r.r.r.r.o.',
    comp: 'h.....h.....h...',
    arp: '0.1.2.1.0.1.2.3.',
    blocks: {
      I: { chords: ['Em', 'C', 'D', 'B7'] },
      A: {
        chords: ['Em', 'C', 'D', 'Em', 'Em', 'C', 'D', 'B7'],
        melody: [
          'E5:2 E5:2 G5:2 B5:4 A5:2 G5:2 E5:2',
          'G5:6 E5:2 C5:4 E5:4',
          'F#5:2 F#5:2 A5:2 D6:4 C6:2 A5:2 F#5:2',
          'G5:8 .:4 E5:2 F#5:2',
          'G5:2 G5:2 B5:2 E6:4 D6:2 B5:2 G5:2',
          'E6:6 D6:2 C6:4 G5:4',
          'A5:3 F#5:1 D5:2 F#5:2 A5:4 C6:4',
          'B5:4 A5:4 F#5:4 D#5:4',
        ],
      },
      B: {
        chords: ['C', 'D', 'Bm', 'Em', 'C', 'D', 'B7', 'B7'],
        melody: [
          'E6:4 D6:2 E6:2 G6:4 E6:4',
          'F#6:6 E6:2 D6:4 A5:4',
          'D6:4 C#6:2 D6:2 F#6:4 D6:4',
          'B5:12 .:4',
          'E6:4 D6:2 E6:2 G6:4 A6:4',
          'F#6:6 G6:2 F#6:2 E6:2 D6:4',
          'D#6:8 F#6:4 D#6:4',
          'B5:4 .:4 F#5:2 A5:2 B5:4',
        ],
      },
      A2: {
        chords: ['Em', 'C', 'D', 'Em', 'Em', 'C', 'D', 'B7'],
        melody: [
          'E5:2 E5:2 G5:2 B5:4 A5:2 G5:2 E5:2',
          'G5:6 E5:2 C5:4 E5:4',
          'F#5:2 F#5:2 A5:2 D6:4 C6:2 A5:2 F#5:2',
          'G5:8 .:4 E5:2 F#5:2',
          'B5:2 B5:2 E6:2 G6:4 F#6:2 E6:2 B5:2',
          'C6:6 E6:2 G6:4 E6:4',
          'F#6:3 E6:1 D6:2 A5:2 F#5:4 A5:4',
          'D#6:4 F#6:4 A6:4 B6:4',
        ],
      },
      S: {
        chords: ['Am', 'C', 'G', 'D', 'Am', 'C', 'B7', 'B7'],
        melody: [
          'A5:2 C6:2 E6:2 A6:2 G6:2 E6:2 C6:4',
          'E6:4 G6:4 E6:2 C6:2 G5:4',
          'B5:2 D6:2 G6:4 F#6:2 D6:2 B5:4',
          'A5:8 F#5:4 A5:4',
          'C6:2 E6:2 A6:4 G6:2 E6:2 C6:4',
          'G6:6 E6:2 C6:4 E6:4',
          'F#6:4 D#6:4 B5:4 A5:4',
          'B5:8 .:4 D#6:2 F#6:2',
        ],
      },
    },
    form: [
      { block: 'I', parts: ['kick', 'hat', 'arp', 'riser'] },
      { block: 'A', parts: verse },
      { block: 'B', parts: full },
      { block: 'I', parts: ['kick', 'snare', 'hat', 'bass', 'arp'] },
      { block: 'A2', parts: [...verse, 'open', 'clap'] },
      { block: 'B', parts: full },
      { block: 'S', parts: [...verse, 'open'] },
      { block: 'I', parts: ['kick', 'hat', 'bass', 'arp', 'riser'] },
      { block: 'B', parts: full },
      { block: 'B', parts: [...full, 'arp'] },
    ],
    loopFrom: 1,
  },
  {
    // Smooth fusion: warm electric piano, a singing lead, easy on the ears.
    id: 'blue-horizon',
    name: 'Blue Horizon',
    bpm: 134,
    feel: 'smooth',
    kick: 'x.....x...x.....',
    snare: '....x.......x...',
    hat: 'x.oox.o.x.oox.o.',
    open: '......x.........',
    bass: 'r...r.o...r.f.o.',
    comp: 'x..x..x...x..x..',
    arp: '0.2.3.2.1.2.3.4.',
    blocks: {
      I: { chords: ['Dbmaj7', 'Eb', 'Cm7', 'Fm7'] },
      A: {
        chords: ['Dbmaj7', 'Eb', 'Cm7', 'Fm7', 'Bbm7', 'Eb7', 'Abmaj7', 'Fm7'],
        melody: [
          'F5:3 Eb5:1 F5:4 Ab5:4 C6:4',
          'Bb5:8 G5:4 Eb5:4',
          'G5:3 F5:1 G5:4 Bb5:4 Eb6:4',
          'C6:8 .:4 Ab5:2 Bb5:2',
          'Db6:3 C6:1 Bb5:4 F5:4 Ab5:4',
          'G5:4 Bb5:4 Db6:4 Eb6:4',
          'C6:6 Bb5:2 Ab5:4 G5:4',
          'Ab5:8 .:8',
        ],
      },
      B: {
        chords: ['Dbmaj7', 'Eb', 'Cm7', 'Fm7', 'Bbm7', 'Cm7', 'Dbmaj7', 'Eb7'],
        melody: [
          'Ab5:2 C6:2 F6:4 Eb6:2 C6:2 Ab5:4',
          'G5:2 Bb5:2 Eb6:8 .:4',
          'G5:2 Bb5:2 Eb6:4 D6:2 Bb5:2 G5:4',
          'Ab5:4 C6:4 Eb6:8',
          'F6:3 Eb6:1 Db6:4 Bb5:4 Db6:4',
          'Eb6:3 D6:1 C6:4 G5:4 Bb5:4',
          'C6:8 Ab5:4 F5:4',
          'G5:4 Bb5:4 Db6:4 Eb6:4',
        ],
      },
      A2: {
        chords: ['Dbmaj7', 'Eb', 'Cm7', 'Fm7', 'Bbm7', 'Eb7', 'Abmaj7', 'Fm7'],
        melody: [
          'F5:3 Eb5:1 F5:4 Ab5:4 C6:4',
          'Bb5:8 G5:4 Eb5:4',
          'G5:3 F5:1 G5:4 Bb5:4 Eb6:4',
          'C6:8 .:4 Ab5:2 Bb5:2',
          'F5:3 Ab5:1 Bb5:4 Db6:4 F6:4',
          'Eb6:4 Db6:4 Bb5:4 G5:4',
          'Ab5:2 C6:2 Eb6:4 G6:8',
          'F6:4 Eb6:4 C6:4 Ab5:4',
        ],
      },
      S: {
        chords: ['Gbmaj7', 'Fm7', 'Ebm7', 'Ab7', 'Dbmaj7', 'Cm7', 'Bbm7', 'Eb7'],
        melody: [
          'Bb5:3 Ab5:1 Bb5:4 Db6:4 F6:4',
          'Eb6:8 C6:4 Ab5:4',
          'Gb5:3 F5:1 Gb5:4 Bb5:4 Db6:4',
          'C6:8 .:4 Eb6:2 Gb6:2',
          'F6:6 Eb6:2 Db6:4 Ab5:4',
          'G5:3 Bb5:1 C6:4 Eb6:4 G6:4',
          'F6:4 Db6:4 Bb5:4 F5:4',
          'G5:4 Bb5:4 Db6:4 Eb6:4',
        ],
      },
    },
    form: [
      { block: 'I', parts: ['pad', 'arp', 'bass'] },
      { block: 'A', parts: verse },
      { block: 'B', parts: [...full, 'arp'] },
      { block: 'I', parts: ['kick', 'hat', 'bass', 'arp', 'riser'] },
      { block: 'A2', parts: [...verse, 'open'] },
      { block: 'B', parts: full },
      { block: 'S', parts: [...verse, 'pad'] },
      { block: 'I', parts: ['kick', 'hat', 'bass', 'comp', 'arp', 'riser'] },
      { block: 'B', parts: [...full, 'arp'] },
    ],
    loopFrom: 1,
  },
];

/** The last-lap song: much faster, same catchy style, a key change in the chorus for a lift. */
export const finalLapSong: Song = {
  id: 'final-lap-fever',
  name: 'Final Lap Fever',
  bpm: 184,
  feel: 'fusion',
  kick: 'x...x...x...x.x.',
  snare: '....x.......x..o',
  hat: 'xoxoxoxoxoxoxoxo',
  open: '..x...x...x...x.',
  clap: '....x.......x...',
  bass: 'roroorororoorooo',
  comp: 'x..x..x...x..x..',
  arp: '0123012301230123',
  blocks: {
    I: { chords: ['Dmaj7', 'E', 'C#m7', 'F#m7'] },
    A: {
      chords: ['Dmaj7', 'E', 'C#m7', 'F#m7', 'Bm7', 'E7', 'Amaj7', 'A7'],
      melody: [
        'F#5:2 A5:2 C#6:2 A5:2 F#5:2 A5:2 C#6:4',
        'B5:6 G#5:2 E5:4 G#5:4',
        'E5:2 G#5:2 B5:2 G#5:2 E5:2 G#5:2 B5:4',
        'A5:8 C#6:4 E6:4',
        'D6:2 C#6:2 B5:2 A5:2 F#5:4 A5:4',
        'G#5:4 B5:4 D6:4 E6:4',
        'C#6:6 B5:2 A5:4 G#5:4',
        'G5:4 E5:4 C#5:4 E5:4',
      ],
    },
    B: {
      chords: ['Ebmaj7', 'F', 'Dm7', 'Gm7', 'Cm7', 'F7', 'Bbmaj7', 'E7'],
      melody: [
        'G5:2 Bb5:2 D6:4 Eb6:2 D6:2 Bb5:4',
        'C6:6 A5:2 F5:4 A5:4',
        'F5:2 A5:2 C6:4 D6:2 C6:2 A5:4',
        'Bb5:8 D6:4 F6:4',
        'Eb6:2 D6:2 C6:2 Bb5:2 G5:4 Bb5:4',
        'A5:4 C6:4 Eb6:4 F6:4',
        'D6:6 C6:2 Bb5:4 A5:4',
        'G#5:4 B5:4 D6:4 E6:4',
      ],
    },
    A2: {
      chords: ['Dmaj7', 'E', 'C#m7', 'F#m7', 'Bm7', 'E7', 'C#m7 F#m7', 'Bm7 E7'],
      melody: [
        'F#5:2 A5:2 C#6:2 A5:2 F#5:2 A5:2 C#6:4',
        'B5:6 G#5:2 E5:4 G#5:4',
        'E5:2 G#5:2 B5:2 G#5:2 E5:2 G#5:2 B5:4',
        'A5:8 C#6:4 E6:4',
        'F#5:2 A5:2 B5:2 D6:2 F#6:4 E6:2 D6:2',
        'E6:6 D6:2 B5:4 G#5:4',
        'G#5:2 B5:2 E6:4 F#6:4 A6:4',
        'F#6:4 D6:4 E6:4 G#6:4',
      ],
    },
    S: {
      chords: ['Dmaj7', 'C#m7', 'Bm7', 'Amaj7', 'Dmaj7', 'E', 'F#m7', 'E7'],
      melody: [
        'A5:2 D6:2 F#6:4 E6:2 C#6:2 A5:4',
        'G#5:2 B5:2 E6:4 C#6:4 B5:4',
        'F#5:2 A5:2 D6:4 C#6:2 B5:2 A5:4',
        'E6:8 C#6:4 A5:4',
        'F#6:3 E6:1 D6:2 C#6:2 A5:4 F#5:4',
        'G#5:3 B5:1 E6:4 G#6:8',
        'A6:4 F#6:4 E6:4 C#6:4',
        'D6:4 B5:4 G#5:4 E5:4',
      ],
    },
  },
  form: [
    { block: 'I', parts: ['kick', 'hat', 'bass', 'arp', 'riser'] },
    { block: 'A', parts: [...verse, 'open'] },
    { block: 'B', parts: [...full, 'arp'] },
    { block: 'A2', parts: [...verse, 'open', 'clap'] },
    { block: 'B', parts: [...full, 'arp'] },
    { block: 'S', parts: [...verse, 'open', 'arp'] },
    { block: 'I', parts: ['kick', 'hat', 'bass', 'arp', 'riser'] },
    { block: 'B', parts: [...full, 'arp'] },
    { block: 'B', parts: [...full, 'arp'] },
  ],
  loopFrom: 1,
};

/** The calm menu tune. */
export const menuSong: Song = {
  id: 'pit-wall',
  name: 'Pit Wall',
  bpm: 96,
  feel: 'chill',
  swing: 0.12,
  kick: 'x.......x.x.....',
  snare: '....o.......o...',
  hat: '..o...o...o...o.',
  bass: 'r.....r...o.....',
  comp: 'h.......h.......',
  arp: '0.1.2.3.2.1.2.3.',
  blocks: {
    A: {
      chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G7', 'Cmaj7', 'Am7', 'Fmaj7', 'G7'],
      melody: [
        'E5:4 G5:4 B5:8',
        'C6:4 A5:4 E5:8',
        'A5:4 C6:4 E6:4 C6:4',
        'B5:8 .:8',
        'G5:4 E5:4 B5:8',
        'A5:4 G5:4 E5:8',
        'F5:4 A5:4 C6:8',
        'D6:8 .:8',
      ],
    },
    B: {
      chords: ['Fmaj7', 'Em7', 'Dm7', 'G7', 'Em7', 'Am7', 'Dm7', 'G7'],
      melody: [
        'A5:4 C6:4 E6:8',
        'D6:4 B5:4 G5:8',
        'F5:4 A5:4 C6:8',
        'B5:8 .:8',
        'G5:4 B5:4 D6:8',
        'C6:4 E6:4 G6:8',
        'F6:4 D6:4 A5:8',
        'G5:8 .:8',
      ],
    },
  },
  form: [
    { block: 'A', parts: ['comp', 'arp'] },
    { block: 'A', parts: ['kick', 'snare', 'hat', 'bass', 'comp', 'arp'] },
    { block: 'A', parts: ['kick', 'snare', 'hat', 'bass', 'comp', 'lead'] },
    { block: 'B', parts: ['kick', 'snare', 'hat', 'bass', 'comp', 'lead'] },
    { block: 'A', parts: ['kick', 'snare', 'hat', 'bass', 'comp', 'arp'] },
    { block: 'B', parts: ['kick', 'snare', 'hat', 'bass', 'comp', 'lead', 'arp'] },
  ],
  loopFrom: 1,
};

// ---------------------------------------------------------------------
// Reading notes and chords
// ---------------------------------------------------------------------

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'C#5' -> MIDI note number (C4 = 60). */
export function noteNumber(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Bad note "${name}"`);
  return LETTERS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1);
}

/** One melody bar -> notes: [start step, MIDI note or null for rest, length in steps]. */
export function parseBar(bar: string): [number, number | null, number][] {
  const out: [number, number | null, number][] = [];
  let step = 0;
  for (const token of bar.trim().split(/\s+/)) {
    const [name, len] = token.split(':');
    const steps = Number(len);
    if (!steps) throw new Error(`Bad note length "${token}"`);
    out.push([step, name === '.' ? null : noteNumber(name), steps]);
    step += steps;
  }
  return out;
}

const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  add9: [0, 4, 7, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  '9': [0, 4, 7, 10, 14],
  sus4: [0, 5, 7],
};

export interface Chord {
  /** Pitch class of the root, 0 = C. */
  root: number;
  /** Notes for keyboards, around middle C. */
  notes: number[];
}

/** 'F#m7' -> its notes. */
export function parseChord(name: string): Chord {
  const m = /^([A-G])([#b]?)(.*)$/.exec(name);
  if (!m || !(m[3] in QUALITIES)) throw new Error(`Bad chord "${name}"`);
  const root = (LETTERS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  // Keep the chord around the middle of the keyboard (root between E3 and D#4).
  let base = 48 + root;
  if (base < 52) base += 12;
  return { root, notes: QUALITIES[m[3]].map((i) => base + i) };
}

const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// ---------------------------------------------------------------------
// The player
// ---------------------------------------------------------------------

interface BarInfo {
  entry: FormEntry;
  block: Block;
  /** Bar number inside the block. */
  index: number;
  first: boolean;
  last: boolean;
}

interface SongBank {
  song(id: string): AudioBuffer | null;
}

/** Plays songs. Schedules notes a little ahead of time, so the timing stays tight. */
export class MusicPlayer {
  private timer: number | null = null;
  private song: Song | null = null;
  private bar = 0;
  private nextBarTime = 0;
  private playlist: Song[] = [];
  private playlistIndex = 0;
  /** Everything for one song goes through here, so a song can fade out. */
  private songBus: GainNode | null = null;
  /** The lead's echo. */
  private echo: GainNode | null = null;
  /** A song file playing (instead of code-made music), and when to move on. */
  private fileEndsAt = 0;
  /** Called when a new song starts (to show its name). */
  onSongStart: ((song: Song) => void) | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
    private readonly reverb: AudioNode | null = null,
    private readonly files: SongBank | null = null,
  ) {}

  /** Play these songs one after another (each plays a couple of times through), forever. */
  play(list: Song[]): void {
    this.stop();
    this.playlist = list;
    this.playlistIndex = 0;
    this.start(list[0]);
    this.timer = window.setInterval(() => this.schedule(), 100);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.song = null;
    this.fadeOutBus();
  }

  get current(): Song | null {
    return this.song;
  }

  /** Skip to the next song in the list. */
  next(): void {
    if (this.playlist.length === 0) return;
    this.playlistIndex = (this.playlistIndex + 1) % this.playlist.length;
    this.start(this.playlist[this.playlistIndex]);
  }

  private fadeOutBus(): void {
    const bus = this.songBus;
    if (!bus) return;
    const t = this.ctx.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(bus.gain.value, t);
    bus.gain.linearRampToValueAtTime(0, t + 0.6);
    window.setTimeout(() => bus.disconnect(), 1500);
    this.songBus = null;
  }

  private start(song: Song): void {
    this.fadeOutBus();
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.connect(this.out);
    this.songBus = bus;
    // The lead's echo: a delay that feeds back into itself, dotted-8th timing.
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = (60 / song.bpm) * 0.75;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2500;
    this.echo = ctx.createGain();
    this.echo.gain.value = 0.22;
    this.echo.connect(delay).connect(tone).connect(feedback).connect(delay);
    tone.connect(bus);

    this.song = song;
    this.bar = 0;
    this.nextBarTime = ctx.currentTime + 0.15;
    this.fileEndsAt = 0;
    const file = this.files?.song(song.id);
    if (file) {
      const src = ctx.createBufferSource();
      src.buffer = file;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1);
      src.connect(g).connect(bus);
      src.start();
      const stopWhenGone = window.setInterval(() => {
        if (this.songBus !== bus) {
          src.stop(ctx.currentTime + 0.7);
          window.clearInterval(stopWhenGone);
        }
      }, 200);
      this.fileEndsAt = ctx.currentTime + file.duration * 2;
    }
    this.onSongStart?.(song);
  }

  /** Bars in one full play of the song. */
  private formBars(song: Song, from = 0): number {
    return song.form.slice(from).reduce((a, e) => a + song.blocks[e.block].chords.length, 0);
  }

  private barInfo(song: Song, bar: number): BarInfo {
    const total = this.formBars(song);
    const loopLen = this.formBars(song, song.loopFrom);
    let b = bar < total ? bar : total - loopLen + ((bar - total) % loopLen);
    for (const entry of song.form) {
      const block = song.blocks[entry.block];
      if (b < block.chords.length) return { entry, block, index: b, first: b === 0, last: b === block.chords.length - 1 };
      b -= block.chords.length;
    }
    const entry = song.form[song.form.length - 1];
    return { entry, block: song.blocks[entry.block], index: 0, first: true, last: false };
  }

  private schedule(): void {
    const song = this.song;
    if (!song) return;
    if (this.fileEndsAt) {
      if (this.playlist.length > 1 && this.ctx.currentTime > this.fileEndsAt) this.next();
      return;
    }
    const barLen = (60 / song.bpm) * 4;
    while (this.nextBarTime < this.ctx.currentTime + 0.35) {
      // After the song has played through twice, move on to the next one.
      if (this.playlist.length > 1 && this.bar >= this.formBars(song) * 2) {
        this.next();
        return;
      }
      this.playBar(song, this.bar, this.nextBarTime, barLen);
      this.bar++;
      this.nextBarTime += barLen;
    }
  }

  private playBar(song: Song, bar: number, t0: number, barLen: number): void {
    const info = this.barInfo(song, bar);
    const on = new Set(info.entry.parts);
    const step = barLen / 16;
    const swing = (song.swing ?? 0) * step;
    const at = (i: number) => t0 + i * step + (i % 2 === 1 ? swing : 0);
    const names = info.block.chords[info.index].split(/\s+/);
    const chords = names.map(parseChord);
    const chordAt = (i: number) => chords[Math.min(chords.length - 1, Math.floor((i / 16) * chords.length))];
    const hit = (pattern: string | undefined, i: number) => (pattern ? (pattern[i] ?? '.') : '.');
    const drums = on.has('kick') || on.has('snare');
    const fill = drums && info.last && info.block.chords.length >= 4;

    // A crash cymbal on the "one" when a new part of the song begins.
    if (drums && info.first) this.cymbal(t0, 0.13);

    for (let i = 0; i < 16; i++) {
      const t = at(i);
      if (on.has('kick') && hit(song.kick, i) !== '.') this.kick(t, hit(song.kick, i) === 'x' ? 1 : 0.6);
      if (fill && i >= 12) {
        // A drum fill: tom hits stepping down into the next part.
        this.tom(t, [220, 180, 150, 120][i - 12]);
        if (i % 2 === 1) this.snare(t, 0.6);
      } else if (on.has('snare') && hit(song.snare, i) !== '.') this.snare(t, hit(song.snare, i) === 'x' ? 1 : 0.5);
      if (on.has('clap') && hit(song.clap, i) !== '.') this.clap(t);
      if (on.has('hat') && hit(song.hat, i) !== '.') this.hat(t, hit(song.hat, i) === 'x' ? 1 : 0.55, false);
      if (on.has('open') && hit(song.open, i) !== '.') this.hat(t, 0.8, true);

      const c = chordAt(i);
      const b = hit(song.bass, i);
      if (on.has('bass') && b !== '.') {
        let root = 33 + c.root;
        if (root > 44) root -= 12;
        const seventh = c.notes.length > 3 ? c.notes[3] - c.notes[0] : 10;
        const n = b === 'o' ? root + 12 : b === 'f' ? root + 7 : b === 's' ? root + seventh : root;
        // Long enough to reach the next bass note.
        let len = 1;
        while (i + len < 16 && hit(song.bass, i + len) === '.' && len < 4) len++;
        this.bass(hz(n), step * len * 0.92, t, song.feel, b === 'o');
      }
      const k = hit(song.comp, i);
      if (on.has('comp') && k !== '.') {
        let len = 1;
        if (k === 'h') while (i + len < 16 && hit(song.comp, i + len) === '.') len++;
        const dur = k === 'h' ? step * len * 0.95 : step * 1.6;
        this.comp(c.notes, dur, t, song.feel);
      }
      const a = hit(song.arp, i);
      if (on.has('arp') && a !== '.') {
        const tone = Number(a);
        const n = c.notes[tone % c.notes.length] + 12 * (1 + Math.floor(tone / c.notes.length));
        this.arp(hz(n), step * 0.8, t);
      }
    }
    if (on.has('pad')) {
      for (const c of chords) {
        const len = barLen / chords.length;
        const start = t0 + chords.indexOf(c) * len;
        for (const n of c.notes) this.pad(hz(n), len * 0.98, start);
      }
    }
    if (on.has('lead') && info.block.melody) {
      for (const [s, n, len] of parseBar(info.block.melody[info.index])) {
        if (n !== null) this.lead(hz(n), len * step * 0.92, at(s), song.feel);
      }
    }
    if (on.has('riser') && info.last) this.riser(t0, barLen);
  }

  // ---- Instruments ------------------------------------------------------

  private env(t: number, peak: number, attack: number, dur: number, to?: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
    g.connect(to ?? this.songBus ?? this.out);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, to: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private kick(t: number, vol: number): void {
    // A punchy kick: a falling sine "thump" plus a short click on top.
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.11);
    o.connect(this.env(t, 0.6 * vol, 0.002, 0.3));
    o.start(t);
    o.stop(t + 0.34);
    this.noiseHit(t, 'highpass', 3500, 0.07 * vol, 0.012);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, vol: number, dur: number, q = 1, to?: AudioNode): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(this.env(t, vol, 0.002, dur, to));
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private snare(t: number, vol: number): void {
    this.noiseHit(t, 'bandpass', 2200, 0.3 * vol, 0.17, 0.6);
    this.noiseHit(t, 'highpass', 5000, 0.08 * vol, 0.08);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.07);
    o.connect(this.env(t, 0.2 * vol, 0.002, 0.1));
    o.start(t);
    o.stop(t + 0.14);
    this.toReverb(() => this.noiseHit(t, 'bandpass', 2000, 0.06 * vol, 0.12, 0.6, this.reverb!));
  }

  private toReverb(fn: () => void): void {
    if (this.reverb) fn();
  }

  private tom(t: number, freq: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + 0.2);
    o.connect(this.env(t, 0.35, 0.002, 0.22));
    o.start(t);
    o.stop(t + 0.26);
  }

  private clap(t: number): void {
    for (const d of [0, 0.011, 0.023]) this.noiseHit(t + d, 'bandpass', 1300, 0.2, 0.09, 1.2);
  }

  private hat(t: number, vol: number, open: boolean): void {
    this.noiseHit(t, 'highpass', 7500, (open ? 0.09 : 0.07) * vol, open ? 0.22 : 0.04);
  }

  private cymbal(t: number, vol: number): void {
    this.noiseHit(t, 'highpass', 5000, vol, 1.6, 0.5);
    this.noiseHit(t, 'bandpass', 3500, vol * 0.4, 0.9, 3);
  }

  /** Bass guitar. Slap bass on fusion/funk: a bright, fast "thwack" that closes quickly. */
  private bass(freq: number, dur: number, t: number, feel: Feel, pop: boolean): void {
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    const slap = feel === 'fusion' || feel === 'funk';
    const open = slap ? (pop ? 3200 : 1800) : feel === 'rock' ? 1400 : 800;
    f.frequency.setValueAtTime(open, t);
    f.frequency.exponentialRampToValueAtTime(slap ? 260 : 320, t + Math.min(dur, slap ? 0.12 : 0.25));
    f.Q.value = slap ? 6 : 2;
    const g = this.env(t, slap ? 0.22 : 0.2, 0.003, dur);
    f.connect(g);
    this.osc(feel === 'rock' ? 'square' : 'sawtooth', freq, t, dur, f);
    // A pure sine under it for weight (the low end you feel).
    this.osc('sine', freq, t, dur, this.env(t, 0.16, 0.004, dur));
    if (slap && pop) this.noiseHit(t, 'bandpass', 2500, 0.06, 0.02, 2);
  }

  /** Chord hits: electric piano, brass stabs or distorted power chords. */
  private comp(notes: number[], dur: number, t: number, feel: Feel): void {
    if (feel === 'rock') {
      // Power chord: root, fifth and octave through distortion.
      const root = notes[0] - 12;
      const g = this.env(t, 0.05, 0.005, dur);
      const shape = this.ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 4);
      shape.curve = curve;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      shape.connect(lp).connect(g);
      for (const n of [root, root + 7, root + 12]) {
        this.osc('sawtooth', hz(n), t, dur, shape, -6);
        this.osc('sawtooth', hz(n), t, dur, shape, 6);
      }
      return;
    }
    if (feel === 'funk') {
      // Brass section stab: bright saws with a filter that opens then closes.
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(600, t);
      f.frequency.exponentialRampToValueAtTime(3200, t + 0.04);
      f.frequency.exponentialRampToValueAtTime(900, t + dur);
      f.connect(this.env(t, 0.045, 0.015, dur));
      for (const n of notes) {
        this.osc('sawtooth', hz(n + 12), t, dur, f, -7);
        this.osc('sawtooth', hz(n + 12), t, dur, f, 7);
      }
      return;
    }
    // Electric piano ("FM"): one sine wobbles another, giving a bell-like
    // "tine" at the start that softens, like the 80s/90s keyboards.
    for (const n of notes) {
      const freq = hz(n);
      const g = this.env(t, feel === 'chill' ? 0.045 : 0.035, 0.004, Math.max(dur, 0.35));
      const carrier = this.osc('sine', freq, t, Math.max(dur, 0.35), g);
      const mod = this.ctx.createOscillator();
      mod.frequency.value = freq;
      const depth = this.ctx.createGain();
      depth.gain.setValueAtTime(freq * 2.2, t);
      depth.gain.exponentialRampToValueAtTime(freq * 0.15, t + 0.3);
      mod.connect(depth).connect(carrier.frequency);
      mod.start(t);
      mod.stop(t + Math.max(dur, 0.35) + 0.05);
    }
  }

  private pad(freq: number, dur: number, t: number): void {
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1600;
    f.connect(this.env(t, 0.022, 0.25, dur));
    this.osc('sawtooth', freq, t, dur, f, -9);
    this.osc('sawtooth', freq, t, dur, f, 9);
  }

  private arp(freq: number, dur: number, t: number): void {
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(900, t + dur);
    f.connect(this.env(t, 0.03, 0.003, dur));
    this.osc('square', freq, t, dur, f);
  }

  /**
   * The lead melody. Each feel has its own voice:
   * fusion = brassy synth lead, funk = bright square lead, rock = overdriven
   * "guitar", smooth = a soft wind-synth, chill = electric piano.
   */
  private lead(freq: number, dur: number, t: number, feel: Feel): void {
    if (feel === 'chill') {
      this.comp([Math.round(69 + 12 * Math.log2(freq / 440))], dur, t, 'chill');
      return;
    }
    const vol = feel === 'rock' ? 0.06 : feel === 'smooth' ? 0.08 : 0.075;
    const g = this.env(t, vol, feel === 'smooth' ? 0.04 : 0.012, dur);
    if (this.echo) g.connect(this.echo);
    if (this.reverb) {
      const send = this.ctx.createGain();
      send.gain.value = 0.15;
      g.connect(send).connect(this.reverb);
    }
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    if (feel === 'fusion') {
      // Brass-like: the filter "blooms" open at the start of each note.
      f.frequency.setValueAtTime(900, t);
      f.frequency.exponentialRampToValueAtTime(4200, t + 0.06);
      f.frequency.exponentialRampToValueAtTime(2400, t + Math.min(dur, 0.4));
    } else {
      f.frequency.value = feel === 'rock' ? 3000 : feel === 'smooth' ? 2200 : 3600;
    }
    let into: AudioNode = f;
    if (feel === 'rock') {
      const shape = this.ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 5);
      shape.curve = curve;
      shape.connect(f);
      into = shape;
    }
    f.connect(g);
    // Vibrato that starts a moment into longer notes, like a real player.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.6;
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(dur > 0.3 ? 14 : 3, t + Math.min(dur, 0.35));
    lfo.connect(depth);
    const waves: OscillatorType[] = feel === 'smooth' ? ['triangle', 'sine'] : feel === 'funk' ? ['square', 'sawtooth'] : ['sawtooth', 'sawtooth'];
    for (const [i, d] of [-7, 7].entries()) {
      const o = this.osc(waves[i], freq, t, dur, into, d);
      depth.connect(o.detune);
    }
    if (feel === 'smooth') this.noiseHit(t, 'bandpass', freq * 2, 0.012, Math.min(dur, 0.2), 2, g); // breath
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }

  /** A rising noise sweep into the next part of the song. */
  private riser(t: number, barLen: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + barLen);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.09, t + barLen);
    g.gain.linearRampToValueAtTime(0, t + barLen + 0.02);
    src.connect(f).connect(g).connect(this.songBus ?? this.out);
    src.start(t, Math.random());
    src.stop(t + barLen + 0.05);
  }
}
