/**
 * ============================================================================
 * BRAMBLEWICK — Shared Core Contracts & Type Definitions
 * ============================================================================
 * Single source of truth for module boundaries across:
 *   - architect  (src/core/, src/data/, src/sw/)
 *   - world-art  (src/render/, src/world/)
 *   - gameplay   (src/gameplay/, src/input/, src/audio/, src/ui/)
 * ============================================================================
 */

// ---------------------------------------------------------------------------
// 1. Build Channel & Strict Storage Isolation (aligned with src/env.ts)
// ---------------------------------------------------------------------------

import type { AppChannel } from '../env';

export type BuildChannel = AppChannel;

export interface StorageConfig {
  readonly channel: BuildChannel;
  /** 'bramblewick' for release, 'bramblewick-preview' for preview. */
  readonly prefix: 'bramblewick' | 'bramblewick-preview';
  /** IndexedDB database name (never touches any foreign DB on the origin). */
  readonly idbName: string;
  /** IndexedDB schema version (not SaveData schemaVersion). */
  readonly idbVersion: number;
  /** localStorage key for settings (kept completely separate from save slots). */
  readonly settingsStorageKey: string;
  /** localStorage key for lightweight UI metadata (backup reminder timers, etc.). */
  readonly metaStorageKey: string;
  /** Cache API prefix owned by this channel's Service Worker. */
  readonly cachePrefix: string;
}

// ---------------------------------------------------------------------------
// 2. Domain Identifiers (Complete Finished-Game Catalog)
// ---------------------------------------------------------------------------

export type RegionId =
  | 'farmstead'
  | 'sunmallow_orchard'
  | 'pebblecove_harbour'
  | 'mossglass_greenhouse'
  | 'teapot_peak';

export type GadgetId =
  | 'brass_nozzle'
  | 'suds_cannon'
  | 'pressure_lance'
  | 'kettle_hopper'
  | 'steam_wand'
  | 'whisk_spinner'
  | 'gale_bellows'
  | 'prism_sprayer';

export type GadgetTier = 1 | 2 | 3;

export type CropId =
  | 'fizzberry'
  | 'honey_turnip'
  | 'cloud_mint'
  | 'snap_pea'
  | 'puff_kelp'
  | 'salt_fig'
  | 'sun_ginger'
  | 'glow_chamomile'
  | 'velvet_plum'
  | 'frost_leek'
  | 'cloud_oat'
  | 'star_rhubarb';

export type MealId =
  | 'meal_fizzberry'
  | 'meal_turnip'
  | 'meal_mint'
  | 'meal_pea'
  | 'meal_kelp'
  | 'meal_fig'
  | 'meal_ginger'
  | 'meal_chamomile'
  | 'meal_plum'
  | 'meal_leek'
  | 'meal_oat'
  | 'meal_rhubarb'
  | 'meal_honest_soup';

export type ShrineId =
  | 'shrine_turning_wheel'
  | 'shrine_foam_bridge'
  | 'shrine_three_kettles'
  | 'shrine_cracked_shell'
  | 'shrine_harbour_rooftops'
  | 'shrine_singing_bell'
  | 'shrine_steamed_glass'
  | 'shrine_whirling_brush'
  | 'shrine_lantern_grove'
  | 'shrine_four_winds'
  | 'shrine_prism_arch'
  | 'shrine_grand_kettle';

export type CreatureId =
  | 'wool_lamb'
  | 'speckled_hen'
  | 'hedge_piglet'
  | 'orchard_bunny'
  | 'harbour_seal'
  | 'puffin_chick'
  | 'teacup_crab'
  | 'coastal_otter'
  | 'barn_owlet'
  | 'red_squirrel'
  | 'moss_tortoise'
  | 'woodland_fox'
  | 'highland_calf'
  | 'mountain_goat'
  | 'pine_marten'
  | 'meadow_skylark';

export type GrimeType =
  | 'roast_grime'
  | 'sticky_glaze'
  | 'baked_crust'
  | 'taffy_vine'
  | 'royal_crust';

