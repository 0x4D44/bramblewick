import {
  DEFAULT_PLAYER_SETTINGS,
  type CreatureId,
  type GadgetId,
  type PlayerSettings,
  type SurfaceMaterialSound,
} from '../core/types';

export type WashSurfaceMaterial = SurfaceMaterialSound;
export type DialogueSpeaker = 'bram' | 'pip' | 'maren';
export type MusicThemeId =
  | 'kitchen'
  | 'farmstead_yard'
  | 'shrine_turning_wheel'
  | 'sunmallow_orchard'
  | 'shrine_foam_bridge'
  | 'shrine_three_kettles'
  | 'pebblecove_harbour'
  | 'shrine_cracked_shell'
  | 'shrine_harbour_rooftops'
  | 'shrine_singing_bell'
  | 'mossglass_greenhouse'
  | 'shrine_steamed_glass'
  | 'shrine_whirling_brush'
  | 'shrine_lantern_grove'
  | 'teapot_peak'
  | 'shrine_four_winds'
  | 'shrine_prism_arch'
  | 'shrine_grand_kettle'
  | 'roast_climax'
  | 'ending_lullaby';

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

interface MusicThemeScore {
  readonly bpm: number;
  readonly bassBars: readonly (readonly (number | null)[])[];
  readonly melodyBars: readonly (readonly (number | null)[])[];
  readonly melodyStyle: 'celesta' | 'pastoral' | 'kalimba' | 'concertina' | 'flute';
  readonly hasOceanBreeze?: boolean;
}

