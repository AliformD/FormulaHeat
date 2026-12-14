/**
 * Music made by code (no sound files): a small step sequencer with drums,
 * bass, chords, arpeggios and a lead synth, all built from Web Audio
 * oscillators and noise.
 *
 * Songs are data: tempo, a chord loop, drum patterns and some melody
 * patterns. Melodies are written as chord tones (0 = root, 1 = third,
 * 2 = fifth, 3 = root an octave up...), so they always fit the chord that
 * is playing. All songs are original.
 *
 * To add a song: add an entry to `songs` below. That's it.
 */

/** One note in a pattern: [step 0-15, chord tone, length in steps]. With 3-note chords, 3 = the root an octave up, 6 = two octaves up. */
type Note = [number, number, number];

interface Section {
  bars: number;
  /** Which parts play in this section. */
  parts: ('kick' | 'snare' | 'hat' | 'open' | 'clap' | 'bass' | 'pad' | 'arp' | 'lead' | 'riser')[];
}

export interface Song {
  id: string;
  name: string;
  bpm: number;
  /** Chords as MIDI note numbers (root, third, fifth...), one per bar, looping. */
  chords: number[][];
  /** 16-step drum patterns: x = hit, o = softer hit, . = rest. */
  kick: string;
  snare: string;
  hat: string;
  open?: string;
  clap?: string;
  /** Bass: r = root, o = root up an octave, f = fifth, . = rest. */
  bass: string;
  bassWave: OscillatorType;
  /** Arpeggio: chord tones per 16th step ('.' = rest). */
  arp?: string;
  /** Lead melody: one pattern per bar, played over and over. */
  lead?: Note[][];
  leadWave: OscillatorType;
  /** Song structure. Plays once through, then repeats from `loopFrom`. */
  sections: Section[];
  loopFrom: number;
}

const all: Section['parts'] = ['kick', 'snare', 'hat', 'open', 'clap', 'bass', 'pad', 'arp', 'lead'];

export const songs: Song[] = [
  {
    // Fast synthwave: four-on-the-floor, rolling octave bass, a big lead.
    id: 'green-light',
    name: 'Green Light',
    bpm: 148,
    chords: [
      [57, 60, 64], // A minor
      [53, 57, 60], // F
      [48, 52, 55], // C
      [55, 59, 62], // G
    ],
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: 'o.x.o.x.o.x.o.x.',
    open: '..x...x...x...x.',
    bass: 'roroorororoorooo',
    bassWave: 'sawtooth',
    arp: '0.1.2.3.2.1.0.1.',
    lead: [
      [[0, 3, 3], [4, 4, 2], [6, 5, 4], [12, 4, 4]],
      [[0, 3, 6], [8, 2, 2], [10, 1, 2], [12, 2, 4]],
      [[0, 4, 3], [4, 5, 2], [6, 7, 4], [12, 5, 2], [14, 4, 2]],
      [[0, 3, 8], [10, 4, 2], [12, 5, 4]],
    ],
    leadWave: 'sawtooth',
    sections: [
      { bars: 4, parts: ['kick', 'hat', 'bass'] },
      { bars: 8, parts: ['kick', 'snare', 'hat', 'bass', 'arp'] },
      { bars: 8, parts: ['kick', 'snare', 'hat', 'open', 'bass', 'arp', 'lead'] },
      { bars: 4, parts: ['pad', 'arp', 'riser'] },
      { bars: 8, parts: all },
    ],
    loopFrom: 1,
  },
  {
    // Rock-ish: driving eighth-note bass, power-chord stabs, backbeat.
    id: 'slipstream',
    name: 'Slipstream',
    bpm: 138,
    chords: [
      [52, 55, 59], // E minor
      [48, 52, 55], // C
      [55, 59, 62], // G
      [50, 54, 57], // D
    ],
    kick: 'x.....x.x.......',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    clap: '............x...',
    bass: 'r.r.r.r.r.r.f.o.',
    bassWave: 'square',
    arp: '0...2...3...2.1.',
    lead: [
      [[0, 7, 2], [2, 6, 2], [4, 5, 4], [10, 3, 2], [12, 4, 4]],
      [[0, 5, 6], [8, 4, 2], [10, 3, 2], [12, 2, 4]],
      [[0, 7, 2], [2, 8, 2], [4, 7, 4], [10, 5, 2], [12, 4, 4]],
      [[0, 3, 4], [4, 4, 4], [8, 5, 8]],
    ],
    leadWave: 'square',
    sections: [
      { bars: 4, parts: ['kick', 'snare', 'hat', 'bass'] },
      { bars: 8, parts: ['kick', 'snare', 'hat', 'bass', 'pad'] },
      { bars: 8, parts: ['kick', 'snare', 'hat', 'clap', 'bass', 'pad', 'lead'] },
      { bars: 4, parts: ['kick', 'bass', 'arp', 'riser'] },
      { bars: 8, parts: all },
    ],
    loopFrom: 1,
  },
  {
    // Very fast breakbeat: busy hats, a syncopated kick, a bubbling bass.
    id: 'full-throttle',
    name: 'Full Throttle',
    bpm: 168,
    chords: [
      [50, 53, 57], // D minor
      [46, 50, 53], // Bb
      [48, 52, 55], // C
      [45, 48, 52], // A minor
    ],
    kick: 'x.....x...x.....',
    snare: '....x.......x..o',
    hat: 'xoxoxoxoxoxoxoxo',
    open: '......x.......x.',
    bass: 'r..r..o.r..r.fo.',
    bassWave: 'sawtooth',
    arp: '0123012301230123',
    lead: [
      [[0, 7, 4], [6, 5, 2], [8, 4, 4], [14, 3, 2]],
      [[0, 4, 6], [8, 5, 4], [12, 7, 4]],
    ],
    leadWave: 'sawtooth',
    sections: [
      { bars: 4, parts: ['hat', 'arp'] },
      { bars: 8, parts: ['kick', 'snare', 'hat', 'bass', 'arp'] },
      { bars: 8, parts: ['kick', 'snare', 'hat', 'open', 'bass', 'lead'] },
      { bars: 4, parts: ['pad', 'riser'] },
      { bars: 8, parts: all },
    ],
    loopFrom: 1,
  },
  {
    // Pumping house: claps, offbeat bass, a bright arpeggio.
    id: 'last-lap',
    name: 'Last Lap',
    bpm: 128,
    chords: [
      [53, 56, 60], // F minor
      [49, 53, 56], // Db
      [56, 60, 63], // Ab
      [51, 55, 58], // Eb
    ],
    kick: 'x...x...x...x...',
    snare: '................',
    hat: '..x...x...x...x.',
    clap: '....x.......x...',
    open: '..x...x...x...x.',
    bass: '..r...r...r...o.',
    bassWave: 'square',
    arp: '0.2.3.2.4.2.3.1.',
    lead: [
      [[0, 4, 2], [3, 4, 2], [6, 5, 2], [8, 7, 6]],
      [[0, 5, 2], [3, 4, 2], [6, 3, 2], [8, 2, 6]],
    ],
    leadWave: 'triangle',
    sections: [
      { bars: 4, parts: ['kick', 'hat'] },
      { bars: 8, parts: ['kick', 'hat', 'clap', 'bass', 'arp'] },
      { bars: 8, parts: ['kick', 'open', 'clap', 'bass', 'arp', 'lead'] },
      { bars: 4, parts: ['pad', 'arp', 'riser'] },
      { bars: 8, parts: all },
    ],
    loopFrom: 1,
  },
];

