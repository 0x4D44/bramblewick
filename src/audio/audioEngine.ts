import { DEFAULT_PLAYER_SETTINGS, type PlayerSettings, type SurfaceMaterialSound } from '../core/types';

export type WashSurfaceMaterial = SurfaceMaterialSound;
export type DialogueSpeaker = 'bram' | 'pip' | 'maren';

interface WebkitAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const MATERIAL_RESONANCE: Record<
  WashSurfaceMaterial,
  { readonly baseHz: number; readonly topHz: number; readonly q: number; readonly shimmerHz: number; readonly shimmerGain: number }
> = {
  ceramic: { baseHz: 860, topHz: 2150, q: 1.95, shimmerHz: 2750, shimmerGain: 0.085 },
  enamel: { baseHz: 810, topHz: 2050, q: 2.15, shimmerHz: 2380, shimmerGain: 0.09 },
  copper: { baseHz: 690, topHz: 1750, q: 2.35, shimmerHz: 1080, shimmerGain: 0.095 },
  wood: { baseHz: 520, topHz: 1380, q: 1.35, shimmerHz: 780, shimmerGain: 0.055 },
  terracotta: { baseHz: 610, topHz: 1580, q: 1.55, shimmerHz: 1420, shimmerGain: 0.065 },
  stone: { baseHz: 580, topHz: 1490, q: 1.45, shimmerHz: 1620, shimmerGain: 0.06 },
};

// Warm cosy Kitchen loop in F major / D minor pentatonic (~82 BPM, 8th-note grid)
// Frequencies in Hz (100% original procedural lullaby-kitchen cadence)
const KITCHEN_BASS_BARS: readonly (readonly (number | null)[])[] = [
  [174.61, null, 220.0, null, 261.63, null, 220.0, null], // Fmaj7
  [146.83, null, 220.0, null, 261.63, null, 174.61, null], // Dm7
  [116.54, null, 174.61, null, 220.0, null, 174.61, null], // Bbmaj7
  [130.81, null, 196.0, null, 220.0, null, 196.0, null], // C6
  [174.61, null, 261.63, null, 329.63, null, 261.63, null], // Fmaj7 airy
  [146.83, null, 220.0, null, 293.66, null, 220.0, null], // Dm9
  [116.54, null, 174.61, null, 233.08, null, 196.0, null], // Bb
  [130.81, null, 196.0, null, 261.63, null, null, null], // C cadence
];