// 100% original procedural scores per zone
const MUSIC_THEMES: Readonly<Record<MusicThemeId, MusicThemeScore>> = {
  // Warm cosy Kitchen loop in F major / D minor pentatonic (~82 BPM)
  kitchen: {
    bpm: 82,
    melodyStyle: 'celesta',
    bassBars: [
      [174.61, null, 220.0, null, 261.63, null, 220.0, null], // Fmaj7
      [146.83, null, 220.0, null, 261.63, null, 174.61, null], // Dm7
      [116.54, null, 174.61, null, 220.0, null, 174.61, null], // Bbmaj7
      [130.81, null, 196.0, null, 220.0, null, 196.0, null], // C6
      [174.61, null, 261.63, null, 329.63, null, 261.63, null], // Fmaj7 airy
      [146.83, null, 220.0, null, 293.66, null, 220.0, null], // Dm9
      [116.54, null, 174.61, null, 233.08, null, 196.0, null], // Bb
      [130.81, null, 196.0, null, 261.63, null, null, null], // C cadence
    ],
    melodyBars: [
      [523.25, null, null, 587.33, 659.25, null, 523.25, null],
      [440.0, null, 523.25, null, 587.33, null, null, null],
      [587.33, null, 523.25, null, 440.0, null, 392.0, null],
      [440.0, null, null, 523.25, 392.0, null, null, null],
      [659.25, null, null, 698.46, 783.99, null, 659.25, null],
      [587.33, null, 523.25, null, 440.0, null, null, null],
      [523.25, null, 587.33, null, 659.25, null, 523.25, null],
      [587.33, null, 523.25, null, null, null, null, null],
    ],
  },

  // Sunlit outdoor Farmstead Garden theme in G major / E minor pastoral (~90 BPM)
  farmstead_yard: {
    bpm: 90,
    melodyStyle: 'pastoral',
    bassBars: [
      [196.0, null, 246.94, null, 293.66, null, 246.94, null], // Gmaj7
      [164.81, null, 246.94, null, 293.66, null, 196.0, null], // Em7
      [130.81, null, 196.0, null, 246.94, null, 196.0, null], // Cmaj7
      [146.83, null, 220.0, null, 293.66, null, 220.0, null], // D6
      [196.0, null, 293.66, null, 329.63, null, 293.66, null], // G6 sunny
      [164.81, null, 246.94, null, 329.63, null, 246.94, null], // Em9
      [130.81, null, 196.0, null, 261.63, null, 220.0, null], // C
      [146.83, null, 220.0, null, 293.66, null, null, null], // D breeze
    ],
    melodyBars: [
      [587.33, null, 659.25, null, 783.99, null, 659.25, 587.33],
      [493.88, null, null, 587.33, 659.25, null, null, null],
      [659.25, null, 587.33, null, 523.25, null, 493.88, null],
      [440.0, null, 493.88, null, 587.33, null, null, null],
      [783.99, null, 880.0, null, 783.99, null, 659.25, null],
      [587.33, null, 659.25, null, 493.88, null, null, null],
      [523.25, null, 587.33, null, 659.25, null, 783.99, null],
      [659.25, null, 587.33, null, null, null, null, null],
    ],
  },

  // Serene wooden waterwheel shrine alcove in D major lydian (~74 BPM)
  shrine_turning_wheel: {
    bpm: 74,
    melodyStyle: 'kalimba',
    bassBars: [
      [146.83, null, 220.0, null, 293.66, null, 220.0, null], // D5
      [185.0, null, 220.0, null, 277.18, null, 220.0, null], // F#m7
      [196.0, null, 246.94, null, 293.66, null, 246.94, null], // Gmaj7
      [164.81, null, 220.0, null, 277.18, null, null, null], // A6/E
    ],
    melodyBars: [
      [587.33, null, null, 739.99, 880.0, null, 739.99, null],
      [659.25, null, 739.99, null, 587.33, null, null, null],
      [783.99, null, 739.99, null, 659.25, null, 587.33, null],
      [554.37, null, 587.33, null, null, null, null, null],
    ],
  },

  // Golden sunlit Sunmallow Orchard & Millstream folk loop in A major / F# minor (~94 BPM)
  sunmallow_orchard: {
    bpm: 94,
    melodyStyle: 'pastoral',
    bassBars: [
      [220.0, null, 277.18, null, 329.63, null, 277.18, null], // Amaj7
      [185.0, null, 220.0, null, 277.18, null, 220.0, null], // F#m7
      [146.83, null, 220.0, null, 277.18, null, 220.0, null], // Dmaj7
      [164.81, null, 246.94, null, 329.63, null, 246.94, null], // E6
      [220.0, null, 329.63, null, 440.0, null, 329.63, null], // A sunny lilt
      [185.0, null, 277.18, null, 329.63, null, 277.18, null], // F#m9
      [146.83, null, 220.0, null, 293.66, null, 246.94, null], // D
      [164.81, null, 246.94, null, 277.18, null, null, null], // E cadence
    ],
    melodyBars: [
      [659.25, null, 739.99, null, 880.0, null, 739.99, 659.25],
      [554.37, null, null, 659.25, 739.99, null, null, null],
      [739.99, null, 659.25, null, 587.33, null, 554.37, null],
      [493.88, null, 554.37, null, 659.25, null, null, null],
      [880.0, null, 987.77, null, 880.0, null, 739.99, null],
      [659.25, null, 739.99, null, 554.37, null, null, null],
      [587.33, null, 659.25, null, 739.99, null, 880.0, null],
      [739.99, null, 659.25, null, null, null, null, null],
    ],
  },

  // Bubbly airy Foam Bridge shrine motif in C Lydian (~78 BPM)
  shrine_foam_bridge: {
    bpm: 78,
    melodyStyle: 'kalimba',
    bassBars: [
      [130.81, null, 196.0, null, 246.94, null, 196.0, null],
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [164.81, null, 246.94, null, 293.66, null, 246.94, null],
      [196.0, null, 246.94, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [523.25, null, 659.25, null, 739.99, null, 659.25, null],
      [587.33, null, null, 739.99, 880.0, null, null, null],
      [783.99, null, 739.99, null, 659.25, null, 587.33, null],
      [659.25, null, 523.25, null, null, null, null, null],
    ],
  },

  // Warm melodic Three Kettles shrine motif in G major (~76 BPM)
  shrine_three_kettles: {
    bpm: 76,
    melodyStyle: 'celesta',
    bassBars: [
      [196.0, null, 246.94, null, 293.66, null, 246.94, null],
      [130.81, null, 196.0, null, 261.63, null, 196.0, null],
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [196.0, null, 293.66, null, 392.0, null, null, null],
    ],
    melodyBars: [
      [587.33, null, 783.99, null, 987.77, null, 783.99, null],
      [659.25, null, 783.99, null, 659.25, null, null, null],
      [739.99, null, 659.25, null, 587.33, null, 493.88, null],
      [587.33, null, 783.99, null, null, null, null, null],
    ],
  },

  // Breezy sunlit Pebblecove Harbour coastal concertina, marimba & gentle surf (~96 BPM)
  pebblecove_harbour: {
    bpm: 96,
    melodyStyle: 'concertina',
    hasOceanBreeze: true,
    bassBars: [
      [130.81, null, 196.0, null, 261.63, null, 196.0, null], // C6 sea lilt
      [174.61, null, 220.0, null, 261.63, null, 220.0, null], // Fmaj7
      [196.0, null, 246.94, null, 293.66, null, 246.94, null], // G6
      [164.81, null, 196.0, null, 246.94, null, 196.0, null], // Em7
      [220.0, null, 261.63, null, 329.63, null, 261.63, null], // Am7 harbour sway
      [146.83, null, 220.0, null, 261.63, null, 220.0, null], // Dm7
      [174.61, null, 220.0, null, 293.66, null, 261.63, null], // F6
      [196.0, null, 246.94, null, 293.66, null, null, null], // G tide cadence
    ],
    melodyBars: [
      [523.25, null, 659.25, null, 783.99, null, 659.25, 587.33],
      [698.46, null, 659.25, null, 523.25, null, null, null],
      [587.33, null, 659.25, null, 783.99, null, 880.0, null],
      [783.99, null, 659.25, null, 587.33, null, null, null],
      [880.0, null, 783.99, null, 659.25, null, 523.25, null],
      [587.33, null, 659.25, null, 698.46, null, null, null],
      [659.25, null, 587.33, null, 523.25, null, 587.33, null],
      [783.99, null, 659.25, null, null, null, null, null],
    ],
  },

  // Crisp tidal grotto motif for Shrine 4: Cracked Shell (~80 BPM)
  shrine_cracked_shell: {
    bpm: 80,
    melodyStyle: 'kalimba',
    hasOceanBreeze: true,
    bassBars: [
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [164.81, null, 246.94, null, 329.63, null, 246.94, null],
      [196.0, null, 246.94, null, 293.66, null, 246.94, null],
      [146.83, null, 220.0, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [587.33, null, 659.25, null, 880.0, null, 739.99, null],
      [659.25, null, null, 739.99, 659.25, null, null, null],
      [783.99, null, 739.99, null, 659.25, null, 587.33, null],
      [659.25, null, 587.33, null, null, null, null, null],
    ],
  },

  // Airy rooftop wind-chime motif for Shrine 5: Harbour Rooftops (~88 BPM)
  shrine_harbour_rooftops: {
    bpm: 88,
    melodyStyle: 'pastoral',
    hasOceanBreeze: true,
    bassBars: [
      [174.61, null, 261.63, null, 329.63, null, 261.63, null],
      [196.0, null, 246.94, null, 329.63, null, 246.94, null],
      [220.0, null, 261.63, null, 329.63, null, 261.63, null],
      [196.0, null, 246.94, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [698.46, null, 783.99, null, 987.77, null, 880.0, null],
      [783.99, null, 659.25, null, 783.99, null, null, null],
      [880.0, null, 987.77, null, 1046.5, null, 880.0, null],
      [783.99, null, 659.25, null, null, null, null, null],
    ],
  },

  // Warm bronze bell-tower motif for Shrine 6: Singing Bell (~72 BPM)
  shrine_singing_bell: {
    bpm: 72,
    melodyStyle: 'celesta',
    hasOceanBreeze: true,
    bassBars: [
      [164.81, null, 246.94, null, 329.63, null, 246.94, null], // E5
      [146.83, null, 220.0, null, 293.66, null, 220.0, null], // D5
      [130.81, null, 196.0, null, 261.63, null, 196.0, null], // C5
      [123.47, null, 185.0, null, 246.94, null, null, null], // B4
    ],
    melodyBars: [
      [659.25, null, 830.61, null, 987.77, null, 830.61, null],
      [739.99, null, 659.25, null, 587.33, null, null, null],
      [659.25, null, 783.99, null, 987.77, null, 783.99, null],
      [739.99, null, 659.25, null, null, null, null, null],
    ],
  },

  // Dappled sunlit Mossglass Greenhouse & Briar Woods botanical flute/harp/celesta loop in Eb major (~84 BPM)
  mossglass_greenhouse: {
    bpm: 84,
    melodyStyle: 'flute',
    bassBars: [
      [155.56, null, 233.08, null, 311.13, null, 233.08, null], // Ebmaj7
      [130.81, null, 196.0, null, 233.08, null, 196.0, null], // Cm7
      [207.65, null, 261.63, null, 311.13, null, 261.63, null], // Abmaj7
      [174.61, null, 233.08, null, 293.66, null, 233.08, null], // Fm7/Bb
      [155.56, null, 233.08, null, 349.23, null, 311.13, null], // Ebadd9
      [130.81, null, 196.0, null, 261.63, null, 196.0, null], // Cm9
      [207.65, null, 261.63, null, 349.23, null, 311.13, null], // Ab6
      [174.61, null, 233.08, null, 293.66, null, null, null], // Bb cadence
    ],
    melodyBars: [
      [622.25, null, 698.46, null, 783.99, null, 698.46, null],
      [587.33, null, null, 622.25, 523.25, null, null, null],
      [622.25, null, 783.99, null, 830.61, null, 783.99, null],
      [698.46, null, 622.25, null, 587.33, null, null, null],
      [783.99, null, 932.33, null, 783.99, null, 698.46, null],
      [622.25, null, 698.46, null, 587.33, null, null, null],
      [523.25, null, 622.25, null, 698.46, null, 783.99, null],
      [698.46, null, 622.25, null, null, null, null, null],
    ],
  },

  // Warm steamed skylight conservatory motif for Shrine 7: Steamed Glass (~76 BPM)
  shrine_steamed_glass: {
    bpm: 76,
    melodyStyle: 'flute',
    bassBars: [
      [174.61, null, 261.63, null, 349.23, null, 261.63, null],
      [155.56, null, 233.08, null, 311.13, null, 233.08, null],
      [130.81, null, 196.0, null, 261.63, null, 196.0, null],
      [146.83, null, 220.0, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [698.46, null, 783.99, null, 880.0, null, 783.99, null],
      [622.25, null, null, 698.46, 783.99, null, null, null],
      [783.99, null, 698.46, null, 622.25, null, 587.33, null],
      [659.25, null, 698.46, null, null, null, null, null],
    ],
  },

  // Playful swirling mosaic motif for Shrine 8: Whirling Brush (~92 BPM)
  shrine_whirling_brush: {
    bpm: 92,
    melodyStyle: 'kalimba',
    bassBars: [
      [196.0, null, 293.66, null, 329.63, null, 293.66, null],
      [164.81, null, 246.94, null, 329.63, null, 246.94, null],
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [196.0, null, 246.94, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [587.33, 659.25, 783.99, null, 880.0, null, 783.99, null],
      [659.25, null, 783.99, null, 659.25, null, 587.33, null],
      [587.33, 659.25, 739.99, null, 880.0, null, 739.99, null],
      [783.99, null, 587.33, null, null, null, null, null],
    ],
  },

  // Glowing fern-arch lantern chimes for Shrine 9: Lantern Grove (~70 BPM)
  shrine_lantern_grove: {
    bpm: 70,
    melodyStyle: 'celesta',
    bassBars: [
      [130.81, null, 196.0, null, 261.63, null, 196.0, null],
      [174.61, null, 261.63, null, 329.63, null, 261.63, null],
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [196.0, null, 246.94, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [523.25, null, 783.99, null, 987.77, null, 783.99, null],
      [659.25, null, 783.99, null, 880.0, null, null, null],
      [783.99, null, 659.25, null, 587.33, null, 523.25, null],
      [659.25, null, 783.99, null, null, null, null, null],
    ],
  },

  // Crisp sunlit Teapot Peak highland pipe-flute & harp lilt in D major (~96 BPM)
  teapot_peak: {
    bpm: 96,
    melodyStyle: 'flute',
    bassBars: [
      [146.83, null, 220.0, null, 293.66, null, 220.0, null], // D5 highland drone
      [196.0, null, 246.94, null, 293.66, null, 246.94, null], // G6
      [164.81, null, 220.0, null, 293.66, null, 220.0, null], // A7sus4
      [146.83, null, 220.0, null, 293.66, null, 220.0, null], // D5
      [246.94, null, 293.66, null, 369.99, null, 293.66, null], // Bm7 airy
      [196.0, null, 246.94, null, 329.63, null, 246.94, null], // Gmaj7
      [146.83, null, 220.0, null, 293.66, null, 246.94, null], // D6
      [164.81, null, 220.0, null, 277.18, null, null, null], // A highland cadence
    ],
    melodyBars: [
      [587.33, null, 739.99, null, 880.0, null, 739.99, 659.25],
      [783.99, null, 739.99, null, 587.33, null, null, null],
      [659.25, null, 739.99, null, 880.0, null, 987.77, null],
      [880.0, null, 739.99, null, 587.33, null, null, null],
      [987.77, null, 880.0, null, 739.99, null, 587.33, null],
      [783.99, null, 659.25, null, 739.99, null, null, null],
      [587.33, null, 659.25, null, 739.99, null, 880.0, null],
      [739.99, null, 587.33, null, null, null, null, null],
    ],
  },

  // Breezy pinwheel motif for Shrine 10: Four Winds (~90 BPM)
  shrine_four_winds: {
    bpm: 90,
    melodyStyle: 'pastoral',
    bassBars: [
      [196.0, null, 293.66, null, 392.0, null, 293.66, null],
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [164.81, null, 246.94, null, 329.63, null, 246.94, null],
      [196.0, null, 293.66, null, 329.63, null, null, null],
    ],
    melodyBars: [
      [783.99, null, 880.0, null, 987.77, null, 880.0, null],
      [739.99, null, 659.25, null, 783.99, null, null, null],
      [880.0, null, 987.77, null, 1174.66, null, 987.77, null],
      [880.0, null, 783.99, null, null, null, null, null],
    ],
  },

  // Sparkling rainbow glass-harp motif for Shrine 11: Prism Arch (~82 BPM)
  shrine_prism_arch: {
    bpm: 82,
    melodyStyle: 'celesta',
    bassBars: [
      [130.81, null, 196.0, null, 261.63, null, 246.94, null],
      [174.61, null, 220.0, null, 261.63, null, 246.94, null],
      [196.0, null, 246.94, null, 293.66, null, 261.63, null],
      [130.81, null, 196.0, null, 329.63, null, null, null],
    ],
    melodyBars: [
      [659.25, null, 783.99, null, 1046.5, null, 987.77, null],
      [880.0, null, 783.99, null, 659.25, null, null, null],
      [783.99, null, 880.0, null, 987.77, null, 1046.5, null],
      [987.77, null, 783.99, null, null, null, null, null],
    ],
  },

  // Majestic warm Highland copper-kettle hymn for Shrine 12: Grand Kettle (~76 BPM)
  shrine_grand_kettle: {
    bpm: 76,
    melodyStyle: 'kalimba',
    bassBars: [
      [146.83, null, 220.0, null, 293.66, null, 220.0, null],
      [196.0, null, 246.94, null, 293.66, null, 246.94, null],
      [164.81, null, 220.0, null, 277.18, null, 220.0, null],
      [146.83, null, 220.0, null, 293.66, null, null, null],
    ],
    melodyBars: [
      [587.33, null, 880.0, null, 1174.66, null, 880.0, null],
      [987.77, null, 880.0, null, 739.99, null, null, null],
      [659.25, null, 739.99, null, 880.0, null, 739.99, null],
      [659.25, null, 587.33, null, null, null, null, null],
    ],
  },

  // Joyful whimsical orchestral swell for the 3-Phase Sunday Roast 2.0 Climax (~108 BPM)
  roast_climax: {
    bpm: 108,
    melodyStyle: 'concertina',
    bassBars: [
      [146.83, null, 220.0, 293.66, 220.0, null, 293.66, null],
      [196.0, null, 246.94, 293.66, 246.94, null, 293.66, null],
      [164.81, null, 220.0, 277.18, 220.0, null, 277.18, null],
      [146.83, null, 220.0, 293.66, 369.99, null, null, null],
    ],
    melodyBars: [
      [587.33, 659.25, 739.99, null, 880.0, null, 987.77, null],
      [1174.66, null, 987.77, null, 880.0, null, 739.99, null],
      [880.0, 987.77, 1108.73, null, 987.77, null, 880.0, null],
      [1174.66, null, 880.0, null, 739.99, null, null, null],
    ],
  },

  // Warm heartfelt fireside lullaby-waltz for the Honest Soup Ending & Postcard Credits (~68 BPM)
  ending_lullaby: {
    bpm: 68,
    melodyStyle: 'celesta',
    bassBars: [
      [174.61, null, 261.63, null, 329.63, null, 261.63, null], // Fmaj7
      [146.83, null, 220.0, null, 261.63, null, 220.0, null], // Dm7
      [116.54, null, 174.61, null, 220.0, null, 174.61, null], // Bbmaj7
      [130.81, null, 196.0, null, 261.63, null, null, null], // C6 warm
    ],
    melodyBars: [
      [523.25, null, null, 659.25, 698.46, null, 659.25, null],
      [587.33, null, 523.25, null, 440.0, null, null, null],
      [466.16, null, 523.25, null, 587.33, null, 523.25, null],
      [523.25, null, 440.0, null, null, null, null, null],
    ],
  },
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * 100% original procedural Web Audio synthesizer for Bramblewick.
 * Handles iOS Safari gesture unlock + 'interrupted' AudioContext recovery,
 * pitch-rising water spray & frothy Suds Cannon audio, material shimmer,
 * spotless harp+marimba chord, ceramic/tin mug clink + kettle whistle,
 * Pip chime, dialogue pips, sheep baa, farming plucks, workbench fanfare,
 * terrible meal warble, waterwheel spin, Shrine Golden Kettle Charm chime,
 * and crossfading zone music themes (Kitchen, Farmstead Yard, Shrine).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Continuous water / suds spray synth graph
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

  // Music scheduler & theme state
  private currentTheme: MusicThemeId = 'kitchen';
  private musicRunning = false;
  private musicTimerId: number | null = null;
  private musicStepIndex = 0;
  private nextNoteTime = 0;
  private crossfadeTimerId: number | null = null;

  constructor() {
    this.attachLifecycleListeners();
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  public getContextState(): string {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public getMusicTheme(): MusicThemeId {
    return this.currentTheme;
  }

  public applySettings(settings: PlayerSettings): void {
    this.settings = settings;
    this.syncGains();
  }

  /**
   * Smoothly crossfades the procedural music loop between Kitchen, sunlit
   * Farmstead Yard, and Shrine of the Turning Wheel.
   */
  public setMusicTheme(theme: MusicThemeId): void {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    this.musicStepIndex = 0;

    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') {
      return;
    }

    const now = this.ctx.currentTime;

    if (this.crossfadeTimerId !== null) {
      window.clearTimeout(this.crossfadeTimerId);
      this.crossfadeTimerId = null;
    }

    // Gentle dip & swell over ~420 ms for seamless zero-click zone crossfade
    this.musicGain.gain.setTargetAtTime(0.0001, now, 0.09);
    this.nextNoteTime = now + 0.24;
    this.crossfadeTimerId = window.setTimeout(() => {
      this.crossfadeTimerId = null;
      if (!this.ctx || !this.musicGain || this.disposed) return;
      this.musicGain.gain.setTargetAtTime(
        clamp01(this.settings.musicVolume) * 0.42,
        this.ctx.currentTime,
        0.14,
      );
    }, 210);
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
   * Updates continuous pressurized water spray OR frothy Suds Cannon audio.
   * Pitch rises softly as the targeted surface approaches spotless (`cleanRatio` 0..1),
   * and material shimmer subtly tints ceramic, enamel, copper, wood, terracotta, or stone.
   */
  public updateSpray(
    active: boolean,
    cleanRatio = 0,
    material: WashSurfaceMaterial = 'ceramic',
    pressure = 0.5,
    gadgetId: GadgetId = 'brass_nozzle',
  ): void {
    this.sprayActive = active;
    if (
      !this.ctx ||
      !this.sprayMainGain ||
      !this.sprayBandpass ||
      !this.sprayLowpass ||
      !this.sprayShimmerFilter ||
      !this.sprayShimmerGain
    ) {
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
    const isSuds = gadgetId === 'suds_cannon';
    const isLance = gadgetId === 'pressure_lance';
    const isHopper = gadgetId === 'kettle_hopper';
    const isSteam = gadgetId === 'steam_wand';
    const isWhisk = gadgetId === 'whisk_spinner';
    const isGale = gadgetId === 'gale_bellows';
    const isPrism = gadgetId === 'prism_sprayer';

    // Gentle pitch ascent as surface approaches spotless; each of the 8 gadgets has a tactile sonic voice!
    const baseHz = isSuds
      ? mat.baseHz * 0.62
      : isLance
        ? mat.baseHz * 1.34
        : isSteam
          ? mat.baseHz * 1.52
          : isPrism
            ? mat.baseHz * 1.65
            : isGale
              ? mat.baseHz * 0.54
              : isWhisk
                ? mat.baseHz * 0.72
                : isHopper
                  ? mat.baseHz * 0.86
                  : mat.baseHz;
    const topHz = isSuds
      ? mat.topHz * 0.68
      : isLance
        ? mat.topHz * 1.28
        : isSteam
          ? mat.topHz * 1.35
          : isPrism
            ? mat.topHz * 1.48
            : isGale
              ? mat.topHz * 0.74
              : isWhisk
                ? mat.topHz * 0.82
                : isHopper
                  ? mat.topHz * 0.92
                  : mat.topHz;
    const centerHz = baseHz + (topHz - baseHz) * (ratio * 0.78 + p * 0.22);
    const q =
      (isSuds
        ? 1.25
        : isLance
          ? mat.q + 1.45
          : isPrism
            ? mat.q + 1.9
            : isGale
              ? 0.75
              : isSteam
                ? 0.92
                : isWhisk
                  ? 1.5
                  : mat.q) +
      p * 0.75;
    const targetGain =
      (isSuds ? 0.145 : isLance ? 0.175 : isPrism ? 0.155 : isGale ? 0.165 : isSteam ? 0.135 : 0.16) +
      p * 0.085;

    this.sprayBandpass.frequency.setTargetAtTime(centerHz, now, 0.055);
    this.sprayBandpass.Q.setTargetAtTime(q, now, 0.06);
    this.sprayLowpass.frequency.setTargetAtTime(
      (isSuds ? 1650 : isLance ? 3200 : isPrism ? 4200 : isGale ? 1900 : isSteam ? 3600 : isWhisk ? 2050 : 2400) +
        ratio * (isSuds ? 1400 : isLance ? 2500 : isPrism ? 2600 : isSteam ? 2100 : 2200),
      now,
      0.06,
    );
    this.sprayMainGain.gain.setTargetAtTime(targetGain, now, 0.04);

    if (this.sprayLfo && this.sprayLfoDepth) {
      this.sprayLfo.frequency.setTargetAtTime(
        isSuds ? 12.5 : isLance ? 26 : isPrism ? 22 : isGale ? 7.5 : isSteam ? 6.5 : isWhisk ? 9.5 : 17,
        now,
        0.08,
      );
      this.sprayLfoDepth.gain.setTargetAtTime(
        isSuds ? 150 : isLance ? 62 : isPrism ? 95 : isGale ? 240 : isSteam ? 110 : isWhisk ? 195 : 85,
        now,
        0.08,
      );
    }

    // Material shimmer resonance rises subtly as cleaner surface is exposed
    const shimmerHz = mat.shimmerHz * (0.94 + ratio * 0.18);
    this.sprayShimmerFilter.frequency.setTargetAtTime(shimmerHz, now, 0.06);
    this.sprayShimmerGain.gain.setTargetAtTime(
      mat.shimmerGain *
        (isSuds ? 0.55 : isPrism ? 1.55 : isLance ? 1.28 : isGale ? 0.65 : isSteam ? 0.72 : 1.0) *
        (0.4 + ratio * 0.85),
      now,
      0.06,
    );

    // Bubbly scrub pops — extra frothy on Suds/Whisk, brisk on Lance/Prism, airy on Steam/Gale
    const popInterval =
      isSuds || isWhisk
        ? 0.082 + (1 - ratio) * 0.04
        : isLance || isPrism
          ? 0.1 + (1 - ratio) * 0.05
          : isSteam || isGale
            ? 0.24 + (1 - ratio) * 0.1
            : 0.17 + (1 - ratio) * 0.08;
    if (now - this.lastBubblePopTime > popInterval) {
      this.lastBubblePopTime = now;
      this.playBubbleMicroPop(isLance || isPrism ? Math.min(1, ratio + 0.3) : ratio, isSuds || isWhisk);
    }
  }

  /**
   * Celebratory sparkling harp arpeggio + warm marimba chord when a surface pops spotless.
   */
  public playSpotlessChord(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const marimbaNotes = [349.23, 440.0, 523.25];
    for (let i = 0; i < marimbaNotes.length; i += 1) {
      this.scheduleMarimbaNote(ctx, this.sfxGain, marimbaNotes[i], now + i * 0.032, 0.52, 0.15);
    }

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

    this.scheduleBellPartial(ctx, this.sfxGain, 2640, now, 0.22, 0.13);
    this.scheduleBellPartial(ctx, this.sfxGain, 4120, now, 0.14, 0.075);

    this.scheduleBellPartial(ctx, this.sfxGain, 1510, now + 0.055, 0.26, 0.11);
    this.scheduleBellPartial(ctx, this.sfxGain, 2940, now + 0.055, 0.16, 0.065);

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
   * Soft rubbery feedback when hitting Sticky Glaze or resistant grime with plain water.
   */
  public playGrimeResist(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * Playful frothy foam pop when switching to or firing Suds Cannon.
   */
  public playSudsPuff(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.playBubbleMicroPop(0.35, true);
    this.scheduleMarimbaNote(ctx, this.sfxGain, 466.16, now + 0.03, 0.11, 0.06);
  }

  /**
   * Crisp brass pressure-valve click when switching to Pressure Lance.
   */
  public playPressureLanceClick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.scheduleBellPartial(ctx, this.sfxGain, 1680, now, 0.09, 0.08);
    this.scheduleBellPartial(ctx, this.sfxGain, 2520, now + 0.03, 0.11, 0.065);
  }

  /**
   * Cosy steam-kettle puff + buoyant spring whistle when firing Kettle-Jet Hopper!
   */
  public playKettleHop(featherBuff = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Soft filtered steam puff burst
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.24);
      bp.Q.setValueAtTime(1.4, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.025);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.32);
    }

    // Playful rising steam-kettle pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(featherBuff ? 920 : 740, now + 0.22);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);

    if (featherBuff) {
      this.scheduleHarpPluck(ctx, this.sfxGain, 1046.5, now + 0.08, 0.34, 0.075);
    }
  }

  /**
   * Warm resonant bronze harbour fog-bell chime (Shrine 6: Singing Bell & Lighthouse).
   */
  public playTidalBell(stepIndex = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const fundamentals = [329.63, 415.3, 493.88]; // E4 -> G#4 -> B4 sunlit bronze triad
    const root = fundamentals[Math.max(0, Math.min(fundamentals.length - 1, stepIndex))];

    // Warm bronze bell strike + shimmer partials
    this.scheduleBellPartial(ctx, this.sfxGain, root, now, 1.35, 0.14);
    this.scheduleBellPartial(ctx, this.sfxGain, root * 2.0, now, 0.95, 0.075);
    this.scheduleBellPartial(ctx, this.sfxGain, root * 2.756, now, 0.65, 0.045);
    this.scheduleHarpPluck(ctx, this.sfxGain, root * 1.5, now + 0.04, 0.72, 0.06);
  }

  /**
   * Soft billowy steam-flute puff when switching to or warming up the Steam Wand.
   */
  public playSteamWandHiss(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.frequency.exponentialRampToValueAtTime(2800, now + 0.22);
      bp.Q.setValueAtTime(1.1, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.28);
    }
    this.scheduleWoodwindFluteNote(ctx, this.sfxGain, 698.46, now + 0.02, 0.22, 0.06);
  }

  /**
   * Playful brass pastry-whisk spin-up whir when switching to Whisk-Spinner.
   */
  public playWhiskSpinnerWhir(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleMarimbaNote(ctx, this.sfxGain, notes[i], now + i * 0.038, 0.11, 0.075);
    }
    this.playBubbleMicroPop(0.55, true);
  }

  /**
   * Glowing crystal fern-lantern resonance for Mossglass Greenhouse & Shrine 9: Lantern Grove.
   */
  public playLanternChime(stepIndex = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const roots = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5 glowing glasshouse chime
    const root = roots[Math.max(0, Math.min(roots.length - 1, stepIndex))];
    this.scheduleBellPartial(ctx, this.sfxGain, root, now, 1.05, 0.11);
    this.scheduleBellPartial(ctx, this.sfxGain, root * 2.0, now + 0.015, 0.72, 0.06);
    this.scheduleHarpPluck(ctx, this.sfxGain, root * 1.5, now + 0.055, 0.68, 0.08);
  }

  /**
   * Crisp alpine breeze gust whoosh when switching to or firing Gale Bellows.
   */
  public playGaleBellowsWhoosh(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.exponentialRampToValueAtTime(1480, now + 0.18);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.36);
      bp.Q.setValueAtTime(1.2, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.4);
    }
    this.scheduleWoodwindFluteNote(ctx, this.sfxGain, 587.33, now + 0.04, 0.24, 0.065);
  }

  /**
   * Iridescent crystalline rainbow chord when equipping Prism Sprayer.
   */
  public playPrismSprayerChime(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [659.25, 830.61, 987.77, 1318.51, 1567.98];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleBellPartial(ctx, this.sfxGain, notes[i], now + i * 0.04, 0.55, 0.075);
    }
  }

  /**
   * Joyful escalating fanfare when each Sunday Roast 2.0 climax phase pops clean (phase 0, 1, 2).
   */
  public playClimaxPhasePop(phaseIndex: 0 | 1 | 2): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const chords: readonly (readonly number[])[] = [
      [587.33, 739.99, 880.0, 1174.66], // Phase 1: Mist Vents cleared
      [659.25, 830.61, 987.77, 1318.51, 1567.98], // Phase 2: Royal Shell dissolved
      [587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0], // Phase 3: Sunday Roast 2.0 powered down!
    ];
    const notes = chords[phaseIndex];
    for (let i = 0; i < notes.length; i += 1) {
      const t = now + i * 0.062;
      this.scheduleHarpPluck(ctx, this.sfxGain, notes[i], t, 0.9, 0.13);
      this.scheduleBellPartial(ctx, this.sfxGain, notes[i] * 2, t + 0.01, 0.55, 0.05);
    }
    this.scheduleMarimbaNote(ctx, this.sfxGain, phaseIndex === 2 ? 293.66 : 329.63, now, 0.72, 0.15);
  }

  /**
   * Heartfelt warm resolving Fmaj9 harp + right-mug ceramic clink when reaching the Honest Soup Ending.
   */
  public playEndingFanfare(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.scheduleBellPartial(ctx, this.sfxGain, 2640, now, 0.24, 0.11);
    const notes = [349.23, 440.0, 523.25, 659.25, 698.46, 880.0, 1046.5];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleHarpPluck(ctx, this.sfxGain, notes[i], now + 0.08 + i * 0.095, 1.3, 0.115);
    }
  }

  /**
   * Adorable warm toy-like sheep "baa!" for Barnaby the Woolly Lamb (petting & rescue).
   */
  public playSheepBaa(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const voice = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const formant1 = ctx.createBiquadFilter();
    const formant2 = ctx.createBiquadFilter();
    const env = ctx.createGain();

    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(345, now);
    voice.frequency.linearRampToValueAtTime(325, now + 0.12);
    voice.frequency.exponentialRampToValueAtTime(258, now + 0.38);

    vib.type = 'sine';
    vib.frequency.setValueAtTime(11.5, now);
    vibGain.gain.setValueAtTime(16, now);
    vib.connect(vibGain);
    vibGain.connect(voice.frequency);

    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(760, now);
    formant1.Q.setValueAtTime(3.2, now);

    formant2.type = 'lowpass';
    formant2.frequency.setValueAtTime(1850, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.045);
    env.gain.setValueAtTime(0.095, now + 0.24);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    voice.connect(formant1);
    formant1.connect(formant2);
    formant2.connect(env);
    env.connect(this.sfxGain);

    voice.start(now);
    vib.start(now);
    voice.stop(now + 0.45);
    vib.stop(now + 0.45);
  }

  /**
   * Joyous soap-tornado celebration + signature animal voice when a grime creature pops spotless.
   */
  public playCreatureRescued(creatureId: CreatureId = 'wool_lamb'): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleHarpPluck(ctx, this.sfxGain, notes[i], now + i * 0.055, 0.55, 0.12);
    }
    window.setTimeout(() => {
      if (!this.disposed) this.playCreatureVoice(creatureId);
    }, 250);
  }

  /**
   * Playful species-matched voice when rescuing or petting a rescued Farm animal.
   */
  public playCreatureVoice(creatureId: CreatureId): void {
    if (creatureId === 'wool_lamb') {
      this.playSheepBaa();
      return;
    }
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (creatureId === 'speckled_hen') {
      // Cheerful rhythmic "cluck-cluck-bawk!"
      const freqs = [560, 620, 490];
      for (let i = 0; i < freqs.length; i += 1) {
        const t = now + i * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[i], t);
        osc.frequency.exponentialRampToValueAtTime(freqs[i] * (i === 2 ? 0.68 : 1.25), t + 0.065);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.095, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.085);
      }
      return;
    }

    if (creatureId === 'hedge_piglet') {
      // Adorable soft squeaky hedgehog snuffle-chirp
      this.scheduleMarimbaNote(ctx, this.sfxGain, 415.3, now, 0.07, 0.075);
      this.scheduleBellPartial(ctx, this.sfxGain, 1180, now + 0.07, 0.09, 0.065);
      this.scheduleBellPartial(ctx, this.sfxGain, 1340, now + 0.14, 0.11, 0.07);
      return;
    }

    if (creatureId === 'orchard_bunny') {
      // Bouncy bunny hop-squeak
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.13);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.21);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.24);
      return;
    }

    if (creatureId === 'harbour_seal') {
      // Playful toy harbour seal "arf-arf!" bark
      for (let i = 0; i < 2; i += 1) {
        const t = now + i * 0.15;
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(280 + i * 32, t);
        osc.frequency.exponentialRampToValueAtTime(460 + i * 40, t + 0.045);
        osc.frequency.exponentialRampToValueAtTime(220, t + 0.11);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(840, t);
        bp.Q.setValueAtTime(2.6, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.1, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        osc.connect(bp);
        bp.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.13);
      }
      return;
    }

    if (creatureId === 'puffin_chick') {
      // Cheerful fluttering puffin double peep-trill
      const notes = [880, 1174.66, 1046.5];
      for (let i = 0; i < notes.length; i += 1) {
        const t = now + i * 0.068;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], t);
        osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.18, t + 0.05);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.085, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.07);
      }
      return;
    }

    if (creatureId === 'teacup_crab') {
      // Adorable Crumpet porcelain teacup clink-clack pinch chime
      this.scheduleBellPartial(ctx, this.sfxGain, 2480, now, 0.16, 0.1);
      this.scheduleBellPartial(ctx, this.sfxGain, 3320, now + 0.055, 0.14, 0.085);
      this.scheduleMarimbaNote(ctx, this.sfxGain, 783.99, now + 0.11, 0.1, 0.07);
      return;
    }

    if (creatureId === 'coastal_otter') {
      // Bubbly happy otter trill-squeak
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.28);
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(24, now);
      lfoGain.gain.setValueAtTime(34, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.31);
      lfo.stop(now + 0.31);
      return;
    }

    if (creatureId === 'barn_owlet') {
      // Soft cosy two-note woodland owlet "hoo-hooo!"
      this.scheduleWoodwindFluteNote(ctx, this.sfxGain, 523.25, now, 0.16, 0.095);
      this.scheduleWoodwindFluteNote(ctx, this.sfxGain, 392.0, now + 0.19, 0.34, 0.105);
      return;
    }

    if (creatureId === 'red_squirrel') {
      // Nimble playful squirrel chatter-chirp
      const notes = [920, 1180, 980, 1320];
      for (let i = 0; i < notes.length; i += 1) {
        const t = now + i * 0.052;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], t);
        osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.24, t + 0.036);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.08, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.044);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.05);
      }
      return;
    }

    if (creatureId === 'moss_tortoise') {
      // Adorable slow cosy tortoise sigh + gentle warm hum
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(148, now + 0.38);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.45);
      this.scheduleMarimbaNote(ctx, this.sfxGain, 293.66, now + 0.24, 0.2, 0.065);
      return;
    }

    if (creatureId === 'woodland_fox') {
      // Cheerful playful woodland fox double "yip-yip!"
      for (let i = 0; i < 2; i += 1) {
        const t = now + i * 0.14;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520 + i * 80, t);
        osc.frequency.exponentialRampToValueAtTime(1060 + i * 110, t + 0.075);
        osc.frequency.exponentialRampToValueAtTime(760, t + 0.115);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.095, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.13);
      }
      return;
    }

    if (creatureId === 'highland_calf') {
      // Adorable warm shaggy Highland calf "moo-oo!"
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.linearRampToValueAtTime(196, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(142, now + 0.48);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.06);
      gain.gain.setValueAtTime(0.09, now + 0.3);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.52);
      return;
    }

    if (creatureId === 'mountain_goat') {
      // Jaunty highland mountain goat "meh-eh!"
      const osc = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(385, now);
      osc.frequency.exponentialRampToValueAtTime(310, now + 0.3);
      vib.type = 'sine';
      vib.frequency.setValueAtTime(15, now);
      vibGain.gain.setValueAtTime(22, now);
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980, now);
      bp.Q.setValueAtTime(2.8, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      vib.start(now);
      osc.stop(now + 0.36);
      vib.stop(now + 0.36);
      return;
    }

    if (creatureId === 'pine_marten') {
      // Nimble alpine pine marten chirp-squeak
      this.scheduleMarimbaNote(ctx, this.sfxGain, 740, now, 0.08, 0.08);
      this.scheduleBellPartial(ctx, this.sfxGain, 1480, now + 0.06, 0.1, 0.075);
      this.scheduleBellPartial(ctx, this.sfxGain, 1760, now + 0.12, 0.12, 0.07);
      return;
    }

    if (creatureId === 'meadow_skylark') {
      // Radiant joyful Larkin skylark ascending trill
      const notes = [880, 1174.66, 1318.51, 1567.98, 1760.0];
      for (let i = 0; i < notes.length; i += 1) {
        const t = now + i * 0.055;
        this.scheduleWoodwindFluteNote(ctx, this.sfxGain, notes[i], t, 0.13, 0.08);
      }
      return;
    }

    // Friendly warm critter chirp fallback for upcoming regions
    this.scheduleHarpPluck(ctx, this.sfxGain, 659.25, now, 0.18, 0.09);
    this.scheduleHarpPluck(ctx, this.sfxGain, 880.0, now + 0.08, 0.22, 0.09);
  }

  /**
   * Rising harmonic copper-kettle steam chime for Shrine of the Three Kettles (step 0..2).
   */
  public playKettleChime(stepIndex: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const rootNotes = [587.33, 739.99, 880.0]; // D5 -> F#5 -> A5 rising triad
    const root = rootNotes[Math.max(0, Math.min(rootNotes.length - 1, stepIndex))];

    // Gentle whistling copper kettle harmonic + bell shimmer
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(root * 0.96, now);
    osc.frequency.exponentialRampToValueAtTime(root, now + 0.12);
    osc.frequency.setValueAtTime(root, now + 0.36);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.58);

    this.scheduleBellPartial(ctx, this.sfxGain, root * 2, now + 0.04, 0.48, 0.06);
    this.scheduleHarpPluck(ctx, this.sfxGain, root * 1.5, now + 0.09, 0.5, 0.08);
  }

  /**
   * Delicate sparkling porcelain-bell arpeggio when discovering a Porcelain Curio Teacup!
   */
  public playCurioFound(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [880.0, 1108.73, 1318.51, 1760.0];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleBellPartial(ctx, this.sfxGain, notes[i], now + i * 0.055, 0.45, 0.085);
      this.scheduleHarpPluck(ctx, this.sfxGain, notes[i] * 0.5, now + i * 0.055, 0.42, 0.07);
    }
  }

  /**
   * Soft earthy pat + ascending wooden sprout pluck when planting a seed in a raised bed.
   */
  public playCropPlant(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.scheduleMarimbaNote(ctx, this.sfxGain, 293.66, now, 0.14, 0.12);
    this.scheduleMarimbaNote(ctx, this.sfxGain, 392.0, now + 0.075, 0.18, 0.11);
    this.scheduleHarpPluck(ctx, this.sfxGain, 587.33, now + 0.13, 0.25, 0.07);
  }

  /**
   * Sparkling upward harvest triad pop when picking ripe Fizzberries or Honey-Turnips.
   */
  public playCropHarvest(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleHarpPluck(ctx, this.sfxGain, notes[i], now + i * 0.048, 0.42, 0.11);
    }
  }

  /**
   * Warm brass clink + triumphant ascending fanfare on Bram's Workbench craft / upgrade / spruce-up.
   */
  public playWorkbenchUpgrade(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.scheduleBellPartial(ctx, this.sfxGain, 1780, now, 0.16, 0.11);
    this.scheduleBellPartial(ctx, this.sfxGain, 2420, now + 0.06, 0.16, 0.09);

    const fanfare = [349.23, 440.0, 523.25, 698.46, 880.0];
    for (let i = 0; i < fanfare.length; i += 1) {
      this.scheduleMarimbaNote(ctx, this.sfxGain, fanfare[i], now + 0.11 + i * 0.065, 0.5, 0.13);
      this.scheduleHarpPluck(ctx, this.sfxGain, fanfare[i] * 2, now + 0.13 + i * 0.065, 0.45, 0.06);
    }
  }

  /**
   * Comical wobbly sci-fi/kitchen warble + cheeky plink when tasting Bram's Terrible Meals!
   */
  public playTerribleMeal(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + 0.2);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.42);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.58);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(16, now);
    lfoGain.gain.setValueAtTime(38, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.65);
    lfo.stop(now + 0.65);

    // Friendly cosy resolving sparkle (since the buff is genuinely great!)
    this.scheduleHarpPluck(ctx, this.sfxGain, 523.25, now + 0.54, 0.38, 0.1);
    this.scheduleHarpPluck(ctx, this.sfxGain, 659.25, now + 0.61, 0.42, 0.11);
  }

  /**
   * Warm wooden creak-and-splash chime when a Shrine waterwheel starts spinning cleanly.
   */
  public playWaterwheelSpin(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.scheduleMarimbaNote(ctx, this.sfxGain, 220.0, now, 0.24, 0.13);
    this.scheduleMarimbaNote(ctx, this.sfxGain, 293.66, now + 0.09, 0.28, 0.13);
    this.scheduleHarpPluck(ctx, this.sfxGain, 440.0, now + 0.18, 0.45, 0.11);
    this.scheduleBellPartial(ctx, this.sfxGain, 880.0, now + 0.22, 0.38, 0.06);
  }

  /**
   * Radiant ascending Golden Kettle Charm bell-harp celebration on completing a Pocket Shrine!
   */
  public playShrineComplete(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1108.73, 1174.66, 1760.0];
    for (let i = 0; i < notes.length; i += 1) {
      const t = now + i * 0.075;
      this.scheduleHarpPluck(ctx, this.sfxGain, notes[i], t, 0.95, 0.13);
      this.scheduleBellPartial(ctx, this.sfxGain, notes[i] * 2, t + 0.01, 0.55, 0.045);
    }
    this.scheduleMarimbaNote(ctx, this.sfxGain, 293.66, now, 0.8, 0.14);
    this.scheduleMarimbaNote(ctx, this.sfxGain, 440.0, now + 0.06, 0.8, 0.12);
  }

  /**
   * Soft wooden cottage latch + gentle breeze whoosh when stepping through Dutch Door or Orchard Gate.
   */
  public playDoorTransition(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.scheduleMarimbaNote(ctx, this.sfxGain, 329.63, now, 0.11, 0.085);
    this.scheduleMarimbaNote(ctx, this.sfxGain, 440.0, now + 0.08, 0.15, 0.09);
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
    if (this.crossfadeTimerId !== null) {
      window.clearTimeout(this.crossfadeTimerId);
      this.crossfadeTimerId = null;
    }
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
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.24) * 0.85));
    }
    this.noiseBuffer = buffer;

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

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 17;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 85;
    lfo.connect(lfoDepth);
    lfoDepth.connect(bandpass.frequency);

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
    if (this.crossfadeTimerId === null) {
      this.musicGain.gain.setTargetAtTime(clamp01(this.settings.musicVolume) * 0.42, now, 0.04);
    }
    this.sfxGain.gain.setTargetAtTime(clamp01(this.settings.sfxVolume), now, 0.03);
  }

  private playBubbleMicroPop(cleanRatio: number, frothy = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const startHz = (frothy ? 250 : 380) + cleanRatio * (frothy ? 220 : 340) + Math.random() * 140;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * (frothy ? 1.9 : 1.65), now + (frothy ? 0.06 : 0.045));

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(frothy ? 0.034 : 0.022, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (frothy ? 0.07 : 0.055));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.075);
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

  private scheduleConcertinaNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
  ): void {
    const reedA = ctx.createOscillator();
    const reedB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    reedA.type = 'triangle';
    reedA.frequency.setValueAtTime(freq, time);
    reedB.type = 'sawtooth';
    reedB.frequency.setValueAtTime(freq * 1.0035, time); // warm folk reed shimmer

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2600, freq * 2.6), time);
    filter.Q.setValueAtTime(1.1, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.045);
    gain.gain.setValueAtTime(peakGain * 0.85, time + duration * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.28, time);

    reedA.connect(filter);
    reedB.connect(bGain);
    bGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    reedA.start(time);
    reedB.start(time);
    reedA.stop(time + duration + 0.04);
    reedB.stop(time + duration + 0.04);
  }

  private scheduleWoodwindFluteNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
  ): void {
    const body = ctx.createOscillator();
    const air = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const airGain = ctx.createGain();
    const gain = ctx.createGain();

    body.type = 'sine';
    body.frequency.setValueAtTime(freq, time);
    air.type = 'triangle';
    air.frequency.setValueAtTime(freq * 2, time);
    airGain.gain.setValueAtTime(0.14, time);

    vib.type = 'sine';
    vib.frequency.setValueAtTime(5.2, time);
    vibGain.gain.setValueAtTime(freq * 0.006, time);
    vib.connect(vibGain);
    vibGain.connect(body.frequency);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.06);
    gain.gain.setValueAtTime(peakGain * 0.82, time + Math.max(0.08, duration * 0.65));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    body.connect(gain);
    air.connect(airGain);
    airGain.connect(gain);
    gain.connect(dest);

    body.start(time);
    air.start(time);
    vib.start(time);
    body.stop(time + duration + 0.04);
    air.stop(time + duration + 0.04);
    vib.stop(time + duration + 0.04);
  }

  private scheduleGentleWaveBreath(ctx: AudioContext, dest: AudioNode, time: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, time);
    lp.frequency.linearRampToValueAtTime(780, time + 0.65);
    lp.frequency.exponentialRampToValueAtTime(280, time + 1.55);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.045, time + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 1.65);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 1.7);
  }

  private readonly tickMusicScheduler = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.musicRunning || ctx.state !== 'running') return;
    if (this.settings.masterVolume <= 0.001 || this.settings.musicVolume <= 0.001) {
      this.nextNoteTime = ctx.currentTime + 0.2;
      return;
    }

    const score = MUSIC_THEMES[this.currentTheme];
    const stepDurationSec = 60 / score.bpm / 2;
    const lookaheadSec = 0.26;

    if (this.nextNoteTime < ctx.currentTime - 0.5) {
      this.nextNoteTime = ctx.currentTime + 0.05;
    }

    while (this.nextNoteTime < ctx.currentTime + lookaheadSec) {
      const barIdx = Math.floor(this.musicStepIndex / 8) % score.bassBars.length;
      const stepInBar = this.musicStepIndex % 8;

      if (score.hasOceanBreeze && stepInBar === 0 && (barIdx === 0 || barIdx === 4)) {
        this.scheduleGentleWaveBreath(ctx, this.musicGain, this.nextNoteTime);
      }

      const bassNote = score.bassBars[barIdx][stepInBar];
      if (bassNote !== null) {
        this.scheduleHarpPluck(ctx, this.musicGain, bassNote, this.nextNoteTime, 0.78, 0.14);
      }

      const melodyNote = score.melodyBars[barIdx][stepInBar];
      if (melodyNote !== null) {
        if (score.melodyStyle === 'flute') {
          this.scheduleWoodwindFluteNote(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.004, 0.72, 0.085);
          this.scheduleBellPartial(ctx, this.musicGain, melodyNote * 2, this.nextNoteTime + 0.012, 0.36, 0.018);
        } else if (score.melodyStyle === 'concertina') {
          this.scheduleConcertinaNote(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.004, 0.52, 0.072);
          this.scheduleMarimbaNote(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.006, 0.42, 0.055);
        } else if (score.melodyStyle === 'pastoral') {
          this.scheduleHarpPluck(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.006, 0.68, 0.095);
          this.scheduleBellPartial(ctx, this.musicGain, melodyNote * 1.5, this.nextNoteTime + 0.01, 0.25, 0.018);
        } else if (score.melodyStyle === 'kalimba') {
          this.scheduleMarimbaNote(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.005, 0.95, 0.09);
          this.scheduleBellPartial(ctx, this.musicGain, melodyNote * 2, this.nextNoteTime + 0.008, 0.55, 0.032);
        } else {
          this.scheduleMarimbaNote(ctx, this.musicGain, melodyNote, this.nextNoteTime + 0.008, 0.85, 0.085);
          this.scheduleBellPartial(ctx, this.musicGain, melodyNote * 2, this.nextNoteTime + 0.008, 0.35, 0.02);
        }
      }

      this.musicStepIndex = (this.musicStepIndex + 1) % (score.bassBars.length * 8);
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

  public isSprayActive(): boolean {
    return this.sprayActive;
  }

  public hasSynthGraph(): boolean {
    return this.noiseBuffer !== null && this.sprayLfoDepth !== null;
  }
}
