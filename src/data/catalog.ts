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
 * BRAMBLEWICK — Modular World Content Catalog (Stage 3B: Farm + Orchard + Harbour)
 * ============================================================================
 * Single source of truth for Crops, Gadgets & Mk I-III upgrades, Bram's
 * Terrible Meals, Creatures, Pocket Shrines, Curio Teacups, Sticky Notes,
 * Golden Kettle Charm Perks, and Cosy Farm Spruce-Ups.
 * Stage 3C-3D regions append cleanly to these registries without breaking IDs.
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
  {
    cropId: 'snap_pea',
    name: 'Snap-Pea Pod',
    regionId: 'pebblecove_harbour',
    growTimeSec: 65,
    harvestYield: 4,
    primaryHex: '#49B664',
    accentHex: '#D6F7D8',
    description: 'Springy bright-emerald curled pods that pop gently when ripe.',
    fuelRole: 'Powers the Pea-Shot Pressure Lance and Crisp Pressure terrine.',
  },
  {
    cropId: 'puff_kelp',
    name: 'Puff-Kelp',
    regionId: 'pebblecove_harbour',
    growTimeSec: 75,
    harvestYield: 4,
    primaryHex: '#49A9A6',
    accentHex: '#C7F2EE',
    description: 'Buoyant sea-teal air-bladder fronds swaying like tiny harbour balloons.',
    fuelRole: 'Powers the Kettle-Jet Hopper and Feather Hop kelp meringue.',
  },
  {
    cropId: 'salt_fig',
    name: 'Salt-Fig',
    regionId: 'pebblecove_harbour',
    growTimeSec: 80,
    harvestYield: 4,
    primaryHex: '#84558E',
    accentHex: '#F7EEF9',
    description: 'Glossy plum-violet teardrops dusted with crisp white sea-salt sparkles.',
    fuelRole: 'Upgrades coastal gadgets (Mk II–III) and fuels Sparkle Eye tartare.',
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
  {
    gadgetId: 'pressure_lance',
    name: 'Pea-Shot Pressure Lance',
    shortName: 'Pressure Lance',
    bramOriginalName: 'High-Velocity Neural Jet',
    regionId: 'pebblecove_harbour',
    primaryCrop: 'snap_pea',
    effectiveAgainst: ['roast_grime', 'baked_crust'],
    description: 'Crisp narrow high-pressure stream that cracks Baked Crust and reaches coastal eaves.',
    iconEmoji: '🎯',
    accentHex: '#4AA3CC',
    tiers: [
      {
        tier: 1,
        label: 'Mk I — Crisp Crust-Cracker',
        sparkleDew: 30,
        brassCogs: 1,
        crops: { snap_pea: 3 },
        perkSummary: 'Shatters Baked Crust cleanly on clocktowers, crabs, and lighthouse walls.',
        radiusMultiplier: 1.0,
        strengthMultiplier: 1.2,
      },
      {
        tier: 2,
        label: 'Mk II — Long-Reach Harbour Jet',
        sparkleDew: 65,
        brassCogs: 2,
        crops: { snap_pea: 4, salt_fig: 2 },
        perkSummary: '+30% wider pressure fan & instant Baked Crust fracture.',
        radiusMultiplier: 1.3,
        strengthMultiplier: 1.45,
      },
      {
        tier: 3,
        label: 'Mk III — Ricochet Brass Lance',
        sparkleDew: 95,
        brassCogs: 2,
        crops: { snap_pea: 5, salt_fig: 3 },
        perkSummary: 'Gleaming high-pressure cascade that splashes effortlessly round corners!',
        radiusMultiplier: 1.55,
        strengthMultiplier: 1.7,
      },
    ],
  },
  {
    gadgetId: 'kettle_hopper',
    name: 'Kettle-Jet Hopper',
    shortName: 'Kettle Hopper',
    bramOriginalName: 'Predictive Verticality Engine',
    regionId: 'pebblecove_harbour',
    primaryCrop: 'puff_kelp',
    effectiveAgainst: ['roast_grime', 'sticky_glaze'],
    description: 'Cosy whistling steam-hop & soft parasol glide with gentle downward wash mist!',
    iconEmoji: '☂️',
    accentHex: '#62BFA8',
    tiers: [
      {
        tier: 1,
        label: 'Mk I — Steam-Puff Hop',
        sparkleDew: 35,
        brassCogs: 1,
        crops: { puff_kelp: 3 },
        perkSummary: '1-thumb cosy steam-hop & gentle float onto harbour buoys and balconies.',
        radiusMultiplier: 1.1,
        strengthMultiplier: 1.05,
      },
      {
        tier: 2,
        label: 'Mk II — Hover-Mist Umbrella',
        sparkleDew: 70,
        brassCogs: 2,
        crops: { puff_kelp: 4, salt_fig: 2 },
        perkSummary: 'Higher steam lift + broader frothy mist while drifting overhead.',
        radiusMultiplier: 1.35,
        strengthMultiplier: 1.25,
      },
      {
        tier: 3,
        label: 'Mk III — Double-Puff Cruiser',
        sparkleDew: 100,
        brassCogs: 2,
        crops: { puff_kelp: 5, salt_fig: 3 },
        perkSummary: 'Effortless rooftop cruising with sparkling double steam-hop!',
        radiusMultiplier: 1.6,
        strengthMultiplier: 1.45,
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
  {
    mealId: 'meal_pea',
    cropId: 'snap_pea',
    bramName: 'Gradient-Descent Pea-Pod Terrine',
    shortName: 'Pea-Pod Terrine',
    visualLook: 'Bright emerald geometric pyramid studded with upright snap-peas.',
    pipNote: 'Every pea is pointing magnetic north.',
    buffKind: 'crisp_pressure',
    buffLabel: 'Crisp Pressure (+40% Crust)',
    buffDescription: 'Cracks Baked Crust 40% faster for 3 minutes (stacks with Proper Cuppa!).',
    durationSec: 180,
    primaryHex: '#49B664',
    accentHex: '#E2FBE5',
  },
  {
    mealId: 'meal_kelp',
    cropId: 'puff_kelp',
    bramName: 'Transformer-Infused Kelp Meringue',
    shortName: 'Kelp Meringue',
    visualLook: 'Iridescent seafoam puff gently hovering two centimetres above its plate.',
    pipNote: 'It tried to float out of the scullery.',
    buffKind: 'feather_hop',
    buffLabel: 'Feather Hop (+25% Lift)',
    buffDescription: '+25% Kettle-Hopper steam jump lift & softest glide for 3 minutes!',
    durationSec: 180,
    primaryHex: '#49A9A6',
    accentHex: '#E0F9F7',
  },
  {
    mealId: 'meal_fig',
    cropId: 'salt_fig',
    bramName: 'Attention-Head Salted-Fig Tartare',
    shortName: 'Salted-Fig Tartare',
    visualLook: 'Stacked plum cubes glued together with sparkling sea-salt caramel.',
    pipNote: 'Twelve attention heads, zero recipe sense — surprisingly good jam.',
    buffKind: 'sparkle_eye',
    buffLabel: 'Sparkle Eye (Ping at 82%)',
    buffDescription: "Pip's Ping lights up remaining smudges early at 82% clean for 3 minutes!",
    durationSec: 180,
    primaryHex: '#84558E',
    accentHex: '#F7EEF9',
  },
] as const;

export const MEAL_MAP: ReadonlyMap<MealId, MealDefinition> = new Map(
  MEALS_CATALOG.map((m) => [m.mealId, m]),
);

// ---------------------------------------------------------------------------
// 4. Grime Creatures -> Sweet Farm Animals (1-8: Farmstead + Orchard + Harbour)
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
  {
    creatureId: 'harbour_seal',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    grimeFormName: 'Crusty Flop-Sausage',
    cleanName: 'Mackerel the Harbour Seal Pup',
    speciesLabel: 'Harbour Seal Pup',
    farmHome: 'Duck Pond Bank',
    quirk: 'Claps his flippers joyfully whenever Maren strolls past the duck pond!',
    grimeType: 'baked_crust',
    seedGift: 'snap_pea',
    dewReward: 30,
    petDewBonus: 5,
  },
  {
    creatureId: 'puffin_chick',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    grimeFormName: 'Sooty Waddle-Beak',
    cleanName: 'Pebble the Puffin Chick',
    speciesLabel: 'Puffin Chick',
    farmHome: 'Garden Stone Wall Post',
    quirk: 'Hops excitedly with a tiny shiny pebble tucked in its beak.',
    grimeType: 'roast_grime',
    seedGift: 'puff_kelp',
    dewReward: 25,
    petDewBonus: 5,
  },
  {
    creatureId: 'teacup_crab',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    grimeFormName: 'Gravy-Pot Scuttler',
    cleanName: 'Crumpet the Teacup Hermit Crab',
    speciesLabel: 'Teacup Hermit Crab',
    farmHome: 'Duck Pond Stepping Stones',
    quirk: 'Lives proudly inside a tiny floral china teacup shell and waves one claw!',
    grimeType: 'baked_crust',
    seedGift: 'salt_fig',
    dewReward: 30,
    petDewBonus: 5,
  },
  {
    creatureId: 'coastal_otter',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    grimeFormName: 'Slick Dipper-Tube',
    cleanName: 'Salty the Coastal Otter',
    speciesLabel: 'Coastal Otter',
    farmHome: 'Sunlit Duck Pond',
    quirk: 'Floats serenely on his back balancing a glittering sea-glass pebble.',
    grimeType: 'sticky_glaze',
    seedGift: 'puff_kelp',
    dewReward: 30,
    petDewBonus: 5,
  },
] as const;

export const CREATURE_MAP: ReadonlyMap<CreatureId, CreatureDefinition> = new Map(
  CREATURES_CATALOG.map((c) => [c.creatureId, c]),
);

// ---------------------------------------------------------------------------
// 5. Pocket Shrines (1-6: Orchard + Harbour, zero stressful timers)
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
  {
    shrineId: 'shrine_cracked_shell',
    name: 'Shrine of the Cracked Shell',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_cracked_shell',
    spotlightGadget: 'pressure_lance',
    stepSurfaceIds: ['shrine4:weight_west', 'shrine4:weight_east', 'shrine4:drawbridge_latch'],
    charmReward: 1,
    dewReward: 50,
    description:
      'Crack Baked Crust off the pier counterweights and tidepool drawbridge latch with the Pea-Shot Pressure Lance!',
  },
  {
    shrineId: 'shrine_harbour_rooftops',
    name: 'Shrine of the Harbour Rooftops',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_harbour_rooftops',
    spotlightGadget: 'kettle_hopper',
    stepSurfaceIds: ['shrine5:chime_low', 'shrine5:chime_mid', 'shrine5:chime_high'],
    charmReward: 1,
    dewReward: 50,
    description:
      'Bounce effortlessly across wide cork buoys with the Kettle-Jet Hopper and rinse all three hanging sea-chimes spotless!',
  },
  {
    shrineId: 'shrine_singing_bell',
    name: 'Shrine of the Singing Bell',
    regionId: 'pebblecove_harbour',
    zoneId: 'shrine_singing_bell',
    spotlightGadget: 'pressure_lance',
    stepSurfaceIds: ['shrine6:tower_base', 'shrine6:tower_balcony', 'shrine6:brass_fogbell'],
    charmReward: 1,
    dewReward: 50,
    description:
      'Clean the miniature lighthouse base, gallery rail, and crusty brass fog-bell to ring out Golden Kettle Charm #6!',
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
  {
    spruceId: 'spruce_pond_stones',
    name: 'Duck-Pond Stepping Stones',
    description: 'Smooth coastal slate stepping stones & reed lanterns beside the pond.',
    dewCost: 45,
    zoneId: 'farmstead_yard',
  },
  {
    spruceId: 'spruce_sea_glass_chimes',
    name: 'Porch Sea-Glass Wind Chimes',
    description: 'Tinkling turquoise and coral sea-glass chimes hanging from the cottage eaves.',
    dewCost: 65,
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
  {
    curioId: 'curio:harbour_seashell',
    name: 'Sea-Glass Scallop Cup',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    surfaceId: 'harbour:curio_pier',
    description: 'Fluted seafoam porcelain cup resting beside the driftwood pier.',
    primaryHex: '#7BC4B2',
    accentHex: '#F4FBF8',
  },
  {
    curioId: 'curio:harbour_beacon',
    name: 'Striped Lighthouse Cup',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    surfaceId: 'harbour:curio_lighthouse',
    description: 'Coral-and-cream hooped china cup topped with a tiny golden lantern rim.',
    primaryHex: '#E4735D',
    accentHex: '#F9F4E8',
  },
  {
    curioId: 'curio:harbour_coral',
    name: 'Coral Tidepool Cup',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    surfaceId: 'harbour:curio_tidepool',
    description: 'Warm coastal coral stoneware cup glazed with tiny turquoise wave rings.',
    primaryHex: '#E8927C',
    accentHex: '#52A9B8',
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
  {
    noteId: 'note:harbour_lighthouse',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    title: "Bram's Anniversary Dinner Sketch",
    text: "She works so hard for everyone — I'll train Roast 2.0 to cook the warmest feast ever! — B",
  },
  {
    noteId: 'note:harbour_boathouse',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    title: 'Boathouse Nozzle Memo',
    text: 'Sun-baked coastal gravy turned rock hard! Snap-Peas + Pressure Lance should crack it. — B',
  },
  {
    noteId: 'note:harbour_conservatory',
    regionId: 'pebblecove_harbour',
    zoneId: 'pebblecove_harbour',
    title: 'Puff-Kelp Buoyancy Log',
    text: 'Tied three Puff-Kelp fronds to the tea kettle. It floated straight up to the rafters! — B',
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