const KITCHEN_MELODY_BARS: readonly (readonly (number | null)[])[] = [
  [523.25, null, null, 587.33, 659.25, null, 523.25, null],
  [440.0, null, 523.25, null, 587.33, null, null, null],
  [587.33, null, 523.25, null, 440.0, null, 392.0, null],
  [440.0, null, null, 523.25, 392.0, null, null, null],
  [659.25, null, null, 698.46, 783.99, null, 659.25, null],
  [587.33, null, 523.25, null, 440.0, null, null, null],
  [523.25, null, 587.33, null, 659.25, null, 523.25, null],
  [587.33, null, 523.25, null, null, null, null, null],
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * 100% original procedural Web Audio synthesizer for Bramblewick.
 * Handles iOS Safari gesture unlock + 'interrupted' AudioContext recovery,
 * pitch-rising tactile pressurized water spray, material shimmer, spotless harp+marimba
 * chord, ceramic/tin mug clink + kettle whistle, Pip chime, dialogue tone pips,
 * and a cosy warm Kitchen acoustic-pluck + celesta loop.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Continuous water spray synth graph
  private noiseBuffer: AudioBuffer | null = null;
  private spraySource: AudioBufferSourceNode | null = null;
  private sprayBandpass: BiquadFilterNode | null = null;
  private sprayLowpass: BiquadFilterNode | null = null;
  private sprayShimmerFilter: BiquadFilterNode | null = null;
  private sprayShimmerGain: GainNode | null = null;
  private sprayMainGain: GainNode | null = null;
  private sprayLfo: OscillatorNode | null = null;
  private sprayLfoDepth: GainNode | null = null;

  private settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS;
  private sprayActive = false;
  private lastBubblePopTime = 0;
  private unlocked = false;
  private disposed = false;

  // Music scheduler
  private musicRunning = false;
  private musicTimerId: number | null = null;
  private musicStepIndex = 0;
  private nextNoteTime = 0;

  constructor() {
    this.attachLifecycleListeners();
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  public getContextState(): string {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public applySettings(settings: PlayerSettings): void {
    this.settings = settings;
    this.syncGains();
  }

  /**
   * Unlocks / resumes the Web Audio context on the first user gesture or after
   * iOS Safari 'suspended' / 'interrupted' transitions.
   */
  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const Ctor = this.resolveAudioContextCtor();
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.ctx.addEventListener?.('statechange', () => {
        if (!this.ctx) return;
        this.unlocked = this.ctx.state === 'running';
      });
      this.setupGraph(this.ctx);
    }

    this.resumeIfNeeded();
    if (!this.musicRunning) {
      this.startMusic();
    }
  }

  public resumeIfNeeded(): void {
    if (!this.ctx || this.disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const state = this.ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      void this.ctx.resume().then(
        () => {
          this.unlocked = this.ctx?.state === 'running';
        },
        () => {
          // Safari may require a direct gesture before resume succeeds; retry on next gesture.
        },
      );
    } else if (state === 'running') {
      this.unlocked = true;
    }
  }

  /**
   * Updates continuous pressurized water spray audio.
   * Pitch rises softly as the targeted surface approaches spotless (`cleanRatio` 0..1),
   * and material shimmer subtly tints ceramic, copper, wood, or terracotta feedback.
   */
  public updateSpray(
    active: boolean,
    cleanRatio = 0,
    material: WashSurfaceMaterial = 'ceramic',
    pressure = 0.5,
  ): void {
    this.sprayActive = active;
    if (!this.ctx || !this.sprayMainGain || !this.sprayBandpass || !this.sprayLowpass || !this.sprayShimmerFilter || !this.sprayShimmerGain) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active || this.ctx.state !== 'running') {
      this.sprayMainGain.gain.setTargetAtTime(0.0001, now, 0.045);
      this.sprayShimmerGain.gain.setTargetAtTime(0.0001, now, 0.045);
      return;
    }

    const ratio = clamp01(cleanRatio);
    const p = clamp01(pressure);
    const mat = MATERIAL_RESONANCE[material];

    // Gentle pitch ascent as surface approaches spotless
    const centerHz = mat.baseHz + (mat.topHz - mat.baseHz) * (ratio * 0.78 + p * 0.22);
    const q = mat.q + p * 0.8;
    const targetGain = 0.16 + p * 0.09;

    this.sprayBandpass.frequency.setTargetAtTime(centerHz, now, 0.055);
    this.sprayBandpass.Q.setTargetAtTime(q, now, 0.06);
    this.sprayLowpass.frequency.setTargetAtTime(2400 + ratio * 2200, now, 0.06);
    this.sprayMainGain.gain.setTargetAtTime(targetGain, now, 0.04);

    // Material shimmer resonance rises subtly as cleaner ceramic/copper is exposed
    const shimmerHz = mat.shimmerHz * (0.94 + ratio * 0.18);
    this.sprayShimmerFilter.frequency.setTargetAtTime(shimmerHz, now, 0.06);
    this.sprayShimmerGain.gain.setTargetAtTime(mat.shimmerGain * (0.4 + ratio * 0.85), now, 0.06);

    // Gentle bubbly scrub pops while actively spraying
    if (now - this.lastBubblePopTime > 0.17 + (1 - ratio) * 0.08) {
      this.lastBubblePopTime = now;
      this.playBubbleMicroPop(ratio);
    }
  }

  /**
   * Celebratory sparkling harp arpeggio + warm marimba chord when a surface pops spotless.
   */
  public playSpotlessChord(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Warm marimba triad bed (F4, A4, C5)
    const marimbaNotes = [349.23, 440.0, 523.25];
    for (let i = 0; i < marimbaNotes.length; i += 1) {
      this.scheduleMarimbaNote(ctx, this.sfxGain, marimbaNotes[i], now + i * 0.032, 0.52, 0.15);
    }

    // Sparkling ascending pentatonic harp glissando
    const harpNotes = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1567.98];
    for (let i = 0; i < harpNotes.length; i += 1) {
      this.scheduleHarpPluck(ctx, this.sfxGain, harpNotes[i], now + 0.04 + i * 0.055, 0.72, 0.12 - i * 0.01);
    }
  }

  /**
   * Cosy ceramic-on-tin mug clink + gentle warm kettle whistle on Tea-Cup Swap.
   */
  public playTeaSwap(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Ceramic Bee Mug clink (bright warm porcelain partials)
    this.scheduleBellPartial(ctx, this.sfxGain, 2640, now, 0.22, 0.13);
    this.scheduleBellPartial(ctx, this.sfxGain, 4120, now, 0.14, 0.075);

    // Tin Tankard resonant answer clink 55 ms later
    this.scheduleBellPartial(ctx, this.sfxGain, 1510, now + 0.055, 0.26, 0.11);
    this.scheduleBellPartial(ctx, this.sfxGain, 2940, now + 0.055, 0.16, 0.065);

    // Gentle cosy kettle whistle sigh
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    harmonic.type = 'triangle';

    const t0 = now + 0.14;
    osc.frequency.setValueAtTime(920, t0);
    osc.frequency.exponentialRampToValueAtTime(1160, t0 + 0.28);
    osc.frequency.exponentialRampToValueAtTime(1040, t0 + 0.62);

    harmonic.frequency.setValueAtTime(1840, t0);
    harmonic.frequency.exponentialRampToValueAtTime(2320, t0 + 0.28);
    harmonic.frequency.exponentialRampToValueAtTime(2080, t0 + 0.62);

    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.22, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.065, t0 + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.68);

    osc.connect(gain);
    harmonic.connect(hGain);
    hGain.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(t0);
    harmonic.start(t0);
    osc.stop(t0 + 0.72);
    harmonic.stop(t0 + 0.72);
  }

  /**
   * Pip's friendly chime when pinging remaining smudges (>= 85% clean).
   */
  public playPipPing(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    this.scheduleHarpPluck(ctx, this.sfxGain, 783.99, now, 0.34, 0.14);
    this.scheduleHarpPluck(ctx, this.sfxGain, 1174.66, now + 0.085, 0.45, 0.16);
    this.scheduleBellPartial(ctx, this.sfxGain, 2349.32, now + 0.09, 0.35, 0.05);
  }

  /**
   * Soft expressive tone pips for Bram, Pip, and Maren dialogue pills.
   */
  public playDialoguePip(speaker: DialogueSpeaker): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (speaker === 'bram') {
      this.scheduleMarimbaNote(ctx, this.sfxGain, 246.94, now, 0.14, 0.09);
      this.scheduleMarimbaNote(ctx, this.sfxGain, 293.66, now + 0.075, 0.16, 0.08);
    } else if (speaker === 'pip') {
      this.scheduleBellPartial(ctx, this.sfxGain, 659.25, now, 0.09, 0.07);
      this.scheduleBellPartial(ctx, this.sfxGain, 880.0, now + 0.065, 0.12, 0.08);
    } else {
      this.scheduleHarpPluck(ctx, this.sfxGain, 349.23, now, 0.18, 0.08);
      this.scheduleHarpPluck(ctx, this.sfxGain, 440.0, now + 0.065, 0.2, 0.075);
    }
  }

  /**
   * Gentle wooden UI tap for buttons.
   */
  public playUiTap(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    this.scheduleMarimbaNote(ctx, this.sfxGain, 587.33, ctx.currentTime, 0.08, 0.065);
  }

  /**
   * Soft rubbery feedback if spraying resistant grime.
   */
  public playGrimeResist(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.11);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public startMusic(): void {
    if (this.musicRunning || this.disposed || !this.ctx) return;
    this.musicRunning = true;
    this.nextNoteTime = this.ctx.currentTime + 0.12;
    this.musicTimerId = window.setInterval(this.tickMusicScheduler, 180);
  }

  public stopMusic(): void {
    this.musicRunning = false;
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopMusic();
    this.detachLifecycleListeners();
    try {
      this.spraySource?.stop();
      this.sprayLfo?.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private resolveAudioContextCtor(): typeof AudioContext | null {
    if (typeof window === 'undefined') return null;
    const w = window as WebkitAudioWindow;
    return window.AudioContext ?? w.webkitAudioContext ?? null;
  }

  private setupGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    const music = ctx.createGain();
    const sfx = ctx.createGain();

    music.connect(master);
    sfx.connect(master);
    master.connect(ctx.destination);

    this.masterGain = master;
    this.musicGain = music;
    this.sfxGain = sfx;
    this.syncGains();

    // Generate 2-second warm pink-tinted noise buffer for pressurized water spray
    const sampleRate = ctx.sampleRate || 44100;
    const length = sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.24) * 0.85));
    }
    this.noiseBuffer = buffer;

    // Continuous water spray chain
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 950;
    bandpass.Q.value = 1.8;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 2800;

    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.0001;

    // Subtle bubbly scrub LFO modulating bandpass frequency
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 17;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 85;
    lfo.connect(lfoDepth);
    lfoDepth.connect(bandpass.frequency);

    // Parallel material shimmer filter
    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.value = 2400;
    shimmerFilter.Q.value = 5.5;
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.0001;

    source.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(mainGain);
    mainGain.connect(sfx);

    source.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(sfx);

    source.start();
    lfo.start();

    this.spraySource = source;
    this.sprayBandpass = bandpass;
    this.sprayLowpass = lowpass;
    this.sprayMainGain = mainGain;
    this.sprayShimmerFilter = shimmerFilter;
    this.sprayShimmerGain = shimmerGain;
    this.sprayLfo = lfo;
    this.sprayLfoDepth = lfoDepth;
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(clamp01(this.settings.masterVolume), now, 0.03);
    this.musicGain.gain.setTargetAtTime(clamp01(this.settings.musicVolume) * 0.42, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(clamp01(this.settings.sfxVolume), now, 0.03);
  }

  private playBubbleMicroPop(cleanRatio: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const startHz = 380 + cleanRatio * 340 + Math.random() * 140;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 1.65, now + 0.045);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private scheduleHarpPluck(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, time);
    overGain.gain.setValueAtTime(0.28, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5500, freq * 4.5), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.4), time + duration);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    overtone.connect(overGain);
    overGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    overtone.start(time);
    osc.stop(time + duration + 0.04);
    overtone.stop(time + duration + 0.04);
  }

  private scheduleMarimbaNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
  ): void {
    const fundamental = ctx.createOscillator();
    const fourthHarmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const strikeGain = ctx.createGain();

    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, time);
    fourthHarmonic.type = 'sine';
    fourthHarmonic.frequency.setValueAtTime(freq * 3.98, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    strikeGain.gain.setValueAtTime(0.0001, time);
    strikeGain.gain.linearRampToValueAtTime(peakGain * 0.25, time + 0.003);
    strikeGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.055, duration * 0.35));

    fundamental.connect(gain);
    fourthHarmonic.connect(strikeGain);
    strikeGain.connect(dest);
    gain.connect(dest);

    fundamental.start(time);
    fourthHarmonic.start(time);
    fundamental.stop(time + duration + 0.03);
    fourthHarmonic.stop(time + 0.07);
  }

  private scheduleBellPartial(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  private readonly tickMusicScheduler = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.musicRunning || ctx.state !== 'running') return;
    if (this.settings.masterVolume <= 0.001 || this.settings.musicVolume <= 0.001) {
      this.nextNoteTime = ctx.currentTime + 0.2;
      return;
    }

    const stepDurationSec = 60 / 82 / 2; // 82 BPM eighth notes (~0.366 s)
    const lookaheadSec = 0.26;

    if (this.nextNoteTime < ctx.currentTime - 0.5) {
      this.nextNoteTime = ctx.currentTime + 0.05;
    }

    while (this.nextNoteTime < ctx.currentTime + lookaheadSec) {
      const barIdx = Math.floor(this.musicStepIndex / 8) % KITCHEN_BASS_BARS.length;
      const stepInBar = this.musicStepIndex % 8;

      const bassNote = KITCHEN_BASS_BARS[barIdx][stepInBar];
      if (bassNote !== null) {
        this.scheduleHarpPluck(ctx, this.musicGain, bassNote, this.nextNoteTime, 0.78, 0.14);
      }

      const melodyNote = KITCHEN_MELODY_BARS[barIdx][stepInBar];
      if (melodyNote !== null) {
        // Warm mellow celesta/Rhodes bell tone
        this.scheduleMarimbaNote(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.008, 0.85, 0.085);
        this.scheduleBellPartial(ctx, this.musicGain, melodyNote * 2, this.nextNoteTime + 0.008, 0.35, 0.02);
      }

      this.musicStepIndex = (this.musicStepIndex + 1) % (KITCHEN_BASS_BARS.length * 8);
      this.nextNoteTime += stepDurationSec;
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (!this.ctx) return;
    if (document.hidden) {
      this.updateSpray(false);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else {
      this.resumeIfNeeded();
    }
  };

  private readonly handleResumeEvent = (): void => {
    if (this.ctx) {
      this.resumeIfNeeded();
    }
  };

  private attachLifecycleListeners(): void {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this.handleResumeEvent);
      window.addEventListener('focus', this.handleResumeEvent);
      window.addEventListener('pointerdown', this.handleResumeEvent, { passive: true });
      window.addEventListener('keydown', this.handleResumeEvent, { passive: true });
    }
  }

  private detachLifecycleListeners(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this.handleResumeEvent);
      window.removeEventListener('focus', this.handleResumeEvent);
      window.removeEventListener('pointerdown', this.handleResumeEvent);
      window.removeEventListener('keydown', this.handleResumeEvent);
    }
  }

  /** Exposed for unit tests to inspect active spray flag without touching private fields. */
  public isSprayActive(): boolean {
    return this.sprayActive;
  }

  /** Exposed for unit tests to verify the noise buffer & LFO were created. */
  public hasSynthGraph(): boolean {
    return this.noiseBuffer !== null && this.sprayLfoDepth !== null;
  }
}
