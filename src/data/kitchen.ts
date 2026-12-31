import type { WashableSurfaceDefinition } from '../core/types';
import { PERSONAL_DETAILS } from './personal';

/**
 * ============================================================================
 * BRAMBLEWICK — Stage 1 Farmhouse Kitchen Data Catalog & Dialogue Pools
 * ============================================================================
 * All 12 washable kitchen surfaces after Sunday Roast 2.0's first-night
 * culinary enthusiasm, plus short, warm, non-repeating banter for Bram & Pip.
 *
 * Tone guardrails (see docs/DESIGN.md):
 * - Bram is lovable, devoted, and hilariously optimistic about AI (never mean).
 * - Pip is dry-witted, faintly embarrassed by Bram, and quietly on Maren's side.
 * - Lines stay crisp (<= 95 chars) and NEVER interrupt active washing.
 * ============================================================================
 */

export interface DialogueLine {
  readonly id: string;
  readonly speaker: 'bram' | 'pip' | 'maren';
  readonly text: string;
}

export const KITCHEN_SURFACES: readonly WashableSurfaceDefinition[] = [
  {
    surfaceId: 'kitchen:sink',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Belfast Ceramic Sink',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'kitchen:stove',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Cast-Iron Range & Stove',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'enamel',
    dewReward: 25,
    cogReward: 1,
    weight: 1.5,
  },
  {
    surfaceId: 'kitchen:tea_table',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Oak Kitchen Tea Table',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'kitchen:roast_machine',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Sunday Roast 2.0',
    maskTier: 'hero',
    grimeType: 'roast_grime',
    material: 'copper',
    dewReward: 40,
    cogReward: 2,
    weight: 2.0,
  },
  {
    surfaceId: 'kitchen:copper_kettle',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: "Gran's Copper Kettle",
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'copper',
    dewReward: 15,
    cogReward: 0,
    weight: 0.8,
  },
  {
    surfaceId: 'kitchen:pantry_cupboards',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Sage Pantry Cupboards',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 25,
    cogReward: 1,
    weight: 1.4,
  },
  {
    surfaceId: 'kitchen:spice_shelf',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Spice Shelf & Plaque',
    maskTier: 'small',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 15,
    cogReward: 0,
    weight: 0.8,
  },
  {
    surfaceId: 'kitchen:butcher_counter',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Oak Butcher-Block Counter',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 20,
    cogReward: 0,
    weight: 1.2,
  },
  {
    surfaceId: 'kitchen:window_hearth',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Cottage Window & Sill',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'ceramic',
    dewReward: 20,
    cogReward: 0,
    weight: 1.1,
  },
  {
    surfaceId: 'kitchen:dutch_door',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Sage Dutch Garden Door',
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 25,
    cogReward: 1,
    weight: 1.3,
  },
  {
    surfaceId: 'kitchen:floor_tiles',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: 'Terracotta Kitchen Floor',
    maskTier: 'hero',
    grimeType: 'roast_grime',
    material: 'terracotta',
    dewReward: 35,
    cogReward: 0,
    weight: 2.0,
  },
  {
    surfaceId: 'kitchen:workbench_nook',
    regionId: 'farmstead',
    zoneId: 'kitchen',
    displayName: "Bram's Tinkering Bench",
    maskTier: 'medium',
    grimeType: 'roast_grime',
    material: 'wood',
    dewReward: 25,
    cogReward: 1,
    weight: 1.3,
  },
] as const;

export const KITCHEN_SURFACE_IDS: readonly string[] = KITCHEN_SURFACES.map((s) => s.surfaceId);

export const KITCHEN_SURFACE_MAP: ReadonlyMap<string, WashableSurfaceDefinition> = new Map(
  KITCHEN_SURFACES.map((s) => [s.surfaceId, s]),
);

const { herCup, hisCup, infamousDisaster, aiCatchphrase } = PERSONAL_DETAILS;

export type KitchenBanterPoolKey =
  | 'opening'
  | 'spotless'
  | 'teaSwap'
  | 'teaNoSwap'
  | 'pipPing'
  | 'spicePlaque'
  | 'roastMachine'
  | 'kitchenAllClean';

