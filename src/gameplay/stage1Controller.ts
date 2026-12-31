import { AudioEngine, type MusicThemeId } from '../audio/audioEngine';
import {
  ACTIVE_STORAGE_CONFIG,
  BackupReminderTracker,
  GameState,
  SaveStore,
  SettingsStore,
  createFreshSaveData,
  exportFarmBackup,
  parseAndValidateBackup,
  type ActiveBuff,
  type ActiveInputMode,
  type AlmanacSummary,
  type BackupEnvelope,
  type CharmPerkStatus,
  type ClimaxStateSummary,
  type CreatureId,
  type CreatureState,
  type CropId,
  type FarmBedState,
  type GadgetId,
  type GadgetProgress,
  type GameEvent,
  type GrimeType,
  type MealId,
  type PlayerSettings,
  type RegionProgressSummary,
  type SaveRecoveryStatus,
  type SaveSlotId,
  type SaveWriteResult,
  type ShrineId,
  type ShrineProgressSummary,
  type StorageConfig,
  type StoryBeatId,
  type SurfaceMaskTier,
  type TeaRitualState,
  type Vec3Tuple,
  type ZoneId,
} from '../core';
import {
  CREATURES_CATALOG,
  CREATURE_MAP,
  CROPS_CATALOG,
  CROP_MAP,
  CURIO_TEACUPS_CATALOG,
  CURIO_TEACUP_MAP,
  FARM_SPRUCE_UPS_CATALOG,
  GADGETS_CATALOG,
  GADGET_MAP,
  MEALS_CATALOG,
  SHRINE_MAP,
} from '../data/catalog';
import { ALL_ZONE_LABELS } from '../data/orchard';
import { STAGE3D_ALL_SURFACES } from '../data/peak';

const STAGE3D_SURFACE_MAP = new Map(STAGE3D_ALL_SURFACES.map((s) => [s.surfaceId, s]));
import { PERSONAL_DETAILS } from '../data/personal';
import {
  APP_BUILD_ID,
  APP_CHANNEL,
  APP_VERSION,
  IS_PREVIEW,
  STORAGE_PREFIX,
  initBrowserAlmanac,
} from '../env';
import { InputManager } from '../input/inputManager';
import type { RendererPerfStats, WebGLMode } from '../render/renderer';
import { registerServiceWorker, type SwRegistrationHandle } from '../sw/register';
import type { AlmanacViewModel } from '../ui/almanacDrawer';
import type { EndingViewModel } from '../ui/endingOverlay';
import {
  BramblewickHud,
  type GadgetTrayItem,
  type PlantSeedOption,
  type TargetSurfaceSnapshot,
} from '../ui/hud';
import type { TerribleMealCardModel } from '../ui/mealsDrawer';
import type { WorkbenchViewModel } from '../ui/workbenchDrawer';
import {
  mountStage1World,
  type NearbyInteraction,
  type Stage1WorldController,
  type WorldFrameSnapshot,
} from '../world/stage1World';

const FIRST_ACTIVE_WASH_AUTOSAVE_SEC = 2.5;
const ACTIVE_WASH_AUTOSAVE_SEC = 12;
const QUIET_WASH_AUTOSAVE_SEC = 1.2;
const WASH_TARGET_STICKY_SEC = 2.4;
const FLOOR_OVERSHOOT_GRACE_SEC = 0.35;
const AI_KEYWORD_REGEX =
  /\b(ai|neural|algorithm|operational|vision model|coefficient|squeegee|smart|model|cookbook|telemetry)\b/i;

const BRUSH_RADIUS_BY_TIER: Record<SurfaceMaskTier, number> = {
  small: 0.16,
  medium: 0.125,
  hero: 0.095,
};

const ZONE_HUD_LABELS: Readonly<Record<string, string>> = {
  kitchen: 'Kitchen',
  farmstead_yard: 'Farmstead',
  shrine_turning_wheel: 'Turning Wheel',
  sunmallow_orchard: 'Orchard',
  shrine_foam_bridge: 'Foam Bridge',
  shrine_three_kettles: 'Three Kettles',
  pebblecove_harbour: 'Harbour',
  shrine_cracked_shell: 'Cracked Shell',
  shrine_harbour_rooftops: 'Rooftops',
  shrine_singing_bell: 'Singing Bell',
  mossglass_greenhouse: 'Greenhouse',
  shrine_steamed_glass: 'Steamed Glass',
  shrine_whirling_brush: 'Whirling Brush',
  shrine_lantern_grove: 'Lantern Grove',
  teapot_peak: 'Teapot Peak',
  shrine_four_winds: 'Four Winds',
  shrine_prism_arch: 'Prism Arch',
  shrine_grand_kettle: 'Grand Kettle',
};

const SURFACE_TO_BED_ID: Readonly<Record<string, string>> = {
  'yard:bed_nw': 'bed:garden_nw',
  'yard:bed_ne': 'bed:garden_ne',
  'yard:bed_sw': 'bed:garden_sw',
  'yard:bed_se': 'bed:garden_se',
  'orchard:bed_west': 'bed:orchard_west',
  'orchard:bed_east': 'bed:orchard_east',
  'harbour:bed_north': 'bed:harbour_north',
  'harbour:bed_south': 'bed:harbour_south',
  'greenhouse:bed_east': 'bed:greenhouse_east',
  'greenhouse:bed_west': 'bed:greenhouse_west',
  'peak:bed_west': 'bed:peak_west',
  'peak:bed_east': 'bed:peak_east',
};

const SHRINE_ZONE_TO_ID: Readonly<Record<string, ShrineId>> = {
  shrine_turning_wheel: 'shrine_turning_wheel',
  shrine_foam_bridge: 'shrine_foam_bridge',
  shrine_three_kettles: 'shrine_three_kettles',
  shrine_cracked_shell: 'shrine_cracked_shell',
  shrine_harbour_rooftops: 'shrine_harbour_rooftops',
  shrine_singing_bell: 'shrine_singing_bell',
  shrine_steamed_glass: 'shrine_steamed_glass',
  shrine_whirling_brush: 'shrine_whirling_brush',
  shrine_lantern_grove: 'shrine_lantern_grove',
  shrine_four_winds: 'shrine_four_winds',
  shrine_prism_arch: 'shrine_prism_arch',
  shrine_grand_kettle: 'shrine_grand_kettle',
};

const ACTIVE_SHRINE_IDS: readonly ShrineId[] = [
  'shrine_turning_wheel',
  'shrine_foam_bridge',
  'shrine_three_kettles',
  'shrine_cracked_shell',
  'shrine_harbour_rooftops',
  'shrine_singing_bell',
  'shrine_steamed_glass',
  'shrine_whirling_brush',
  'shrine_lantern_grove',
  'shrine_four_winds',
  'shrine_prism_arch',
  'shrine_grand_kettle',
] as const;

const REGION_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  farmstead: 'Bramblewick Farm',
  sunmallow_orchard: 'Sunmallow Orchard',
  pebblecove_harbour: 'Pebblecove Harbour',
  mossglass_greenhouse: 'Mossglass Greenhouse',
  teapot_peak: 'Teapot Peak',
};

const GRIME_DISPLAY_LABELS: Readonly<Record<GrimeType, string>> = {
  roast_grime: 'Roast Grime',
  sticky_glaze: 'Sticky Glaze',
  baked_crust: 'Baked Crust',
  taffy_vine: 'Taffy-Vines',
  royal_crust: 'Royal Crust',
};

const GADGET_TRAY_SHORT_LABELS: Readonly<Partial<Record<GadgetId, string>>> = {
  brass_nozzle: 'Nozzle',
  suds_cannon: 'Suds',
  pressure_lance: 'Lance',
  kettle_hopper: 'Hopper',
  steam_wand: 'Steam',
  whisk_spinner: 'Whisk',
  gale_bellows: 'Gale',
  prism_sprayer: 'Prism',
};

function zoneToMusicTheme(zoneId: ZoneId): MusicThemeId {
  switch (zoneId) {
    case 'farmstead_yard':
      return 'farmstead_yard';
    case 'shrine_turning_wheel':
      return 'shrine_turning_wheel';
    case 'sunmallow_orchard':
      return 'sunmallow_orchard';
    case 'shrine_foam_bridge':
      return 'shrine_foam_bridge';
    case 'shrine_three_kettles':
      return 'shrine_three_kettles';
    case 'pebblecove_harbour':
      return 'pebblecove_harbour';
    case 'shrine_cracked_shell':
      return 'shrine_cracked_shell';
    case 'shrine_harbour_rooftops':
      return 'shrine_harbour_rooftops';
    case 'shrine_singing_bell':
      return 'shrine_singing_bell';
    case 'mossglass_greenhouse':
      return 'mossglass_greenhouse';
    case 'shrine_steamed_glass':
      return 'shrine_steamed_glass';
    case 'shrine_whirling_brush':
      return 'shrine_whirling_brush';
    case 'shrine_lantern_grove':
      return 'shrine_lantern_grove';
    case 'teapot_peak':
      return 'teapot_peak';
    case 'shrine_four_winds':
      return 'shrine_four_winds';
    case 'shrine_prism_arch':
      return 'shrine_prism_arch';
    case 'shrine_grand_kettle':
      return 'shrine_grand_kettle';
    default:
      return 'kitchen';
  }
}

function parentZoneForShrine(zoneId: ZoneId): ZoneId {
  if (
    zoneId === 'shrine_four_winds' ||
    zoneId === 'shrine_prism_arch' ||
    zoneId === 'shrine_grand_kettle'
  ) {
    return 'teapot_peak';
  }
  if (
    zoneId === 'shrine_steamed_glass' ||
    zoneId === 'shrine_whirling_brush' ||
    zoneId === 'shrine_lantern_grove'
  ) {
    return 'mossglass_greenhouse';
  }
  if (
    zoneId === 'shrine_cracked_shell' ||
    zoneId === 'shrine_harbour_rooftops' ||
    zoneId === 'shrine_singing_bell'
  ) {
    return 'pebblecove_harbour';
  }
  if (zoneId === 'shrine_foam_bridge' || zoneId === 'shrine_three_kettles') {
    return 'sunmallow_orchard';
  }
  return 'farmstead_yard';
}

export interface BramblewickSaveStatusSnapshot {
  readonly dbName: string;
  readonly storagePrefix: string;
  readonly loadStatus: SaveRecoveryStatus;
  readonly lastSlotId: SaveSlotId | null;
  readonly lastGeneration: number;
  readonly lastSaveOk: boolean | null;
  readonly lastSaveErrorKind: SaveWriteResult['errorKind'] | null;
  readonly persistenceState: boolean | null;
  readonly savesSinceBackup: number;
  readonly dirtyPending: boolean;
}

export interface BramblewickStateSnapshot {
  readonly ready: boolean;
  readonly paused: boolean;
  readonly frameCount: number;
  readonly inputMode: ActiveInputMode;
  readonly spraying: boolean;
  readonly zoneId: ZoneId;
  readonly zoneProgress: RegionProgressSummary;
  readonly regionProgress: RegionProgressSummary;
  readonly resources: {
    readonly sparkleDew: number;
    readonly brassCogs: number;
    readonly goldenKettleCharms: number;
  };
  readonly teaRitual: Readonly<TeaRitualState>;
  readonly activeBuffs: readonly ActiveBuff[];
  readonly playerPose: {
    readonly position: Vec3Tuple;
    readonly yawRad: number;
  };
  readonly equippedGadget: GadgetId;
  readonly unlockedGadgets: readonly GadgetId[];
  readonly gadgets: Readonly<Partial<Record<GadgetId, GadgetProgress>>>;
  readonly farmBeds: readonly FarmBedState[];
  readonly unlockedSeeds: readonly CropId[];
  readonly cropInventory: Readonly<Partial<Record<CropId, number>>>;
  readonly creatures: readonly CreatureState[];
  readonly shrineTurningWheel: ShrineProgressSummary | null;
  readonly shrines: Readonly<Partial<Record<ShrineId, ShrineProgressSummary>>>;
  readonly curioTeacupsFound: readonly string[];
  readonly stickyNotesRead: readonly string[];
  readonly activeCharmPerks: readonly CharmPerkStatus[];
  readonly almanacSummary: AlmanacSummary;
  readonly farmSpruceUps: readonly string[];
  readonly mealsTasted: readonly MealId[];
  readonly unlockedShortcuts: readonly string[];
  readonly storyBeats: readonly StoryBeatId[];
  readonly climax: ClimaxStateSummary;
  readonly endingCompleted: boolean;
  readonly activeTarget: TargetSurfaceSnapshot | null;
  readonly nearbyInteraction: NearbyInteraction | null;
  readonly settings: PlayerSettings;
}

/**
 * Clean, read-only / non-cheating inspection handle exposed on `window.__bramblewick`
 * to support automated playthrough checks and independent verification.
 */