export type SurfaceMaskTier = 'small' | 'medium' | 'hero';

export const SURFACE_MASK_DIMENSIONS: Record<SurfaceMaskTier, 32 | 64 | 128> = {
  small: 32,
  medium: 64,
  hero: 128,
} as const;

export type StoryBeatId =
  | 'intro_cold_open'
  | 'kitchen_washer_picked_up'
  | 'kitchen_first_spotless'
  | 'bram_and_pip_introduced'
  | 'first_tea_swap_offered'
  | 'first_creature_befriended'
  | 'first_crop_harvested'
  | 'suds_cannon_fixed'
  | 'orchard_gate_opened'
  | 'orchard_restored'
  | 'harbour_notebook_found'
  | 'harbour_restored'
  | 'greenhouse_pip_confession'
  | 'greenhouse_restored'
  | 'peak_mist_cleared'
  | 'roast_climax_started'
  | 'roast_climax_cleaned'
  | 'ending_honest_soup'
  | 'post_game_unlocked';

// ---------------------------------------------------------------------------
// 3. Washable Surfaces & Compact Half-Washed Mask Persistence
// ---------------------------------------------------------------------------

export type SurfaceMaterialSound =
  | 'ceramic'
  | 'copper'
  | 'wood'
  | 'terracotta'
  | 'enamel'
  | 'stone';

export interface WashableSurfaceDefinition {
  readonly surfaceId: string;
  readonly regionId: RegionId;
  readonly displayName: string;
  readonly maskTier: SurfaceMaskTier;
  readonly grimeType: GrimeType;
  /** Physical material hint for handmade texture look and wash foley shimmer. */
  readonly material?: SurfaceMaterialSound;
  /** Sparkle Dew awarded on Spotless completion. */
  readonly dewReward: number;
  /** Brass Cogs awarded (0 for ordinary furniture, 1-3 for landmarks/relays). */
  readonly cogReward: number;
  /** Optional crop seed discovered when this surface pops spotless. */
  readonly seedReward?: CropId;
  /** Optional raised farm bed ID unlocked when washed clean. */
  readonly unlocksFarmBedId?: string;
  /** Weight in regional cleanliness progress (default 1). */
  readonly weight?: number;
}

/**
 * Compact persisted snapshot for a SINGLE currently half-washed surface.
 * Untouched (0%) and Spotless (100%) surfaces never store mask bytes.
 */
export interface HalfWashedMaskSnapshot {
  readonly surfaceId: string;
  readonly width: 32 | 64 | 128;
  readonly height: 32 | 64 | 128;
  /** Encoding version: 1 = 2-bit quantized RLE + Base64. */
  readonly codecVersion: 1;
  /** RLE-compressed 2-bit mask payload encoded as Base64. */
  readonly encodedMask: string;
  /** Cached clean ratio [0..1] for quick UI summary before 3D scene mounts. */
  readonly cleanRatio: number;
}

export interface WashBrushStamp {
  readonly surfaceId: string;
  /** UV coordinates [0..1]. */
  readonly u: number;
  readonly v: number;
  /** Brush radius in UV space (0.02 - 0.25). */
  readonly radiusUv: number;
  /** Cleaning strength [0..1] after gadget vs grimeType effectiveness. */
  readonly strength: number;
  /** Active gadget doing the stamping (determines soak/crack/melt transitions). */
  readonly gadgetId: GadgetId;
}

export interface WashStampResult {
  readonly surfaceId: string;
  readonly previousRatio: number;
  readonly cleanRatio: number;
  readonly pixelsChanged: number;
  /** True on the exact stroke that crosses the Sparkle-Snap threshold. */
  readonly becameSpotless: boolean;
  /** True if grime resisted (e.g. Baked Crust hit by plain Brass Nozzle). */
  readonly resistedByGrimeType?: GrimeType;
}

// ---------------------------------------------------------------------------
// 4. Farm, Gadgets, Meals, Tea Ritual, Creatures & Shrines State
// ---------------------------------------------------------------------------

