import { MusicPlayer, menuSong, finalLapSong, songs } from './music';
import { SampleBank } from './samples';
import { settings } from '../settings';

/**
 * All the game's sounds.
 *
 * Every sound is made with code by the browser's Web Audio system, so the
 * game always has sound. If a recorded sound file exists for a sound (for
 * example one made with ElevenLabs, see docs/AUDIO.md), the file plays
 * instead. See samples.ts.
 *
 * Browsers only allow sound after the player clicks something, so the
 * sound system wakes up on the first click.
 *
 * How the sound travels (the "mixer"):
 *   effects  ─┐
 *   reverb   ─┼─> master ─> limiter ─> speakers
 *   music    ─┘
 * The reverb is a fake "room echo" that makes crashes and thunder sound big.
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
  | 'charge'
  | 'rev';

export type WeatherSound = 'dry' | 'light' | 'heavy' | 'snow';

/** A point on an engine's rev line: at `t` seconds, the engine turns at `rpm`. */
type RevPoint = [t: number, rpm: number];

/** The engine sound file (if any) was recorded at about this many rpm. */
const SAMPLE_RPM = 15000;

interface Ambience {
  stop: () => void;
  set: (state: WeatherSound) => void;
}

class SoundSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private fx: GainNode | null = null;
  private music: GainNode | null = null;
  /** Send some of a sound here to add room echo. */
  private reverb: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicKind: 'menu' | 'race' | 'final' | null = null;
  private ambience: Ambience | null = null;
  private weatherState: WeatherSound = 'dry';
  private readonly bank = new SampleBank();
  /** Engines playing now. Old ones fade out when too many play at once. */
  private engines: { stop: (at: number) => void; ends: number }[] = [];

  /** Call on the first click. Safe to call many times. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.fx = ctx.createGain();
    this.music = ctx.createGain();
    // The limiter stops loud moments (a crash during a drum hit) from crackling.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    this.fx.connect(this.master);
    this.music.connect(this.master);
    this.master.connect(limiter).connect(ctx.destination);

    // White noise: random numbers. Filtered, it becomes squeals, shuffles, crowds, rain and wind.
    const len = ctx.sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Reverb: a "convolver" plays every sound through a recording of a room.
    // We make the room by code: 2.4 seconds of noise that fades away.
    const verb = ctx.createConvolver();
    verb.buffer = this.makeRoom(2.4);
    this.reverb = ctx.createGain();
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.5;
    this.reverb.connect(verb).connect(verbOut).connect(this.fx);

    this.applyVolumes();
    void this.bank.load(ctx);
    if (this.musicKind) {
      const kind = this.musicKind;
      this.musicKind = null;
      this.playMusic(kind);
    }
    if (this.weatherState !== 'dry') {
      const w = this.weatherState;
      this.weatherState = 'dry';
      this.weather(w);
    }
  }

  applyVolumes(): void {
    if (!this.master || !this.fx || !this.music) return;
    this.master.gain.value = settings.masterVolume;
    this.fx.gain.value = settings.effectsVolume;
    this.music.gain.value = settings.musicVolume * 0.6;
  }

  // ---------------------------------------------------------------------
  // Building blocks
  // ---------------------------------------------------------------------

  /** A fake room for the reverb: stereo noise that fades out. */
  private makeRoom(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }

  /** A "distortion" curve: squashes loud parts, which adds grit and makes a sound feel louder. */
  private shaper(drive: number): WaveShaperNode {
    const ws = this.ctx!.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
    }
    ws.curve = curve;
    ws.oversample = '2x';
    return ws;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number, out?: AudioNode): void {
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
    osc.connect(g).connect(out ?? this.fx);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** A burst of filtered noise. `verb` = how much room echo (0 to 1). */
  private noise(dur: number, filter: BiquadFilterType, freq: number, vol: number, at = 0, q = 1, freqTo?: number, out?: AudioNode, verb = 0, attack?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || !this.fx) return;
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
    g.gain.exponentialRampToValueAtTime(vol, t + (attack ?? Math.min(0.02, dur / 4)));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out ?? this.fx);
    if (verb > 0 && this.reverb) {
      const send = ctx.createGain();
      send.gain.value = verb;
      g.connect(send).connect(this.reverb);
    }
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** Plays a sound file. Returns false if there is no file for this name. */
  private sample(name: string, vol = 1, rate = 1, verb = 0): boolean {
    const ctx = this.ctx;
    const buf = this.bank.sound(name);
    if (!ctx || !buf || !this.fx) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.fx);
    if (verb > 0 && this.reverb) {
      const send = ctx.createGain();
      send.gain.value = verb;
      g.connect(send).connect(this.reverb);
    }
    src.start();
    return true;
  }

  // ---------------------------------------------------------------------
  // Sounds
  // ---------------------------------------------------------------------

  play(name: SoundName): void {
    if (!this.ctx) return;
    // A recorded file wins (a little random pitch so repeats don't sound copied).
    const verbFor: Partial<Record<SoundName, number>> = { crash: 0.35, thunder: 0.5, pop: 0.2, cheer: 0.2 };
    if (this.sample(name, 1, 0.96 + Math.random() * 0.08, verbFor[name] ?? 0)) return;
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
        // A clunk, then a quick throttle blip.
        this.noise(0.05, 'bandpass', 900, 0.2, 0, 3);
        this.tone(90, 0.08, 'sine', 0.12, 0, 60);
        this.engineVoice([[0.04, 11000], [0.12, 15500], [0.32, 11500]], 0.035, 0.06);
        break;
      case 'squeal':
        // Two "singing" tyre tones that wobble and fall.
        this.noise(0.6, 'bandpass', 2300, 0.45, 0, 14, 1600, undefined, 0.15);
        this.noise(0.55, 'bandpass', 3100, 0.3, 0.03, 18, 2400);
        this.tone(1900, 0.5, 'sawtooth', 0.025, 0, 1450);
        break;
      case 'skid':
        // Long rubber slide, plus gravel spray at the end.
        this.noise(1.1, 'bandpass', 1700, 0.4, 0, 8, 550, undefined, 0.2);
        this.noise(0.9, 'bandpass', 2600, 0.2, 0.05, 12, 900);
        this.noise(0.7, 'highpass', 3500, 0.06, 0.6, 0.7, 2500, undefined, 0.2, 0.15);
        for (let i = 0; i < 10; i++) this.noise(0.03, 'highpass', 3000 + Math.random() * 4000, 0.05, 0.7 + Math.random() * 0.6, 1);
        break;
      case 'heat':
        this.noise(0.3, 'lowpass', 600, 0.15, 0, 1, 2000);
        this.tone(220, 0.25, 'sawtooth', 0.04, 0, 440);
        break;
      case 'boost':
        this.engineVoice([[0, 12500], [0.5, 18200], [0.7, 16500]], 0.08, 0.12);
        this.noise(0.45, 'highpass', 800, 0.05, 0, 1, 3000);
        break;
      case 'whoosh':
        // A car rushing past: a noise sweep that rises then falls (Doppler).
        this.noise(0.5, 'bandpass', 500, 0.14, 0, 1.4, 2600, undefined, 0.1, 0.2);
        this.engineVoice([[0, 17500], [0.18, 17800], [0.5, 13500]], 0.07, 0.05);
        break;
      case 'lightBeep':
        this.tone(440, 0.18, 'square', 0.08);
        break;
      case 'goBeep':
        this.tone(880, 0.45, 'square', 0.09);
        break;
      case 'rev':
        // Revving on the grid while the lights come on.
        this.engineVoice([[0, 9000], [0.18, 15500], [0.45, 11000], [0.6, 10500]], 0.08, 0.08);
        break;
      case 'cheer':
        this.noise(1.6, 'bandpass', 1200, 0.16, 0, 0.6, 900, undefined, 0.3);
        for (let i = 0; i < 8; i++) this.tone(600 + Math.random() * 600, 0.15, 'sine', 0.015, 0.1 + Math.random() * 1.0);
        break;
      case 'pop':
        // Tyre blowout: a sharp bang, a boom, then flapping rubber.
        this.noise(0.12, 'highpass', 1500, 0.5, 0, 0.7, undefined, undefined, 0.4, 0.001);
        this.noise(0.4, 'lowpass', 2500, 0.55, 0, 1, 150, undefined, 0.3, 0.002);
        this.tone(90, 0.35, 'sine', 0.45, 0, 35);
        for (let i = 0; i < 8; i++) this.noise(0.04, 'bandpass', 500, 0.12 * (1 - i / 9), 0.25 + i * 0.07, 2);
        break;
      case 'crash':
        this.crash();
        break;
      case 'siren':
        for (let i = 0; i < 4; i++) {
          this.tone(700, 0.35, 'triangle', 0.06, i * 0.7, 1000);
          this.tone(1000, 0.35, 'triangle', 0.06, i * 0.7 + 0.35, 700);
        }
        break;
      case 'thunder':
        this.thunder(1);
        break;
      case 'pitGun':
        for (let i = 0; i < 4; i++) this.noise(0.07, 'bandpass', 1800, 0.2, i * 0.11, 4);
        break;
      case 'charge':
        this.tone(400, 0.3, 'sine', 0.06, 0, 1200);
        this.tone(800, 0.3, 'sine', 0.03, 0.02, 2400);
        break;
    }
  }

  /**
   * A big crash, in layers:
   * 1. a short tyre screech, 2. the hit (a deep boom you feel),
   * 3. metal and carbon fibre ringing, 4. the car tumbling and scraping,
   * 5. little bits of debris bouncing away. All with room echo.
   */
  private crash(): void {
    const ctx = this.ctx!;
    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    const grit = this.shaper(2.5);
    bus.connect(grit).connect(this.fx!);
    const send = ctx.createGain();
    send.gain.value = 0.45;
    bus.connect(send).connect(this.reverb!);

    const hit = 0.22;
    // 1. Screech.
    this.noise(0.28, 'bandpass', 2400, 0.16, 0, 12, 1500, bus);
    // 2. The hit: low boom + a wide crunch.
    this.tone(62, 0.9, 'sine', 0.7, hit, 28, bus);
    this.tone(120, 0.25, 'triangle', 0.35, hit, 50, bus);
    this.noise(1.0, 'lowpass', 4500, 0.65, hit, 0.8, 120, bus, 0, 0.002);
    this.noise(0.18, 'highpass', 2500, 0.35, hit, 0.7, undefined, bus, 0, 0.001);
    // 3. Metal rings: narrow filters on noise "ring" like struck panels.
    for (let i = 0; i < 6; i++) {
      const f = 350 + Math.random() * 2600;
      this.noise(0.35 + Math.random() * 0.35, 'bandpass', f, 0.25, hit + Math.random() * 0.12, 30 + Math.random() * 30, f * 0.92, bus, 0, 0.002);
    }
    // 4. Tumbling and scraping along the ground.
    for (let i = 0; i < 4; i++) {
      const at = hit + 0.25 + i * (0.22 + Math.random() * 0.1);
      this.noise(0.25, 'lowpass', 900, 0.3 * (1 - i / 5), at, 1, 200, bus, 0, 0.004);
      this.tone(70 + Math.random() * 20, 0.2, 'sine', 0.25 * (1 - i / 5), at, 40, bus);
    }
    this.noise(1.3, 'bandpass', 1100, 0.14, hit + 0.3, 3, 600, bus, 0, 0.1);
    // 5. Debris.
    for (let i = 0; i < 26; i++) {
      const at = hit + 0.15 + Math.random() * 1.8;
      const fade = 1 - (at - hit) / 2.2;
      this.noise(0.03 + Math.random() * 0.04, 'bandpass', 1800 + Math.random() * 5000, 0.12 * fade, at, 6, undefined, bus);
    }
  }

  /** Thunder: a crack, then rolling rumbles that fade into the distance. 1 = close, 0.3 = far away. */
  private thunder(near: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.reverb) return;
    const bus = ctx.createGain();
    bus.gain.value = near;
    bus.connect(this.fx!);
    const send = ctx.createGain();
    send.gain.value = 0.7;
    bus.connect(send).connect(this.reverb);
    const delay = (1 - near) * 0.8;
    if (near > 0.6) {
      this.noise(0.3, 'highpass', 1800, 0.35, delay, 0.7, 600, bus, 0, 0.002);
      this.noise(0.5, 'lowpass', 3000, 0.4, delay + 0.03, 0.7, 200, bus, 0, 0.003);
    }
    const rolls = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < rolls; i++) {
      const at = delay + 0.1 + i * (0.35 + Math.random() * 0.5);
      this.noise(1.2 + Math.random() * 1.6, 'lowpass', 260 - i * 20, 0.5 * (1 - i / (rolls + 2)), at, 0.8, 55, bus, 0, 0.15 + Math.random() * 0.2);
    }
    this.tone(38, 3.5, 'sine', 0.3, delay + 0.1, 28, bus);
  }

  // ---------------------------------------------------------------------
  // Engine: a screaming V10, like late-90s / early-2000s F1 cars.
  // ---------------------------------------------------------------------

  /**
   * An engine sound for a car driving one move. `before` is the car's
   * speed on its last move, which picks the kind of sound:
   * - faster than before: accelerating, pulling up through the gears
   *   (revs climb, drop a little at each gear change, climb again, each
   *   gear a bit longer than the last, like a real gearbox)
   * - about the same: cruising near the top of a high gear
   * - slower: lifting off and changing down, with throttle "blips" and
   *   pops from the exhaust
   * Every sound is a little different: rev points, timing and tone are
   * nudged at random, so no two cars sound like exact copies.
   */
  engine(speed: number, seconds: number, before?: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const dur = Math.max(0.3, Math.min(seconds, 4));
    const prev = before ?? Math.max(0, speed - 3);
    const mode = speed >= prev + 2 ? 'accel' : speed <= prev - 2 ? 'decel' : 'steady';
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    const fast = Math.max(0, Math.min(1, speed / 14));
    const top = r(18600, 19600) - (1 - fast) * 1500; // the highest revs this time
    const points: RevPoint[] = [];
    const shifts: number[] = [];

    if (mode === 'accel') {
      // Which gear we start in depends on how fast we were going.
      let gear = Math.max(1, Math.min(6, Math.round(prev / 3) + 1));
      let t = 0;
      let rpm = gear === 1 ? r(9000, 10500) : top - this.gearDrop(gear) * r(0.9, 1.1);
      points.push([0, rpm]);
      while (t < dur) {
        // Low gears rev up fast, high gears take longer.
        const pull = (0.22 + gear * 0.07) * r(0.88, 1.12);
        const climb = Math.min(pull, dur - t);
        rpm = rpm + ((top - rpm) * climb) / pull;
        t += climb;
        points.push([t, rpm]);
        if (t >= dur - 0.05 || gear >= 7) break;
        gear++;
        shifts.push(t);
        rpm = top - this.gearDrop(gear) * r(0.9, 1.1);
        t += 0.035;
        points.push([t, rpm]);
      }
      if (gear >= 7 && t < dur) points.push([dur, top + r(-200, 150)]);
    } else if (mode === 'steady') {
      // Cruising: near the top of 6th or 7th, the revs breathe a little.
      // Slow cruising (behind the safety car) sits lower, in a high gear.
      const ceiling = top - (1 - fast) * 4500;
      let rpm = ceiling - r(600, 1800);
      points.push([0, rpm]);
      for (let t = r(0.15, 0.3); t < dur; t += r(0.18, 0.32)) {
        rpm = Math.max(ceiling - 2600, Math.min(ceiling - 100, rpm + r(-500, 550)));
        points.push([t, rpm]);
      }
      points.push([dur, rpm]);
    } else {
      // Slowing: lift off, then change down. Each down-change blips the revs up.
      let rpm = top - r(0, 600);
      points.push([0, rpm]);
      let t = r(0.08, 0.14);
      rpm -= r(2500, 3500);
      points.push([t, rpm]);
      const downs = Math.max(1, Math.min(5, Math.round((prev - speed) / 2)));
      const gap = Math.max(0.16, (dur - t) / (downs + 0.5));
      for (let i = 0; i < downs && t + gap < dur; i++) {
        t += gap * r(0.8, 1.1);
        points.push([t, rpm]);
        rpm = Math.min(top - 300, rpm + r(2200, 3600)); // the blip
        points.push([t + 0.05, rpm]);
        this.overrunPops(t + 0.06, r(0.15, 0.3));
        rpm -= r(2800, 3800);
        points.push([Math.min(dur, t + gap * 0.7), Math.max(9000, rpm)]);
      }
      points.push([dur, Math.max(8500, rpm - r(500, 1200))]);
    }
    points.sort((a, b) => a[0] - b[0]);
    for (const at of shifts) this.shiftCrack(at);
    this.engineVoice(points, (0.065 + fast * 0.03) * r(0.9, 1.08), 0.1);
  }

  /** How far the revs drop when changing up into this gear (more in low gears). */
  private gearDrop(gear: number): number {
    return [7000, 7000, 5600, 4600, 3800, 3200, 2800, 2500][Math.max(0, Math.min(7, gear))];
  }

  /** The "crack" of a gear change. */
  private shiftCrack(at: number): void {
    this.noise(0.05, 'bandpass', 1200 + Math.random() * 500, 0.09, at, 2, undefined, undefined, 0, 0.002);
  }

  /** Pops and crackles from the exhaust when the driver lifts off. */
  private overrunPops(at: number, length: number): void {
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const t = at + Math.random() * length;
      this.noise(0.03, 'lowpass', 700 + Math.random() * 900, 0.12 + Math.random() * 0.1, t, 1, 150, undefined, 0.15, 0.001);
    }
  }

  /**
   * One engine voice following a rev line.
   * A V10 fires 5 times per turn of the engine, so at 18,000 rpm the main
   * pitch is 18000 / 60 x 5 = 1,500 Hz: that's the famous scream. Lower
   * layers (half, a quarter and an eighth of that) give the bass and growl.
   */
  private engineVoice(points: RevPoint[], vol: number, verb: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx) return;
    const t0 = ctx.currentTime + 0.01;
    const end = t0 + points[points.length - 1][0];

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(vol, t0 + 0.06);
    out.gain.setValueAtTime(vol, Math.max(t0 + 0.07, end - 0.12));
    out.gain.exponentialRampToValueAtTime(0.0001, end + 0.15);
    out.connect(this.fx);
    if (this.reverb) {
      const send = ctx.createGain();
      send.gain.value = verb;
      out.connect(send).connect(this.reverb);
    }
    const nodes: AudioScheduledSourceNode[] = [];

    // Recorded engine: one loop, sped up / slowed down to follow the revs.
    const buf = this.bank.sound('engineLoop');
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.setValueAtTime(points[0][1] / SAMPLE_RPM, t0);
      for (const [t, rpm] of points.slice(1)) src.playbackRate.linearRampToValueAtTime(rpm / SAMPLE_RPM, t0 + t);
      const g = ctx.createGain();
      g.gain.value = 3;
      src.connect(g).connect(out);
      src.start(t0, Math.random() * Math.max(0, buf.duration - 0.5));
      nodes.push(src);
    } else {
      // The pitch follows one control: the firing rate in Hz.
      const firing = ctx.createConstantSource();
      const hzOf = (rpm: number) => (rpm / 60) * 5;
      firing.offset.setValueAtTime(hzOf(points[0][1]), t0);
      for (const [t, rpm] of points.slice(1)) firing.offset.linearRampToValueAtTime(hzOf(rpm), t0 + t);
      nodes.push(firing);

      const mix = ctx.createGain();
      // [multiple of firing pitch, wave, loudness]
      const layers: [number, OscillatorType, number][] = [
        [1, 'sawtooth', 0.55], // the scream
        [2, 'sawtooth', 0.14], // top-end shriek
        [0.5, 'sawtooth', 0.5], // rasp
        [0.25, 'square', 0.28], // growl
        [0.125, 'sine', 0.6], // bass you feel
      ];
      // Each car's engine is a little different: the mix is nudged at random.
      const nudge = () => 0.85 + Math.random() * 0.3;
      for (const [mult, wave, base] of layers) {
        const level = base * nudge();
        const osc = ctx.createOscillator();
        osc.type = wave;
        osc.frequency.value = 0;
        osc.detune.value = (Math.random() - 0.5) * 12;
        const m = ctx.createGain();
        m.gain.value = mult;
        firing.connect(m).connect(osc.frequency);
        const g = ctx.createGain();
        g.gain.value = level;
        osc.connect(g).connect(mix);
        nodes.push(osc);
      }
      // Combustion hiss that follows the pitch.
      if (this.noiseBuffer) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        n.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.2;
        bp.frequency.value = 0;
        const m = ctx.createGain();
        m.gain.value = 2;
        firing.connect(m).connect(bp.frequency);
        const g = ctx.createGain();
        g.gain.value = 0.25;
        n.connect(bp).connect(g).connect(mix);
        nodes.push(n);
      }
      // Grit, then shape the tone: more bass, a bright bite, no harsh fizz.
      const drive = this.shaper(3);
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = 8;
      const bite = ctx.createBiquadFilter();
      bite.type = 'peaking';
      bite.frequency.value = 2300 + Math.random() * 900;
      bite.Q.value = 0.9;
      bite.gain.value = 4;
      const top = ctx.createBiquadFilter();
      top.type = 'lowpass';
      top.frequency.value = 8000;
      const trim = ctx.createGain();
      trim.gain.value = 0.55;
      mix.connect(drive).connect(low).connect(bite).connect(top).connect(trim).connect(out);
    }
    // Wet track: spray from the tyres.
    if ((this.weatherState === 'light' || this.weatherState === 'heavy') && this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      n.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      const g = ctx.createGain();
      g.gain.value = this.weatherState === 'heavy' ? 0.5 : 0.3;
      n.connect(hp).connect(g).connect(out);
      nodes.push(n);
    }
    for (const n of nodes) n.start(t0);
    for (const n of nodes) n.stop(end + 0.3);

    // Keep at most 4 engines at once, so a busy round doesn't turn to mush.
    const now = ctx.currentTime;
    this.engines = this.engines.filter((e) => e.ends > now);
    this.engines.push({
      ends: end + 0.3,
      stop: (at) => {
        out.gain.cancelScheduledValues(at);
        out.gain.setValueAtTime(out.gain.value || vol, at);
        out.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      },
    });
    while (this.engines.length > 4) this.engines.shift()!.stop(now);
  }

  // ---------------------------------------------------------------------
  // Weather sounds
  // ---------------------------------------------------------------------

  /** Rain that keeps going until `stopRain()`. Strength 0 to 1. (Old name, kept for safety.) */
  rain(strength: number): void {
    this.weather(strength <= 0 ? 'dry' : strength > 0.7 ? 'heavy' : 'light');
  }

  stopRain(): void {
    this.weather('dry');
  }

  /**
   * The weather around the camera. Rain is made of layers: a fine hiss,
   * a heavier wash, a low roar, single drops pattering around you, and in
   * a storm, gusts of wind and far-off thunder. Snow is cold wind.
   */
  weather(state: WeatherSound): void {
    const before = this.weatherState;
    this.weatherState = state;
    if (!this.ctx || !this.noiseBuffer || !this.fx) return;
    if (state === 'dry') {
      this.ambience?.stop();
      this.ambience = null;
      return;
    }
    const fresh = !this.ambience;
    if (!this.ambience) this.ambience = this.makeAmbience();
    if (fresh || state !== before) this.ambience.set(state);
  }

  private makeAmbience(): Ambience {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const all: AudioScheduledSourceNode[] = [];
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.fx!);

    // A looping noise layer through a filter, with its own volume knob.
    const layer = (type: BiquadFilterType, freq: number, q: number, second?: [BiquadFilterType, number]): GainNode => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      let node: AudioNode = src.connect(f);
      if (second) {
        const f2 = ctx.createBiquadFilter();
        f2.type = second[0];
        f2.frequency.value = second[1];
        node = node.connect(f2);
      }
      node.connect(g).connect(bus);
      src.start(t, Math.random() * 1.5);
      all.push(src);
      return g;
    };

    // A recorded rain/wind loop, if there is one.
    const loopFile = (name: string): GainNode | null => {
      const buf = this.bank.sound(name);
      if (!buf) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(bus);
      src.start(t, Math.random() * buf.duration);
      all.push(src);
      return g;
    };

    const fileLight = loopFile('rainLight');
    const fileHeavy = loopFile('rainHeavy');
    const fileWind = loopFile('wind');
    const hiss = layer('highpass', 4500, 0.5, ['lowpass', 11000]);
    const wash = layer('bandpass', 1000, 0.5);
    const roar = layer('lowpass', 280, 0.6);

    // Wind: a filter that slowly sweeps, with gusts (slow volume swells).
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windF = ctx.createBiquadFilter();
    windF.type = 'bandpass';
    windF.frequency.value = 500;
    windF.Q.value = 2.5;
    const sweep = ctx.createOscillator();
    sweep.frequency.value = 0.09;
    const sweepAmt = ctx.createGain();
    sweepAmt.gain.value = 260;
    sweep.connect(sweepAmt).connect(windF.frequency);
    const gust = ctx.createGain();
    gust.gain.value = 0.6;
    const gustLfo = ctx.createOscillator();
    gustLfo.frequency.value = 0.055;
    const gustAmt = ctx.createGain();
    gustAmt.gain.value = 0.4;
    gustLfo.connect(gustAmt).connect(gust.gain);
    const wind = ctx.createGain();
    wind.gain.value = 0;
    windSrc.connect(windF).connect(gust).connect(wind).connect(bus);
    for (const n of [windSrc, sweep, gustLfo]) {
      n.start(t);
      all.push(n);
    }

    // Single drops, panned left and right, at a rate set by the rain.
    let dropsPerTick = 0;
    let thunderChance = 0;
    const drop = () => {
      const at = ctx.currentTime + Math.random() * 0.08;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 2 - 1;
      pan.connect(bus);
      if (Math.random() < 0.5) {
        this.tone(2500 + Math.random() * 3000, 0.04, 'sine', 0.01 + Math.random() * 0.02, at - ctx.currentTime, 900, pan);
      } else {
        this.noise(0.025, 'bandpass', 3000 + Math.random() * 4000, 0.03 + Math.random() * 0.04, at - ctx.currentTime, 3, undefined, pan);
      }
    };
    const timer = window.setInterval(() => {
      if (ctx.state !== 'running') return;
      const n = Math.floor(dropsPerTick + Math.random());
      for (let i = 0; i < n; i++) drop();
      if (Math.random() < thunderChance) this.thunder(0.25 + Math.random() * 0.35);
    }, 80);

    const fade = (g: GainNode | null, v: number) => {
      if (!g) return;
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(v, now + 2);
    };

    return {
      set: (state) => {
        const heavy = state === 'heavy';
        const light = state === 'light';
        const snow = state === 'snow';
        const files = !!(fileLight || fileHeavy);
        // Recorded rain, if there is any, replaces the code-made layers (drops stay).
        fade(fileLight, light ? 0.9 : 0);
        fade(fileHeavy, heavy ? 1 : 0);
        fade(hiss, files ? 0 : heavy ? 0.13 : light ? 0.06 : 0);
        fade(wash, files ? 0 : heavy ? 0.09 : light ? 0.035 : 0);
        fade(roar, files ? 0 : heavy ? 0.16 : light ? 0.04 : 0);
        fade(fileWind, snow ? 0.9 : heavy ? 0.5 : 0);
        fade(wind, fileWind ? 0 : snow ? 0.2 : heavy ? 0.09 : 0);
        dropsPerTick = heavy ? 3 : light ? 1.2 : 0;
        thunderChance = heavy ? 0.004 : 0;
      },
      stop: () => {
        window.clearInterval(timer);
        const now = ctx.currentTime;
        bus.gain.setValueAtTime(bus.gain.value, now);
        bus.gain.linearRampToValueAtTime(0, now + 1.5);
        for (const n of all) n.stop(now + 1.6);
      },
    };
  }

  // ---------------------------------------------------------------------
  // Music: songs made by code (see music.ts), or song files if there are any.
  // Menu = calm, race = a playlist, final = the faster last-lap song.
  // ---------------------------------------------------------------------

  private player: MusicPlayer | null = null;
  /** Called when a new race song starts (the race screen shows its name). */
  onSongStart: ((name: string) => void) | null = null;

  playMusic(kind: 'menu' | 'race' | 'final'): void {
    if (this.musicKind === kind) return;
    this.previewing = false;
    this.musicKind = kind;
    const ctx = this.ctx;
    if (!ctx || !this.music || !this.noiseBuffer) return;
    if (!this.player) {
      // A compressor glues the drums and synths together and stops peaks.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      comp.connect(this.music);
      this.player = new MusicPlayer(ctx, comp, this.noiseBuffer, this.reverb, this.bank);
      this.player.onSongStart = (song) => {
        if (this.musicKind === 'race' || this.musicKind === 'final') this.onSongStart?.(song.name);
      };
    }
    if (kind === 'menu') this.player.play([menuSong]);
    else if (kind === 'final') this.player.play([finalLapSong]);
    else {
      const chosen = songs.find((s) => s.id === settings.raceMusic);
      this.player.play(chosen ? [chosen] : shuffled(songs));
    }
  }

  /** True while the menu plays a race song so you can hear the one you picked in settings. */
  private previewing = false;

  /**
   * The race music setting changed: play the new choice straight away.
   * In a race (also on the final lap, and in a 1-lap test drive, which use
   * the final-lap song) the picked song takes over. In the menus it plays
   * as a preview until the settings close.
   */
  refreshRaceMusic(): void {
    if (this.musicKind === 'race' || this.musicKind === 'final') {
      this.musicKind = null;
      this.playMusic('race');
      return;
    }
    if (this.musicKind === 'menu' && this.player) {
      const chosen = songs.find((s) => s.id === settings.raceMusic);
      this.player.play(chosen ? [chosen] : shuffled(songs));
      this.previewing = true;
    }
  }

  /** Settings closed: back to the menu song if a race song was being previewed. */
  endMusicPreview(): void {
    if (!this.previewing) return;
    this.previewing = false;
    if (this.musicKind === 'menu') this.player?.play([menuSong]);
  }

  /** Skip to the next race song. */
  nextSong(): void {
    this.player?.next();
  }

  stopMusic(): void {
    this.player?.stop();
    this.musicKind = null;
  }
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const sound = new SoundSystem();
