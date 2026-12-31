import type { FarmBedState, WashableSurfaceDefinition } from '../core/types';
import { INITIAL_STAGE3B_FARM_BEDS, STAGE3B_ALL_SURFACES } from './harbour';
import type { DialogueLine } from './kitchen';
import { PERSONAL_DETAILS } from './personal';

/**
 * ============================================================================
 * BRAMBLEWICK — Stage 3C Region 3: Mossglass Greenhouse & Briar Woods Catalog
 * ============================================================================
 * 11 washable surfaces in `mossglass_greenhouse` + 3 in `shrine_steamed_glass`
 * + 3 in `shrine_whirling_brush` + 3 in `shrine_lantern_grove`
 * = 20 new Stage 3C surfaces (79 total across Stage 1-3C!).
 * ============================================================================
 */

export const MOSSGLASS_GREENHOUSE_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'greenhouse:fern_pavilion',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Fern Tea Pavilion',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 35,
    cogReward: 1,
    seedReward: 'sun_ginger',
    weight: 1.5,
  },
  {
    surfaceId: 'greenhouse:grand_dome',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Grand Glasshouse Dome',
    maskTier: 'hero',
    grimeType: 'taffy_vine',
    material: 'ceramic',
    dewReward: 55,
    cogReward: 2,
    seedReward: 'velvet_plum',
    weight: 2.2,
  },
  {
    surfaceId: 'greenhouse:clockwork_apiary',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Clockwork Apiary',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'copper',
    dewReward: 40,
    cogReward: 1,
    seedReward: 'glow_chamomile',
    weight: 1.6,
  },
  {
    surfaceId: 'greenhouse:canopy_ropeway',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Canopy Rope-Way Tower',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'wood',
    dewReward: 40,
    cogReward: 1,
    unlocksShortcutId: 'greenhouse_canopy_shortcut',
    weight: 1.6,
  },
  {
    surfaceId: 'greenhouse:gravy_geyser',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Bubbling Gravy-Geyser Basin',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'stone',
    dewReward: 35,
    cogReward: 1,
    weight: 1.5,
  },
  {
    surfaceId: 'greenhouse:bed_east',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Glasshouse Exotic Bed (East)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'sun_ginger',
    unlocksFarmBedId: 'bed:greenhouse_east',
    weight: 1.0,
  },
  {
    surfaceId: 'greenhouse:bed_west',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Glasshouse Exotic Bed (West)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'glow_chamomile',
    unlocksFarmBedId: 'bed:greenhouse_west',
    weight: 1.0,
  },
  {
    surfaceId: 'greenhouse:curio_skylight',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Pressed-Fern Curio Cup',
    maskTier: 'small',
    grimeType: 'taffy_vine',
    material: 'ceramic',
    dewReward: 25,
    cogReward: 0,
    unlocksCurioId: 'curio:greenhouse_fern',
    weight: 0.7,
  },
  {
    surfaceId: 'greenhouse:curio_lantern',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Glowing Chamomile Curio Cup',
    maskTier: 'small',
    grimeType: 'sticky_glaze',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:greenhouse_lantern',
    weight: 0.7,
  },
  {
    surfaceId: 'greenhouse:curio_birch',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Birch-Bark Curio Cup',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:greenhouse_birch',
    weight: 0.7,
  },
  {
    surfaceId: 'greenhouse:briar_bench',
    regionId: 'mossglass_greenhouse',
    zoneId: 'mossglass_greenhouse',
    displayName: 'Mossy Briar Garden Bench',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 0.9,
  },
] as const;

export const SHRINE_STEAMED_GLASS_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine7:shutter_west',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_steamed_glass',
    displayName: 'West Botanical Skylight Shutter',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'ceramic',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine7:shutter_east',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_steamed_glass',
    displayName: 'East Botanical Skylight Shutter',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'ceramic',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine7:prism_pedestal',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_steamed_glass',
    displayName: 'Crystal Sunbeam Prism Pedestal',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'ceramic',
    dewReward: 35,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const SHRINE_WHIRLING_BRUSH_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine8:mosaic_outer',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_whirling_brush',
    displayName: 'Outer Mossy Mosaic Ring',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine8:mosaic_middle',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_whirling_brush',
    displayName: 'Middle Ceramic Turntable Ring',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine8:mosaic_center',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_whirling_brush',
    displayName: 'Center Brass Whisk Medallion',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 35,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const SHRINE_LANTERN_GROVE_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine9:geyser_north',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_lantern_grove',
    displayName: 'North Lantern Geyser Spring',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine9:geyser_south',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_lantern_grove',
    displayName: 'South Lantern Geyser Spring',
    maskTier: 'medium',
    grimeType: 'taffy_vine',
    material: 'stone',
    dewReward: 25,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine9:lantern_arch',
    regionId: 'mossglass_greenhouse',
    zoneId: 'shrine_lantern_grove',
    displayName: 'Glowing Fern-Lantern Arch',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'copper',
    dewReward: 35,
    cogReward: 1,
    weight: 1.5,
  },
] as const;

export const GREENHOUSE_HERO_LANDMARK_IDS: readonly string[] = [
  'greenhouse:fern_pavilion',
  'greenhouse:grand_dome',
  'greenhouse:clockwork_apiary',
  'greenhouse:canopy_ropeway',
] as const;