/** The calm menu tune. */
export const menuSong: Song = {
  id: 'pit-wall',
  name: 'Pit Wall',
  bpm: 100,
  chords: [
    [48, 52, 55, 59], // Cmaj7
    [45, 48, 52, 55], // Am7
    [41, 45, 48, 52], // Fmaj7
    [43, 47, 50, 53], // G7
  ],
  kick: 'x.......x.......',
  snare: '....o.......o...',
  hat: '..o...o...o...o.',
  bass: 'r.....r...o.....',
  bassWave: 'triangle',
  arp: '0.1.2.3.2.1.2.3.',
  leadWave: 'triangle',
  sections: [
    { bars: 4, parts: ['pad', 'arp'] },
    { bars: 16, parts: ['kick', 'snare', 'hat', 'bass', 'pad', 'arp'] },
  ],
  loopFrom: 1,
};

const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** The note for chord tone `tone` (0 root, 1 third, 2 fifth, 3+ = next octave). */
function toneOf(chord: number[], tone: number, base = 0): number {
  const size = chord.length;
  const oct = Math.floor(tone / size);
  return chord[((tone % size) + size) % size] + 12 * oct + base;
}

/** Plays songs. Schedules notes a little ahead of time, so the timing stays tight. */
export class MusicPlayer {
  private timer: number | null = null;
  private song: Song | null = null;
  private bar = 0;
  private nextBarTime = 0;
  private playlist: Song[] = [];
  private playlistIndex = 0;
  /** Called when a new song starts (to show its name). */
  onSongStart: ((song: Song) => void) | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {}

  /** Play these songs one after another (each plays a few times through), forever. */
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

  private start(song: Song): void {
    this.song = song;
    this.bar = 0;
    this.nextBarTime = this.ctx.currentTime + 0.15;
    this.onSongStart?.(song);
  }

  /** Bars in one full play of the song (intro + all sections). */
  private songBars(song: Song): number {
    return song.sections.reduce((a, s) => a + s.bars, 0);
  }

  /** Which section a bar is in (after the first play, it loops from `loopFrom`). */
  private sectionAt(song: Song, bar: number): Section {
    const total = this.songBars(song);
    const loopStart = song.sections.slice(0, song.loopFrom).reduce((a, s) => a + s.bars, 0);
    let b = bar < total ? bar : loopStart + ((bar - total) % (total - loopStart));
    for (const s of song.sections) {
      if (b < s.bars) return s;
      b -= s.bars;
    }
    return song.sections[song.sections.length - 1];
  }

