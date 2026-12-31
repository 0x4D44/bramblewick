import type {
  CharmPerkDefinition,
  CreatureDefinition,
  CreatureId,
  CropDefinition,
  CropId,
  CurioTeacupDefinition,
  FarmSpruceUpDefinition,
  GadgetDefinition,
  GadgetId,
  GrimeType,
  MealDefinition,
  MealId,
  ShrineDefinition,
  ShrineId,
  StickyNoteDefinition,
} from '../core/types';

/**
 * ============================================================================
 * BRAMBLEWICK — Modular World Content Catalog (Stage 3A: Farmstead + Orchard)
 * ============================================================================
 * Single source of truth for Crops, Gadgets & Mk I-III upgrades, Bram's
 * Terrible Meals, Creatures, Pocket Shrines, Curio Teacups, Sticky Notes,
 * Golden Kettle Charm Perks, and Cosy Farm Spruce-Ups.
 * Stage 3B-3D regions append cleanly to these registries without breaking IDs.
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
  {
    cropId: 'cloud_mint',
    name: 'Cloud-Mint',
    regionId: 'sunmallow_orchard',
    growTimeSec: 50,
    harvestYield: 4,
    primaryHex: '#8EDCC0',
    accentHex: '#F2FFF9',
    description: 'Fluffy pale-mint scalloped leaves dusted with cool orchard dew.',
    fuelRole: 'Powers Mk III Orchard nozzle upgrades and Dew Magnet sorbet loaf.',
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
      {
        tier: 3,
        label: 'Mk III — Twin-Cone Turbo Shine',
        sparkleDew: 75,
        brassCogs: 2,
        crops: { honey_turnip: 4, cloud_mint: 3 },
        perkSummary: '+55% twin-cone spray ribbon & sparkling brass polish trim.',
        radiusMultiplier: 1.55,
        strengthMultiplier: 1.5,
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
      {
        tier: 3,
        label: 'Mk III — Lingering Mega-Suds Dome',
        sparkleDew: 85,
        brassCogs: 2,
        crops: { fizzberry: 5, cloud_mint: 3 },
        perkSummary: 'Huge billowing mint-foam cascade that melts glaze in one sweep!',
        radiusMultiplier: 1.8,
        strengthMultiplier: 1.55,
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
  {
    mealId: 'meal_mint',
    cropId: 'cloud_mint',
    bramName: 'Cloud-Native Mint Sorbet Loaf',
    shortName: 'Mint Sorbet Loaf',
    visualLook: 'Mint-green loaf tin steaming frosty aromatic cloud wisps.',
    pipNote: 'He served ice cream in a gravy boat.',
    buffKind: 'dew_magnet',
    buffLabel: 'Dew Magnet (2× Pickup)',
    buffDescription: 'Pulls Sparkle Dew & boosts Dew rewards gently for 3 minutes (stacks with Proper Cuppa!).',
    durationSec: 180,
    primaryHex: '#7BC9A8',
    accentHex: '#ECFFF7',
  },
] as const;

export const MEAL_MAP: ReadonlyMap<MealId, MealDefinition> = new Map(
  MEALS_CATALOG.map((m) => [m.mealId, m]),
);

// ---------------------------------------------------------------------------
// 4. Grime Creatures -> Sweet Farm Animals (1-4: Farmstead + Orchard)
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
  {
    creatureId: 'speckled_hen',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    grimeFormName: 'Basting Clucker',
    cleanName: 'Dot the Speckled Hen',
    speciesLabel: 'Speckled Hen',
    farmHome: 'Cottage Garden Coop',
    quirk: 'Pecks cheerfully beside the raised beds and leaves shiny Dew buttons.',
    grimeType: 'roast_grime',
    seedGift: 'honey_turnip',
    dewReward: 25,
    petDewBonus: 5,
  },
  {
    creatureId: 'hedge_piglet',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    grimeFormName: 'Spiky Truffle-Blob',
    cleanName: 'Bramble the Hedgehog',
    speciesLabel: 'Hedgehog',
    farmHome: 'Warm Lavender Doorstep',
    quirk: 'Uncurls from a sticky caramel ball to snuffle happily near the cottage porch.',
    grimeType: 'sticky_glaze',
    seedGift: 'cloud_mint',
    dewReward: 30,
    petDewBonus: 5,
  },
  {
    creatureId: 'orchard_bunny',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    grimeFormName: 'Caramel Hop-Lump',
    cleanName: 'Clover the Lop-Eared Bunny',
    speciesLabel: 'Lop-Eared Bunny',
    farmHome: 'Raised Garden Beds',
    quirk: 'Wiggles her velvet nose at Honey-Turnips and hops in little joy circles.',
    grimeType: 'sticky_glaze',
    seedGift: 'cloud_mint',
    dewReward: 30,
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
  {
    shrineId: 'shrine_foam_bridge',
    name: 'Shrine of the Foam Bridge',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_foam_bridge',
    spotlightGadget: 'suds_cannon',
    stepSurfaceIds: ['shrine2:buoy_west', 'shrine2:buoy_east', 'shrine2:foam_chimes'],
    charmReward: 1,
    dewReward: 50,
    description:
      'Dissolve Sticky Glaze off the floating cork pontoons and hanging brass foam-chimes to summon Golden Kettle Charm #2.',
  },
  {
    shrineId: 'shrine_three_kettles',
    name: 'Shrine of the Three Kettles',
    regionId: 'sunmallow_orchard',
    zoneId: 'shrine_three_kettles',
    spotlightGadget: 'suds_cannon',
    stepSurfaceIds: ['shrine3:kettle_low', 'shrine3:kettle_mid', 'shrine3:kettle_high'],
    charmReward: 1,
    dewReward: 50,
    description:
      'Wash clean all three melodic copper tipping-kettles so their rising steam chord rings open the orchard charm vault!',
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

// ---------------------------------------------------------------------------
// 7. Porcelain Curio Teacups (Displayed on Kitchen Trophy Tea-Shelf!)
// ---------------------------------------------------------------------------

export const CURIO_TEACUPS_CATALOG: readonly CurioTeacupDefinition[] = [
  {
    curioId: 'curio:orchard_blossom',
    name: 'Apple-Blossom Saucer Cup',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    surfaceId: 'orchard:curio_waterfall',
    description: 'Cream porcelain cup painted with rosy apple petals, tucked by the mill waterfall.',
    primaryHex: '#FFF5E8',
    accentHex: '#E58A94',
  },
  {
    curioId: 'curio:orchard_honeycomb',
    name: 'Honeycomb Glaze Cup',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    surfaceId: 'orchard:curio_millwall',
    description: 'Warm honey-ochre stoneware cup with tiny scalloped bee cells.',
    primaryHex: '#ECC456',
    accentHex: '#8C5B28',
  },
  {
    curioId: 'curio:orchard_lavender',
    name: 'Pressed-Lavender Cup',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    surfaceId: 'orchard:curio_arbour',
    description: 'Soft lilac-glazed teacup found nestled in the orchard picnic gazebo.',
    primaryHex: '#B69ED6',
    accentHex: '#F7F1FF',
  },
] as const;

export const CURIO_TEACUP_MAP: ReadonlyMap<string, CurioTeacupDefinition> = new Map(
  CURIO_TEACUPS_CATALOG.map((c) => [c.curioId, c]),
);

// ---------------------------------------------------------------------------
// 8. Bram's Lost Sticky Notes (World-building warmth & humour)
// ---------------------------------------------------------------------------

export const STICKY_NOTES_CATALOG: readonly StickyNoteDefinition[] = [
  {
    noteId: 'note:orchard_mill',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    title: 'Millhouse AI Relay #4',
    text: 'NOTE TO SELF: Mill wheel runs 3% faster if you compliment its neural architecture. — B',
  },
  {
    noteId: 'note:orchard_bridge',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    title: 'Old Bridge Glaze Assessment',
    text: "Bridge glaze is technically 'caramelised terroir.' Soap fixes everything! — B",
  },
  {
    noteId: 'note:orchard_anniversary',
    regionId: 'sunmallow_orchard',
    zoneId: 'sunmallow_orchard',
    title: 'Crumpled Orchard Shopping List',
    text: "Pick the sweetest apples & mint before Thursday's surprise dinner!! (Don't tell M!)",
  },
] as const;

export const STICKY_NOTE_MAP: ReadonlyMap<string, StickyNoteDefinition> = new Map(
  STICKY_NOTES_CATALOG.map((n) => [n.noteId, n]),
);

// ---------------------------------------------------------------------------
// 9. Golden Kettle Charm Passive Backpack Milestones (3 / 6 / 9 / 12)
// ---------------------------------------------------------------------------

export const CHARM_PERKS_CATALOG: readonly CharmPerkDefinition[] = [
  {
    requiredCharms: 3,
    id: 'copper_polish',
    name: 'Copper Polish',
    description: '+10% wash flow across all gadgets — earned at 3 Golden Kettle Charms.',
  },
  {
    requiredCharms: 6,
    id: 'sunny_reservoir',
    name: 'Sunny Reservoir',
    description: 'Meal & tea buffs last +50% longer — earned at 6 Golden Kettle Charms.',
  },
  {
    requiredCharms: 9,
    id: 'gentle_glow',
    name: 'Gentle Glow',
    description: "Pip's Ping softly auto-pulses at 88% clean — earned at 9 Golden Kettle Charms.",
  },
  {
    requiredCharms: 12,
    id: 'grans_master_shine',
    name: "Gran's Master Shine",
    description: 'Golden-rainbow bubble cascade on every spotless landmark — 12 Charms!',
  },
] as const;