export const INITIAL_STAGE3C_FARM_BEDS: readonly FarmBedState[] = [
  ...INITIAL_STAGE3B_FARM_BEDS,
  {
    bedId: 'bed:greenhouse_east',
    regionId: 'mossglass_greenhouse',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
  {
    bedId: 'bed:greenhouse_west',
    regionId: 'mossglass_greenhouse',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
] as const;

export const STAGE3C_ALL_SURFACES: readonly WashableSurfaceDefinition[] = [
  ...STAGE3B_ALL_SURFACES,
  ...MOSSGLASS_GREENHOUSE_SURFACES,
  ...SHRINE_STEAMED_GLASS_SURFACES,
  ...SHRINE_WHIRLING_BRUSH_SURFACES,
  ...SHRINE_LANTERN_GROVE_SURFACES,
] as const;

export const STAGE3C_SURFACE_MAP: ReadonlyMap<string, WashableSurfaceDefinition> = new Map(
  STAGE3C_ALL_SURFACES.map((s) => [s.surfaceId, s]),
);

const { aiCatchphrase, infamousDisaster } = PERSONAL_DETAILS;

export type Stage3CBanterPoolKey =
  | 'greenhouseEntered'
  | 'taffyVineHint'
  | 'steamWandFixed'
  | 'whiskSpinnerFixed'
  | 'pipConfession'
  | 'canopyShortcut'
  | 'greenhouseCreatureRescued'
  | 'shrineSteamedDone'
  | 'shrineWhiskDone'
  | 'shrineLanternDone'
  | 'greenhouseRestored';

export const STAGE3C_BANTER_POOLS: Readonly<Record<Stage3CBanterPoolKey, readonly DialogueLine[]>> = {
  greenhouseEntered: [
    {
      id: 'gh_enter_1',
      speaker: 'bram',
      text: 'Mossglass Greenhouse! Warm air turned the gravy into Taffy-Vines — Sun-Ginger steam melts it!',
    },
    {
      id: 'gh_enter_2',
      speaker: 'pip',
      text: 'Clean the Fern Pavilion and exotic beds first to grow Sun-Ginger for the Steam Wand.',
    },
  ],
  taffyVineHint: [
    {
      id: 'taffy_1',
      speaker: 'pip',
      text: 'Those elastic glossy tendrils are Taffy-Vines. The Sun-Steam Kettle Wand melts them gently!',
    },
    {
      id: 'taffy_2',
      speaker: 'bram',
      text: 'Stretchy berry-gravy taffy! Fix my Thermodynamic Deep-Sauté Wand at the Workbench!',
    },
  ],
  steamWandFixed: [
    {
      id: 'steam_1',
      speaker: 'bram',
      text: 'Sun-Steam Kettle Wand smells like ginger biscuits! Honestly, my finest AI thermodynamics!',
    },
    {
      id: 'steam_2',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
  ],
  whiskSpinnerFixed: [
    {
      id: 'whisk_1',
      speaker: 'pip',
      text: 'Pip-Beacon Whisk Spinner online! Huge glowing chamomile suds rings — pure floor bliss.',
    },
    {
      id: 'whisk_2',
      speaker: 'bram',
      text: `Look at it whirl! Almost makes up for ${infamousDisaster.name}, eh love?`,
    },
  ],
  pipConfession: [
    {
      id: 'confess_1',
      speaker: 'pip',
      text: "He trained Roast 2.0 on 400 cookbooks and one recipe card of yours — I let him turn 'warmth' up till the gasket blew.",
    },
    {
      id: 'confess_2',
      speaker: 'pip',
      text: 'Between us, Maren: his algorithms are dreadful, but his heart is calibrated rather nicely.',
    },
  ],
  canopyShortcut: [
    {
      id: 'canopy_1',
      speaker: 'pip',
      text: 'Canopy Rope-Way clear! Direct breezy shortcut back to the Orchard and Farmstead.',
    },
  ],
  greenhouseCreatureRescued: [
    {
      id: 'gcreat_1',
      speaker: 'bram',
      text: 'Another woodland friend spotless and trotting home! Our farm is a proper storybook now!',
    },
    {
      id: 'gcreat_2',
      speaker: 'pip',
      text: 'Woodland fauna relocated to Bramblewick Farmyard. Cuteness metrics exceeding sensors.',
    },
  ],
  shrineSteamedDone: [
    {
      id: 'sh7_1',
      speaker: 'pip',
      text: 'Skylights clear and sunbeams prism-aligned! Golden Kettle Charm #7 earned.',
    },
  ],
  shrineWhiskDone: [
    {
      id: 'sh8_1',
      speaker: 'bram',
      text: 'Those concentric mosaics shine like fresh glaze! Charm #8 clinking on your pack!',
    },
  ],
  shrineLanternDone: [
    {
      id: 'sh9_1',
      speaker: 'pip',
      text: 'Nine Golden Kettle Charms! Gentle Glow unlocked — I will softly highlight smudges at 88%!',
    },
  ],
  greenhouseRestored: [
    {
      id: 'grest_1',
      speaker: 'bram',
      text: 'Butterflies are back under the Grand Dome! Look up — the trail to Teapot Peak is clear!',
    },
    {
      id: 'grest_2',
      speaker: 'pip',
      text: 'Region 3 restored. Only Teapot Peak and Sunday Roast 2.0’s summit cloud remain ahead.',
    },
  ],
} as const;
