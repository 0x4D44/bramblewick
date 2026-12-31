import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_SETTINGS } from '../core/types';
import { AudioEngine } from './audioEngine';

class FakeAudioParam {
  public value = 0;
  public lastTarget: number | null = null;
  public setValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public linearRampToValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public exponentialRampToValueAtTime = vi.fn((v: number) => {
    this.value = v;
  });
  public setTargetAtTime = vi.fn((v: number) => {
    this.value = v;
    this.lastTarget = v;
  });
}

class FakeAudioNode {
  public connect = vi.fn();
  public disconnect = vi.fn();
}

class FakeGainNode extends FakeAudioNode {
  public gain = new FakeAudioParam();
}

class FakeBiquadFilterNode extends FakeAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public frequency = new FakeAudioParam();
  public Q = new FakeAudioParam();
}

class FakeOscillatorNode extends FakeAudioNode {
  public type: OscillatorType = 'sine';
  public frequency = new FakeAudioParam();
  public start = vi.fn();
  public stop = vi.fn();
}

class FakeBufferSourceNode extends FakeAudioNode {
  public buffer: AudioBuffer | null = null;
  public loop = false;
  public start = vi.fn();
  public stop = vi.fn();
}

class FakeAudioContext {
  public state: string = 'suspended';
  public currentTime = 1.0;
  public sampleRate = 44100;
  public destination = new FakeAudioNode();
  public createdFilters: FakeBiquadFilterNode[] = [];
  public createdGains: FakeGainNode[] = [];
  public createdOscillators: FakeOscillatorNode[] = [];

  public resume = vi.fn(async () => {
    this.state = 'running';
  });
  public suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  public close = vi.fn(async () => {
    this.state = 'closed';
  });

  public createGain(): FakeGainNode {
    const g = new FakeGainNode();
    this.createdGains.push(g);
    return g;
  }

  public createBiquadFilter(): FakeBiquadFilterNode {
    const f = new FakeBiquadFilterNode();
    this.createdFilters.push(f);
    return f;
  }

  public createOscillator(): FakeOscillatorNode {
    const o = new FakeOscillatorNode();
    this.createdOscillators.push(o);
    return o;
  }

  public createBufferSource(): FakeBufferSourceNode {
    return new FakeBufferSourceNode();
  }

  public createBuffer(_channels: number, length: number, _sampleRate: number): AudioBuffer {
    const channelData = new Float32Array(length);
    return {
      getChannelData: () => channelData,
    } as unknown as AudioBuffer;
  }
}

