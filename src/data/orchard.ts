import type { FarmBedState, KnownZoneId, WashableSurfaceDefinition } from '../core/types';
import {
  FARMSTEAD_YARD_SURFACES,
  INITIAL_STAGE2_FARM_BEDS,
  SHRINE_TURNING_WHEEL_SURFACES,
} from './farmstead';
import { KITCHEN_SURFACES, type DialogueLine } from './kitchen';
import { PERSONAL_DETAILS } from './personal';

/**
 * ============================================================================
 * BRAMBLEWICK — Stage 3A Region 1: Sunmallow Orchard & Millstream Catalog
 * ============================================================================
 * 10 washable surfaces in `sunmallow_orchard` + 3 in `shrine_foam_bridge`
 * + 3 in `shrine_three_kettles` = 16 new Stage 3A surfaces (40 total!).
 * ============================================================================
 */

export const SUNMALLOW_ORCHARD_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'orchard:waterwheel_mill',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Sunmallow Waterwheel Mill',
    maskTier: 'hero',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 40,
    cogReward: 2,
    weight: 2.0,
  },
  {
    surfaceId: 'orchard:cider_press',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Old Apple Cider Press',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 35,
    cogReward: 1,
    weight: 1.5,
  },
  {
    surfaceId: 'orchard:honeybee_pergola',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Honeybee Pergola',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 35,
    cogReward: 1,
    seedReward: 'cloud_mint',
    weight: 1.5,
  },
  {
    surfaceId: 'orchard:old_stone_bridge',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Old Stone Bridge',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'stone',
    dewReward: 35,
    cogReward: 1,
    unlocksShortcutId: 'orchard_bridge_shortcut',
    weight: 1.6,
  },
  {
    surfaceId: 'orchard:bed_west',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Orchard Terrace Bed (West)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    seedReward: 'cloud_mint',
    unlocksFarmBedId: 'bed:orchard_west',
    weight: 1.0,
  },
  {
    surfaceId: 'orchard:bed_east',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Orchard Terrace Bed (East)',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 15,
    cogReward: 0,
    unlocksFarmBedId: 'bed:orchard_east',
    weight: 1.0,
  },
  {
    surfaceId: 'orchard:picnic_gazebo',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Lavender Picnic Gazebo',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 30,
    cogReward: 1,
    weight: 1.4,
  },
  {
    surfaceId: 'orchard:curio_waterfall',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Apple-Blossom Curio Cup',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:orchard_blossom',
    weight: 0.7,
  },
  {
    surfaceId: 'orchard:curio_millwall',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Honeycomb Curio Cup',
    maskTier: 'small',
    grimeType: 'sticky_glaze',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:orchard_honeycomb',
    weight: 0.7,
  },
  {
    surfaceId: 'orchard:curio_arbour',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    displayName: 'Pressed-Lavender Curio Cup',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    unlocksCurioId: 'curio:orchard_lavender',
    weight: 0.7,
  },
] as const;

export const SHRINE_FOAM_BRIDGE_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine2:buoy_west',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_foam_bridge',
    displayName: 'West Cork Pontoon Buoy',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine2:buoy_east',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_foam_bridge',
    displayName: 'East Cork Pontoon Buoy',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine2:foam_chimes',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_foam_bridge',
    displayName: 'Hanging Brass Foam Chimes',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'copper',
    dewReward: 30,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const SHRINE_THREE_KETTLES_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'shrine3:kettle_low',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_three_kettles',
    displayName: 'Copper Bass Kettle Valve',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'copper',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'shrine3:kettle_mid',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_three_kettles',
    displayName: 'Copper Alto Glazed Kettle',
    maskTier: 'medium',
    grimeType: 'sticky_glaze',
    material: 'copper',
    dewReward: 25,
    cogReward: 0,
    weight: 1.3,
  },
  {
    surfaceId: 'shrine3:kettle_high',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_three_kettles',
    displayName: 'Copper Soprano Tipping Kettle',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'copper',
    dewReward: 30,
    cogReward: 1,
    weight: 1.4,
  },
] as const;

export const ORCHARD_HERO_LANDMARK_IDS: readonly string[] = [
  'orchard:waterwheel_mill',
  'orchard:cider_press',
  'orchard:honeybee_pergola',
  'orchard:old_stone_bridge',
] as const;

