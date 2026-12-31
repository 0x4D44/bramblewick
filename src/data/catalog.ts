import type {
  CreatureDefinition,
  CreatureId,
  CropDefinition,
  CropId,
  FarmSpruceUpDefinition,
  GadgetDefinition,
  GadgetId,
  GrimeType,
  MealDefinition,
  MealId,
  ShrineDefinition,
  ShrineId,
} from '../core/types';

/**
 * ============================================================================
 * BRAMBLEWICK — Modular World Content Catalog (Stage 2 Slice + Stage 3 Ready)
 * ============================================================================
 * Single source of truth for Crops, Gadgets & Mk I-III upgrades, Bram's
 * Terrible Meals, Creatures, Pocket Shrines, and Cosy Farm Spruce-Ups.
 * Stage 3A-3D regions append cleanly to these registries without breaking IDs.
 * ============================================================================
 */

// ---------------------------------------------------------------------------
// 1. Crops (Zero death, zero deadlines; splashing doubles growth speed!)
// ---------------------------------------------------------------------------

export const CROPS_CATALOG: readonly CropDefinition[] = [
  {
    cropId: 'fizzberry',
    name: 'Fizzberry',
    regionId: 'farmstead',
    growTimeSec: 45,
    harvestYield: 4,
    primaryHex: '#5DAEE8',
    accentHex: '#D8F1FF',
    description: 'Translucent sky-blue berry clusters fizzing with tiny gentle soap beads.',
    fuelRole: 'Powers Bram’s Suds Cannon and Bubble Boots aspic.',
  },
  {
    cropId: 'honey_turnip',
    name: 'Honey-Turnip',
    regionId: 'farmstead',
    growTimeSec: 60,
    harvestYield: 4,
    primaryHex: '#E8B84B',
    accentHex: '#7FB261',
    description: 'Plump butter-gold root with a cheerful curly leaf topknot.',
    fuelRole: 'Upgrades Gran’s Brass Nozzle and fuels Wide Sweep soufflé.',
  },
] as const;

export const CROP_MAP: ReadonlyMap<CropId, CropDefinition> = new Map(
  CROPS_CATALOG.map((c) => [c.cropId, c]),
);

// ---------------------------------------------------------------------------
// 2. Gadgets & Upgrade Recipes (Zero-fail crop fuel — never strands player!)
// ---------------------------------------------------------------------------

export const GADGETS_CATALOG: readonly GadgetDefinition[] = [
  {
    gadgetId: 'brass_nozzle',
    name: "Gran's Brass Nozzle",
    shortName: 'Brass Nozzle',
    bramOriginalName: 'Heirloom Washer (Bram tried adding Bluetooth)',
    regionId: 'farmstead',
    primaryCrop: 'honey_turnip',
    effectiveAgainst: ['roast_grime'],
    description: 'Precision warm-water fan that melts everyday Roast-Grime to a bright gleam.',
    iconEmoji: '💧',
    accentHex: '#53B4CE',
    tiers: [
      {
        tier: 1,
        label: 'Mk I — Steady Fan',
        sparkleDew: 0,
        brassCogs: 0,
        crops: {},
        perkSummary: 'Starter heirloom copper nozzle for crisp everyday rinsing.',
        radiusMultiplier: 1.0,
        strengthMultiplier: 1.0,
      },
      {
        tier: 2,
        label: 'Mk II — Wide Orchard Sweep',
        sparkleDew: 40,
        brassCogs: 1,
        crops: { honey_turnip: 3 },
        perkSummary: '+30% wider fan sweep & +25% faster wash shine.',
        radiusMultiplier: 1.3,
        strengthMultiplier: 1.25,
      },
    ],
  },
  {
    gadgetId: 'suds_cannon',
    name: 'Suds Cannon',
    shortName: 'Suds Cannon',
    bramOriginalName: 'Algorithmic Bubble Cloud',
    regionId: 'farmstead',
    primaryCrop: 'fizzberry',
    effectiveAgainst: ['roast_grime', 'sticky_glaze'],
    description: 'Lobs plump fizzy soap pillows that dissolve stubborn Sticky Glaze and make creatures giggle.',
    iconEmoji: '🫧',
    accentHex: '#7BC9E8',
    tiers: [
      {
        tier: 1,
        label: 'Mk I — Frothy Foam Lob',
        sparkleDew: 20,
        brassCogs: 1,
        crops: { fizzberry: 3 },
        perkSummary: 'Dissolves Sticky Glaze on gates, wheels & creatures effortlessly.',
        radiusMultiplier: 1.15,
        strengthMultiplier: 1.05,
      },
      {
        tier: 2,
        label: 'Mk II — Triple Bubble Cluster',
        sparkleDew: 50,
        brassCogs: 1,
        crops: { fizzberry: 4, honey_turnip: 2 },
        perkSummary: '+35% broader frothy soak & sparkling foam trails.',
        radiusMultiplier: 1.5,
        strengthMultiplier: 1.3,
      },
    ],
  },
] as const;

export const GADGET_MAP: ReadonlyMap<GadgetId, GadgetDefinition> = new Map(
  GADGETS_CATALOG.map((g) => [g.gadgetId, g]),
);

