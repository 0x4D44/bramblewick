import type { FarmBedState, WashableSurfaceDefinition } from '../core/types';
import type { DialogueLine } from './kitchen';
import { INITIAL_STAGE3A_FARM_BEDS, STAGE3A_ALL_SURFACES } from './orchard';
import { PERSONAL_DETAILS } from './personal';

/**
 * ============================================================================
 * BRAMBLEWICK — Stage 3B Region 2: Pebblecove Harbour & Tidepools Catalog
 * ============================================================================
 * 10 washable surfaces in `pebblecove_harbour` + 3 in `shrine_cracked_shell`
 * + 3 in `shrine_harbour_rooftops` + 3 in `shrine_singing_bell`
 * = 19 new Stage 3B surfaces (59 total across Stage 1-3B!).
 * ============================================================================
 */

export const PEBBLECOVE_HARBOUR_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'harbour:boathouse',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Striped Coastal Boathouse',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 35,
    cogReward: 1,
    seedReward: 'snap_pea',
    weight: 1.5,
  },
  {
    surfaceId: 'harbour:tidal_clocktower',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Tidal Clocktower',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 40,
    cogReward: 1,
    weight: 1.6,
  },
  {
    surfaceId: 'harbour:conservatory',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Sea-Glass Conservatory',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'ceramic',
    dewReward: 40,
    cogReward: 1,
    seedReward: 'puff_kelp',
    weight: 1.6,
  },
  {
    surfaceId: 'harbour:lighthouse',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Pebblecove Lighthouse',
    maskTier: 'hero',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 50,
    cogReward: 2,
    seedReward: 'salt_fig',
    weight: 2.2,
  },
  {
    surfaceId: 'harbour:cliff_steps',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Coastal Cliff Steps',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 35,
    cogReward: 1,
    unlocksShortcutId: 'harbour_cliff_shortcut',
    weight: 1.5,
  },
  {
    surfaceId: 'harbour:bed_north',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Conservatory Sand-Bed (North)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'snap_pea',
    unlocksFarmBedId: 'bed:harbour_north',
    weight: 1.0,
  },
  {
    surfaceId: 'harbour:bed_south',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Conservatory Sand-Bed (South)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'puff_kelp',
    unlocksFarmBedId: 'bed:harbour_south',
    weight: 1.0,
  },
  {
    surfaceId: 'harbour:curio_pier',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Sea-Glass Scallop Curio Cup',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:harbour_seashell',
    weight: 0.7,
  },
  {
    surfaceId: 'harbour:curio_lighthouse',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Striped Lighthouse Curio Cup',
    maskTier: 'small',
    grimeType: 'baked_crust',
    material: 'ceramic',
    dewReward: 25,
    cogReward: 0,
    unlocksCurioId: 'curio:harbour_beacon',
    weight: 0.7,
  },
  {
    surfaceId: 'harbour:curio_tidepool',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    displayName: 'Coral Tidepool Curio Cup',
    maskTier: 'small',
    grimeType: 'sticky_glaze',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:harbour_coral',
    weight: 0.7,
  },
] as const;

export const SHRINE_CRACKED_SHELL_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine4:weight_west',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_cracked_shell',
    displayName: 'West Pier Counterweight',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine4:weight_east',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_cracked_shell',
    displayName: 'East Pier Counterweight',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine4:drawbridge_latch',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_cracked_shell',
    displayName: 'Tidepool Drawbridge Latch',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'copper',
    dewReward: 30,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const SHRINE_HARBOUR_ROOFTOPS_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine5:chime_low',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_harbour_rooftops',
    displayName: 'Lower Buoy Wind-Chime',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'copper',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine5:chime_mid',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_harbour_rooftops',
    displayName: 'Mid-Deck Seafoam Chime',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'copper',
    dewReward: 25,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine5:chime_high',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_harbour_rooftops',
    displayName: 'Rooftop Seaglass Chime',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'copper',
    dewReward: 30,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const SHRINE_SINGING_BELL_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine6:tower_base',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_singing_bell',
    displayName: 'Model Lighthouse Base',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine6:tower_balcony',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_singing_bell',
    displayName: 'Lantern Gallery Rail',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 25,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine6:brass_fogbell',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_singing_bell',
    displayName: 'Brass Fog-Bell Clapper',
    maskTier: 'medium',
    grimeType: 'baked_crust',
    material: 'copper',
    dewReward: 35,
    cogReward: 1,
    weight: 1.5,
  },
] as const;

export const HARBOUR_HERO_LANDMARK_IDS: readonly string[] = [
  'harbour:boathouse',
  'harbour:tidal_clocktower',
  'harbour:conservatory',
  'harbour:lighthouse',
] as const;