export const INITIAL_STAGE3A_FARM_BEDS: readonly FarmBedState[] = [
  ...INITIAL_STAGE2_FARM_BEDS,
  {
    bedId: 'bed:orchard_west',
    regionId: 'sunmallow_orchard',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
  {
    bedId: 'bed:orchard_east',
    regionId: 'sunmallow_orchard',
    unlocked: false,
    cropId: null,
    growth: 0,
    wateredBoostSec: 0,
  },
] as const;

export const STAGE3A_ALL_SURFACES: readonly WashableSurfaceDefinition[] = [
  ...KITCHEN_SURFACES,
  ...FARMSTEAD_YARD_SURFACES,
  ...SHRINE_TURNING_WHEEL_SURFACES,
  ...SUNMALLOW_ORCHARD_SURFACES,
  ...SHRINE_FOAM_BRIDGE_SURFACES,
  ...SHRINE_THREE_KETTLES_SURFACES,
] as const;

export const STAGE3A_SURFACE_MAP: ReadonlyMap<string, WashableSurfaceDefinition> = new Map(
  STAGE3A_ALL_SURFACES.map((s) => [s.surfaceId, s]),
);

export const ALL_ZONE_LABELS: Readonly<Record<KnownZoneId, string>> = {
  kitchen: 'Farmhouse Kitchen',
  farmstead_yard: 'Bramblewick Farmyard',
  shrine_turning_wheel: 'Shrine of the Turning Wheel',
  sunmallow_orchard: 'Sunmallow Orchard',
  shrine_foam_bridge: 'Shrine of the Foam Bridge',
  shrine_three_kettles: 'Shrine of the Three Kettles',
  pebblecove_harbour: 'Pebblecove Harbour',
  shrine_cracked_shell: 'Shrine of the Cracked Shell',
  shrine_harbour_rooftops: 'Shrine of the Harbour Rooftops',
  shrine_singing_bell: 'Shrine of the Singing Bell',
  mossglass_greenhouse: 'Mossglass Greenhouse',
  shrine_steamed_glass: 'Shrine of the Steamed Glass',
  shrine_whirling_brush: 'Shrine of the Whirling Brush',
  shrine_lantern_grove: 'Shrine of the Lantern Grove',
  teapot_peak: 'Teapot Peak',
  shrine_four_winds: 'Shrine of the Four Winds',
  shrine_prism_arch: 'Shrine of the Prism Arch',
  shrine_grand_kettle: 'Shrine of the Grand Kettle',
};

const { aiCatchphrase } = PERSONAL_DETAILS;

export type Stage3ABanterPoolKey =
  | 'orchardEntered'
  | 'curioFound'
  | 'orchardBridgeShortcut'
  | 'orchardCreatureRescued'
  | 'shrineFoamDone'
  | 'shrineKettlesDone'
  | 'copperPolishPerk'
  | 'orchardRestored';

export const STAGE3A_BANTER_POOLS: Readonly<Record<Stage3ABanterPoolKey, readonly DialogueLine[]>> = {
  orchardEntered: [
    {
      id: 'orch_enter_1',
      speaker: 'bram',
      text: 'Sunmallow Orchard! Mind the sticky glaze on the cider press — Suds will melt it!',
    },
    {
      id: 'orch_enter_2',
      speaker: 'pip',
      text: 'Waterwheel, bees, three hidden porcelain cups, and three soapy critters to rescue.',
    },
  ],
  curioFound: [
    {
      id: 'curio_1',
      speaker: 'pip',
      text: 'A spotless Porcelain Curio Teacup! Tucked safely onto your Kitchen Tea-Shelf.',
    },
    {
      id: 'curio_2',
      speaker: 'bram',
      text: 'Ooh, lovely china! I promise not to wire this one into any breakfast telemetry!',
    },
    {
      id: 'curio_3',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
  ],
  orchardBridgeShortcut: [
    {
      id: 'bridge_1',
      speaker: 'pip',
      text: 'Old Stone Bridge spotless! Direct shortcut back to Bramblewick Farmyard unlocked.',
    },
    {
      id: 'bridge_2',
      speaker: 'bram',
      text: 'Saves a lovely five-minute stroll when the kettle boils!',
    },
  ],
  orchardCreatureRescued: [
    {
      id: 'ocreat_1',
      speaker: 'bram',
      text: 'Another spotless orchard friend trotting home! Our meadow is getting properly lively!',
    },
    {
      id: 'ocreat_2',
      speaker: 'pip',
      text: 'Rescued and relocated to Bramblewick Farmyard. Petting strongly recommended.',
    },
  ],
  shrineFoamDone: [
    {
      id: 'foam_1',
      speaker: 'pip',
      text: 'Foam Bridge singing cleanly — Golden Kettle Charm #2 added to Gran’s backpack!',
    },
    {
      id: 'foam_2',
      speaker: 'bram',
      text: 'Hear those brass chimes? Better acoustics than my smart-speaker breadbox!',
    },
  ],
  shrineKettlesDone: [
    {
      id: 'ket_1',
      speaker: 'pip',
      text: 'Three-part copper steam harmony! Golden Kettle Charm #3 claimed!',
    },
    {
      id: 'ket_2',
      speaker: 'bram',
      text: 'Three golden charms clinking on Gran’s pack — feel that extra Copper Polish shimmer!',
    },
  ],
  copperPolishPerk: [
    {
      id: 'perk_3_1',
      speaker: 'pip',
      text: 'Backpack milestone unlocked: Copper Polish! +10% wash flow across every gadget.',
    },
  ],
  orchardRestored: [
    {
      id: 'orest_1',
      speaker: 'bram',
      text: 'Sunmallow Orchard gleams like a postcard! Look at the bees humming round the pergola!',
    },
    {
      id: 'orest_2',
      speaker: 'pip',
      text: 'Region 1 restored. A crisp sea breeze is already drifting up from Pebblecove Harbour.',
    },
  ],
} as const;