/** Returns the primary gadget recommended when spraying resistant grime. */
export function getRecommendedGadgetForGrime(grimeType: GrimeType): GadgetId {
  switch (grimeType) {
    case 'sticky_glaze':
      return 'suds_cannon';
    case 'baked_crust':
      return 'pressure_lance';
    case 'taffy_vine':
      return 'steam_wand';
    case 'royal_crust':
      return 'prism_sprayer';
    case 'roast_grime':
    default:
      return 'brass_nozzle';
  }
}

// ---------------------------------------------------------------------------
// 3. Bram's Terrible Meals (3-min helpful cosy buffs, stack with Proper Cuppa!)
// ---------------------------------------------------------------------------

export const MEALS_CATALOG: readonly MealDefinition[] = [
  {
    mealId: 'meal_fizzberry',
    cropId: 'fizzberry',
    bramName: 'Deep-Learning Fizzberry Aspic',
    shortName: 'Fizzberry Aspic',
    visualLook: 'Luminous cobalt-sky wobbling jelly cube with two berries suspended mid-air.',
    pipNote: 'It vibrates when you speak near it.',
    buffKind: 'bubble_boots',
    buffLabel: 'Bubble Boots (+20% Speed)',
    buffDescription: '+20% walk speed with cheerful popping boot bubbles for 3 minutes.',
    durationSec: 180,
    primaryHex: '#4F9EE3',
    accentHex: '#DFF4FF',
  },
  {
    mealId: 'meal_turnip',
    cropId: 'honey_turnip',
    bramName: 'Neural-Network Turnip Foam Dome',
    shortName: 'Turnip Foam Dome',
    visualLook: 'Towering warm-gold soufflé shaped suspiciously like a straw beehive.',
    pipNote: 'Structural integrity: alarming. Flavour: mostly custard.',
    buffKind: 'wide_sweep',
    buffLabel: 'Wide Sweep (+25% Spray)',
    buffDescription: '+25% wash spray width for 3 minutes (stacks with Proper Cuppa!).',
    durationSec: 180,
    primaryHex: '#E8B84B',
    accentHex: '#FFF5DA',
  },
] as const;

export const MEAL_MAP: ReadonlyMap<MealId, MealDefinition> = new Map(
  MEALS_CATALOG.map((m) => [m.mealId, m]),
);

// ---------------------------------------------------------------------------
// 4. Grime Creatures -> Sweet Farm Animals
// ---------------------------------------------------------------------------

export const CREATURES_CATALOG: readonly CreatureDefinition[] = [
  {
    creatureId: 'wool_lamb',
    regionId: 'farmstead',
    zoneId: 'farmstead_yard',
    grimeFormName: 'Gravy Puffball',
    cleanName: 'Barnaby the Woolly Lamb',
    speciesLabel: 'Woolly Lamb',
    farmHome: 'Sunlit Meadow Paddock',
    quirk: 'Bounces happily behind Maren, shakes fluffy clean wool, and nudges garden sprouts.',
    grimeType: 'roast_grime',
    seedGift: 'fizzberry',
    dewReward: 25,
    petDewBonus: 5,
  },
] as const;

export const CREATURE_MAP: ReadonlyMap<CreatureId, CreatureDefinition> = new Map(
  CREATURES_CATALOG.map((c) => [c.creatureId, c]),
);

// ---------------------------------------------------------------------------
// 5. Pocket Shrines (2-4 min tactile puzzles, zero stressful timers)
// ---------------------------------------------------------------------------

export const SHRINES_CATALOG: readonly ShrineDefinition[] = [
  {
    shrineId: 'shrine_turning_wheel',
    name: 'Shrine of the Turning Wheel',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_turning_wheel',
    spotlightGadget: 'suds_cannon',
    stepSurfaceIds: [
      'shrine1:wheel_west',
      'shrine1:wheel_center',
      'shrine1:wheel_east',
      'shrine1:sluice_arch',
    ],
    charmReward: 1,
    dewReward: 50,
    description:
      'Wash the three timber waterwheels and the glazed sluice arch to awaken the orchard stream and claim a Golden Kettle Charm.',
  },
] as const;

export const SHRINE_MAP: ReadonlyMap<ShrineId, ShrineDefinition> = new Map(
  SHRINES_CATALOG.map((s) => [s.shrineId, s]),
);

// ---------------------------------------------------------------------------
// 6. Cosy Farm Spruce-Ups (Joyful Sparkle Dew sink!)
// ---------------------------------------------------------------------------

export const FARM_SPRUCE_UPS_CATALOG: readonly FarmSpruceUpDefinition[] = [
  {
    spruceId: 'spruce_flowerboxes',
    name: 'Cottage Window Flowerboxes',
    description: 'Blooming geranium & lavender timber boxes brighten every cottage sill.',
    dewCost: 35,
    zoneId: 'farmstead_yard',
  },
  {
    spruceId: 'spruce_fairy_lights',
    name: 'Garden Pergola Fairy Lights',
    description: 'Warm honey-gold lantern bulbs strung along the raised garden archway.',
    dewCost: 55,
    zoneId: 'farmstead_yard',
  },
] as const;

export const FARM_SPRUCE_UP_MAP: ReadonlyMap<string, FarmSpruceUpDefinition> = new Map(
  FARM_SPRUCE_UPS_CATALOG.map((s) => [s.spruceId, s]),
);