export interface FarmBedState {
  readonly bedId: string;
  readonly regionId: RegionId;
  readonly unlocked: boolean;
  readonly cropId: CropId | null;
  /** Normalized growth [0..1]. Crops never die or decay! */
  readonly growth: number;
  /** Remaining boosted growth timer in seconds from being splashed. */
  readonly wateredBoostSec: number;
}

export interface GadgetProgress {
  readonly unlocked: boolean;
  readonly tier: GadgetTier;
  /** Optional smooth fuel/charge gauge [0..1]; never strands the player. */
  readonly fuelCharge: number;
}

export type BuffKind =
  | 'proper_cuppa'
  | 'bubble_boots'
  | 'wide_sweep'
  | 'dew_magnet'
  | 'crisp_pressure'
  | 'feather_hop'
  | 'sparkle_eye'
  | 'warm_glow'
  | 'luminous_aura'
  | 'critter_charm'
  | 'spotless_snap'
  | 'breezy_stride'
  | 'jubilee_shine';

export interface ActiveBuff {
  readonly kind: BuffKind;
  readonly label: string;
  readonly sourceMealId?: MealId;
  readonly remainingSec: number;
  readonly durationSec: number;
}

export interface TeaRitualState {
  /** Whether Bram currently has a fresh tray ready at the Kitchen table. */
  readonly trayReady: boolean;
  /** True until the Ending: Bram cheerfully hands her His Cup by mistake. */
  readonly wrongCupServed: boolean;
  /** Total times Maren swapped mugs for the cosy bonus. */
  readonly totalSwaps: number;
  /** Number of spotless surfaces cleaned since last tea service. */
  readonly surfacesSinceLastTea: number;
}

export interface CreatureState {
  readonly creatureId: CreatureId;
  readonly rescued: boolean;
  /** Wash progress [0..1] if partially washed before running/reloading. */
  readonly washProgress: number;
  readonly timesPetted: number;
}

export interface ShrineState {
  readonly shrineId: ShrineId;
  readonly discovered: boolean;
  readonly completed: boolean;
}

