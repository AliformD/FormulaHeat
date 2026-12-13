import { settings } from '../settings';

/**
 * All the game's sounds, made with code by the browser's Web Audio system.
 * No sound files, so no licenses to worry about: every sound is our own.
 *
 * Browsers only allow sound after the player clicks something, so the
 * sound system wakes up on the first click.
 */

export type SoundName =
  | 'click'
  | 'hover'
  | 'cardSlide'
  | 'cardFlip'
  | 'cardPlace'
  | 'shuffle'
  | 'gear'
  | 'squeal'
  | 'skid'
  | 'heat'
  | 'boost'
  | 'whoosh'
  | 'lightBeep'
  | 'goBeep'
  | 'cheer'
  | 'pop'
  | 'crash'
  | 'siren'
  | 'thunder'
  | 'pitGun'
  | 'charge';

class SoundSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private fx: GainNode | null = null;
  private music: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private musicKind: 'menu' | 'race' | null = null;
  private rainNode: { stop: () => void; gain: GainNode } | null = null;

  /** Call on the first click. Safe to call many times. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.fx = this.ctx.createGain();
    this.music = this.ctx.createGain();
    this.fx.connect(this.master);
    this.music.connect(this.master);
    this.master.connect(this.ctx.destination);
    // White noise: random numbers. Filtered, it becomes squeals, shuffles, crowds and rain.
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    if (this.musicKind) {
      const kind = this.musicKind;
      this.musicKind = null;
      this.playMusic(kind);
    }
  }

  applyVolumes(): void {
    if (!this.master || !this.fx || !this.music) return;
    this.master.gain.value = settings.masterVolume;
    this.fx.gain.value = settings.effectsVolume;
    this.music.gain.value = settings.musicVolume * 0.35;
  }

  // ---------------------------------------------------------------------
  // Building blocks
  // ---------------------------------------------------------------------

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.fx);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noise(dur: number, filter: BiquadFilterType, freq: number, vol: number, at = 0, q = 1, freqTo?: number, out?: GainNode): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out ?? this.fx!);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------------
  // Sounds
  // ---------------------------------------------------------------------

  play(name: SoundName): void {
    if (!this.ctx) return;
    switch (name) {
      case 'click':
        this.tone(900, 0.06, 'square', 0.08);
        this.tone(1400, 0.05, 'sine', 0.06, 0.02);
        break;
      case 'hover':
        this.tone(1200, 0.03, 'sine', 0.025);
        break;
      case 'cardSlide':
        this.noise(0.12, 'highpass', 2500, 0.08, 0, 0.7, 6000);
        break;
      case 'cardFlip':
        this.noise(0.05, 'bandpass', 3000, 0.14, 0, 2);
        break;
      case 'cardPlace':
        this.noise(0.04, 'lowpass', 1200, 0.2);
        this.tone(180, 0.05, 'sine', 0.08);
        break;
      case 'shuffle':
        for (let i = 0; i < 14; i++) this.noise(0.035, 'bandpass', 2500 + Math.random() * 2000, 0.09, i * 0.04, 2);
        break;
      case 'gear':
        this.noise(0.05, 'bandpass', 900, 0.2, 0, 3);
        this.tone(120, 0.08, 'square', 0.05, 0.03);
        break;
      case 'squeal':
        this.noise(0.5, 'bandpass', 2200, 0.12, 0, 12, 1700);
        this.tone(1900, 0.45, 'sawtooth', 0.015, 0, 1500);
        break;
      case 'skid':
        this.noise(1.0, 'bandpass', 1500, 0.18, 0, 6, 600);
        break;
      case 'heat':
        this.noise(0.3, 'lowpass', 600, 0.15, 0, 1, 2000);
        this.tone(220, 0.25, 'sawtooth', 0.04, 0, 440);
        break;
      case 'boost':
        this.tone(220, 0.4, 'sawtooth', 0.06, 0, 660);
        this.noise(0.4, 'highpass', 800, 0.06, 0, 1, 3000);
        break;
      case 'whoosh':
        this.noise(0.35, 'bandpass', 600, 0.12, 0, 1.5, 2400);
        break;
      case 'lightBeep':
        this.tone(440, 0.18, 'square', 0.08);
        break;
      case 'goBeep':
        this.tone(880, 0.45, 'square', 0.09);
        break;
      case 'cheer':
        this.noise(1.6, 'bandpass', 1200, 0.16, 0, 0.6, 900);
        for (let i = 0; i < 8; i++) this.tone(600 + Math.random() * 600, 0.15, 'sine', 0.015, 0.1 + Math.random() * 1.0);
        break;
      case 'pop':
        this.noise(0.2, 'lowpass', 3000, 0.5, 0, 1, 200);
        this.tone(90, 0.25, 'sine', 0.3, 0, 40);
        break;
      case 'crash':
        this.noise(0.8, 'lowpass', 2500, 0.45, 0, 1, 150);
        this.tone(70, 0.5, 'square', 0.12, 0, 35);
        for (let i = 0; i < 6; i++) this.noise(0.05, 'highpass', 4000, 0.1, 0.05 + i * 0.07, 1);
        break;
      case 'siren':
        for (let i = 0; i < 4; i++) {
          this.tone(700, 0.35, 'triangle', 0.06, i * 0.7, 1000);
          this.tone(1000, 0.35, 'triangle', 0.06, i * 0.7 + 0.35, 700);
        }
        break;
      case 'thunder':
        this.noise(2.5, 'lowpass', 300, 0.5, 0, 0.7, 60);
        this.noise(0.15, 'lowpass', 2000, 0.3, 0, 1);
        break;
      case 'pitGun':
        for (let i = 0; i < 4; i++) this.noise(0.07, 'bandpass', 1800, 0.2, i * 0.11, 4);
        break;
      case 'charge':
        this.tone(400, 0.3, 'sine', 0.06, 0, 1200);
        break;
    }
  }

  /** An engine sound for a car driving: rises with speed. */
  engine(speed: number, seconds: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx) return;
    const t = ctx.currentTime;
    const base = 70 + speed * 14;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.linearRampToValueAtTime(base * 1.8, t + seconds * 0.8);
    osc.frequency.linearRampToValueAtTime(base * 1.3, t + seconds);
    osc2.frequency.setValueAtTime(base / 2, t);
    osc2.frequency.linearRampToValueAtTime(base * 0.9, t + seconds * 0.8);
    f.type = 'lowpass';
    f.frequency.value = 900 + speed * 120;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.08);
    g.gain.setValueAtTime(0.07, t + seconds * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds + 0.2);
    osc.connect(f);
    osc2.connect(f);
    f.connect(g).connect(this.fx);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + seconds + 0.3);
    osc2.stop(t + seconds + 0.3);
  }

  /** Rain that keeps going until `stopRain()`. Strength 0 to 1. */
  rain(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || !this.fx) return;
    if (strength <= 0) return this.stopRain();
    if (!this.rainNode) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 1200;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.fx);
      src.start();
      this.rainNode = { stop: () => src.stop(), gain: g };
    }
    this.rainNode.gain.gain.linearRampToValueAtTime(0.05 + strength * 0.12, ctx.currentTime + 1);
  }

  stopRain(): void {
    this.rainNode?.stop();
    this.rainNode = null;
  }

  // ---------------------------------------------------------------------
  // Music: a small loop made by code. Menu = calm, race = driving.
  // ---------------------------------------------------------------------

  playMusic(kind: 'menu' | 'race'): void {
    if (this.musicKind === kind) return;
    this.stopMusic();
    this.musicKind = kind;
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const bpm = kind === 'menu' ? 96 : 124;
    const beat = 60 / bpm;
    // Chords as note numbers (A minor, F, C, G).
    const chords = kind === 'menu' ? [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]] : [[57, 60, 64], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    let bar = 0;
    let next = ctx.currentTime + 0.1;
    const out = this.music;
    const schedule = () => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 1.2) {
        const chord = chords[bar % chords.length];
        for (let b = 0; b < 4; b++) {
          const t = next + b * beat;
          // Pad chord on beat 1.
          if (b === 0) for (const n of chord) this.musicNote(hz(n), beat * 3.8, 'triangle', 0.05, t, out);
          // Bass on every beat (race) or beats 1 and 3 (menu).
          if (kind === 'race' || b % 2 === 0) this.musicNote(hz(chord[0] - 12), beat * 0.8, 'sawtooth', 0.06, t, out, 600);
          // A simple arpeggio.
          const n = chord[(b + bar) % 3] + 12;
          this.musicNote(hz(n), beat * 0.45, 'sine', 0.035, t + beat / 2, out);
          if (kind === 'race') this.musicHat(t + beat / 2, out);
        }
        next += beat * 4;
        bar++;
      }
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, 400);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.musicKind = null;
  }

  private musicNote(freq: number, dur: number, type: OscillatorType, vol: number, t: number, out: GainNode, lowpass?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lowpass;
      osc.connect(f).connect(g).connect(out);
    } else osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private musicHat(t: number, out: GainNode): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + 0.08);
  }
}

export const sound = new SoundSystem();