export const KITCHEN_BANTER_POOLS: Readonly<Record<KitchenBanterPoolKey, readonly DialogueLine[]>> = {
  opening: [
    {
      id: 'open_1',
      speaker: 'bram',
      text: "Good news, love! Sunday Roast 2.0 is 94% operational — just bold seasoning distribution!",
    },
    {
      id: 'open_2',
      speaker: 'pip',
      text: 'He told the gravy valve to "think outside the pot." Good morning.',
    },
    {
      id: 'open_3',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
  ],

  spotless: [
    {
      id: 'spot_1',
      speaker: 'bram',
      text: 'Ooh, sparkling! Though a tiny neural sponge could probably shave off two percent...',
    },
    {
      id: 'spot_2',
      speaker: 'pip',
      text: 'Spotless. Zero machine learning required, curiously enough.',
    },
    {
      id: 'spot_3',
      speaker: 'bram',
      text: "Look at that gleam! You've got Gran's magic touch with that copper pack.",
    },
    {
      id: 'spot_4',
      speaker: 'pip',
      text: 'Lovely finish. Bram is already sketching a "Smart Squeegee." Please do not encourage him.',
    },
    {
      id: 'spot_5',
      speaker: 'bram',
      text: 'See? The gravy actually conditioned the oak nicely! ...No? Fair enough.',
    },
    {
      id: 'spot_6',
      speaker: 'pip',
      text: 'Cleanliness verified. My optical sensor is genuinely relieved.',
    },
    {
      id: 'spot_7',
      speaker: 'bram',
      text: 'That looks brand new! Wait till you see the bubble algorithm I wrote for the garden!',
    },
    {
      id: 'spot_8',
      speaker: 'maren',
      text: aiCatchphrase.variants[2] ?? aiCatchphrase.primaryLine,
    },
  ],

  teaSwap: [
    {
      id: 'tea_1',
      speaker: 'bram',
      text: `Oh! You're right — I wondered why ${herCup.name} felt suspiciously comfy!`,
    },
    {
      id: 'tea_2',
      speaker: 'pip',
      text: `Cup alignment corrected. ${herCup.shortLabel} restored to rightful ownership.`,
    },
    {
      id: 'tea_3',
      speaker: 'bram',
      text: `Oops, handed you ${hisCup.shortLabel} again! Cheers, love — fresh brew for you!`,
    },
    {
      id: 'tea_4',
      speaker: 'bram',
      text: 'Aha, the swap! Maybe I should train a vision model on our mugs—',
    },
    {
      id: 'tea_5',
      speaker: 'maren',
      text: aiCatchphrase.primaryLine,
    },
    {
      id: 'tea_6',
      speaker: 'pip',
      text: 'A warm cuppa in the right mug. Productivity forecast: effortlessly cosy.',
    },
  ],

  teaNoSwap: [
    {
      id: 'noswap_1',
      speaker: 'bram',
      text: 'Nice and hot, love! Shout if you fancy swapping mugs any time.',
    },
    {
      id: 'noswap_2',
      speaker: 'pip',
      text: `Brave choice drinking from ${hisCup.shortLabel}. Tea remains pleasantly warm.`,
    },
    {
      id: 'noswap_3',
      speaker: 'bram',
      text: 'Kettle is always on whenever you want a breather!',
    },
  ],

  pipPing: [
    {
      id: 'ping_1',
      speaker: 'pip',
      text: 'Spotted a shy little smudge right over here.',
    },
    {
      id: 'ping_2',
      speaker: 'pip',
      text: 'Highlighting the last stubborn gravy drop. Nearly gleaming.',
    },
    {
      id: 'ping_3',
      speaker: 'pip',
      text: 'One tiny speck hiding in the corner — lit it up for you.',
    },
    {
      id: 'ping_4',
      speaker: 'pip',
      text: 'Almost spotless. Just a dab right where the fireflies are.',
    },
  ],

  spicePlaque: [
    {
      id: 'plaque_1',
      speaker: 'pip',
      text: `Ah, the plaque from ${infamousDisaster.name}. Still a faint meringue crescent behind it.`,
    },
    {
      id: 'plaque_2',
      speaker: 'bram',
      text: `Hey, ${infamousDisaster.shortLabel} gave the hallway lovely ceiling texture!`,
    },
    {
      id: 'plaque_3',
      speaker: 'maren',
      text: aiCatchphrase.variants[1] ?? aiCatchphrase.primaryLine,
    },
  ],

  roastMachine: [
    {
      id: 'roast_1',
      speaker: 'bram',
      text: 'She gleams! Honestly, Sunday Roast 2.0 just needed a gentler gravy coefficient.',
    },
    {
      id: 'roast_2',
      speaker: 'pip',
      text: 'I have quietly unplugged the toaster module while he was celebrating.',
    },
  ],

  kitchenAllClean: [
    {
      id: 'allclean_1',
      speaker: 'bram',
      text: 'The whole kitchen shines! You are an absolute marvel, love — fancy a look outside?',
    },
    {
      id: 'allclean_2',
      speaker: 'pip',
      text: 'Kitchen 100% spotless. Only the rest of the island to go — no rush at all.',
    },
  ],
} as const;

export const SURFACE_SPOTLESS_OVERRIDES: Readonly<Record<string, KitchenBanterPoolKey>> = {
  'kitchen:spice_shelf': 'spicePlaque',
  'kitchen:roast_machine': 'roastMachine',
};
