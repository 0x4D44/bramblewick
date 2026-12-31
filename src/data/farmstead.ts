import type { FarmBedState, WashableSurfaceDefinition, ZoneId } from '../core/types';
import { KITCHEN_SURFACES, type DialogueLine } from './kitchen';
import { PERSONAL_DETAILS } from './personal';

/**
 * ============================================================================
 * BRAMBLEWICK — Stage 2 Farmstead Yard & Shrine of the Turning Wheel Catalog
 * ============================================================================
 * 8 washable surfaces in `farmstead_yard` + 4 in `shrine_turning_wheel`
 * (combined with 12 in `kitchen` = 24 total Stage 2 washable surfaces),
 * 4 garden raised beds, and short warm Bram & Pip banter pools.
 * ============================================================================
 */

export const FARMSTEAD_YARD_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'yard:porch_steps',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'Cottage Porch & Flagstones',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'stone',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'yard:bed_nw',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'North-West Raised Bed',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'fizzberry',
    unlocksFarmBedId: 'bed:garden_nw',
    weight: 1.0,
  },
  {
    surfaceId: 'yard:bed_ne',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'North-East Raised Bed',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'honey_turnip',
    unlocksFarmBedId: 'bed:garden_ne',
    weight: 1.0,
  },
  {
    surfaceId: 'yard:bed_sw',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'South-West Raised Bed',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    unlocksFarmBedId: 'bed:garden_sw',
    weight: 1.0,
  },
  {
    surfaceId: 'yard:bed_se',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'South-East Raised Bed',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    unlocksFarmBedId: 'bed:garden_se',
    weight: 1.0,
  },
  {
    surfaceId: 'yard:outdoor_workbench',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: "Bram's Outdoor Workbench",
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 25,
    cogReward: 1,
    weight: 1.3,
  },
  {
    surfaceId: 'yard:duck_pond_rim',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'Stone Duck Pond Rim',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'stone',
    dewReward: 25,
    cogReward: 1,
    weight: 1.3,
  },
  {
    surfaceId: 'yard:orchard_gate',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    displayName: 'Glazed Orchard Gate',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 35,
    cogReward: 1,
    unlocksShortcutId: 'orchard_gate',
    weight: 1.6,
  },
] as const;

export const SHRINE_TURNING_WHEEL_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine1:wheel_west',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_turning_wheel',
    displayName: 'West Timber Waterwheel',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine1:wheel_center',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_turning_wheel',
    displayName: 'Central Glazed Waterwheel',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 25,
    cogReward: 0,
    weight: 1.4,
  },
  {
    surfaceId: 'shrine1:wheel_east',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_turning_wheel',
    displayName: 'East Timber Waterwheel',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine1:sluice_arch',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_turning_wheel',
    displayName: 'Sluiceway Arch & Pedestal',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'stone',
    dewReward: 30,
    cogReward: 1,
    weight: 1.5,
  },
] as const;

export const STAGE2_ALL_SURFACES: readonly WashableSurfaceDefinition[] = [
  ...KITCHEN_SURFACES,
  ...FARMSTEAD_YARD_SURFACES,
  ...SHRINE_TURNING_WHEEL_SURFACES,
] as const;

export const STAGE2_SURFACE_MAP: ReadonlyMap<string, WashableSurfaceDefinition> = new Map(
  STAGE2_ALL_SURFACES.map((s) => [s.surfaceId, s]),
);

export const STAGE2_ZONE_LABELS: Readonly<Partial<Record<ZoneId, string>>> = {
  kitchen: 'Farmhouse Kitchen',
  farmstead_yard: 'Bramblewick Farmyard',
  shrine_turning_wheel: 'Shrine of the Turning Wheel',
  sunmallow_orchard: 'Sunmallow Orchard',
  shrine_foam_bridge: 'Shrine of the Foam Bridge',
  shrine_three_kettles: 'Shrine of the Three Kettles',
  pebblecove_harbour: 'Pebblecove Harbour',
  mossglass_greenhouse: 'Mossglass Greenhouse',
  teapot_peak: 'Teapot Peak',
};

export const INITIAL_STAGE2_FARM_BEDS: readonly FarmBedState[] = [
  { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: false, cropId: null, growth: 0, wateredBoostSec: 0 },
  { bedId: 'bed:garden_ne', regionId: 'farmstead', unlocked: false, cropId: null, growth: 0, wateredBoostSec: 0 },
  { bedId: 'bed:garden_sw', regionId: 'farmstead', unlocked: false, cropId: null, growth: 0, wateredBoostSec: 0 },
  { bedId: 'bed:garden_se', regionId: 'farmstead', unlocked: false, cropId: null, growth: 0, wateredBoostSec: 0 },
] as const;

const { aiCatchphrase } = PERSONAL_DETAILS;