  private schedule(): void {
    const song = this.song;
    if (!song) return;
    const barLen = (60 / song.bpm) * 4;
    while (this.nextBarTime < this.ctx.currentTime + 0.35) {
      // After the song has played through twice, move on to the next one.
      if (this.playlist.length > 1 && this.bar >= this.songBars(song) * 2) {
        this.next();
        return;
      }
      this.playBar(song, this.bar, this.nextBarTime, barLen);
      this.bar++;
      this.nextBarTime += barLen;
    }
  }

  private playBar(song: Song, bar: number, t0: number, barLen: number): void {
    const section = this.sectionAt(song, bar);
    const on = new Set(section.parts);
    const step = barLen / 16;
    const chord = song.chords[bar % song.chords.length];
    const hit = (pattern: string | undefined, i: number) => (pattern ? pattern[i] : '.');
    for (let i = 0; i < 16; i++) {
      const t = t0 + i * step;
      if (on.has('kick') && hit(song.kick, i) !== '.') this.kick(t, hit(song.kick, i) === 'x' ? 1 : 0.6);
      if (on.has('snare') && hit(song.snare, i) !== '.') this.snare(t, hit(song.snare, i) === 'x' ? 1 : 0.5);
      if (on.has('clap') && hit(song.clap, i) !== '.') this.clap(t);
      if (on.has('hat') && hit(song.hat, i) !== '.') this.hat(t, hit(song.hat, i) === 'x' ? 1 : 0.55, false);
      if (on.has('open') && hit(song.open, i) !== '.') this.hat(t, 0.8, true);
      const b = hit(song.bass, i);
      if (on.has('bass') && b !== '.') {
        const root = chord[0] - 24;
        const n = b === 'o' ? root + 12 : b === 'f' ? root + 7 : root;
        this.synth(hz(n), step * 0.9, song.bassWave, 0.16, t, 900, 0.004);
      }
      const a = hit(song.arp, i);
      if (on.has('arp') && a !== '.') this.synth(hz(toneOf(chord, Number(a), 12)), step * 0.8, 'square', 0.035, t, 3200, 0.003);
    }
    if (on.has('pad')) for (const n of chord) this.synth(hz(n), barLen * 0.98, 'sawtooth', 0.03, t0, 1400, 0.25, 4);
    if (on.has('lead') && song.lead) {
      const phrase = song.lead[bar % song.lead.length];
      for (const [s, tone, len] of phrase) this.lead(hz(toneOf(chord, tone)), len * step * 0.95, song.leadWave, t0 + s * step);
    }
    if (on.has('riser')) this.riser(t0, barLen, bar);
  }

  // ---- Instruments ------------------------------------------------------

  private env(t: number, peak: number, attack: number, dur: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
    g.connect(this.out);
    return g;
  }

  private kick(t: number, vol: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    osc.connect(this.env(t, 0.55 * vol, 0.003, 0.28));
    osc.start(t);
    osc.stop(t + 0.32);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, vol: number, dur: number, q = 1): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(this.env(t, vol, 0.002, dur));
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private snare(t: number, vol: number): void {
    this.noiseHit(t, 'bandpass', 1900, 0.32 * vol, 0.16, 0.7);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    osc.connect(this.env(t, 0.18 * vol, 0.002, 0.1));
    osc.start(t);
    osc.stop(t + 0.14);
  }

  private clap(t: number): void {
    for (const d of [0, 0.012, 0.024]) this.noiseHit(t + d, 'bandpass', 1200, 0.22, 0.09, 1.2);
  }

  private hat(t: number, vol: number, open: boolean): void {
    this.noiseHit(t, 'highpass', 7500, (open ? 0.09 : 0.08) * vol, open ? 0.2 : 0.045);
  }

  private synth(freq: number, dur: number, type: OscillatorType, vol: number, t: number, cutoff: number, attack: number, detune = 0): void {
    const g = this.env(t, vol, attack, dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.35), t + dur);
    f.connect(g);
    const voices = detune ? [-detune, detune] : [0];
    for (const d of voices) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = d;
      osc.connect(f);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }

  private lead(freq: number, dur: number, type: OscillatorType, t: number): void {
    // Two slightly detuned voices for a fat sound, with a little vibrato.
    const g = this.env(t, 0.07, 0.01, dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    f.connect(g);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const depth = this.ctx.createGain();
    depth.gain.value = 6;
    lfo.connect(depth);
    for (const d of [-8, 8]) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = d;
      depth.connect(osc.detune);
      osc.connect(f);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }

  /** A rising noise sweep before the big part comes back. */
  private riser(t: number, barLen: number, bar: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    const part = bar % 4;
    f.frequency.setValueAtTime(400 + part * 1500, t);
    f.frequency.exponentialRampToValueAtTime(800 + (part + 1) * 1500, t + barLen);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.02 + part * 0.02, t);
    g.gain.linearRampToValueAtTime(0.04 + part * 0.025, t + barLen);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random());
    src.stop(t + barLen);
  }
}