export interface BramblewickInspectionHandle {
  readonly channel: 'preview' | 'release';
  readonly storagePrefix: 'bramblewick-preview' | 'bramblewick';
  readonly version: string;
  readonly buildId: string;
  readonly standalone: boolean;
  readonly almanacEnabled: boolean;
  readonly webglMode: WebGLMode;
  readonly getStateSnapshot: () => BramblewickStateSnapshot;
  readonly getPerfStats: () => RendererPerfStats | null;
  readonly getSaveStatus: () => BramblewickSaveStatusSnapshot;
  readonly getSurfaceIds: () => readonly string[];
  readonly getAllSurfaceIds: () => readonly string[];
  readonly getZoneSurfaceIds: (zoneId: ZoneId) => readonly string[];
  readonly getSurfaceCleanRatio: (surfaceId: string) => number;
  readonly getSurfaceScreenPoint: (
    surfaceId: string,
  ) => { readonly x: number; readonly y: number; readonly visible: boolean } | null;
  readonly getCreatureScreenPoint: (
    creatureId: CreatureId,
  ) => { readonly x: number; readonly y: number; readonly visible: boolean } | null;
  readonly flushSave: () => Promise<SaveWriteResult | null>;
}

declare global {
  interface Window {
    __bramblewick?: BramblewickInspectionHandle;
  }
}

export interface Stage1GameOptions {
  readonly storageConfig?: StorageConfig;
  readonly saveStore?: SaveStore;
  readonly settingsStore?: SettingsStore;
  readonly backupReminder?: BackupReminderTracker;
  readonly worldFactory?: (
    container: HTMLElement,
    initialSettings: PlayerSettings,
  ) => Stage1WorldController;
  readonly skipServiceWorker?: boolean;
}

