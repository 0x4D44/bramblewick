import type { FarmBedState, WashableSurfaceDefinition } from '../core/types';
import { INITIAL_STAGE3C_FARM_BEDS, STAGE3C_ALL_SURFACES } from './greenhouse';
import type { DialogueLine } from './kitchen';
import { PERSONAL_DETAILS } from './personal';

/**
 * ============================================================================
 * BRAMBLEWICK — Stage 3D Region 4: Teapot Peak, Climax & Heartfelt Ending
 * ============================================================================
 * 13 washable surfaces in `teapot_peak` (including 3-phase Sunday Roast 2.0
 * climax!) + 3 in `shrine_four_winds` + 3 in `shrine_prism_arch` + 3 in
 * `shrine_grand_kettle` = 22 new Stage 3D surfaces (101 total island-wide!).
 * ============================================================================
 */

export const TEAPOT_PEAK_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'peak:alpine_terrace',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Alpine Tea-Terrace',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'stone',
    dewReward: 35,
    cogReward: 1,
    seedReward: 'cloud_oat',
    weight: 1.5,
  },
  {
    surfaceId: 'peak:wool_windmills',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Highland Wool Windmills',
    maskTier: 'hero',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 50,
    cogReward: 2,
    seedReward: 'star_rhubarb',
    weight: 2.0,
  },
  {
    surfaceId: 'peak:bell_arch',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Highland Bell-Arch',
    maskTier: 'medium',
    grimeType: 'royal_crust',
    material: 'stone',
    dewReward: 45,
    cogReward: 1,
    seedReward: 'frost_leek',
    weight: 1.6,
  },
  {
    surfaceId: 'peak:cable_car',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Mountain Cable-Car Station',
    maskTier: 'medium',
    grimeType: 'royal_crust',
    material: 'wood',
    dewReward: 40,
    cogReward: 1,
    unlocksShortcutId: 'peak_cablecar_shortcut',
    weight: 1.6,
  },
  {
    surfaceId: 'peak:bed_west',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Alpine Terrace Bed (West)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'frost_leek',
    unlocksFarmBedId: 'bed:peak_west',
    weight: 1.0,
  },
  {
    surfaceId: 'peak:bed_east',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Alpine Terrace Bed (East)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'cloud_oat',
    unlocksFarmBedId: 'bed:peak_east',
    weight: 1.0,
  },
  {
    surfaceId: 'peak:curio_cairn',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Heather-Sprig Curio Cup',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 25,
    cogReward: 0,
    unlocksCurioId: 'curio:peak_heather',
    weight: 0.7,
  },
  {
    surfaceId: 'peak:curio_windmill',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Cloud-Swirl Curio Cup',
    maskTier: 'small',
    grimeType: 'sticky_glaze',
    material: 'ceramic',
    dewReward: 25,
    cogReward: 0,
    unlocksCurioId: 'curio:peak_cloud',
    weight: 0.7,
  },
  {
    surfaceId: 'peak:curio_summit',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Starlight Prism Curio Cup',
    maskTier: 'small',
    grimeType: 'royal_crust',
    material: 'ceramic',
    dewReward: 30,
    cogReward: 0,
    unlocksCurioId: 'curio:peak_prism',
    weight: 0.7,
  },
  {
    surfaceId: 'peak:bakery_hearth',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Summit Cloud Bakery Hearth',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 35,
    cogReward: 1,
    weight: 1.4,
  },
  // --- 3-Phase Joyful Zero-Death Climax: Giant Sunday Roast 2.0 Cauldron ---
  {
    surfaceId: 'peak:roast_mist_vents',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Sunday Roast 2.0: Mist Vents',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'copper',
    dewReward: 40,
    cogReward: 1,
    weight: 1.8,
  },
  {
    surfaceId: 'peak:roast_royal_shell',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Sunday Roast 2.0: Royal Shell',
    maskTier: 'hero',
    grimeType: 'royal_crust',
    material: 'copper',
    dewReward: 55,
    cogReward: 2,
    weight: 2.2,
  },
  {
    surfaceId: 'peak:roast_gravy_core',
    regionId: 'teapot_peak',
    zoneId: 'teapot_peak',
    displayName: 'Sunday Roast 2.0: Gravy Core',
    maskTier: 'hero',
    grimeType: 'royal_crust',
    material: 'copper',
    dewReward: 75,
    cogReward: 2,
    weight: 2.5,
  },
] as const;