export interface Vec3Tuple {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

// ---------------------------------------------------------------------------
// 5. Versioned Save Schema, 3-Slot Rolling Storage & Single-File Backup
// ---------------------------------------------------------------------------

export const CURRENT_SAVE_SCHEMA_VERSION = 1 as const;

export interface SaveData {
  readonly schemaVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly totalPlaySeconds: number;
  readonly player: {
    readonly regionId: RegionId;
    readonly position: Vec3Tuple;
    readonly yawRad: number;
    readonly equippedGadget: GadgetId;
  };
  readonly resources: {
    readonly sparkleDew: number;
    readonly brassCogs: number;
    readonly goldenKettleCharms: number;
  };
  /** Unlocked regions (always includes 'farmstead'). */
  readonly unlockedRegions: readonly RegionId[];
  /** Physical shortcut gates opened across the island. */
  readonly unlockedShortcuts: readonly string[];
  /** Surface IDs washed completely spotless (100%). */
  readonly cleanedSurfaceIds: readonly string[];
  /** Compact RLE-encoded masks for currently half-washed surfaces ONLY. */
  readonly halfWashedMasks: readonly HalfWashedMaskSnapshot[];
  /** Farm beds across the island. */
  readonly farmBeds: readonly FarmBedState[];
  /** Discovered crop seeds (infinite planting once unlocked). */
  readonly unlockedSeeds: readonly CropId[];
  /** Harvested crop inventory counts. */
  readonly cropInventory: Readonly<Partial<Record<CropId, number>>>;
  /** Gadget unlock & tier state. */
  readonly gadgets: Readonly<Partial<Record<GadgetId, GadgetProgress>>>;
  /** Meals tasted at least once (for her Kitchen Almanac). */
  readonly mealsTasted: readonly MealId[];
  /** Currently active tea or terrible-meal buffs. */
  readonly activeBuffs: readonly ActiveBuff[];
  /** Tea-cup swap ritual state. */
  readonly teaRitual: TeaRitualState;
  /** Creature rescue & petting records. */
  readonly creatures: Readonly<Partial<Record<CreatureId, CreatureState>>>;
  /** Shrine progress. */
  readonly shrines: Readonly<Partial<Record<ShrineId, ShrineState>>>;
  /** Porcelain Curio Teacups discovered & washed clean (placed on Kitchen Tea-Shelf). */
  readonly curioTeacupsFound: readonly string[];
  /** Cosy Farm Spruce-Ups unlocked with Sparkle Dew at Bram's Workbench. */
  readonly farmSpruceUps: readonly string[];
  /** Completed narrative milestones. */
  readonly storyBeats: readonly StoryBeatId[];
  /** True once the Ending cutscene has played and post-game is active. */
  readonly endingCompleted: boolean;
}

export type SaveSlotId = 'slot-0' | 'slot-1' | 'slot-2';

export interface SaveSlotRecord {
  readonly slotId: SaveSlotId;
  /** Monotonic save counter (1, 2, 3...) determining newest slot. */
  readonly generation: number;
  readonly schemaVersion: number;
  readonly savedAt: string;
  /** Deterministic integrity checksum over payloadJson. */
  readonly checksum: string;
  /** Canonical JSON string of SaveData. */
  readonly payloadJson: string;
}

export type SaveRecoveryStatus =
  | 'fresh'
  | 'loaded_latest'
  | 'recovered_previous_slot'
  | 'all_slots_corrupt';

export interface SaveLoadResult {
  readonly status: SaveRecoveryStatus;
  readonly data: SaveData | null;
  readonly loadedSlotId: SaveSlotId | null;
  readonly generation: number;
  /** Populated when status === 'recovered_previous_slot' for calm UI toast. */
  readonly recoveredFromSavedAt?: string;
  /** Non-fatal diagnostics (never shown raw to player). */
  readonly corruptedSlotIds: readonly SaveSlotId[];
}

export interface SaveWriteResult {
  readonly ok: boolean;
  readonly slotId?: SaveSlotId;
  readonly generation?: number;
  readonly errorKind?: 'quota_exceeded' | 'idb_unavailable' | 'unknown';
  readonly message?: string;
}

export interface BackupSummary {
  readonly exportedAt: string;
  readonly regionId: RegionId;
  readonly cleanedSurfacesCount: number;
  readonly rescuedCreaturesCount: number;
  readonly completedShrinesCount: number;
  readonly mugSwapsCount: number;
  readonly endingCompleted: boolean;
}

export interface BackupEnvelope {
  readonly magic: 'BRAMBLEWICK_BACKUP_V1';
  readonly channel: BuildChannel;
  readonly exportedAt: string;
  readonly schemaVersion: number;
  readonly checksum: string;
  readonly summary: BackupSummary;
  readonly data: SaveData;
}

// ---------------------------------------------------------------------------
// 6. Separate Player Settings (Never Overwritten by Save Slots or Restores)
// ---------------------------------------------------------------------------

export type TextScaleOption = 'normal' | 'large' | 'extra_large';
export type FrameRatePreference = 'auto_120' | 'cosy_60';

export interface PlayerSettings {
  readonly version: 1;
  readonly textScale: TextScaleOption;
  /** Camera orbit speed multiplier [0.4 .. 2.0]. */
  readonly cameraSensitivity: number;
  readonly invertCameraY: boolean;
  /** Raises Sparkle-Snap from 96% -> 90% & widens magnetic spray assist. */
  readonly washAssist: boolean;
  /** Gently tracks nearby grimy surfaces while holding Wash. */
  readonly autoAimSpray: boolean;
  /** Calms celebration bounce & camera bob. */
  readonly reducedMotion: boolean;
  /** Allows capping at 60 fps for cool battery-friendly sofa sessions. */
  readonly frameRatePreference: FrameRatePreference;
  /** Volumes [0 .. 1]. */
  readonly masterVolume: number;
  readonly musicVolume: number;
  readonly sfxVolume: number;
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  version: 1,
  textScale: 'normal',
  cameraSensitivity: 1.0,
  invertCameraY: false,
  washAssist: false,
  autoAimSpray: true,
  reducedMotion: false,
  frameRatePreference: 'auto_120',
  masterVolume: 0.85,
  musicVolume: 0.7,
  sfxVolume: 0.9,
} as const;

// ---------------------------------------------------------------------------
// 7. Unified Input & Cross-Module Event Contracts
// ---------------------------------------------------------------------------

export type ActiveInputMode = 'touch' | 'pencil' | 'gamepad' | 'keyboard_mouse';

export interface FrameInputState {
  readonly mode: ActiveInputMode;
  /** Movement vector [-1..1] in camera-relative XZ plane. */
  readonly moveX: number;
  readonly moveY: number;
  /** Camera look delta for this frame (radians). */
  readonly lookDeltaX: number;
  readonly lookDeltaY: number;
  /** True while main wash/gadget action is held. */
  readonly spraying: boolean;
  /** True when Apple Pencil or direct touch-aim specifies a screen NDC point. */
  readonly directAimActive: boolean;
  /** Normalized device coordinates [-1..1] for direct spray raycast. */
  readonly aimNdcX: number;
  readonly aimNdcY: number;
  /** Optional Apple Pencil pressure [0..1] for subtle nozzle fan shaping. */
  readonly penPressure: number;
  /** One-frame button triggers. */
  readonly interactPressed: boolean;
  readonly hopPressed: boolean;
  readonly pingSpeckPressed: boolean;
  readonly cycleGadgetDelta: -1 | 0 | 1;
}

export type GameEvent =
  | { readonly type: 'surface_progress'; readonly surfaceId: string; readonly cleanRatio: number }
  | { readonly type: 'surface_spotless'; readonly surfaceId: string; readonly dewReward: number; readonly cogReward: number }
  | { readonly type: 'grime_resisted'; readonly surfaceId: string; readonly grimeType: GrimeType }
  | { readonly type: 'pip_ping_requested'; readonly surfaceId: string | null }
  | { readonly type: 'tea_swapped'; readonly totalSwaps: number }
  | { readonly type: 'crop_planted'; readonly bedId: string; readonly cropId: CropId }
  | { readonly type: 'crop_harvested'; readonly bedId: string; readonly cropId: CropId; readonly count: number }
  | { readonly type: 'gadget_unlocked'; readonly gadgetId: GadgetId; readonly tier: GadgetTier }
  | { readonly type: 'meal_eaten'; readonly mealId: MealId; readonly buffKind: BuffKind }
  | { readonly type: 'creature_rescued'; readonly creatureId: CreatureId }
  | { readonly type: 'shrine_completed'; readonly shrineId: ShrineId }
  | { readonly type: 'story_beat'; readonly beatId: StoryBeatId }
  | { readonly type: 'dialogue_pill'; readonly speaker: 'bram' | 'pip' | 'maren'; readonly text: string; readonly durationMs: number }
  | { readonly type: 'save_status'; readonly status: 'saving' | 'saved' | 'quota_warning' | 'recovered'; readonly detail?: string }
  | { readonly type: 'backup_reminder_due'; readonly savesSinceBackup: number }
  | { readonly type: 'sw_update_ready'; readonly version: string };

export interface SurfaceCleanlinessThresholds {
  /** Normal spotless snap ratio (96% = zero pixel-hunting). */
  readonly normalSpotlessRatio: 0.96;
  /** Wash-Assist spotless snap ratio (90%). */
  readonly assistSpotlessRatio: 0.9;
  /** Minimum cleanliness before Pip's Ping Speck lights remaining smudges. */
  readonly pipPingRatio: 0.85;
}

export const WASH_THRESHOLDS: SurfaceCleanlinessThresholds = {
  normalSpotlessRatio: 0.96,
  assistSpotlessRatio: 0.9,
  pipPingRatio: 0.85,
} as const;