describe('AudioEngine', () => {
  const originalAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext;

  afterEach(() => {
    (window as unknown as { AudioContext?: unknown }).AudioContext = originalAudioContext;
    vi.restoreAllMocks();
  });

  it('safely degrades to no-op when Web Audio API is unavailable', () => {
    (window as unknown as { AudioContext?: unknown }).AudioContext = undefined;
    const engine = new AudioEngine();
    expect(() => {
      engine.unlock();
      engine.updateSpray(true, 0.5, 'ceramic', 0.6);
      engine.playSpotlessChord();
      engine.playTeaSwap();
      engine.playPipPing();
      engine.playDialoguePip('pip');
      engine.dispose();
    }).not.toThrow();
    expect(engine.getContextState()).toBe('uninitialized');
  });

  it('unlocks on gesture, recovers from Safari interrupted state, and rises spray pitch with cleanliness', async () => {
    let instance: FakeAudioContext | null = null;
    class CapturingFakeAudioContext extends FakeAudioContext {
      constructor() {
        super();
        instance = this;
      }
    }
    (window as unknown as { AudioContext?: unknown }).AudioContext = CapturingFakeAudioContext;

    const engine = new AudioEngine();
    engine.unlock();
    await Promise.resolve();

    expect(instance).not.toBeNull();
    const ctx = instance as unknown as FakeAudioContext;
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(engine.isUnlocked()).toBe(true);
    expect(engine.hasSynthGraph()).toBe(true);

    // Simulate iOS Safari 'interrupted' AudioContext state after lock/notification
    ctx.state = 'interrupted';
    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(ctx.state).toBe('running');

    // Spray pitch rises as cleanRatio increases from 0.1 to 0.9
    const bandpass = ctx.createdFilters[0];
    engine.updateSpray(true, 0.1, 'ceramic', 0.5);
    const lowCleanFreq = bandpass.frequency.lastTarget ?? 0;

    engine.updateSpray(true, 0.9, 'ceramic', 0.5);
    const highCleanFreq = bandpass.frequency.lastTarget ?? 0;
    expect(highCleanFreq).toBeGreaterThan(lowCleanFreq + 600);

    // Material shimmer switches cleanly across materials
    engine.updateSpray(true, 0.5, 'copper', 0.7);
    engine.updateSpray(true, 0.5, 'wood', 0.4);
    engine.updateSpray(true, 0.5, 'terracotta', 0.5);
    engine.updateSpray(true, 0.5, 'enamel', 0.5);

    // All procedural sound effects schedule oscillators cleanly (Stage 1 + Stage 2)
    const oscBefore = ctx.createdOscillators.length;
    engine.playSpotlessChord();
    engine.playTeaSwap();
    engine.playPipPing();
    engine.playDialoguePip('bram');
    engine.playDialoguePip('pip');
    engine.playDialoguePip('maren');
    engine.playUiTap();
    engine.playGrimeResist();
    engine.playSudsPuff();
    engine.playSheepBaa();
    engine.playCreatureRescued();
    engine.playCropPlant();
    engine.playCropHarvest();
    engine.playWorkbenchUpgrade();
    engine.playTerribleMeal();
    engine.playWaterwheelSpin();
    engine.playShrineComplete();
    engine.playDoorTransition();
    engine.playCreatureVoice('speckled_hen');
    engine.playCreatureVoice('hedge_piglet');
    engine.playCreatureVoice('orchard_bunny');
    engine.playCreatureVoice('harbour_seal');
    engine.playCreatureVoice('puffin_chick');
    engine.playCreatureVoice('teacup_crab');
    engine.playCreatureVoice('coastal_otter');
    engine.playCreatureVoice('barn_owlet');
    engine.playCreatureVoice('red_squirrel');
    engine.playCreatureVoice('moss_tortoise');
    engine.playCreatureVoice('woodland_fox');
    engine.playCreatureVoice('highland_calf');
    engine.playCreatureVoice('mountain_goat');
    engine.playCreatureVoice('pine_marten');
    engine.playCreatureVoice('meadow_skylark');
    engine.playKettleChime(0);
    engine.playKettleChime(1);
    engine.playKettleChime(2);
    engine.playTidalBell(0);
    engine.playTidalBell(1);
    engine.playTidalBell(2);
    engine.playLanternChime(0);
    engine.playLanternChime(1);
    engine.playLanternChime(2);
    engine.playPressureLanceClick();
    engine.playSteamWandHiss();
    engine.playWhiskSpinnerWhir();
    engine.playGaleBellowsWhoosh();
    engine.playPrismSprayerChime();
    engine.playClimaxPhasePop(0);
    engine.playClimaxPhasePop(1);
    engine.playClimaxPhasePop(2);
    engine.playEndingFanfare();
    engine.playKettleHop(false);
    engine.playKettleHop(true);
    engine.playCurioFound();
    expect(ctx.createdOscillators.length).toBeGreaterThan(oscBefore + 145);

    // All 8 gadgets switch resonant curves cleanly
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'suds_cannon');
    const sudsFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'brass_nozzle');
    const waterFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'pressure_lance');
    const lanceFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'steam_wand');
    const steamFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'whisk_spinner');
    const whiskFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'gale_bellows');
    const galeFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'prism_sprayer');
    const prismFreq = bandpass.frequency.lastTarget ?? 0;
    engine.updateSpray(true, 0.5, 'wood', 0.6, 'kettle_hopper');
    expect(sudsFreq).toBeLessThan(waterFreq);
    expect(whiskFreq).toBeLessThan(waterFreq);
    expect(galeFreq).toBeLessThan(waterFreq);
    expect(lanceFreq).toBeGreaterThan(waterFreq);
    expect(steamFreq).toBeGreaterThan(waterFreq);
    expect(prismFreq).toBeGreaterThan(waterFreq);

    // Zone music crossfading tracks active theme cleanly (Stages 2–3D + Climax + Ending)
    expect(engine.getMusicTheme()).toBe('kitchen');
    engine.setMusicTheme('farmstead_yard');
    expect(engine.getMusicTheme()).toBe('farmstead_yard');
    engine.setMusicTheme('sunmallow_orchard');
    expect(engine.getMusicTheme()).toBe('sunmallow_orchard');
    engine.setMusicTheme('shrine_foam_bridge');
    expect(engine.getMusicTheme()).toBe('shrine_foam_bridge');
    engine.setMusicTheme('shrine_three_kettles');
    expect(engine.getMusicTheme()).toBe('shrine_three_kettles');
    engine.setMusicTheme('shrine_turning_wheel');
    expect(engine.getMusicTheme()).toBe('shrine_turning_wheel');
    engine.setMusicTheme('pebblecove_harbour');
    expect(engine.getMusicTheme()).toBe('pebblecove_harbour');
    engine.setMusicTheme('shrine_cracked_shell');
    expect(engine.getMusicTheme()).toBe('shrine_cracked_shell');
    engine.setMusicTheme('shrine_harbour_rooftops');
    expect(engine.getMusicTheme()).toBe('shrine_harbour_rooftops');
    engine.setMusicTheme('shrine_singing_bell');
    expect(engine.getMusicTheme()).toBe('shrine_singing_bell');
    engine.setMusicTheme('mossglass_greenhouse');
    expect(engine.getMusicTheme()).toBe('mossglass_greenhouse');
    engine.setMusicTheme('shrine_steamed_glass');
    expect(engine.getMusicTheme()).toBe('shrine_steamed_glass');
    engine.setMusicTheme('shrine_whirling_brush');
    expect(engine.getMusicTheme()).toBe('shrine_whirling_brush');
    engine.setMusicTheme('shrine_lantern_grove');
    expect(engine.getMusicTheme()).toBe('shrine_lantern_grove');
    engine.setMusicTheme('teapot_peak');
    expect(engine.getMusicTheme()).toBe('teapot_peak');
    engine.setMusicTheme('shrine_four_winds');
    expect(engine.getMusicTheme()).toBe('shrine_four_winds');
    engine.setMusicTheme('shrine_prism_arch');
    expect(engine.getMusicTheme()).toBe('shrine_prism_arch');
    engine.setMusicTheme('shrine_grand_kettle');
    expect(engine.getMusicTheme()).toBe('shrine_grand_kettle');
    engine.setMusicTheme('roast_climax');
    expect(engine.getMusicTheme()).toBe('roast_climax');
    engine.setMusicTheme('ending_lullaby');
    expect(engine.getMusicTheme()).toBe('ending_lullaby');

    // Live-bound settings adjust gains
    engine.applySettings({
      ...DEFAULT_PLAYER_SETTINGS,
      masterVolume: 0.4,
      musicVolume: 0.2,
      sfxVolume: 0.75,
    });
    expect(ctx.createdGains[0].gain.lastTarget).toBeCloseTo(0.4, 2);
    expect(ctx.createdGains[2].gain.lastTarget).toBeCloseTo(0.75, 2);

    engine.dispose();
  });
});