export const SHRINE_FOUR_WINDS_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine10:vane_north',
    regionId: 'teapot_peak',
    zoneId: 'shrine_four_winds',
    displayName: 'North Alpine Pinwheel Vane',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine10:vane_south',
    regionId: 'teapot_peak',
    zoneId: 'shrine_four_winds',
    displayName: 'South Alpine Pinwheel Vane',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine10:wind_bell',
    regionId: 'teapot_peak',
    zoneId: 'shrine_four_winds',
    displayName: 'Highland Four-Winds Bell',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'copper',
    dewReward: 35,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const SHRINE_PRISM_ARCH_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine11:arch_left',
    regionId: 'teapot_peak',
    zoneId: 'shrine_prism_arch',
    displayName: 'West Rainbow Stained-Glass Arch',
    maskTier: 'medium',
    grimeType: 'royal_crust',
    material: 'ceramic',
    dewReward: 30,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine11:arch_right',
    regionId: 'teapot_peak',
    zoneId: 'shrine_prism_arch',
    displayName: 'East Rainbow Stained-Glass Arch',
    maskTier: 'medium',
    grimeType: 'royal_crust',
    material: 'ceramic',
    dewReward: 30,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine11:prism_keystone',
    regionId: 'teapot_peak',
    zoneId: 'shrine_prism_arch',
    displayName: 'Iridescent Prism Keystone',
    maskTier: 'medium',
    grimeType: 'royal_crust',
    material: 'ceramic',
    dewReward: 40,
    cogReward: 1,
    weight: 1.5,
  },
] as const;

export const SHRINE_GRAND_KETTLE_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine12:kettle_spout',
    regionId: 'teapot_peak',
    zoneId: 'shrine_grand_kettle',
    displayName: 'Grand Copper Kettle Spout',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'copper',
    dewReward: 30,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine12:kettle_handle',
    regionId: 'teapot_peak',
    zoneId: 'shrine_grand_kettle',
    displayName: 'Grand Copper Kettle Handle',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'copper',
    dewReward: 30,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine12:kettle_crown',
    regionId: 'teapot_peak',
    zoneId: 'shrine_grand_kettle',
    displayName: 'Grand Highland Kettle Crown',
    maskTier: 'hero',
    grimeType: 'royal_crust',
    material: 'copper',
    dewReward: 50,
    cogReward: 2,
    weight: 1.8,
  },
] as const;

export const CLIMAX_SURFACE_IDS = {
  phase1: 'peak:roast_mist_vents',
  phase2: 'peak:roast_royal_shell',
  phase3: 'peak:roast_gravy_core',
} as const;

export const CLIMAX_ALL_SURFACE_IDS: readonly string[] = [
  CLIMAX_SURFACE_IDS.phase1,
  CLIMAX_SURFACE_IDS.phase2,
  CLIMAX_SURFACE_IDS.phase3,
] as const;