export interface Stage1GameHandle {
  readonly ready: Promise<void>;
  readonly flushSave: () => Promise<SaveWriteResult | null>;
  readonly getInspectionHandle: () => BramblewickInspectionHandle;
  readonly dispose: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatRecipeCost(
  sparkleDew: number,
  brassCogs: number,
  crops: Readonly<Partial<Record<CropId, number>>>,
): string {
  const parts: string[] = [];
  for (const [cid, count] of Object.entries(crops)) {
    if (!count || count <= 0) continue;
    const def = CROP_MAP.get(cid as CropId);
    parts.push(`${count} ${def?.name ?? cid}`);
  }
  if (brassCogs > 0) parts.push(`${brassCogs} ${brassCogs === 1 ? 'Cog' : 'Cogs'}`);
  if (sparkleDew > 0) parts.push(`${sparkleDew} Dew`);
  return parts.length > 0 ? parts.join(' · ') : 'Free';
}

/**
 * Mounts the complete playable Bramblewick game (Stage 1 Kitchen + Stage 2
 * Farmstead Yard & Turning Wheel + Stage 3A Sunmallow Orchard, Shrines 2-3,
 * Creatures #2-4, Cloud-Mint, Mk III Gadgets, Curio Tea-Shelf & Farm Almanac)
 * inside `container`.
 */
export function mountStage1Game(
  container: HTMLElement,
  options: Stage1GameOptions = {},
): Stage1GameHandle {
  const { standalone, almanacEnabled } = initBrowserAlmanac();

  const storageConfig = options.storageConfig ?? ACTIVE_STORAGE_CONFIG;
  const settingsStore = options.settingsStore ?? new SettingsStore({ config: storageConfig });
  // Respect OS prefers-reduced-motion as a gentle initial default on fresh boot (never overrides saved user choice)
  if (
    !options.settingsStore &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    try {
      if (window.localStorage.getItem(storageConfig.settingsStorageKey) === null) {
        settingsStore.update({ ...settingsStore.get(), reducedMotion: true });
      }
    } catch {
      // Ignore private-mode storage reads
    }
  }
  const saveStore = options.saveStore ?? new SaveStore({ config: storageConfig });
  const backupReminder = options.backupReminder ?? new BackupReminderTracker({ config: storageConfig });

  const stageEl = document.createElement('div');
  stageEl.className = 'bw-stage';
  container.appendChild(stageEl);

  const audio = new AudioEngine();
  audio.applySettings(settingsStore.get());

  let disposed = false;
  let readyFlag = false;
  let paused = false;
  let frameCount = 0;
  let rafId: number | null = null;
  let lastFrameTimeMs = performance.now();

  let world: Stage1WorldController | null = null;
  let input: InputManager | null = null;
  let swHandle: SwRegistrationHandle | null = null;
  let gameState: GameState = new GameState(createFreshSaveData(), STAGE3D_ALL_SURFACES, performance.now());
  let unsubGameEvents: (() => void) | null = null;

  // Save orchestration state
  let loadStatus: SaveRecoveryStatus = 'fresh';
  let lastSaveOk: boolean | null = null;
  let lastSaveErrorKind: SaveWriteResult['errorKind'] | null = null;
  let dirtySinceLastSave = false;
  let hasCompletedFirstWashAutosave = false;
  let activeWashDirtySec = 0;
  let quietSinceWashSec = 0;
  let saveInFlight: Promise<SaveWriteResult> | null = null;
  let saveQueued = false;
  let backupReminderShownThisSession = false;

  // Live HUD & interaction tracking
  let lastWorldSnap: WorldFrameSnapshot | null = null;
  let activeTarget: TargetSurfaceSnapshot | null = null;
  let stickyWashSurfaceId: string | null = null;
  let stickyWashRemainingSec = 0;
  let floorOvershootSec = 0;
  let spotlessFlashSurface: TargetSurfaceSnapshot | null = null;
  let spotlessFlashRemainingSec = 0;
  let lastSpraying = false;
  let kitchenSpotlessCelebrated = false;
  let aiReplyIdx = 0;
  let hudStatsSyncCooldown = 0;
  let lastResistSfxMs = -Infinity;
  let lastPlantBedId: string | null = null;
  let lastPlantSeedsKey = '';
  let lastGadgetTrayKey = '';
  let lastNearbyPoiKey = '';
  const gentleGlowPingedSurfaces = new Set<string>();

  // -------------------------------------------------------------------------
  // Drawer View-Model Builders (Workbench, Terrible Meals, Farm Almanac)
  // -------------------------------------------------------------------------
  function buildWorkbenchViewModel(): WorkbenchViewModel {
    const res = gameState.getResources();
    const inv = gameState.getCropInventory();
    const cropParts: string[] = [];
    for (const [cid, count] of Object.entries(inv)) {
      if (!count || count <= 0) continue;
      const def = CROP_MAP.get(cid as CropId);
      cropParts.push(`${count} ${def?.name ?? cid}`);
    }

    const gadgets = GADGETS_CATALOG.map((def) => {
      const prog = gameState.getGadgetProgress(def.gadgetId);
      const check = gameState.canCraftOrUpgradeGadget(def.gadgetId);
      const maxTier = def.tiers[def.tiers.length - 1]?.tier ?? 3;
      const maxed = prog.unlocked && check.reason === 'max_tier';
      const nextRecipe = check.recipe;
      const actionLabel = !prog.unlocked
        ? `Fix ${def.shortName}`
        : `Upgrade to Mk ${nextRecipe?.tier ?? maxTier}`;
      const costSummary = nextRecipe
        ? formatRecipeCost(nextRecipe.sparkleDew, nextRecipe.brassCogs, nextRecipe.crops)
        : 'Maxed';

      return {
        gadgetId: def.gadgetId,
        name: def.name,
        bramOriginalName: def.bramOriginalName,
        description: nextRecipe?.perkSummary ?? def.description,
        unlocked: prog.unlocked,
        tier: prog.tier,
        maxTier,
        actionLabel,
        costSummary,
        canAfford: check.ok,
        maxed,
      };
    });

    const unlockedSpruces = new Set(gameState.getUnlockedSpruceUps());
    const spruceUps = FARM_SPRUCE_UPS_CATALOG.map((def) => ({
      id: def.spruceId,
      name: def.name,
      description: def.description,
      dewCost: def.dewCost,
      unlocked: unlockedSpruces.has(def.spruceId),
      canAfford: gameState.canUnlockFarmSpruceUp(def.spruceId),
    }));

    return {
      sparkleDew: res.sparkleDew,
      brassCogs: res.brassCogs,
      cropSummary: cropParts.join(' · '),
      gadgets,
      spruceUps,
    };
  }

  function buildEndingViewModel(): EndingViewModel {
    const summary = gameState.getAlmanacSummary();
    return {
      overallCleanPct: summary.overallCleanRatio * 100,
      spotlessSurfaces: summary.spotlessSurfaces,
      totalSurfaces: summary.totalSurfaces,
      rescuedAnimalsCount: summary.rescuedCreaturesCount,
      totalAnimalsCount: summary.totalCreaturesCount,
      goldenKettleCharms: summary.goldenKettleCharms,
      totalShrinesCount: summary.totalShrinesCount,
      curiosFoundCount: summary.curiosFoundCount,
      totalCuriosCount: summary.totalCuriosCount,
      mealsTastedCount: summary.mealsTastedCount,
      mugSwaps: summary.mugSwaps,
    };
  }

  function triggerHeartfeltEndingFlow(): void {
    gameState.completeEnding();
    if (gameState.getCurrentZone() !== 'kitchen') {
      transitionToZone('kitchen');
    }
    stickyWashSurfaceId = null;
    stickyWashRemainingSec = 0;
    spotlessFlashSurface = null;
    spotlessFlashRemainingSec = 0;
    floorOvershootSec = 0;
    activeTarget = null;
    hud.updateTargetSurface(null);
    world?.setEndingCompleted?.(true);
    world?.setTeaTrayState(false);
    world?.setProperCuppaActive(true);
    world?.triggerBramReaction('wave');
    audio.playEndingFanfare();
    audio.setMusicTheme('ending_lullaby');
    syncHudStatsImmediate();
    updateContextualPrompts();
    hud.openEndingOverlay(buildEndingViewModel());
    dirtySinceLastSave = true;
    void requestAutosave();
  }

  function buildMealsViewModels(): readonly TerribleMealCardModel[] {
    const tasted = new Set(gameState.getMealsTasted());
    const activeMealIds = new Set(
      gameState
        .getActiveBuffs()
        .map((b) => b.sourceMealId)
        .filter((id): id is MealId => Boolean(id)),
    );
    const endingDone = gameState.isEndingCompleted();

    return MEALS_CATALOG.filter((m) => m.cropId !== null || (endingDone && m.mealId === 'meal_honest_soup')).map(
      (m) => {
        const cropId = m.cropId ?? 'frost_leek';
        const cropDef = m.cropId ? CROP_MAP.get(m.cropId) : undefined;
        return {
          mealId: m.mealId,
          cropId,
          cropName: m.cropId ? cropDef?.name ?? m.cropId : 'Bram’s Hand-Made Pot (Free)',
          cropOwned: m.cropId ? gameState.getCropCount(m.cropId) : 1,
          grandName: m.bramName,
          visualLook: m.visualLook,
          pipNote: m.pipNote,
          buffLabel: m.buffLabel,
          tasted: tasted.has(m.mealId),
          active: activeMealIds.has(m.mealId),
        };
      },
    );
  }

  function computeGentleNextStepNote(): string {
    const overall = gameState.getRegionProgress();
    if (overall.allSpotless) {
      return `🫖 Pip's Note: Every single corner of Bramblewick gleams 100% spotless! Time for a well-earned cuppa in your ${PERSONAL_DETAILS.herCup.name}.`;
    }
    const climax = gameState.getClimaxState();
    if (gameState.isEndingCompleted()) {
      return "🫖 Pip's Note: Bramblewick is yours at your own pace — polish remaining corners, collect all 12 curios & pet all 16 farm friends!";
    }
    if (climax.readyForEnding) {
      return "🫖 Pip's Note: Sunday Roast 2.0 is calm! Step home to the Farmhouse Kitchen for Bram's Honest Soup and a proper cuppa.";
    }
    if (gameState.isZoneFastTravelUnlocked('teapot_peak')) {
      return "🫖 Pip's Note: Craft the Rainbow Prism Sprayer on Teapot Peak and wash all 3 phases of Bram's Sunday Roast 2.0!";
    }
    if (gameState.isZoneFastTravelUnlocked('mossglass_greenhouse')) {
      return "🫖 Pip's Note: Grow Sun-Ginger for the Steam Wand, melt Taffy-Vines in Mossglass Greenhouse & open the Canopy Rope-Way to Teapot Peak.";
    }
    if (gameState.isZoneFastTravelUnlocked('pebblecove_harbour')) {
      return "🫖 Pip's Note: Grow Snap-Peas for the Pressure Lance, crack Baked Crust in Pebblecove Harbour & wake the Lighthouse!";
    }
    if (gameState.isShortcutUnlocked('orchard_gate')) {
      return "🫖 Pip's Note: Polish Sunmallow Orchard's landmarks & Old Stone Bridge to open the coastal path to Pebblecove Harbour.";
    }
    if (gameState.hasStoryBeat('yard_entered')) {
      return "🫖 Pip's Note: Wash a Farmstead raised bed, grow Fizzberries & fix the Suds Cannon at Bram's Workbench to clear the Orchard Gate.";
    }
    return "🫖 Pip's Note: Polish a few cosy Kitchen corners, swap tea mugs with Bram, then step out the Dutch Door to your sunny Farmstead!";
  }

  function buildAlmanacViewModel(): AlmanacViewModel {
    const summary = gameState.getAlmanacSummary();
    const currentZone = gameState.getCurrentZone();
    const foundCurios = new Set(gameState.getCurioTeacupsFound());

    const activePerks = summary.charmPerks.filter((p) => p.unlocked);
    const nextPerk = summary.charmPerks.find((p) => !p.unlocked);
    const charmPerkNote =
      activePerks.length > 0
        ? `✨ Active Perk: ${activePerks.map((p) => `${p.name} (${p.description.split(' — ')[0]})`).join(' · ')}`
        : nextPerk
          ? `Collect ${nextPerk.requiredCharms} Golden Kettle Charms for ${nextPerk.name} (${nextPerk.description.split(' — ')[0]}).`
          : 'All Golden Kettle Charm perks unlocked!';

    const zones = summary.zones.map((z) => ({
      zoneId: z.zoneId,
      label: z.label,
      cleanPct: z.cleanRatio * 100,
      spotlessCount: z.spotlessCount,
      totalCount: z.totalCount,
      unlocked: z.unlocked,
      isCurrent: z.zoneId === currentZone,
      canFastTravel: z.unlocked,
    }));

    const animals = CREATURES_CATALOG.map((def) => {
      const st = gameState.getCreatureState(def.creatureId);
      return {
        creatureId: def.creatureId,
        name: def.cleanName,
        home: def.farmHome,
        rescued: Boolean(st?.rescued),
        timesPetted: st?.timesPetted ?? 0,
      };
    });

    const curios = CURIO_TEACUPS_CATALOG.map((c) => ({
      curioId: c.curioId,
      name: c.name,
      regionLabel: REGION_DISPLAY_LABELS[c.regionId] ?? c.regionId,
      found: foundCurios.has(c.curioId),
    }));

    return {
      overallCleanPct: summary.overallCleanRatio * 100,
      mugSwaps: summary.mugSwaps,
      goldenKettleCharms: summary.goldenKettleCharms,
      charmPerkNote,
      nextStepNote: computeGentleNextStepNote(),
      tastedMealsCount: summary.mealsTastedCount,
      totalMealsCount: summary.totalMealsCount,
      unlockedSeedsCount: gameState.getUnlockedSeeds().length,
      totalCropsCount: CROPS_CATALOG.length,
      completedShrinesCount: summary.completedShrinesCount,
      totalShrinesCount: summary.totalShrinesCount,
      zones,
      animals,
      curios,
    };
  }

  // -------------------------------------------------------------------------
  // HUD Callbacks & Creation
  // -------------------------------------------------------------------------
  const hud = new BramblewickHud(
    stageEl,
    {
      onSettingsChange: (next) => {
        settingsStore.update(next);
      },
      onSprayHoldChange: (held) => {
        audio.unlock();
        input?.setUiSprayHeld(held);
      },
      onSprayLockToggle: () => {
        audio.unlock();
        const locked = input?.toggleSprayLock() ?? false;
        hud.setSprayingState(lastSpraying || locked, locked);
      },
      onTeaSwapClick: () => {
        audio.unlock();
        performTeaSwap();
      },
      onPipPingClick: () => {
        audio.unlock();
        triggerPipPingAction();
      },
      onAiCatchphraseClick: () => {
        audio.unlock();
        const variants = PERSONAL_DETAILS.aiCatchphrase.variants;
        const line = variants[aiReplyIdx % variants.length] ?? PERSONAL_DETAILS.aiCatchphrase.primaryLine;
        aiReplyIdx += 1;
        audio.playDialoguePip('maren');
        hud.showDialoguePill('maren', line, 3600);
        world?.triggerBramReaction('laugh');
      },
      onEquipGadget: (gadgetId) => {
        audio.unlock();
        equipGadgetAction(gadgetId);
      },
      onContextActionClick: () => {
        audio.unlock();
        handleContextInteract();
      },
      onPlantSeedClick: (cropId) => {
        audio.unlock();
        handlePlantSeed(cropId);
      },
      onCraftOrUpgradeGadget: (gadgetId) => {
        audio.unlock();
        const res = gameState.craftOrUpgradeGadget(gadgetId);
        if (!res.ok) return;
        audio.playWorkbenchUpgrade();
        const equipped = gameState.getPlayerPose().equippedGadget;
        world?.setEquippedGadget?.(equipped);
        if (res.newTier) {
          world?.setGadgetTier?.(gadgetId, res.newTier);
        }
        world?.triggerBramReaction('wave');
        world?.triggerMarenCelebration();
        syncGadgetTrayImmediate();
        syncHudStatsImmediate();
        hud.renderWorkbench(buildWorkbenchViewModel());
        const def = GADGET_MAP.get(gadgetId);
        const unlockTip =
          gadgetId === 'pressure_lance'
            ? 'Try it on Baked Crust!'
            : gadgetId === 'kettle_hopper'
              ? 'Tap Hop for cosy steam hops & rooftop glides!'
              : gadgetId === 'steam_wand'
                ? 'Try it on Taffy-Vines!'
                : gadgetId === 'whisk_spinner'
                  ? 'Swirl wide glowing foam rings across mosaic floors!'
                  : gadgetId === 'gale_bellows'
                    ? 'Gust misted highland ridges and windmills clean!'
                    : gadgetId === 'prism_sprayer'
                      ? 'Dissolves Royal Crust and every grime in rainbow ribbons!'
                      : 'Try it on Sticky Glaze!';
        hud.showInfoToast(
          res.newlyUnlocked
            ? `✨ ${def?.name ?? gadgetId} fixed and ready! ${unlockTip}`
            : `✨ ${def?.name ?? gadgetId} upgraded to Mk ${res.newTier}!`,
          'warm',
          4200,
        );
        dirtySinceLastSave = true;
        void requestAutosave();
      },
      onUnlockSpruceUp: (spruceUpId) => {
        audio.unlock();
        if (!gameState.unlockFarmSpruceUp(spruceUpId)) return;
        audio.playWorkbenchUpgrade();
        world?.syncFarmSpruceUps?.(gameState.getUnlockedSpruceUps());
        syncHudStatsImmediate();
        hud.renderWorkbench(buildWorkbenchViewModel());
        hud.showInfoToast('🌸 Cosy Farm Spruce-Up added to Bramblewick Farm!', 'warm', 3800);
        dirtySinceLastSave = true;
        void requestAutosave();
      },
      onCookMeal: (mealId) => {
        audio.unlock();
        const res = gameState.cookAndEatMeal(mealId);
        if (!res.ok) return;
        audio.playTerribleMeal();
        world?.triggerBramReaction('laugh');
        hud.setMealsOpen(false);
        syncHudStatsImmediate();
        if (res.pipNote) {
          hud.showInfoToast(`🍽 ${res.buff?.label ?? 'Buff active!'} — Pip: "${res.pipNote}"`, 'warm', 5200);
        }
        dirtySinceLastSave = true;
        void requestAutosave();
      },
      onOpenAlmanacRequest: () => {
        audio.unlock();
        hud.setAlmanacOpen(true, buildAlmanacViewModel());
      },
      onFastTravel: (zoneId) => {
        audio.unlock();
        if (gameState.isZoneFastTravelUnlocked(zoneId)) {
          transitionToZone(zoneId);
        }
      },
      onHopClick: () => {
        audio.unlock();
        input?.triggerHop();
      },
      onEndingKeepPlaying: () => {
        audio.setMusicTheme(zoneToMusicTheme(gameState.getCurrentZone()));
        syncHudStatsImmediate();
        updateContextualPrompts();
        hud.showInfoToast(
          '☕ Welcome home! Keep exploring, petting all 16 farm friends & clinking mugs whenever you like.',
          'warm',
          4800,
        );
      },
      onPauseOpenChange: (open) => {
        paused = open;
        input?.setPaused(open);
        if (open) {
          audio.updateSpray(false);
          if (dirtySinceLastSave) {
            void requestAutosave();
          }
        }
      },
      onBackupExport: async () => {
        const snapshot = gameState.toSaveData();
        const res = await exportFarmBackup(snapshot, { channel: APP_CHANNEL });
        if (res.ok) {
          backupReminder.recordBackupCompleted();
          hud.hideStorageFullBanner();
          return {
            ok: true,
            message:
              res.method === 'share_sheet'
                ? 'Farm backup shared safely!'
                : `Farm backup downloaded (${res.filename}).`,
          };
        }
        if (res.method === 'cancelled') {
          return { ok: false, message: 'Backup cancelled — you can back up any time.' };
        }
        return { ok: false, message: res.error ?? 'Could not export backup file.' };
      },
      onBackupParseFile: async (file) => {
        try {
          const text = await file.text();
          const parsed = parseAndValidateBackup(text);
          if (!parsed.ok) {
            return { ok: false, message: parsed.message };
          }
          return {
            ok: true,
            summary: parsed.envelope.summary,
            token: parsed.envelope,
          };
        } catch {
          return { ok: false, message: 'Could not read that backup file.' };
        }
      },
      onBackupConfirmRestore: async (token) => {
        const envelope = token as BackupEnvelope;
        const writeRes = await saveStore.restoreFromBackup(envelope.data);
        if (!writeRes.ok && writeRes.errorKind === 'quota_exceeded') {
          hud.showStorageFullBanner();
        }
        hydrateGameState(envelope.data, false);
        dirtySinceLastSave = false;
        activeWashDirtySec = 0;
        quietSinceWashSec = 0;
        lastSaveOk = writeRes.ok;
        lastSaveErrorKind = writeRes.errorKind ?? null;
        return {
          ok: true,
          message: 'Your farm backup is restored! Comfort and sound settings stayed untouched.',
        };
      },
      onNewGameConfirm: async () => {
        const fresh = createFreshSaveData();
        const writeRes = await saveStore.resetForNewGame(fresh);
        if (!writeRes.ok && writeRes.errorKind === 'quota_exceeded') {
          hud.showStorageFullBanner();
        }
        hydrateGameState(fresh, true);
        dirtySinceLastSave = false;
        activeWashDirtySec = 0;
        quietSinceWashSec = 0;
        lastSaveOk = writeRes.ok;
        lastSaveErrorKind = writeRes.errorKind ?? null;
      },
      onBackupReminderSnooze: () => {
        backupReminder.snoozeReminder(3);
      },
      onUiTap: () => {
        audio.unlock();
        audio.playUiTap();
      },
    },
    { isPreview: IS_PREVIEW },
  );

  hud.applySettings(settingsStore.get());
  hud.setLoadingProgress(0.08, 'Warming up the kettle…');

  const unsubSettings = settingsStore.subscribe((next) => {
    hud.applySettings(next);
    audio.applySettings(next);
    input?.updateSettings(next);
    world?.applySettings({
      frameRatePreference: next.frameRatePreference,
      reducedMotion: next.reducedMotion,
      autoAimSpray: next.autoAimSpray,
    });
  });

  // -------------------------------------------------------------------------
  // Core Event Wiring & Full Stage 3A Hydration
  // -------------------------------------------------------------------------
  function syncShrineVisualsFromState(): void {
    const save = gameState.toSaveData();
    const curShrineId = SHRINE_ZONE_TO_ID[gameState.getCurrentZone()];
    if (curShrineId) {
      world?.syncShrineState?.(save.shrines[curShrineId], save.cleanedSurfaceIds);
    } else {
      world?.syncShrineState?.(save.shrines.shrine_turning_wheel, save.cleanedSurfaceIds);
    }
  }

  function syncAllCreaturesToWorld(): void {
    for (const cs of gameState.getAllCreatureStates()) {
      world?.syncCreature?.(cs.creatureId, cs);
    }
  }

  function syncAllGadgetTiersToWorld(): void {
    for (const gid of gameState.getUnlockedGadgets()) {
      const prog = gameState.getGadgetProgress(gid);
      world?.setGadgetTier?.(gid, prog.tier);
    }
  }

  function attachGameStateEvents(state: GameState): void {
    unsubGameEvents?.();
    unsubGameEvents = state.subscribe((ev: GameEvent) => {
      switch (ev.type) {
        case 'surface_spotless': {
          world?.snapSurfaceSpotless(ev.surfaceId, true);
          const def = STAGE3D_SURFACE_MAP.get(ev.surfaceId);
          if (ev.surfaceId === 'peak:roast_mist_vents') {
            audio.playClimaxPhasePop(0);
            audio.setMusicTheme('roast_climax');
            hud.showClimaxPhaseToast(
              1,
              'Roast-Mist Vents Cleared',
              'The highland breeze clears the swirl — dissolve the Royal Crust shell next!',
            );
          } else if (ev.surfaceId === 'peak:roast_royal_shell') {
            audio.playClimaxPhasePop(1);
            hud.showClimaxPhaseToast(
              2,
              'Royal Crust Shell Dissolved',
              'Rainbow ribbons melt the shell — one final rinse on the Gravy Core!',
            );
          } else if (ev.surfaceId === 'peak:roast_gravy_core') {
            audio.playClimaxPhasePop(2);
            world?.triggerMarenCelebration();
          } else if (ev.surfaceId.startsWith('shrine1:')) {
            audio.playWaterwheelSpin();
            syncShrineVisualsFromState();
          } else if (ev.surfaceId.startsWith('shrine3:') || ev.surfaceId.startsWith('shrine5:')) {
            const idx = ev.surfaceId.endsWith('low') ? 0 : ev.surfaceId.endsWith('mid') ? 1 : 2;
            audio.playKettleChime(idx);
            syncShrineVisualsFromState();
          } else if (ev.surfaceId.startsWith('shrine6:')) {
            const idx = ev.surfaceId.endsWith('base') ? 0 : ev.surfaceId.endsWith('balcony') ? 1 : 2;
            audio.playTidalBell(idx);
            syncShrineVisualsFromState();
          } else if (ev.surfaceId.startsWith('shrine7:') || ev.surfaceId.startsWith('shrine9:')) {
            const idx =
              ev.surfaceId.endsWith('west') || ev.surfaceId.endsWith('north')
                ? 0
                : ev.surfaceId.endsWith('east') || ev.surfaceId.endsWith('south')
                  ? 1
                  : 2;
            audio.playLanternChime(idx);
            syncShrineVisualsFromState();
          } else if (ev.surfaceId.startsWith('shrine10:')) {
            audio.playGaleBellowsWhoosh();
            syncShrineVisualsFromState();
          } else if (ev.surfaceId.startsWith('shrine11:')) {
            audio.playPrismSprayerChime();
            syncShrineVisualsFromState();
          } else if (ev.surfaceId.startsWith('shrine12:')) {
            const idx = ev.surfaceId.endsWith('spout') ? 0 : ev.surfaceId.endsWith('handle') ? 1 : 2;
            audio.playKettleChime(idx);
            syncShrineVisualsFromState();
          } else if (
            ev.surfaceId.startsWith('shrine2:') ||
            ev.surfaceId.startsWith('shrine4:') ||
            ev.surfaceId.startsWith('shrine8:')
          ) {
            audio.playSpotlessChord();
            syncShrineVisualsFromState();
          } else if (ev.surfaceId === 'harbour:lighthouse') {
            audio.playTidalBell(2);
          } else if (ev.surfaceId === 'greenhouse:grand_dome') {
            audio.playLanternChime(2);
          } else {
            audio.playSpotlessChord();
          }

          spotlessFlashSurface = {
            surfaceId: ev.surfaceId,
            displayName: def?.displayName ?? world?.getSurfaceDisplayName(ev.surfaceId) ?? ev.surfaceId,
            cleanRatio: 1,
            spotless: true,
          };
          if (stickyWashSurfaceId === ev.surfaceId) {
            stickyWashSurfaceId = null;
            stickyWashRemainingSec = 0;
          }
          spotlessFlashRemainingSec = 1.85;
          hud.updateTargetSurface(spotlessFlashSurface);
          syncHudStatsImmediate();

          const kitchenProgress = state.getZoneProgress('kitchen');
          if (state.getCurrentZone() === 'kitchen' && kitchenProgress.allSpotless && !kitchenSpotlessCelebrated) {
            kitchenSpotlessCelebrated = true;
            world?.triggerBramReaction('wave');
            world?.triggerMarenCelebration();
            hud.showKitchenSpotlessCelebration();
          }

          dirtySinceLastSave = true;
          void requestAutosave();
          break;
        }
        case 'curio_found': {
          const found = state.getCurioTeacupsFound();
          world?.syncCurioTeacups?.(found);
          audio.playCurioFound();
          const def = CURIO_TEACUP_MAP.get(ev.curioId);
          hud.showCurioTeacupToast(def?.name ?? 'Porcelain Curio Teacup', found.length);
          break;
        }
        case 'farm_bed_unlocked': {
          world?.syncFarmBeds?.(state.getFarmBeds());
          updateContextualPrompts();
          break;
        }
        case 'shortcut_unlocked': {
          if (ev.shortcutId === 'orchard_gate') {
            world?.setOrchardGateOpen?.(true);
            hud.showInfoToast(
              '🍎 Orchard Gate swings open! Sunmallow Orchard & the Turning Wheel Shrine await!',
              'warm',
              4800,
            );
          } else if (ev.shortcutId === 'orchard_bridge_shortcut') {
            hud.showInfoToast(
              '🌉 Old Stone Bridge gleams! Direct shortcut back to Bramblewick Farmyard unlocked!',
              'warm',
              4600,
            );
          } else if (ev.shortcutId === 'harbour_cliff_shortcut') {
            hud.showInfoToast(
              '⛰ Coastal Cliff Steps spotless! Direct shortcut back to Bramblewick Farmyard unlocked!',
              'warm',
              4600,
            );
          } else if (ev.shortcutId === 'greenhouse_canopy_shortcut') {
            hud.showInfoToast(
              '🚡 Canopy Rope-Way spotless! Direct shortcut back to Bramblewick Farmyard unlocked!',
              'warm',
              4600,
            );
          } else if (ev.shortcutId === 'peak_cablecar_shortcut') {
            hud.showInfoToast(
              '🚠 Mountain Cable-Car gleams! Scenic express ride back to Bramblewick Farmyard open!',
              'warm',
              4600,
            );
          }
          updateContextualPrompts();
          break;
        }
        case 'creature_rescued': {
          const cs = state.getCreatureState(ev.creatureId);
          if (cs) {
            world?.syncCreature?.(ev.creatureId, cs);
          }
          audio.playCreatureRescued(ev.creatureId);
          const def = CREATURE_MAP.get(ev.creatureId);
          const seedDef = def ? CROP_MAP.get(def.seedGift) : undefined;
          hud.showCreatureRescuedToast(
            def?.cleanName ?? 'Farm Friend',
            `Trotted home to Farmyard! +${seedDef?.name ?? 'Seed'} & +${def?.dewReward ?? 25} Dew!`,
          );
          syncHudStatsImmediate();
          dirtySinceLastSave = true;
          void requestAutosave();
          break;
        }
        case 'shrine_completed': {
          const def = SHRINE_MAP.get(ev.shrineId);
          syncShrineVisualsFromState();
          world?.setGoldenCharmCount?.(ev.charmsTotal);
          world?.triggerShrineCelebration?.();
          audio.playShrineComplete();
          const perkNote =
            ev.charmsTotal === 3
              ? 'Copper Polish (+10% wash flow) unlocked!'
              : ev.charmsTotal === 6
                ? 'Sunny Reservoir (+50% buff duration) unlocked!'
                : ev.charmsTotal === 9
                  ? 'Gentle Glow (auto-highlights specks at 88%) unlocked!'
                  : ev.charmsTotal === 12
                    ? "Gran's Master Shine (all 12 charms gleaming!) unlocked!"
                    : undefined;
          hud.showShrineCompletedToast(def?.name ?? 'Pocket Shrine', def?.dewReward ?? 50, perkNote);
          syncHudStatsImmediate();
          dirtySinceLastSave = true;
          void requestAutosave();
          break;
        }
        case 'charm_perk_unlocked': {
          if (ev.perkId === 'copper_polish') {
            hud.showInfoToast(
              '✨ 3 Golden Kettle Charms — Copper Polish active (+10% wash flow across all gadgets)!',
              'warm',
              5000,
            );
          } else if (ev.perkId === 'sunny_reservoir') {
            hud.showInfoToast(
              '☀️ 6 Golden Kettle Charms — Sunny Reservoir active (+50% duration on tea & meal buffs)!',
              'warm',
              5200,
            );
          } else if (ev.perkId === 'gentle_glow') {
            hud.showInfoToast(
              '🕯 9 Golden Kettle Charms — Gentle Glow active (Pip gently highlights final specks at 88%)!',
              'warm',
              5200,
            );
          } else if (ev.perkId === 'grans_master_shine') {
            hud.showInfoToast(
              '👑 12 Golden Kettle Charms — Gran’s Master Shine gleams across every gadget!',
              'warm',
              5400,
            );
          }
          break;
        }
        case 'story_beat': {
          if (ev.beatId === 'orchard_restored') {
            world?.triggerMarenCelebration();
            hud.showRegionRestoredToast('Sunmallow Orchard & Millstream');
          } else if (ev.beatId === 'harbour_notebook_found') {
            hud.showHarbourNotebookToast(
              "Bram's Harbour Notebook",
              'Three nights of sketches for an anniversary feast — he really just wanted to give you an evening off.',
            );
          } else if (ev.beatId === 'harbour_restored') {
            world?.triggerMarenCelebration();
            hud.showRegionRestoredToast('Pebblecove Harbour & Tidepools');
          } else if (ev.beatId === 'greenhouse_pip_confession') {
            hud.showPipConfessionToast(
              "Pip's Quiet Confession",
              'I let Bram keep turning "warmth" up so you’d stay by the kettle a little longer. Every cuppa since has been worth it.',
            );
          } else if (ev.beatId === 'greenhouse_restored') {
            world?.triggerMarenCelebration();
            hud.showRegionRestoredToast('Mossglass Greenhouse & Briar Woods');
          } else if (ev.beatId === 'peak_mist_cleared') {
            hud.showInfoToast(
              '🌬 The Wool Windmills spin free — sunlit Teapot Peak sparkles ahead!',
              'warm',
              4800,
            );
          } else if (ev.beatId === 'roast_climax_cleaned') {
            audio.setMusicTheme('teapot_peak');
            hud.showEndingReadyBanner(() => triggerHeartfeltEndingFlow());
          }
          break;
        }
        case 'tea_swapped': {
          world?.playTeaSwapAnimation();
          world?.setTeaTrayState(false);
          world?.setProperCuppaActive(true);
          audio.playTeaSwap();
          syncHudStatsImmediate();
          dirtySinceLastSave = true;
          void requestAutosave();
          break;
        }
        case 'grime_resisted': {
          const now = performance.now();
          if (now - lastResistSfxMs > 520) {
            lastResistSfxMs = now;
            audio.playGrimeResist();
            world?.triggerGrimeResistFeedback?.(ev.surfaceId, lastWorldSnap?.aimHit?.worldPoint);
          }
          const suggested = ev.suggestedGadget ?? state.getSuggestedGadgetForGrime(ev.grimeType);
          const unlocked = state.getGadgetProgress(suggested).unlocked;
          const gadgetDef = GADGET_MAP.get(suggested);
          const grimeLabel = GRIME_DISPLAY_LABELS[ev.grimeType] ?? 'Tough Grime';
          const icon = gadgetDef?.iconEmoji ?? '🫧';
          const gadgetName = gadgetDef?.shortName ?? 'Gadget';
          if (unlocked) {
            hud.showSmartSwapPrompt({
              visible: true,
              label: `${icon} ${grimeLabel}! Try ${gadgetName}?`,
              targetGadgetId: suggested,
            });
          } else {
            hud.showSmartSwapPrompt({
              visible: true,
              label: `${icon} ${grimeLabel}! Fix ${gadgetName} at Workbench`,
              targetGadgetId: null,
            });
          }
          break;
        }
        case 'dialogue_pill': {
          audio.playDialoguePip(ev.speaker);
          const showAiReply =
            ev.speaker === 'bram' && AI_KEYWORD_REGEX.test(ev.text) && !lastSpraying;
          if (ev.speaker === 'bram') {
            world?.triggerBramReaction('talk');
          }
          hud.showDialoguePill(ev.speaker, ev.text, ev.durationMs, { showAiReply });
          break;
        }
        default:
          break;
      }
    });
  }

  function hydrateGameState(save: ReturnType<typeof createFreshSaveData>, isFresh: boolean): void {
    hud.clearDialoguePill();
    hud.hideSmartSwapPrompt();
    hud.hideEndingReadyBanner();
    hud.closeEndingOverlay();
    gentleGlowPingedSurfaces.clear();
    gameState = new GameState(save, STAGE3D_ALL_SURFACES, performance.now());
    attachGameStateEvents(gameState);
    if (
      isFresh &&
      gameState.getCurrentZone() === 'kitchen' &&
      !gameState.hasStoryBeat('bram_and_pip_introduced') &&
      !gameState.hasStoryBeat('kitchen_washer_picked_up')
    ) {
      gameState.pickUpWasher();
    }
    kitchenSpotlessCelebrated = gameState.getZoneProgress('kitchen').allSpotless;
    stickyWashSurfaceId = null;
    stickyWashRemainingSec = 0;
    spotlessFlashSurface = null;
    spotlessFlashRemainingSec = 0;
    floorOvershootSec = 0;
    activeTarget = null;
    hud.updateTargetSurface(null);
    lastGadgetTrayKey = '';
    lastPlantBedId = null;
    lastPlantSeedsKey = '';

    const fullSave = gameState.toSaveData();
    world?.applySaveData(fullSave);
    world?.setEndingCompleted?.(gameState.isEndingCompleted());
    syncAllGadgetTiersToWorld();
    world?.syncCurioTeacups?.(gameState.getCurioTeacupsFound());
    world?.setGoldenCharmCount?.(gameState.getResources().goldenKettleCharms);
    const climax = gameState.getClimaxState();
    const initialTheme =
      gameState.getCurrentZone() === 'teapot_peak' && climax.started && !climax.cleaned
        ? 'roast_climax'
        : zoneToMusicTheme(gameState.getCurrentZone());
    audio.setMusicTheme(initialTheme);
    if (climax.readyForEnding) {
      hud.showEndingReadyBanner(() => triggerHeartfeltEndingFlow());
    }
    hud.setFirstSprayHint(isFresh && gameState.getZoneProgress('kitchen').overallRatio < 0.01);
    syncGadgetTrayImmediate();
    syncHudStatsImmediate();
    updateContextualPrompts();
  }

  // -------------------------------------------------------------------------
  // Serialized Atomic Autosave Queue
  // -------------------------------------------------------------------------
  async function requestAutosave(): Promise<SaveWriteResult | null> {
    if (disposed) return null;
    if (saveInFlight) {
      saveQueued = true;
      return saveInFlight;
    }

    dirtySinceLastSave = false;
    hasCompletedFirstWashAutosave = true;
    activeWashDirtySec = 0;
    quietSinceWashSec = 0;
    hud.setSaveIndicator('saving');

    const snapshot = gameState.toSaveData();
    const run = saveStore.saveGame(snapshot).then((res) => {
      lastSaveOk = res.ok;
      lastSaveErrorKind = res.errorKind ?? null;
      if (res.ok) {
        hud.setSaveIndicator('saved');
        hud.hideStorageFullBanner();
        backupReminder.recordSave();
        maybeShowBackupReminder();
      } else {
        hud.setSaveIndicator('idle');
        if (res.errorKind === 'quota_exceeded') {
          hud.showStorageFullBanner();
        }
      }
      return res;
    });

    saveInFlight = run;
    let result: SaveWriteResult;
    try {
      result = await run;
    } finally {
      saveInFlight = null;
      if (saveQueued && !disposed) {
        saveQueued = false;
        void requestAutosave();
      }
    }
    return result;
  }

  function maybeShowBackupReminder(): void {
    if (backupReminderShownThisSession || paused || disposed) return;
    if (!gameState.canShowAmbientDialogue(performance.now())) return;
    const persisted = saveStore.getPersistenceState();
    if (backupReminder.isReminderDue(persisted)) {
      backupReminderShownThisSession = true;
      hud.showBackupReminderToast(backupReminder.getState().savesSinceBackup);
    }
  }

  async function flushSaveNow(): Promise<SaveWriteResult | null> {
    return requestAutosave();
  }

  // -------------------------------------------------------------------------
  // Gameplay Actions (Zones, Gadgets, Farming, Tea, Creatures, Workbench, Meals, Notes)
  // -------------------------------------------------------------------------
  function transitionToZone(nextZone: ZoneId): void {
    if (gameState.getCurrentZone() === nextZone) return;
    audio.updateSpray(false);
    audio.playDoorTransition();
    world?.setZone?.(nextZone);
    gameState.setZone(nextZone);
    audio.setMusicTheme(zoneToMusicTheme(nextZone));

    if (nextZone === 'kitchen') {
      world?.syncCurioTeacups?.(gameState.getCurioTeacupsFound());
      world?.setEndingCompleted?.(gameState.isEndingCompleted());
    } else if (nextZone === 'farmstead_yard') {
      world?.syncFarmBeds?.(gameState.getFarmBeds());
      syncAllCreaturesToWorld();
      world?.syncFarmSpruceUps?.(gameState.getUnlockedSpruceUps());
      world?.setOrchardGateOpen?.(gameState.isShortcutUnlocked('orchard_gate'));
    } else if (
      nextZone === 'sunmallow_orchard' ||
      nextZone === 'pebblecove_harbour' ||
      nextZone === 'mossglass_greenhouse' ||
      nextZone === 'teapot_peak'
    ) {
      world?.syncFarmBeds?.(gameState.getFarmBeds());
      syncAllCreaturesToWorld();
    } else if (SHRINE_ZONE_TO_ID[nextZone]) {
      syncShrineVisualsFromState();
    }

    if (nextZone === 'teapot_peak') {
      const climax = gameState.getClimaxState();
      if (climax.started && !climax.cleaned) {
        audio.setMusicTheme('roast_climax');
      }
    }

    stickyWashSurfaceId = null;
    stickyWashRemainingSec = 0;
    spotlessFlashSurface = null;
    spotlessFlashRemainingSec = 0;
    floorOvershootSec = 0;
    gentleGlowPingedSurfaces.clear();
    activeTarget = null;
    hud.updateTargetSurface(null);
    hud.clearDialoguePill();
    hud.hideSmartSwapPrompt();
    syncHudStatsImmediate();
    updateContextualPrompts();
    dirtySinceLastSave = true;
    void requestAutosave();

    if (nextZone === 'kitchen' && gameState.getClimaxState().readyForEnding) {
      triggerHeartfeltEndingFlow();
    }
  }

  function equipGadgetAction(gadgetId: GadgetId): void {
    if (!gameState.equipGadget(gadgetId)) return;
    world?.setEquippedGadget?.(gadgetId);
    world?.setGadgetTier?.(gadgetId, gameState.getGadgetProgress(gadgetId).tier);
    if (gadgetId === 'suds_cannon') {
      audio.playSudsPuff();
    } else if (gadgetId === 'pressure_lance') {
      audio.playPressureLanceClick();
    } else if (gadgetId === 'kettle_hopper') {
      audio.playKettleHop(false);
    } else if (gadgetId === 'steam_wand') {
      audio.playSteamWandHiss();
    } else if (gadgetId === 'whisk_spinner') {
      audio.playWhiskSpinnerWhir();
    } else if (gadgetId === 'gale_bellows') {
      audio.playGaleBellowsWhoosh();
    } else if (gadgetId === 'prism_sprayer') {
      audio.playPrismSprayerChime();
    } else {
      audio.playUiTap();
    }
    hud.hideSmartSwapPrompt();
    syncGadgetTrayImmediate();
  }

  function cycleGadgetAction(delta: -1 | 1): void {
    const unlocked = gameState.getUnlockedGadgets();
    if (unlocked.length < 2) return;
    const current = gameState.getPlayerPose().equippedGadget;
    const idx = Math.max(0, unlocked.indexOf(current));
    const next = unlocked[(idx + delta + unlocked.length) % unlocked.length];
    equipGadgetAction(next);
  }

  function performTeaSwap(): void {
    gameState.swapTeaCups();
    updateContextualPrompts();
  }

  function triggerPipPingAction(): void {
    const targetId = activeTarget && !activeTarget.spotless ? activeTarget.surfaceId : undefined;
    const pingRes = gameState.requestPipPing(targetId);
    if (!pingRes) return;
    world?.triggerPipPing(pingRes.surfaceId, pingRes.uv);
    audio.playPipPing();
  }

  function handlePlantSeed(cropId: CropId): void {
    const poi = lastWorldSnap?.nearbyInteraction;
    if (poi?.kind !== 'yard_bed' || !poi.targetId) return;
    if (!gameState.plantCrop(poi.targetId, cropId)) return;
    audio.playCropPlant();
    world?.syncFarmBeds?.(gameState.getFarmBeds());
    updateContextualPrompts();
    dirtySinceLastSave = true;
    void requestAutosave();
  }

  function handleContextInteract(): void {
    const poi = lastWorldSnap?.nearbyInteraction;
    if (!poi) {
      if (gameState.getCurrentZone() === 'kitchen' && gameState.getTeaRitual().trayReady) {
        performTeaSwap();
      }
      return;
    }

    switch (poi.kind) {
      case 'tea_table':
        performTeaSwap();
        return;

      case 'dutch_door_exit':
        transitionToZone('farmstead_yard');
        return;

      case 'yard_to_kitchen':
        transitionToZone('kitchen');
        return;

      case 'orchard_to_yard':
        transitionToZone('farmstead_yard');
        return;

      case 'orchard_bridge_shortcut': {
        if (gameState.isShortcutUnlocked('orchard_bridge_shortcut')) {
          transitionToZone('farmstead_yard');
        } else if (gameState.getGadgetProgress('suds_cannon').unlocked) {
          equipGadgetAction('suds_cannon');
          hud.showInfoToast('🫧 Spray the Sticky Glaze off Old Stone Bridge to open this shortcut!', 'sage', 3600);
        }
        return;
      }

      case 'harbour_to_yard':
        transitionToZone('farmstead_yard');
        return;

      case 'harbour_cliff_shortcut': {
        if (gameState.isShortcutUnlocked('harbour_cliff_shortcut')) {
          transitionToZone('farmstead_yard');
        } else if (gameState.getGadgetProgress('pressure_lance').unlocked) {
          equipGadgetAction('pressure_lance');
          hud.showInfoToast('💦 Spray the Baked Crust off Coastal Cliff Steps to open this shortcut!', 'sage', 3800);
        } else {
          hud.showInfoToast(
            '💦 Baked Crust seals these steps — fix the Pressure Lance at Bram’s Workbench!',
            'warm',
            4200,
          );
        }
        return;
      }

      case 'greenhouse_canopy_shortcut': {
        const dest = (poi.targetId as ZoneId | undefined) ?? 'farmstead_yard';
        if (gameState.isShortcutUnlocked('greenhouse_canopy_shortcut')) {
          transitionToZone(dest);
        } else if (gameState.getGadgetProgress('steam_wand').unlocked) {
          equipGadgetAction('steam_wand');
          hud.showInfoToast('♨️ Melt the Taffy-Vines off the Canopy Rope-Way to open this shortcut!', 'sage', 3800);
        } else {
          hud.showInfoToast(
            '♨️ Taffy-Vines seal the Canopy Rope-Way — fix the Steam Wand at Bram’s Workbench!',
            'warm',
            4200,
          );
        }
        return;
      }

      case 'peak_cablecar_shortcut': {
        const dest = (poi.targetId as ZoneId | undefined) ?? 'farmstead_yard';
        if (gameState.isShortcutUnlocked('peak_cablecar_shortcut')) {
          transitionToZone(dest);
        } else if (gameState.getGadgetProgress('prism_sprayer').unlocked) {
          equipGadgetAction('prism_sprayer');
          hud.showInfoToast('🌈 Dissolve the Royal Crust off the Cable-Car to open this shortcut!', 'sage', 3800);
        } else {
          hud.showInfoToast(
            '🌈 Royal Crust seals the Mountain Cable-Car — craft the Prism Sprayer at Bram’s Workbench!',
            'warm',
            4200,
          );
        }
        return;
      }

      case 'enter_region': {
        const targetZone = (poi.targetId as ZoneId | undefined) ?? 'pebblecove_harbour';
        if (gameState.isZoneFastTravelUnlocked(targetZone)) {
          transitionToZone(targetZone);
        } else {
          hud.showInfoToast('Clean nearby landmarks to open this coastal path!', 'sage', 3600);
        }
        return;
      }

      case 'yard_orchard_gate': {
        if (gameState.isShortcutUnlocked('orchard_gate')) {
          const targetZone = (poi.targetId as ZoneId | undefined) ?? 'sunmallow_orchard';
          transitionToZone(targetZone);
        } else if (gameState.getGadgetProgress('suds_cannon').unlocked) {
          equipGadgetAction('suds_cannon');
          hud.showInfoToast('🫧 Suds Cannon equipped — spray the Sticky Glaze off the gate!', 'sage', 3600);
        } else {
          hud.showInfoToast(
            '🫧 Wash the raised beds & harvest 3 Fizzberries to fix the Suds Cannon at Bram’s Workbench!',
            'warm',
            4200,
          );
        }
        return;
      }

      case 'enter_shrine': {
        const targetShrineZone = (poi.targetId as ZoneId | undefined) ?? 'shrine_turning_wheel';
        if (targetShrineZone === 'shrine_turning_wheel' && !gameState.isShortcutUnlocked('orchard_gate')) {
          hud.showInfoToast('🫧 Clean the Sticky Glaze off the Orchard Gate to open this shrine path!', 'warm', 3800);
          return;
        }
        transitionToZone(targetShrineZone);
        return;
      }

      case 'shrine_exit': {
        const dest = (poi.targetId as ZoneId | undefined) ?? parentZoneForShrine(gameState.getCurrentZone());
        transitionToZone(dest);
        return;
      }

      case 'shrine_charm': {
        const curZone = gameState.getCurrentZone();
        const shrineId = SHRINE_ZONE_TO_ID[curZone] ?? 'shrine_turning_wheel';
        const shrine = gameState.getShrineProgress(shrineId);
        if (shrine?.completed) {
          world?.triggerShrineCelebration?.();
          audio.playShrineComplete();
          transitionToZone(parentZoneForShrine(curZone));
        } else {
          hud.showInfoToast(
            `Clean all ${shrine?.totalSteps ?? 3} shrine steps to unlock the Golden Kettle Charm!`,
            'sage',
            3600,
          );
        }
        return;
      }

      case 'sticky_note': {
        if (!poi.targetId) return;
        const note = gameState.readStickyNote(poi.targetId);
        if (note) {
          audio.playUiTap();
          hud.showStickyNoteToast(note.title, note.text);
          dirtySinceLastSave = true;
          void requestAutosave();
        }
        return;
      }

      case 'yard_workbench':
      case 'workbench': {
        hud.setWorkbenchOpen(true, buildWorkbenchViewModel());
        return;
      }

      case 'stove_meals': {
        hud.setMealsOpen(true, buildMealsViewModels());
        return;
      }

      case 'yard_bed': {
        if (!poi.targetId) return;
        const bed = gameState.getFarmBed(poi.targetId);
        if (!bed || !bed.unlocked) return;
        if (bed.cropId && bed.growth >= 1) {
          const res = gameState.harvestCrop(bed.bedId);
          if (res.ok) {
            audio.playCropHarvest();
            world?.syncFarmBeds?.(gameState.getFarmBeds());
            const cropName = res.cropId ? CROP_MAP.get(res.cropId)?.name ?? res.cropId : 'Crop';
            hud.showInfoToast(`✨ Harvested +${res.count} ${cropName}!`, 'sage', 3000);
            syncHudStatsImmediate();
            updateContextualPrompts();
            dirtySinceLastSave = true;
            void requestAutosave();
          }
        } else if (bed.cropId && bed.growth < 1) {
          if (gameState.waterFarmBed(bed.bedId)) {
            world?.emitCropSplash?.(bed.bedId);
            world?.syncFarmBeds?.(gameState.getFarmBeds());
            audio.playCropPlant();
            updateContextualPrompts();
          }
        } else {
          const seeds = gameState.getUnlockedSeeds();
          if (seeds.length > 0) {
            handlePlantSeed(seeds[0]);
          }
        }
        return;
      }

      case 'creature_barnaby':
      case 'creature_pet': {
        const cid = (poi.targetId as CreatureId | undefined) ?? 'wool_lamb';
        const res = gameState.petCreature(cid);
        if (res.ok) {
          audio.playCreatureVoice(cid);
          world?.triggerCreaturePet?.(cid);
          syncHudStatsImmediate();
          dirtySinceLastSave = true;
          void requestAutosave();
        }
        return;
      }

      default:
        break;
    }

    if (lastSpraying) return;

    if (poi.kind === 'disaster_plaque') {
      audio.playDialoguePip('pip');
      hud.showDialoguePill('pip', PERSONAL_DETAILS.infamousDisaster.kitchenPlaqueNote, 4800);
    } else if (poi.kind === 'bram') {
      if (gameState.getCurrentZone() === 'kitchen' && gameState.getTeaRitual().trayReady) {
        performTeaSwap();
      } else {
        world?.triggerBramReaction('wave');
        const line = gameState.nextFromPool('spotless');
        audio.playDialoguePip(line.speaker);
        hud.showDialoguePill(line.speaker, line.text, 4500, {
          showAiReply: line.speaker === 'bram',
        });
      }
    } else if (poi.kind === 'pip') {
      const ping = gameState.requestPipPing(activeTarget?.surfaceId);
      if (ping) {
        world?.triggerPipPing(ping.surfaceId, ping.uv);
        audio.playPipPing();
      } else {
        const line = gameState.nextFromPool('opening');
        audio.playDialoguePip('pip');
        hud.showDialoguePill(
          'pip',
          line.speaker === 'pip' ? line.text : 'Standing by with a microfibre cloth.',
          4200,
        );
      }
    }
  }

  function syncGadgetTrayImmediate(): void {
    const unlocked = gameState.getUnlockedGadgets();
    const equipped = gameState.getPlayerPose().equippedGadget;
    hud.setHopButtonVisible(gameState.getGadgetProgress('kettle_hopper').unlocked);
    const key = unlocked
      .map((id) => `${id}:${gameState.getGadgetProgress(id).tier}:${id === equipped ? 1 : 0}`)
      .join('|');
    if (key === lastGadgetTrayKey) return;
    lastGadgetTrayKey = key;

    const items: GadgetTrayItem[] = unlocked.map((id) => {
      const def = GADGET_MAP.get(id);
      const prog = gameState.getGadgetProgress(id);
      return {
        gadgetId: id,
        shortLabel: GADGET_TRAY_SHORT_LABELS[id] ?? def?.shortName ?? id,
        icon: def?.iconEmoji ?? '💧',
        tier: prog.tier,
        equipped: id === equipped,
      };
    });
    hud.setGadgetTray(items);
  }

  function syncHudStatsImmediate(): void {
    const zoneId = gameState.getCurrentZone();
    const progress = gameState.getZoneProgress(zoneId);
    const resources = gameState.getResources();
    const buffs = gameState.getActiveBuffs();
    const cuppaBuff = buffs.find((b) => b.kind === 'proper_cuppa');
    const mealBuff = buffs.find((b) => b.kind !== 'proper_cuppa');

    hud.updateHudStats({
      zoneLabel: ZONE_HUD_LABELS[zoneId] ?? 'Kitchen',
      kitchenCleanPct: progress.overallRatio * 100,
      spotlessCount: progress.spotlessCount,
      totalSurfaces: progress.totalCount,
      sparkleDew: resources.sparkleDew,
      brassCogs: resources.brassCogs,
      goldenKettleCharms: resources.goldenKettleCharms,
      properCuppaRemainingSec: cuppaBuff ? cuppaBuff.remainingSec : null,
      mealBuff: mealBuff
        ? { label: mealBuff.label.split(' (')[0], remainingSec: mealBuff.remainingSec }
        : null,
    });
    world?.setProperCuppaActive(Boolean(cuppaBuff && cuppaBuff.remainingSec > 0));
  }

  function updateContextualPrompts(): void {
    const zoneId = gameState.getCurrentZone();
    const tea = gameState.getTeaRitual();
    const poi = lastWorldSnap?.nearbyInteraction ?? null;
    const nearTea = zoneId === 'kitchen' && (poi?.kind === 'tea_table' || (poi?.kind === 'bram' && tea.trayReady));
    hud.setTeaPrompt({
      visible: nearTea,
      wrongCupServed: tea.wrongCupServed,
      totalSwaps: tea.totalSwaps,
      endingCompleted: gameState.isEndingCompleted(),
    });

    let contextLabel = '';
    let contextKind = '';
    let plantOptions: PlantSeedOption[] | null = null;
    let plantBedId: string | null = null;

    if (poi) {
      switch (poi.kind) {
        case 'dutch_door_exit':
          contextLabel = '🚪 Step Outside to Farmstead';
          contextKind = 'dutch_door_exit';
          break;
        case 'yard_to_kitchen':
          contextLabel = '🏠 Step Inside to Kitchen';
          contextKind = 'yard_to_kitchen';
          break;
        case 'orchard_to_yard':
          contextLabel = '🌿 Return to Farmstead';
          contextKind = 'orchard_to_yard';
          break;
        case 'orchard_bridge_shortcut':
          contextLabel = gameState.isShortcutUnlocked('orchard_bridge_shortcut')
            ? '🌉 Cross Bridge to Farmstead'
            : '🫧 Clean Bridge Glaze for Shortcut';
          contextKind = 'orchard_bridge_shortcut';
          break;
        case 'harbour_to_yard':
          contextLabel = '🌿 Return to Farmstead';
          contextKind = 'harbour_to_yard';
          break;
        case 'harbour_cliff_shortcut':
          contextLabel = gameState.isShortcutUnlocked('harbour_cliff_shortcut')
            ? '⛰ Climb Cliff Steps to Farmstead'
            : '💦 Clean Baked Crust for Shortcut';
          contextKind = 'harbour_cliff_shortcut';
          break;
        case 'greenhouse_canopy_shortcut':
          contextLabel = gameState.isShortcutUnlocked('greenhouse_canopy_shortcut')
            ? '🚡 Ride Canopy Rope-Way to Farmstead'
            : '♨️ Melt Taffy-Vines for Shortcut';
          contextKind = 'greenhouse_canopy_shortcut';
          break;
        case 'peak_cablecar_shortcut':
          contextLabel = gameState.isShortcutUnlocked('peak_cablecar_shortcut')
            ? '🚠 Ride Mountain Cable-Car to Farmstead'
            : '🌈 Dissolve Royal Crust for Shortcut';
          contextKind = 'peak_cablecar_shortcut';
          break;
        case 'enter_region': {
          const targetZone = (poi.targetId as ZoneId | undefined) ?? 'pebblecove_harbour';
          const label = ALL_ZONE_LABELS[targetZone as keyof typeof ALL_ZONE_LABELS] ?? 'Next Region';
          contextLabel = `🧭 Travel to ${label}`;
          contextKind = `enter_${targetZone}`;
          break;
        }
        case 'yard_workbench':
          contextLabel = "🔧 Open Bram's Workbench";
          contextKind = 'yard_workbench';
          break;
        case 'workbench': {
          const totalCrops = Object.values(gameState.getCropInventory()).reduce((a, b) => a + (b ?? 0), 0);
          if (totalCrops > 0 || gameState.getResources().brassCogs > 0) {
            contextLabel = "🔧 Open Bram's Workbench";
            contextKind = 'workbench';
          }
          break;
        }
        case 'stove_meals': {
          const hasAnyCrop = MEALS_CATALOG.some((m) => m.cropId && gameState.getCropCount(m.cropId) > 0);
          if (hasAnyCrop || gameState.getMealsTasted().length > 0) {
            contextLabel = "🍽 Bram's Terrible Meals";
            contextKind = 'stove_meals';
          }
          break;
        }
        case 'yard_orchard_gate':
          if (gameState.isShortcutUnlocked('orchard_gate')) {
            contextLabel =
              poi.targetId === 'shrine_turning_wheel'
                ? '⛩ Enter Turning Wheel Shrine'
                : '🍎 Enter Sunmallow Orchard';
            contextKind = 'enter_orchard';
          } else {
            contextLabel = '🫧 Glazed Gate — Clean with Suds';
            contextKind = 'glazed_gate';
          }
          break;
        case 'enter_shrine': {
          const targetZone = (poi.targetId as ZoneId | undefined) ?? 'shrine_turning_wheel';
          const label = ALL_ZONE_LABELS[targetZone as keyof typeof ALL_ZONE_LABELS] ?? 'Pocket Shrine';
          contextLabel = `⛩ Enter ${label}`;
          contextKind = `enter_${targetZone}`;
          break;
        }
        case 'shrine_exit': {
          const parent = parentZoneForShrine(zoneId);
          contextLabel =
            parent === 'teapot_peak'
              ? '⛰ Return to Teapot Peak'
              : parent === 'mossglass_greenhouse'
                ? '🌿 Return to Mossglass Greenhouse'
                : parent === 'pebblecove_harbour'
                  ? '⚓ Return to Pebblecove Harbour'
                  : parent === 'sunmallow_orchard'
                    ? '🍎 Return to Sunmallow Orchard'
                    : '🌿 Return to Farmstead';
          contextKind = 'shrine_exit';
          break;
        }
        case 'shrine_charm': {
          const sid = SHRINE_ZONE_TO_ID[zoneId] ?? 'shrine_turning_wheel';
          const sp = gameState.getShrineProgress(sid);
          if (sp?.completed) {
            contextLabel = '🔔 Charm Claimed · Step Back Outside';
            contextKind = 'shrine_charm';
          }
          break;
        }
        case 'sticky_note':
          contextLabel = "📝 Read Bram's Sticky Note";
          contextKind = 'sticky_note';
          break;
        case 'creature_barnaby':
        case 'creature_pet': {
          const cid = (poi.targetId as CreatureId | undefined) ?? 'wool_lamb';
          const st = gameState.getCreatureState(cid);
          if (st?.rescued) {
            const def = CREATURE_MAP.get(cid);
            const shortName = def?.cleanName.split(' ')[0] ?? 'Barnaby';
            contextLabel = `🐾 Pet ${shortName} ♥`;
            contextKind = `pet_${cid}`;
          }
          break;
        }
        case 'yard_bed': {
          const bed = poi.targetId ? gameState.getFarmBed(poi.targetId) : null;
          if (bed && bed.unlocked) {
            if (bed.cropId && bed.growth >= 1) {
              const name = CROP_MAP.get(bed.cropId)?.name ?? bed.cropId;
              contextLabel = `✨ Harvest ${name}!`;
              contextKind = 'harvest_bed';
            } else if (bed.cropId) {
              const name = CROP_MAP.get(bed.cropId)?.name ?? bed.cropId;
              const pct = Math.min(99, Math.round(bed.growth * 100));
              contextLabel = `💧 ${name} ${pct}% — Splash 2×!`;
              contextKind = 'water_bed';
            } else {
              const seeds = gameState.getUnlockedSeeds();
              if (seeds.length > 0) {
                plantBedId = bed.bedId;
                plantOptions = seeds.map((cid) => ({
                  cropId: cid,
                  label: CROP_MAP.get(cid)?.name ?? cid,
                }));
              }
            }
          }
          break;
        }
        default:
          break;
      }
    }

    hud.setContextAction({
      visible: contextLabel.length > 0,
      label: contextLabel,
      testIdSuffix: contextKind,
    });

    const seedsKey = plantOptions ? plantOptions.map((o) => o.cropId).join(',') : '';
    if (plantBedId !== lastPlantBedId || seedsKey !== lastPlantSeedsKey) {
      lastPlantBedId = plantBedId;
      lastPlantSeedsKey = seedsKey;
      hud.setPlantSeedPicker(plantOptions);
    }

    const pingThreshold = gameState.getPipPingThreshold();
    let pingEligible = false;
    if (
      activeTarget &&
      !activeTarget.spotless &&
      !activeTarget.surfaceId.startsWith('creature:') &&
      activeTarget.cleanRatio >= pingThreshold
    ) {
      pingEligible = true;
    } else {
      const progress = gameState.getZoneProgress(zoneId);
      for (let i = 0; i < progress.surfaces.length; i += 1) {
        const s = progress.surfaces[i];
        if (!s.spotless && s.cleanRatio >= pingThreshold) {
          pingEligible = true;
          break;
        }
      }
    }
    hud.setPipPingVisible(pingEligible);
  }

  function getActiveGadgetWorldMultipliers(gadgetId: GadgetId): { radiusMult: number; strengthMult: number } {
    const def = GADGET_MAP.get(gadgetId);
    const prog = gameState.getGadgetProgress(gadgetId);
    const tierDef = def?.tiers.find((t) => t.tier === prog.tier);
    const charmBoost = gameState.getResources().goldenKettleCharms >= 3 ? 1.1 : 1.0;
    return {
      radiusMult: tierDef?.radiusMultiplier ?? 1.0,
      strengthMult: (tierDef?.strengthMultiplier ?? 1.0) * charmBoost,
    };
  }

  // -------------------------------------------------------------------------
  // Main Animation Loop (Zero-Allocation Per Frame)
  // -------------------------------------------------------------------------
  const onFrame = (nowMs: number): void => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      rafId = null;
      return;
    }