export const INITIAL_STAGE3B_FARM_BEDS: readonly FarmBedState[] = [
  ...INITIAL_STAGE3A_FARM_BEDS,
  {
    bedId: 'bed:harbour_north',
    regionId: 'pebblecove_harbour',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
  {
    bedId: 'bed:harbour_south',
    regionId: 'pebblecove_harbour',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
] as const;

export const STAGE3B_ALL_SURFACES: readonly WashableSurfaceDefinition[] = [
  ...STAGE3A_ALL_SURFACES,
  ...PEBBLECOVE_HARBOUR_SURFACES,
  ...SHRINE_CRACKED_SHELL_SURFACES,
  ...SHRINE_HARBOUR_ROOFTOPS_SURFACES,
  ...SHRINE_SINGING_BELL_SURFACES,
] as const;

export const STAGE3B_SURFACE_MAP: ReadonlyMap<string, WashableSurfaceDefinition> = new Map(
  STAGE3B_ALL_SURFACES.map((s) => [s.surfaceId, s]),
);

const { aiCatchphrase } = PERSONAL_DETAILS;

export type Stage3BBanterPoolKey =
  | 'harbourEntered'
  | 'bakedCrustHint'
  | 'pressureLanceFixed'
  | 'kettleHopperFixed'
  | 'harbourNotebookFound'
  | 'harbourCliffShortcut'
  | 'harbourCreatureRescued'
  | 'shrineCrackedDone'
  | 'shrineRooftopsDone'
  | 'shrineBellDone'
  | 'harbourRestored';

export const STAGE3B_BANTER_POOLS: Readonly<Record<Stage3BBanterPoolKey, readonly DialogueLine[]>> = {
  harbourEntered: [
    {
      id: 'harb_enter_1',
      speaker: 'bram',
      text: 'Pebblecove Harbour! The sea sun baked that gravy into hard crust — Snap-Peas will help!',
    },
    {
      id: 'harb_enter_2',
      speaker: 'pip',
      text: 'Start with the Boathouse and coastal beds to grow Snap-Peas for the Pressure Lance.',
    },
  ],
  bakedCrustHint: [
    {
      id: 'crust_1',
      speaker: 'pip',
      text: 'That cracked dark toffee is Baked Crust. The Pea-Shot Pressure Lance shatters it cleanly!',
    },
    {
      id: 'crust_2',
      speaker: 'bram',
      text: 'Classic sun-cured gravy crust! Fix my High-Velocity Neural Jet at the Workbench!',
    },
  ],
  pressureLanceFixed: [
    {
      id: 'lance_1',
      speaker: 'bram',
      text: 'Pea-Shot Pressure Lance online! Look how crisp that jet is — told you AI had legs!',
    },
    {
      id: 'lance_2',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
  ],
  kettleHopperFixed: [
    {
      id: 'hop_1',
      speaker: 'bram',
      text: 'Predictive Verticality Engine ready! Just a cosy steam puff — completely sofa-safe!',
    },
    {
      id: 'hop_2',
      speaker: 'pip',
      text: 'Kettle-Jet Hopper calibrated. One gentle hop will carry you right onto harbour rooftops.',
    },
  ],
  harbourNotebookFound: [
    {
      id: 'note_hb_1',
      speaker: 'pip',
      text: 'Bram’s lighthouse notebook... he stayed up three nights trying to cook you an anniversary feast.',
    },
    {
      id: 'note_hb_2',
      speaker: 'bram',
      text: 'Aw, you found my sketches! I just wanted to give you one evening off, love.',
    },
  ],
  harbourCliffShortcut: [
    {
      id: 'cliff_1',
      speaker: 'pip',
      text: 'Coastal Cliff Steps spotless! Direct shortcut back to Bramblewick Farmyard open.',
    },
  ],
  harbourCreatureRescued: [
    {
      id: 'hcreat_1',
      speaker: 'bram',
      text: 'Another spotless harbour friend heading straight for our duck pond!',
    },
    {
      id: 'hcreat_2',
      speaker: 'pip',
      text: 'Coastal wildlife safely relocated to Bramblewick Farmyard. Pond liveliness rising.',
    },
  ],
  shrineCrackedDone: [
    {
      id: 'sh4_1',
      speaker: 'pip',
      text: 'Counterweights clear and drawbridge down! Golden Kettle Charm #4 earned.',
    },
  ],
  shrineRooftopsDone: [
    {
      id: 'sh5_1',
      speaker: 'bram',
      text: 'Did you see yourself gliding over those sea-chimes? Pure poetry, love!',
    },
  ],
  shrineBellDone: [
    {
      id: 'sh6_1',
      speaker: 'pip',
      text: 'Fog-bell ringing clear! Six charms on Gran’s pack — Sunny Reservoir (+50% buff length) active!',
    },
  ],
  harbourRestored: [
    {
      id: 'hrest_1',
      speaker: 'bram',
      text: 'Look at that lighthouse beam sweeping the bay! Pebblecove looks brand new!',
    },
    {
      id: 'hrest_2',
      speaker: 'pip',
      text: 'Region 2 restored. The warm fern scent from Mossglass Greenhouse lies just inland.',
    },
  ],
} as const;