export const INITIAL_STAGE3D_FARM_BEDS: readonly FarmBedState[] = [
  ...INITIAL_STAGE3C_FARM_BEDS,
  {
    bedId: 'bed:peak_west',
    regionId: 'teapot_peak',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
  {
    bedId: 'bed:peak_east',
    regionId: 'teapot_peak',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
] as const;

export const STAGE3D_ALL_SURFACES: readonly WashableSurfaceDefinition[] = [
  ...STAGE3C_ALL_SURFACES,
  ...TEAPOT_PEAK_SURFACES,
  ...SHRINE_FOUR_WINDS_SURFACES,
  ...SHRINE_PRISM_ARCH_SURFACES,
  ...SHRINE_GRAND_KETTLE_SURFACES,
] as const;

/** Canonical complete island surface registry (all 101 surfaces across all 18 zones!). */
export const ALL_ISLAND_SURFACES: readonly WashableSurfaceDefinition[] = STAGE3D_ALL_SURFACES;

export const ALL_ISLAND_SURFACE_MAP: ReadonlyMap<string, WashableSurfaceDefinition> = new Map(
  ALL_ISLAND_SURFACES.map((s) => [s.surfaceId, s]),
);

const { herCup, hisCup, aiCatchphrase } = PERSONAL_DETAILS;

export interface EndingStoryPage {
  readonly id: string;
  readonly heading: string;
  readonly speaker: 'bram' | 'pip' | 'maren' | 'narrator';
  readonly body: string;
  readonly subnote: string;
}

/**
 * Heartfelt illustrated Ending sequence — driven directly from `PERSONAL_DETAILS`!
 * One plain meal cooked properly without AI, tea in Her Cup on the first try,
 * and seamless transition into relaxed post-ending play.
 */
export const ENDING_STORY_PAGES: readonly EndingStoryPage[] = [
  {
    id: 'ending_1_summit_clear',
    heading: 'Sunlit Skies Over Bramblewick',
    speaker: 'narrator',
    body: 'With one final prismatic sweep, Sunday Roast 2.0 sighs a cloud of lavender bubbles and settles quietly beneath a potted daisy. Across all four corners of Bramblewick, golden sunlight pours back over spotless stone and meadow.',
    subnote: 'Bram waves his tea towel wildly from behind his colander shield.',
  },
  {
    id: 'ending_2_honest_soup',
    heading: 'One Simple Pot, Zero Algorithms',
    speaker: 'bram',
    body: '"No algorithms this time, love. Just Frost-Leeks from your top terrace, potatoes, butter, and patience. Turns out the kitchen is much quieter when you simply watch the pot."',
    subnote: 'Sunday Roast 2.0 sits unplugged in the corner, happily holding a cheerful flowerpot.',
  },
  {
    id: 'ending_3_right_mug',
    heading: 'The Right Mug, First Try',
    speaker: 'pip',
    body: `Bram slides two steaming mugs across the clean oak table — ${herCup.name} squarely in front of you, and ${hisCup.name} in his own hand. Pip's amber dial-eye glows into a tiny warm heart: "Zero parameters. Ten out of ten."`,
    subnote: 'No swap required — just a warm "Cheers!" clink together.',
  },
  {
    id: 'ending_4_post_game',
    heading: 'Home on Bramblewick',
    speaker: 'narrator',
    body: 'Your farm is alive with rescued friends, brimming garden beds, and sunlit horizons. Stay as long as you like — finish polishing every nook, complete the final shrines, fill the Trophy Tea-Shelf, or simply stop by for a proper cuppa.',
    subnote: 'Thank you for playing Bramblewick.',
  },
] as const;

export type Stage3DBanterPoolKey =
  | 'peakEntered'
  | 'royalCrustHint'
  | 'galeBellowsFixed'
  | 'prismSprayerFixed'
  | 'peakMistCleared'
  | 'peakCablecarShortcut'
  | 'peakCreatureRescued'
  | 'climaxPhaseDone'
  | 'climaxCleaned'
  | 'shrineWindsDone'
  | 'shrinePrismDone'
  | 'shrineGrandKettleDone'
  | 'postGameTeaCheers';

export const STAGE3D_BANTER_POOLS: Readonly<Record<Stage3DBanterPoolKey, readonly DialogueLine[]>> = {
  peakEntered: [
    {
      id: 'pk_enter_1',
      speaker: 'bram',
      text: 'Teapot Peak! Clean the Wool Windmills to blow the summit mist clear off Sunday Roast 2.0!',
    },
    {
      id: 'pk_enter_2',
      speaker: 'pip',
      text: 'Royal Crust detected up ahead. Grow Star-Rhubarb for the Rainbow Prism Sprayer!',
    },
  ],
  royalCrustHint: [
    {
      id: 'rcrust_1',
      speaker: 'pip',
      text: 'Iridescent Royal Crust! Only the Rainbow Prism Sprayer melts that gilded gravy glaze.',
    },
    {
      id: 'rcrust_2',
      speaker: 'bram',
      text: 'Ooh, gilded Royal Crust! Craft my Quantum Polychromatic Finisher at the Workbench!',
    },
  ],
  galeBellowsFixed: [
    {
      id: 'gale_1',
      speaker: 'bram',
      text: 'Gale-Bellows Dryer humming! A warm highland breeze on demand — pure generative meteorology!',
    },
    {
      id: 'gale_2',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
  ],
  prismSprayerFixed: [
    {
      id: 'prism_1',
      speaker: 'pip',
      text: 'Rainbow Prism Sprayer online! Every grime type on Bramblewick melts in one pastel sweep.',
    },
    {
      id: 'prism_2',
      speaker: 'bram',
      text: 'Look at those rainbows! Sunday Roast 2.0 doesn’t stand a chance — and neither does our washing-up!',
    },
  ],
  peakMistCleared: [
    {
      id: 'mist_1',
      speaker: 'pip',
      text: 'Wool Windmills turning! The summit fog is clearing — Sunday Roast 2.0 is right ahead!',
    },
  ],
  peakCablecarShortcut: [
    {
      id: 'cable_1',
      speaker: 'pip',
      text: 'Mountain Cable-Car spotless! Breezy shortcut straight down to Bramblewick Farmyard open.',
    },
  ],
  peakCreatureRescued: [
    {
      id: 'pcreat_1',
      speaker: 'bram',
      text: 'Look at that highland critter bounding home! Our meadow is full of happy neighbours!',
    },
    {
      id: 'pcreat_2',
      speaker: 'pip',
      text: 'Highland wildlife safely relocated to Bramblewick Farmyard. Cosiness levels off the chart.',
    },
  ],
  climaxPhaseDone: [
    {
      id: 'climax_p1',
      speaker: 'bram',
      text: 'You’ve got it on the run, love! Look how gleaming that copper cauldron is underneath!',
    },
    {
      id: 'climax_p2',
      speaker: 'pip',
      text: 'Gravy pressure dropping fast! Keep sweeping with that Rainbow Prism Sprayer!',
    },
  ],
  climaxCleaned: [
    {
      id: 'climax_done_1',
      speaker: 'bram',
      text: 'You did it!! Come home to the Kitchen, love — I want to cook you one proper dinner by hand!',
    },
    {
      id: 'climax_done_2',
      speaker: 'pip',
      text: 'Sunday Roast 2.0 safely retired. Return to Farmhouse Kitchen whenever you are ready!',
    },
  ],
  shrineWindsDone: [
    {
      id: 'sh10_1',
      speaker: 'pip',
      text: 'Four alpine winds singing in tune! Golden Kettle Charm #10 earned.',
    },
  ],
  shrinePrismDone: [
    {
      id: 'sh11_1',
      speaker: 'bram',
      text: 'Rainbow glass glowing across the peak! Charm #11 clinking on Gran’s pack!',
    },
  ],
  shrineGrandKettleDone: [
    {
      id: 'sh12_1',
      speaker: 'pip',
      text: "All twelve Golden Kettle Charms! Gran's Master Shine unlocked — golden rainbows forever!",
    },
  ],
  postGameTeaCheers: [
    {
      id: 'cheers_1',
      speaker: 'bram',
      text: `Cheers, love! ${herCup.name} for you, ${hisCup.shortLabel} for me — nailed it!`,
    },
    {
      id: 'cheers_2',
      speaker: 'pip',
      text: 'Correct mug alignment sustained. Zero parameters. Ten out of ten.',
    },
  ],
} as const;