    rafId = window.requestAnimationFrame(onFrame);

    const rawDt = (nowMs - lastFrameTimeMs) / 1000;
    lastFrameTimeMs = nowMs;
    const dt = clamp(Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 1 / 60, 0.0001, 0.05);

    if (!world || !input) return;

    const currentSettings = settingsStore.get();
    const frameInput = input.poll(dt);

    lastSpraying = frameInput.spraying;
    hud.setSprayingState(frameInput.spraying, input.isSprayLockActive());
    hud.updateAimReticle(
      frameInput.directAimActive && !paused,
      frameInput.aimNdcX,
      frameInput.aimNdcY,
      frameInput.penPressure,
    );

    if (!paused) {
      gameState.setSprayingState(frameInput.spraying, nowMs);
      gameState.tick(dt, nowMs);
    }

    const equippedGadget = gameState.getPlayerPose().equippedGadget;
    const kettleHopUnlocked = gameState.getGadgetProgress('kettle_hopper').unlocked;
    const featherHopActive = gameState.hasBuff('feather_hop');
    const hopHeightMultiplier = featherHopActive ? 1.25 : 1.0;
    const tierMults = getActiveGadgetWorldMultipliers(equippedGadget);
    const whiskAuraMult =
      equippedGadget === 'whisk_spinner' && gameState.hasBuff('luminous_aura') ? 1.2 : 1.0;
    const properCuppaActive = gameState.hasBuff('proper_cuppa');
    const buffFanMult =
      (properCuppaActive ? 1.15 : 1) * (gameState.hasBuff('wide_sweep') ? 1.25 : 1);
    const totalFanMult = tierMults.radiusMult * whiskAuraMult * buffFanMult;
    const moveSpeedMultiplier = gameState.hasBuff('breezy_stride')
      ? 1.25
      : gameState.hasBuff('bubble_boots')
        ? 1.2
        : 1.0;