export type Stage2BanterPoolKey =
  | 'yardEntered'
  | 'bedUnlocked'
  | 'cropHarvested'
  | 'sudsCannonFixed'
  | 'stickyGlazeHint'
  | 'barnabyRescued'
  | 'barnabyPetted'
  | 'terribleMeal'
  | 'spruceUp'
  | 'orchardGateOpened'
  | 'shrineWheelDone';

export const STAGE2_BANTER_POOLS: Readonly<Record<Stage2BanterPoolKey, readonly DialogueLine[]>> = {
  yardEntered: [
    {
      id: 'yard_1',
      speaker: 'bram',
      text: 'Fresh air! That bouncy gravy cloud by the porch might be one of our sheep!',
    },
    {
      id: 'yard_2',
      speaker: 'pip',
      text: 'Garden beds ahead. Wash the terracotta soil clean and we can grow gadget fuel.',
    },
  ],
  bedUnlocked: [
    {
      id: 'bed_1',
      speaker: 'pip',
      text: 'Fertile soil reclaimed! Plant seeds any time — zero deadlines, zero wilting.',
    },
    {
      id: 'bed_2',
      speaker: 'bram',
      text: 'Give planted beds a quick splash with your washer — they love a warm shower!',
    },
  ],
  cropHarvested: [
    {
      id: 'harv_1',
      speaker: 'bram',
      text: 'Plump harvest! Bring those to the Workbench — or let me cook you an AI delicacy!',
    },
    {
      id: 'harv_2',
      speaker: 'pip',
      text: 'Excellent produce. Please use at least half for gadgets before Bram starts plating.',
    },
    {
      id: 'harv_3',
      speaker: 'maren',
      text: aiCatchphrase.variants[2] ?? aiCatchphrase.primaryLine,
    },
  ],
  sudsCannonFixed: [
    {
      id: 'suds_1',
      speaker: 'bram',
      text: 'My Algorithmic Bubble Cloud works! ...Well, once you tightened both brass bolts.',
    },
    {
      id: 'suds_2',
      speaker: 'pip',
      text: 'Suds Cannon online! Sticky Glaze on the Orchard Gate stands no chance now.',
    },
  ],
  stickyGlazeHint: [
    {
      id: 'glaze_1',
      speaker: 'pip',
      text: 'That amber sheen is Sticky Glaze — plain water bounces right off. Try foamy Suds!',
    },
    {
      id: 'glaze_2',
      speaker: 'bram',
      text: 'Ooh, caramelised Sticky Glaze! My Suds Cannon at the Workbench will melt that!',
    },
  ],
  barnabyRescued: [
    {
      id: 'lamb_1',
      speaker: 'bram',
      text: 'Barnaby!! Good gracious, I thought that puffball was a runaway Yorkshire pudding!',
    },
    {
      id: 'lamb_2',
      speaker: 'pip',
      text: 'One spotless lamb returned to the meadow. He dropped Fizzberry seeds as thanks!',
    },
  ],
  barnabyPetted: [
    {
      id: 'pet_1',
      speaker: 'pip',
      text: 'Barnaby approves. Wool fluffiness reading: 100%.',
    },
    {
      id: 'pet_2',
      speaker: 'bram',
      text: 'Look at him bounce! You always were the farm’s favourite person, love.',
    },
  ],
  terribleMeal: [
    {
      id: 'meal_1',
      speaker: 'bram',
      text: 'Trained on four hundred cookbooks! Don’t mind the gentle humming, that means flavour!',
    },
    {
      id: 'meal_2',
      speaker: 'pip',
      text: 'Alarming presentation, inexplicably helpful side-effects. Pairs nicely with a cuppa.',
    },
    {
      id: 'meal_3',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
  ],
  spruceUp: [
    {
      id: 'spruce_1',
      speaker: 'bram',
      text: 'Oh, look how cosy the cottage looks! Worth every drop of Sparkle Dew!',
    },
    {
      id: 'spruce_2',
      speaker: 'pip',
      text: 'Home aesthetic rating upgraded to "storybook postcard."',
    },
  ],
  orchardGateOpened: [
    {
      id: 'gate_1',
      speaker: 'pip',
      text: 'Orchard Gate unlocked! The Shrine of the Turning Wheel lies just through the arch.',
    },
    {
      id: 'gate_2',
      speaker: 'bram',
      text: 'The gate gleams! Mind the glazed waterwheel inside — Suds will spin it right up!',
    },
  ],
  shrineWheelDone: [
    {
      id: 'shrine_1',
      speaker: 'pip',
      text: 'All three waterwheels turning smoothly — Golden Kettle Charm earned! Zero stress.',
    },
    {
      id: 'shrine_2',
      speaker: 'bram',
      text: 'Look at that Golden Kettle Charm clinking on Gran’s pack! Wait till we see the orchard!',
    },
  ],
} as const;