    if (!paused && frameInput.hopPressed && (kettleHopUnlocked || equippedGadget === 'kettle_hopper')) {
      audio.playKettleHop(featherHopActive);
    }

    const worldSnap = world.update(dt, frameInput, {
      fanWidthScale: totalFanMult,
      moveSpeedMultiplier,
      equippedGadget,
      kettleHopUnlocked,
      hopHeightMultiplier,
      properCuppaActive,
      waterJetActive: !paused && frameInput.spraying,
    });
    lastWorldSnap = worldSnap;

    if (!paused) {
      gameState.setPlayerPose(worldSnap.playerPosition, worldSnap.playerYawRad);

      if (frameInput.cycleGadgetDelta !== 0) {
        cycleGadgetAction(frameInput.cycleGadgetDelta);
      }
      if (frameInput.interactPressed) {
        handleContextInteract();
      }
      if (frameInput.pingSpeckPressed) {
        triggerPipPingAction();
      }

      const hit = worldSnap.aimHit;
      const aimCreature = worldSnap.aimCreature ?? null;
      let washedCreatureThisFrame = false;

      // 1. Live Creature Wash-to-Befriend (Barnaby + Orchard Creatures #2-4!)
      if (frameInput.spraying && aimCreature && !aimCreature.rescued) {
        washedCreatureThisFrame = true;
        const res = gameState.washCreature(aimCreature.creatureId, dt * 0.44, equippedGadget, nowMs);
        const latestState = gameState.getCreatureState(aimCreature.creatureId);
        if (latestState) {
          world.syncCreature?.(aimCreature.creatureId, latestState);
        }
        if (res.washProgress > res.previousProgress) {
          dirtySinceLastSave = true;
          quietSinceWashSec = 0;
        }
        const def = CREATURE_MAP.get(aimCreature.creatureId);
        activeTarget = {
          surfaceId: `creature:${aimCreature.creatureId}`,
          displayName: res.becameRescued
            ? def?.cleanName ?? 'Spotless Friend'
            : def?.grimeFormName ?? 'Gravy Critter',
          cleanRatio: res.washProgress,
          spotless: res.becameRescued,
        };
        hud.updateTargetSurface(activeTarget);
        audio.updateSpray(true, res.washProgress, 'wood', frameInput.penPressure, equippedGadget);
      }

      // 2. Live Tactile Surface Washing + Raised Bed 2x Splash Boost
      if (!washedCreatureThisFrame && frameInput.spraying && hit) {
        const def = STAGE3D_SURFACE_MAP.get(hit.surfaceId);
        const tier: SurfaceMaskTier = def?.maskTier ?? 'medium';
        const penScale = frameInput.mode === 'pencil' ? 0.78 + frameInput.penPressure * 0.44 : 1.0;
        const baseRadiusUv = BRUSH_RADIUS_BY_TIER[tier] * penScale;
        const worldRadiusUv = baseRadiusUv * totalFanMult;
        const baseStrength = clamp(dt * 38, 0.38, 0.95);
        const crustBuffMult =
          def?.grimeType === 'baked_crust' && gameState.hasBuff('crisp_pressure') ? 1.4 : 1.0;
        const jubileeMult = gameState.hasBuff('jubilee_shine') ? 1.2 : 1.0;
        const worldStrength = clamp(
          baseStrength * tierMults.strengthMult * crustBuffMult * jubileeMult,
          0.05,
          1.0,
        );

        const stampRes = gameState.stampSurface(
          {
            surfaceId: hit.surfaceId,
            u: hit.u,
            v: hit.v,
            radiusUv: baseRadiusUv,
            strength: baseStrength,
            gadgetId: equippedGadget,
          },
          currentSettings,
          nowMs,
        );

        if (!stampRes.resistedByGrimeType) {
          world.stampSurface(
            hit.surfaceId,
            hit.u,
            hit.v,
            worldRadiusUv,
            worldStrength,
            hit.worldPoint,
            hit.worldNormal,
          );
        }

        const bedId = SURFACE_TO_BED_ID[hit.surfaceId];
        if (bedId && gameState.isSurfaceSpotless(hit.surfaceId)) {
          if (gameState.waterFarmBed(bedId)) {
            world.emitCropSplash?.(bedId);
            world.syncFarmBeds?.(gameState.getFarmBeds());
            dirtySinceLastSave = true;
            quietSinceWashSec = 0;
          }
        }

        if (stampRes.pixelsChanged > 0) {
          dirtySinceLastSave = true;
          quietSinceWashSec = 0;
        }

        // 9-Charm Gentle Glow passive perk: softly auto-highlight specks once a surface reaches 88%
        if (
          !stampRes.becameSpotless &&
          stampRes.cleanRatio >= 0.88 &&
          gameState.getResources().goldenKettleCharms >= 9 &&
          !gentleGlowPingedSurfaces.has(hit.surfaceId)
        ) {
          gentleGlowPingedSurfaces.add(hit.surfaceId);
          const pingRes = gameState.requestPipPing(hit.surfaceId);
          if (pingRes) {
            world.triggerPipPing(pingRes.surfaceId, pingRes.uv);
          }
        }

        if (!stampRes.becameSpotless) {
          const isFloorOvershoot =
            hit.surfaceId === 'kitchen:floor_tiles' &&
            stickyWashSurfaceId !== null &&
            stickyWashSurfaceId !== 'kitchen:floor_tiles' &&
            stickyWashRemainingSec > 0;
          if (isFloorOvershoot) {
            floorOvershootSec += dt;
            if (floorOvershootSec >= FLOOR_OVERSHOOT_GRACE_SEC) {
              stickyWashSurfaceId = hit.surfaceId;
              stickyWashRemainingSec = WASH_TARGET_STICKY_SEC;
              floorOvershootSec = 0;
            }
          } else {
            stickyWashSurfaceId = hit.surfaceId;
            stickyWashRemainingSec = WASH_TARGET_STICKY_SEC;
            floorOvershootSec = 0;
          }
        }

        audio.updateSpray(true, stampRes.cleanRatio, hit.material, frameInput.penPressure, equippedGadget);
      } else if (!washedCreatureThisFrame && frameInput.spraying) {
        floorOvershootSec = 0;
        audio.updateSpray(true, 0.15, 'wood', frameInput.penPressure, equippedGadget);
      } else if (!washedCreatureThisFrame) {
        floorOvershootSec = 0;
        audio.updateSpray(false);
        if (stickyWashRemainingSec > 0) {
          stickyWashRemainingSec = Math.max(0, stickyWashRemainingSec - dt);
          if (stickyWashRemainingSec === 0) {
            stickyWashSurfaceId = null;
          }
        }
      }

      // 3. Targeted Surface / Creature Clean-% HUD Pill
      if (!washedCreatureThisFrame) {
        if (spotlessFlashRemainingSec > 0) {
          spotlessFlashRemainingSec = Math.max(0, spotlessFlashRemainingSec - dt);
          if (spotlessFlashSurface) {
            hud.updateTargetSurface(spotlessFlashSurface);
          }
        } else if (
          stickyWashSurfaceId &&
          stickyWashRemainingSec > 0 &&
          !gameState.isSurfaceSpotless(stickyWashSurfaceId)
        ) {
          const def = STAGE3D_SURFACE_MAP.get(stickyWashSurfaceId);
          activeTarget = {
            surfaceId: stickyWashSurfaceId,
            displayName:
              def?.displayName ?? world.getSurfaceDisplayName(stickyWashSurfaceId) ?? stickyWashSurfaceId,
            cleanRatio: gameState.getSurfaceCleanRatio(stickyWashSurfaceId),
            spotless: false,
          };
          hud.updateTargetSurface(activeTarget);
        } else if (aimCreature && !aimCreature.rescued) {
          const def = CREATURE_MAP.get(aimCreature.creatureId);
          const cs = gameState.getCreatureState(aimCreature.creatureId);
          activeTarget = {
            surfaceId: `creature:${aimCreature.creatureId}`,
            displayName: def?.grimeFormName ?? 'Gravy Critter',
            cleanRatio: cs?.washProgress ?? aimCreature.washProgress,
            spotless: false,
          };
          hud.updateTargetSurface(activeTarget);
        } else if (hit) {
          const authoritativeRatio = gameState.getSurfaceCleanRatio(hit.surfaceId);
          const spotless = gameState.isSurfaceSpotless(hit.surfaceId);
          activeTarget = {
            surfaceId: hit.surfaceId,
            displayName: hit.displayName,
            cleanRatio: authoritativeRatio,
            spotless,
          };
          hud.updateTargetSurface(activeTarget);
        } else {
          activeTarget = null;
          hud.updateTargetSurface(null);
        }
      }

      // 4. Periodic Mid-Wash Autosave
      if (dirtySinceLastSave) {
        if (frameInput.spraying) {
          activeWashDirtySec += dt;
          quietSinceWashSec = 0;
          const activeThreshold = hasCompletedFirstWashAutosave
            ? ACTIVE_WASH_AUTOSAVE_SEC
            : FIRST_ACTIVE_WASH_AUTOSAVE_SEC;
          if (activeWashDirtySec >= activeThreshold) {
            void requestAutosave();
          }
        } else {
          quietSinceWashSec += dt;
          if (quietSinceWashSec >= QUIET_WASH_AUTOSAVE_SEC) {
            void requestAutosave();
          }
        }
      }

      // 5. Instant nearby-POI contextual prompt refresh + ~6 Hz HUD/crop sync
      const poi = worldSnap.nearbyInteraction;
      const nearbyKey = poi ? `${poi.kind}:${poi.targetId ?? ''}` : '';
      if (nearbyKey !== lastNearbyPoiKey) {
        lastNearbyPoiKey = nearbyKey;
        updateContextualPrompts();
      }

      hudStatsSyncCooldown -= dt;
      if (hudStatsSyncCooldown <= 0) {
        hudStatsSyncCooldown = 0.16;
        syncHudStatsImmediate();
        syncGadgetTrayImmediate();
        updateContextualPrompts();
        const z = gameState.getCurrentZone();
        if (
          z === 'farmstead_yard' ||
          z === 'sunmallow_orchard' ||
          z === 'pebblecove_harbour' ||
          z === 'mossglass_greenhouse' ||
          z === 'teapot_peak'
        ) {
          world.syncFarmBeds?.(gameState.getFarmBeds());
        }
      }
    }

    frameCount += 1;
    if (window.__BRAMBLEWICK__) {
      window.__BRAMBLEWICK__.frameCount = frameCount;
    }
  };

  function ensureLoopRunning(): void {
    if (disposed || rafId !== null) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    lastFrameTimeMs = performance.now();
    rafId = window.requestAnimationFrame(onFrame);
  }

  // -------------------------------------------------------------------------
  // Page Lifecycle: Instant Mid-Wash Flush on visibilitychange / pagehide
  // -------------------------------------------------------------------------
  const handleVisibilityChange = (): void => {
    if (document.hidden) {
      audio.updateSpray(false);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (dirtySinceLastSave) {
        void requestAutosave();
      }
    } else {
      audio.resumeIfNeeded();
      ensureLoopRunning();
    }
  };

  const handlePageHide = (): void => {
    audio.updateSpray(false);
    if (dirtySinceLastSave) {
      void requestAutosave();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);

  // -------------------------------------------------------------------------
  // Read-Only Inspection Handle (`window.__bramblewick` & `window.__BRAMBLEWICK__`)
  // -------------------------------------------------------------------------
  const inspectionHandle: BramblewickInspectionHandle = {
    channel: APP_CHANNEL,
    storagePrefix: STORAGE_PREFIX,
    version: APP_VERSION,
    buildId: APP_BUILD_ID,
    standalone,
    almanacEnabled,
    get webglMode(): WebGLMode {
      return world?.getWebGLMode() ?? 'unavailable';
    },
    getStateSnapshot: (): BramblewickStateSnapshot => {
      const zoneId = gameState.getCurrentZone();
      const saveSnap = gameState.toSaveData();
      const shrines: Partial<Record<ShrineId, ShrineProgressSummary>> = {};
      for (const sid of ACTIVE_SHRINE_IDS) {
        const sp = gameState.getShrineProgress(sid);
        if (sp) shrines[sid] = sp;
      }
      return {
        ready: readyFlag,
        paused,
        frameCount,
        inputMode: input?.getMode() ?? 'touch',
        spraying: lastSpraying,
        zoneId,
        zoneProgress: gameState.getZoneProgress(zoneId),
        regionProgress: gameState.getRegionProgress(),
        resources: gameState.getResources(),
        teaRitual: gameState.getTeaRitual(),
        activeBuffs: gameState.getActiveBuffs(),
        playerPose: {
          position: gameState.getPlayerPose().position,
          yawRad: gameState.getPlayerPose().yawRad,
        },
        equippedGadget: gameState.getPlayerPose().equippedGadget,
        unlockedGadgets: gameState.getUnlockedGadgets(),
        gadgets: saveSnap.gadgets,
        farmBeds: gameState.getFarmBeds(),
        unlockedSeeds: gameState.getUnlockedSeeds(),
        cropInventory: gameState.getCropInventory(),
        creatures: gameState.getAllCreatureStates(),
        shrineTurningWheel: shrines.shrine_turning_wheel ?? null,
        shrines,
        curioTeacupsFound: gameState.getCurioTeacupsFound(),
        stickyNotesRead: gameState.getStickyNotesRead(),
        activeCharmPerks: gameState.getActiveCharmPerks(),
        almanacSummary: gameState.getAlmanacSummary(),
        farmSpruceUps: gameState.getUnlockedSpruceUps(),
        mealsTasted: gameState.getMealsTasted(),
        unlockedShortcuts: saveSnap.unlockedShortcuts,
        storyBeats: saveSnap.storyBeats,
        climax: gameState.getClimaxState(),
        endingCompleted: gameState.isEndingCompleted(),
        activeTarget,
        nearbyInteraction: lastWorldSnap?.nearbyInteraction ?? null,
        settings: settingsStore.get(),
      };
    },
    getPerfStats: () => world?.getPerfStats() ?? null,
    getSaveStatus: (): BramblewickSaveStatusSnapshot => ({
      dbName: saveStore.getDatabaseName(),
      storagePrefix: STORAGE_PREFIX,
      loadStatus,
      lastSlotId: saveStore.getLastGoodSlotId(),
      lastGeneration: saveStore.getLastGeneration(),
      lastSaveOk,
      lastSaveErrorKind,
      persistenceState: saveStore.getPersistenceState(),
      savesSinceBackup: backupReminder.getState().savesSinceBackup,
      dirtyPending: dirtySinceLastSave || saveInFlight !== null || saveQueued,
    }),
    getSurfaceIds: () => world?.getSurfaceIds() ?? STAGE3D_ALL_SURFACES.map((s) => s.surfaceId),
    getAllSurfaceIds: () =>
      world?.getAllSurfaceIds?.() ?? STAGE3D_ALL_SURFACES.map((s) => s.surfaceId),
    getZoneSurfaceIds: (zoneId: ZoneId) =>
      world?.getZoneSurfaceIds?.(zoneId) ??
      STAGE3D_ALL_SURFACES.filter((s) => (s.zoneId ?? 'kitchen') === zoneId).map((s) => s.surfaceId),
    getSurfaceCleanRatio: (surfaceId: string) => gameState.getSurfaceCleanRatio(surfaceId),
    getSurfaceScreenPoint: (surfaceId: string) => {
      if (!world) return null;
      const center = world.getSurfaceWorldCenter(surfaceId);
      if (!center) return null;
      return world.projectWorldToScreen(center);
    },
    getCreatureScreenPoint: (creatureId: CreatureId) => {
      if (!world?.getCreatureWorldPosition) return null;
      const pos = world.getCreatureWorldPosition(creatureId);
      if (!pos) return null;
      return world.projectWorldToScreen(pos);
    },
    flushSave: () => flushSaveNow(),
  };

  window.__bramblewick = inspectionHandle;

  // -------------------------------------------------------------------------
  // Async Boot: Save Load -> World Mount -> Shader Pre-Warm -> Live Play!
  // -------------------------------------------------------------------------
  const readyPromise = (async () => {
    if (!options.skipServiceWorker) {
      void registerServiceWorker({
        onPrecacheProgress: (p) => {
          if (!readyFlag) {
            hud.setLoadingProgress(0.1 + p.ratio * 0.2, 'Packing the pantry for offline play…');
          }
        },
        onUpdateReady: () => {
          hud.showUpdateAvailableBanner();
        },
      }).then((handle) => {
        if (disposed) {
          handle.dispose();
        } else {
          swHandle = handle;
        }
      });
    }

    hud.setLoadingProgress(0.22, 'Opening your cosy farmhouse…');
    const loadResult = await saveStore.loadLatestSave();
    if (disposed) return;

    loadStatus = loadResult.status;

    const currentSettings = settingsStore.get();

    hud.setLoadingProgress(0.35, 'Setting out the tea mugs…');
    world = options.worldFactory
      ? options.worldFactory(stageEl, currentSettings)
      : mountStage1World(stageEl, {
          surfaceOverrides: STAGE3D_ALL_SURFACES,
          initialSettings: {
            frameRatePreference: currentSettings.frameRatePreference,
            reducedMotion: currentSettings.reducedMotion,
            autoAimSpray: currentSettings.autoAimSpray,
          },
        });

    if (loadResult.status === 'all_slots_corrupt') {
      hydrateGameState(createFreshSaveData(), true);
      hud.showAllSlotsCorruptModal();
    } else if (loadResult.data) {
      hydrateGameState(loadResult.data, false);
      if (loadResult.status === 'recovered_previous_slot') {
        hud.showRecoveryToast(loadResult.recoveredFromSavedAt);
      }
    } else {
      hydrateGameState(createFreshSaveData(), true);
    }

    input = new InputManager(world.getCanvas(), {
      onFirstUserGesture: () => {
        audio.unlock();
      },
      onModeChange: (mode) => {
        hud.setInputMode(mode);
      },
      onVirtualStickChange: (stick) => {
        hud.updateVirtualStick(stick);
      },
      onPauseToggle: () => {
        if (hud.isWorkbenchOpen()) {
          hud.setWorkbenchOpen(false);
        } else if (hud.isMealsOpen()) {
          hud.setMealsOpen(false);
        } else if (hud.isAlmanacOpen()) {
          hud.setAlmanacOpen(false);
        } else {
          hud.setPauseOpen(!hud.isPauseOpen());
        }
      },
      onCanvasTap: () => {
        if (lastSpraying) return;
        const kind = lastWorldSnap?.nearbyInteraction?.kind;
        if (kind === 'tea_table') {
          performTeaSwap();
        } else if (
          kind === 'dutch_door_exit' ||
          kind === 'yard_to_kitchen' ||
          kind === 'orchard_to_yard' ||
          kind === 'orchard_bridge_shortcut' ||
          kind === 'harbour_to_yard' ||
          kind === 'harbour_cliff_shortcut' ||
          kind === 'greenhouse_canopy_shortcut' ||
          kind === 'peak_cablecar_shortcut' ||
          kind === 'enter_region' ||
          kind === 'yard_orchard_gate' ||
          kind === 'enter_shrine' ||
          kind === 'shrine_exit' ||
          kind === 'sticky_note' ||
          kind === 'creature_barnaby' ||
          kind === 'creature_pet' ||
          kind === 'yard_workbench'
        ) {
          handleContextInteract();
        }
      },
      shouldPrioritizeDirectTouchAt: (ndcX: number, ndcY: number): boolean => {
        const creatureHit = world?.pickCreatureAtNdc?.(ndcX, ndcY);
        return Boolean(creatureHit && !creatureHit.rescued);
      },
      shouldDirectWashTouchAt: (ndcX: number, ndcY: number): boolean => {
        if (!world) return false;
        const creatureHit = world.pickCreatureAtNdc?.(ndcX, ndcY);
        if (creatureHit && !creatureHit.rescued) {
          return true;
        }
        if (typeof world.pickWashableAtNdc === 'function') {
          const hit = world.pickWashableAtNdc(ndcX, ndcY);
          return Boolean(hit && !gameState.isSurfaceSpotless(hit.surfaceId));
        }
        return ndcY < 0.35;
      },
    });
    input.updateSettings(currentSettings);
    hud.setInputMode(input.getMode());

    await world.preWarm((fraction, label) => {
      if (!disposed) {
        hud.setLoadingProgress(0.4 + fraction * 0.6, label);
      }
    });
    if (disposed) return;

    window.__BRAMBLEWICK__ = {
      channel: APP_CHANNEL,
      storagePrefix: STORAGE_PREFIX,
      version: APP_VERSION,
      buildId: APP_BUILD_ID,
      standalone,
      almanacEnabled,
      webgl: world.getWebGLMode(),
      frameCount: 0,
    };

    readyFlag = true;
    hud.setLoadingProgress(1, 'Kitchen ready!');
    hud.hideLoadingScreen();
    ensureLoopRunning();
  })();

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    unsubSettings();
    unsubGameEvents?.();
    swHandle?.dispose();
    input?.dispose();
    audio.dispose();
    hud.dispose();
    world?.dispose();
    stageEl.remove();
    if (window.__bramblewick === inspectionHandle) {
      delete window.__bramblewick;
    }
  };

  return {
    ready: readyPromise,
    flushSave: flushSaveNow,
    getInspectionHandle: () => inspectionHandle,
    dispose,
  };
}

export const mountBramblewickGame = mountStage1Game;
