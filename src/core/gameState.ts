import {
  CHARM_PERKS_CATALOG,
  CREATURES_CATALOG,
  CREATURE_MAP,
  CROP_MAP,
  CURIO_TEACUPS_CATALOG,
  FARM_SPRUCE_UP_MAP,
  GADGETS_CATALOG,
  GADGET_MAP,
  MEALS_CATALOG,
  MEAL_MAP,
  SHRINES_CATALOG,
  SHRINE_MAP,
  STICKY_NOTES_CATALOG,
  STICKY_NOTE_MAP,
  getRecommendedGadgetForGrime,
} from '../data/catalog';
import { STAGE2_BANTER_POOLS, type Stage2BanterPoolKey } from '../data/farmstead';
import {
  GREENHOUSE_HERO_LANDMARK_IDS,
  STAGE3C_BANTER_POOLS,
  type Stage3CBanterPoolKey,
} from '../data/greenhouse';
import {
  HARBOUR_HERO_LANDMARK_IDS,
  STAGE3B_BANTER_POOLS,
  type Stage3BBanterPoolKey,
} from '../data/harbour';
import {
  KITCHEN_BANTER_POOLS,
  SURFACE_SPOTLESS_OVERRIDES,
  type DialogueLine,
  type KitchenBanterPoolKey,
} from '../data/kitchen';
import {
  ALL_ZONE_LABELS,
  ORCHARD_HERO_LANDMARK_IDS,
  STAGE3A_BANTER_POOLS,
  type Stage3ABanterPoolKey,
} from '../data/orchard';
import {
  CLIMAX_ALL_SURFACE_IDS,
  CLIMAX_SURFACE_IDS,
  INITIAL_STAGE3D_FARM_BEDS,
  STAGE3D_ALL_SURFACES,
  STAGE3D_BANTER_POOLS,
  type Stage3DBanterPoolKey,
} from '../data/peak';
import {
  DIRTY_PIXEL_THRESHOLD,
  computeCleanRatio,
  decodeHalfWashedMask,
  encodeHalfWashedMask,
  findDirtiestUv,
} from './maskCodec';
import { createFreshSaveData } from './migrations';
import {
  DEFAULT_PLAYER_SETTINGS,
  SURFACE_MASK_DIMENSIONS,
  WASH_THRESHOLDS,
  type ActiveBuff,
  type CharmPerkDefinition,
  type CreatureId,
  type CreatureState,
  type CropId,
  type FarmBedState,
  type GadgetId,
  type GadgetProgress,
  type GadgetTier,
  type GadgetTierRecipe,
  type GameEvent,
  type GrimeType,
  type HalfWashedMaskSnapshot,
  type KnownZoneId,
  type MealId,
  type PlayerSettings,
  type RegionId,
  type SaveData,
  type ShrineId,
  type ShrineState,
  type StickyNoteDefinition,
  type StoryBeatId,
  type Vec3Tuple,
  type WashBrushStamp,
  type WashStampResult,
  type WashableSurfaceDefinition,
  type ZoneId,
} from './types';

export const AMBIENT_WASH_QUIET_MS = 2500;
export const PROPER_CUPPA_DURATION_SEC = 240;
export const SURFACES_PER_FRESH_TEA_TRAY = 3;
export const WATER_BOOST_DEFAULT_SEC = 25;
export const WATER_SPLASH_GROWTH_NUDGE = 0.08;

export interface SurfaceProgressSummary {
  readonly surfaceId: string;
  readonly displayName: string;
  readonly zoneId: ZoneId;
  readonly grimeType: GrimeType;
  readonly cleanRatio: number;
  readonly spotless: boolean;
  readonly maskWidth: 32 | 64 | 128;
  readonly maskHeight: 32 | 64 | 128;
}

export interface RegionProgressSummary {
  readonly overallRatio: number;
  readonly spotlessCount: number;
  readonly totalCount: number;
  readonly allSpotless: boolean;
  readonly surfaces: readonly SurfaceProgressSummary[];
}

export interface PipPingResult {
  readonly surfaceId: string;
  readonly uv: { readonly u: number; readonly v: number };
  readonly cleanRatio: number;
  readonly line: DialogueLine;
}

export interface TeaSwapResult {
  readonly ok: boolean;
  readonly buff: ActiveBuff;
  readonly totalSwaps: number;
  readonly line: DialogueLine;
}

export interface CraftCheckResult {
  readonly ok: boolean;
  readonly recipe?: GadgetTierRecipe;
  readonly reason?: 'unknown_gadget' | 'max_tier' | 'missing_resources';
  readonly missing?: {
    readonly sparkleDew: number;
    readonly brassCogs: number;
    readonly crops: Readonly<Partial<Record<CropId, number>>>;
  };
}

export interface CraftGadgetResult {
  readonly ok: boolean;
  readonly gadgetId: GadgetId;
  readonly newTier?: GadgetTier;
  readonly newlyUnlocked?: boolean;
  readonly reason?: CraftCheckResult['reason'];
}

export interface CookMealResult {
  readonly ok: boolean;
  readonly mealId: MealId;
  readonly buff?: ActiveBuff;
  readonly pipNote?: string;
  readonly reason?: 'unknown_meal' | 'missing_crop';
}

export interface CreatureWashResult {
  readonly creatureId: CreatureId;
  readonly previousProgress: number;
  readonly washProgress: number;
  readonly becameRescued: boolean;
  readonly resistedByGrimeType?: GrimeType;
  readonly suggestedGadget?: GadgetId;
}

export interface CreaturePetResult {
  readonly ok: boolean;
  readonly creatureId: CreatureId;
  readonly timesPetted: number;
  readonly dewBonus: number;
  readonly line?: DialogueLine;
}

export interface ShrineProgressSummary {
  readonly shrineId: ShrineId;
  readonly name: string;
  readonly discovered: boolean;
  readonly completed: boolean;
  readonly cleanSteps: number;
  readonly totalSteps: number;
  readonly stepStates: readonly {
    readonly surfaceId: string;
    readonly displayName: string;
    readonly cleanRatio: number;
    readonly spotless: boolean;
  }[];
}

export interface FastTravelZoneEntry {
  readonly zoneId: ZoneId;
  readonly label: string;
  readonly regionId: RegionId;
  readonly unlocked: boolean;
  readonly cleanRatio: number;
  readonly spotlessCount: number;
  readonly totalCount: number;
}

export interface CharmPerkStatus extends CharmPerkDefinition {
  readonly unlocked: boolean;
}

export interface AlmanacSummary {
  readonly overallCleanRatio: number;
  readonly spotlessSurfaces: number;
  readonly totalSurfaces: number;
  readonly zones: readonly FastTravelZoneEntry[];
  readonly rescuedCreaturesCount: number;
  readonly totalCreaturesCount: number;
  readonly completedShrinesCount: number;
  readonly totalShrinesCount: number;
  readonly curiosFoundCount: number;
  readonly totalCuriosCount: number;
  readonly mealsTastedCount: number;
  readonly totalMealsCount: number;
  readonly stickyNotesReadCount: number;
  readonly totalStickyNotesCount: number;
  readonly goldenKettleCharms: number;
  readonly charmPerks: readonly CharmPerkStatus[];
  readonly mugSwaps: number;
}

export interface ClimaxStateSummary {
  readonly started: boolean;
  readonly phase1Clean: boolean;
  readonly phase2Clean: boolean;
  readonly phase3Clean: boolean;
  readonly completedCount: number;
  readonly cleaned: boolean;
  readonly readyForEnding: boolean;
  readonly endingCompleted: boolean;
}

export interface CompleteEndingResult {
  readonly ok: boolean;
  readonly alreadyCompleted: boolean;
  readonly buff: ActiveBuff;
}

export type GameEventListener = (event: GameEvent) => void;
export type AnyBanterPoolKey =
  | KitchenBanterPoolKey
  | Stage2BanterPoolKey
  | Stage3ABanterPoolKey
  | Stage3BBanterPoolKey
  | Stage3CBanterPoolKey
  | Stage3DBanterPoolKey;

interface SurfaceRuntime {
  readonly def: WashableSurfaceDefinition;
  readonly zoneId: ZoneId;
  readonly width: 32 | 64 | 128;
  readonly height: 32 | 64 | 128;
  bytes: Uint8Array;
  cleanRatio: number;
  spotless: boolean;
}

interface MutableFarmBed {
  readonly bedId: string;
  readonly regionId: RegionId;
  unlocked: boolean;
  cropId: CropId | null;
  growth: number;
  wateredBoostSec: number;
}

interface MutableCreature {
  readonly creatureId: CreatureId;
  rescued: boolean;
  washProgress: number;
  timesPetted: number;
}

interface MutableShrine {
  readonly shrineId: ShrineId;
  discovered: boolean;
  completed: boolean;
}

function isGadgetEffectiveAgainstGrime(gadgetId: GadgetId, grimeType: GrimeType): boolean {
  if (grimeType === 'roast_grime') return true;
  if (gadgetId === 'prism_sprayer') return true;
  if (grimeType === 'sticky_glaze') {
    return (
      gadgetId === 'suds_cannon' ||
      gadgetId === 'kettle_hopper' ||
      gadgetId === 'steam_wand' ||
      gadgetId === 'whisk_spinner' ||
      gadgetId === 'gale_bellows'
    );
  }
  if (grimeType === 'baked_crust') return gadgetId === 'pressure_lance';
  if (grimeType === 'taffy_vine') return gadgetId === 'steam_wand';
  if (grimeType === 'royal_crust') return false;
  return false;
}

function regionForZone(zoneId: ZoneId): RegionId {
  switch (zoneId) {
    case 'shrine_turning_wheel':
    case 'sunmallow_orchard':
    case 'shrine_foam_bridge':
    case 'shrine_three_kettles':
      return 'sunmallow_orchard';
    case 'pebblecove_harbour':
    case 'shrine_cracked_shell':
    case 'shrine_harbour_rooftops':
    case 'shrine_singing_bell':
      return 'pebblecove_harbour';
    case 'mossglass_greenhouse':
    case 'shrine_steamed_glass':
    case 'shrine_whirling_brush':
    case 'shrine_lantern_grove':
      return 'mossglass_greenhouse';
    case 'teapot_peak':
    case 'shrine_four_winds':
    case 'shrine_prism_arch':
    case 'shrine_grand_kettle':
      return 'teapot_peak';
    case 'kitchen':
    case 'farmstead_yard':
    default:
      return 'farmstead';
  }
}

const SHRINE_BY_ZONE: Readonly<Partial<Record<ZoneId, ShrineId>>> = {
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

const ACTIVE_ZONES: readonly KnownZoneId[] = [
  'kitchen',
  'farmstead_yard',
  'sunmallow_orchard',
  'pebblecove_harbour',
  'mossglass_greenhouse',
  'teapot_peak',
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

/**
 * Deterministic headless core simulation for Bramblewick.
 * Drives surface wash masks, Sparkle Snap, Pip's Ping, Tea-Cup Swap ritual,
 * gentle farming, gadget crafting/upgrades (Mk I-III), Bram's Terrible Meals,
 * creature wash-to-rescue & petting, Pocket Shrines, Porcelain Curio Teacups,
 * Bram's Sticky Notes, Golden Kettle Charm milestones, Farm Spruce-Ups,
 * Farm Almanac / Fast-Travel summary, non-interrupting banter pools, and
 * compact half-washed save snapshots.
 */
export class GameState {
  private readonly surfaceMap = new Map<string, SurfaceRuntime>();
  private readonly listeners = new Set<GameEventListener>();
  private readonly poolCursor = new Map<AnyBanterPoolKey, number>();
  private readonly queuedBanter: DialogueLine[] = [];

  private baseSave: SaveData;
  private totalPlaySeconds: number;
  private playerRegionId: RegionId;
  private playerZoneId: ZoneId;
  private playerPosition: Vec3Tuple;
  private playerYawRad: number;
  private equippedGadget: GadgetId;

  private sparkleDew: number;
  private brassCogs: number;
  private goldenKettleCharms: number;

  private readonly unlockedRegions: Set<RegionId>;
  private readonly unlockedShortcuts: Set<string>;
  private readonly farmBeds = new Map<string, MutableFarmBed>();
  private readonly unlockedSeeds: Set<CropId>;
  private readonly cropInventory = new Map<CropId, number>();
  private readonly gadgets = new Map<GadgetId, { unlocked: boolean; tier: GadgetTier; fuelCharge: number }>();
  private readonly mealsTasted: Set<MealId>;
  private readonly creatures = new Map<CreatureId, MutableCreature>();
  private readonly shrines = new Map<ShrineId, MutableShrine>();
  private readonly curioTeacupsFound: Set<string>;
  private readonly stickyNotesRead: Set<string>;
  private readonly farmSpruceUps: Set<string>;

  private activeBuffs: ActiveBuff[];
  private teaRitual: {
    trayReady: boolean;
    wrongCupServed: boolean;
    totalSwaps: number;
    surfacesSinceLastTea: number;
  };
  private readonly storyBeats: Set<StoryBeatId>;
  private endingCompleted: boolean;

  private isSpraying = false;
  private lastSprayMs = -Infinity;
  private lastGlazeHintMs = -Infinity;
  private clockMs: number;

  constructor(
    initialSave: SaveData = createFreshSaveData(),
    surfaces: readonly WashableSurfaceDefinition[] = STAGE3D_ALL_SURFACES,
    nowMs = 0,
  ) {
    this.baseSave = initialSave;
    this.clockMs = nowMs;
    this.totalPlaySeconds = initialSave.totalPlaySeconds;
    this.playerRegionId = initialSave.player.regionId;
    this.playerZoneId = initialSave.player.zoneId ?? 'kitchen';
    this.playerPosition = { ...initialSave.player.position };
    this.playerYawRad = initialSave.player.yawRad;
    this.equippedGadget = initialSave.player.equippedGadget;

    this.sparkleDew = initialSave.resources.sparkleDew;
    this.brassCogs = initialSave.resources.brassCogs;
    this.goldenKettleCharms = initialSave.resources.goldenKettleCharms;

    this.unlockedRegions = new Set(initialSave.unlockedRegions);
    this.unlockedRegions.add('farmstead');
    this.unlockedShortcuts = new Set(initialSave.unlockedShortcuts);
    this.unlockedSeeds = new Set(initialSave.unlockedSeeds);
    this.mealsTasted = new Set(initialSave.mealsTasted);
    this.curioTeacupsFound = new Set(initialSave.curioTeacupsFound ?? []);
    this.stickyNotesRead = new Set(initialSave.stickyNotesRead ?? []);
    this.farmSpruceUps = new Set(initialSave.farmSpruceUps);

    for (const [cropId, count] of Object.entries(initialSave.cropInventory)) {
      if (typeof count === 'number' && count > 0) {
        this.cropInventory.set(cropId as CropId, Math.floor(count));
      }
    }

    // Hydrate farm beds (always ensure all 12 island beds exist)
    for (const defBed of INITIAL_STAGE3D_FARM_BEDS) {
      this.farmBeds.set(defBed.bedId, { ...defBed });
    }
    for (const savedBed of initialSave.farmBeds) {
      this.farmBeds.set(savedBed.bedId, { ...savedBed });
    }

    // Hydrate gadgets (always ensure starter brass_nozzle exists)
    this.gadgets.set('brass_nozzle', { unlocked: true, tier: 1, fuelCharge: 1 });
    for (const [gid, gp] of Object.entries(initialSave.gadgets)) {
      if (gp) {
        this.gadgets.set(gid as GadgetId, {
          unlocked: gp.unlocked,
          tier: gp.tier,
          fuelCharge: gp.fuelCharge,
        });
      }
    }

    // Hydrate all catalogued creatures
    for (const def of CREATURES_CATALOG) {
      this.creatures.set(def.creatureId, {
        creatureId: def.creatureId,
        rescued: false,
        washProgress: 0,
        timesPetted: 0,
      });
    }
    for (const [cid, cs] of Object.entries(initialSave.creatures)) {
      if (cs) {
        this.creatures.set(cid as CreatureId, { ...cs });
      }
    }

    // Hydrate all catalogued shrines
    for (const def of SHRINES_CATALOG) {
      this.shrines.set(def.shrineId, {
        shrineId: def.shrineId,
        discovered: false,
        completed: false,
      });
    }
    for (const [sid, ss] of Object.entries(initialSave.shrines)) {
      if (ss) {
        this.shrines.set(sid as ShrineId, { ...ss });
      }
    }

    this.activeBuffs = initialSave.activeBuffs.map((b) => ({ ...b }));
    this.teaRitual = { ...initialSave.teaRitual };
    this.storyBeats = new Set(initialSave.storyBeats);
    this.endingCompleted = Boolean(initialSave.endingCompleted);
    if (this.endingCompleted) {
      this.teaRitual.wrongCupServed = false;
    }

    const cleanedSet = new Set(initialSave.cleanedSurfaceIds);
    const halfMap = new Map<string, HalfWashedMaskSnapshot>(
      initialSave.halfWashedMasks.map((m) => [m.surfaceId, m]),
    );

    for (const def of surfaces) {
      const dim = SURFACE_MASK_DIMENSIONS[def.maskTier];
      const pixelCount = dim * dim;
      let bytes: Uint8Array;
      let spotless = false;

      if (cleanedSet.has(def.surfaceId)) {
        bytes = new Uint8Array(pixelCount); // all 0 (clean)
        spotless = true;
      } else {
        const snapshot = halfMap.get(def.surfaceId);
        if (snapshot && snapshot.width === dim && snapshot.height === dim) {
          bytes = decodeHalfWashedMask(snapshot);
        } else {
          bytes = new Uint8Array(pixelCount).fill(255); // all 255 (full grime)
        }
      }

      const cleanRatio = spotless ? 1 : computeCleanRatio(bytes);
      this.surfaceMap.set(def.surfaceId, {
        def,
        zoneId: def.zoneId ?? 'kitchen',
        width: dim,
        height: dim,
        bytes,
        cleanRatio,
        spotless,
      });
    }
  }

  subscribe(listener: GameEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  getClockMs(): number {
    return this.clockMs;
  }

  getResources(): { sparkleDew: number; brassCogs: number; goldenKettleCharms: number } {
    return {
      sparkleDew: this.sparkleDew,
      brassCogs: this.brassCogs,
      goldenKettleCharms: this.goldenKettleCharms,
    };
  }

  getTeaRitual(): Readonly<SaveData['teaRitual']> {
    return { ...this.teaRitual };
  }

  getActiveBuffs(): readonly ActiveBuff[] {
    return this.activeBuffs.map((b) => ({ ...b }));
  }

  hasBuff(kind: ActiveBuff['kind']): boolean {
    return this.activeBuffs.some((b) => b.kind === kind && b.remainingSec > 0);
  }

  getCurrentZone(): ZoneId {
    return this.playerZoneId;
  }

  isShortcutUnlocked(shortcutId: string): boolean {
    return this.unlockedShortcuts.has(shortcutId);
  }

  setZone(zoneId: ZoneId, spawnPos?: Vec3Tuple, spawnYawRad?: number): void {
    const fromZoneId = this.playerZoneId;
    this.playerZoneId = zoneId;
    this.playerRegionId = regionForZone(zoneId);
    this.unlockedRegions.add(this.playerRegionId);
    if (spawnPos) {
      this.playerPosition = { ...spawnPos };
    }
    if (typeof spawnYawRad === 'number' && Number.isFinite(spawnYawRad)) {
      this.playerYawRad = spawnYawRad;
    }

    if (fromZoneId !== zoneId) {
      this.emit({ type: 'zone_changed', fromZoneId, toZoneId: zoneId });
    }

    if (zoneId === 'farmstead_yard' && this.unlockStoryBeat('yard_entered')) {
      this.enqueueAmbientLine(this.nextFromPool('yardEntered'));
    }

    if (zoneId === 'sunmallow_orchard' && fromZoneId !== 'sunmallow_orchard') {
      const orchardProg = this.getZoneProgress('sunmallow_orchard');
      if (orchardProg.spotlessCount === 0) {
        this.enqueueAmbientLine(this.nextFromPool('orchardEntered'));
      }
    }

    if (zoneId === 'pebblecove_harbour' && fromZoneId !== 'pebblecove_harbour') {
      const harbourProg = this.getZoneProgress('pebblecove_harbour');
      if (harbourProg.spotlessCount === 0) {
        this.enqueueAmbientLine(this.nextFromPool('harbourEntered'));
      }
    }

    if (zoneId === 'mossglass_greenhouse' && fromZoneId !== 'mossglass_greenhouse') {
      const ghProg = this.getZoneProgress('mossglass_greenhouse');
      if (ghProg.spotlessCount === 0) {
        this.enqueueAmbientLine(this.nextFromPool('greenhouseEntered'));
      }
    }

    if (zoneId === 'teapot_peak' && fromZoneId !== 'teapot_peak') {
      const peakProg = this.getZoneProgress('teapot_peak');
      if (peakProg.spotlessCount === 0) {
        this.enqueueAmbientLine(this.nextFromPool('peakEntered'));
      }
    }

    const shrineId = SHRINE_BY_ZONE[zoneId];
    if (shrineId) {
      const shrine = this.shrines.get(shrineId);
      if (shrine && !shrine.discovered) {
        shrine.discovered = true;
      }
    }
  }

  getPlayerPose(): {
    regionId: RegionId;
    zoneId: ZoneId;
    position: Vec3Tuple;
    yawRad: number;
    equippedGadget: GadgetId;
  } {
    return {
      regionId: this.playerRegionId,
      zoneId: this.playerZoneId,
      position: { ...this.playerPosition },
      yawRad: this.playerYawRad,
      equippedGadget: this.equippedGadget,
    };
  }

  setPlayerPose(position: Vec3Tuple, yawRad: number): void {
    this.playerPosition = { ...position };
    this.playerYawRad = yawRad;
  }

  equipGadget(gadgetId: GadgetId): boolean {
    const gp = this.gadgets.get(gadgetId);
    if (!gp || !gp.unlocked) return false;
    this.equippedGadget = gadgetId;
    return true;
  }

  getGadgetProgress(gadgetId: GadgetId): GadgetProgress {
    const gp = this.gadgets.get(gadgetId);
    if (!gp) {
      return { unlocked: false, tier: 1, fuelCharge: 1 };
    }
    return { ...gp };
  }

  getUnlockedGadgets(): readonly GadgetId[] {
    const out: GadgetId[] = [];
    for (const def of GADGETS_CATALOG) {
      if (this.gadgets.get(def.gadgetId)?.unlocked) {
        out.push(def.gadgetId);
      }
    }
    return out;
  }

  getSuggestedGadgetForGrime(grimeType: GrimeType): GadgetId {
    return getRecommendedGadgetForGrime(grimeType);
  }

  canCraftOrUpgradeGadget(gadgetId: GadgetId): CraftCheckResult {
    const def = GADGET_MAP.get(gadgetId);
    if (!def) {
      return { ok: false, reason: 'unknown_gadget' };
    }
    const current = this.gadgets.get(gadgetId);
    const targetTier: GadgetTier | null =
      !current || !current.unlocked
        ? 1
        : current.tier < 3
          ? ((current.tier + 1) as GadgetTier)
          : null;

    if (!targetTier) {
      return { ok: false, reason: 'max_tier' };
    }
    const recipe = def.tiers.find((t) => t.tier === targetTier);
    if (!recipe) {
      return { ok: false, reason: 'max_tier' };
    }

    const missingDew = Math.max(0, recipe.sparkleDew - this.sparkleDew);
    const missingCogs = Math.max(0, recipe.brassCogs - this.brassCogs);
    const missingCrops: Partial<Record<CropId, number>> = {};
    let hasMissingCrop = false;

    for (const [cid, reqCount] of Object.entries(recipe.crops)) {
      if (typeof reqCount !== 'number' || reqCount <= 0) continue;
      const owned = this.cropInventory.get(cid as CropId) ?? 0;
      if (owned < reqCount) {
        missingCrops[cid as CropId] = reqCount - owned;
        hasMissingCrop = true;
      }
    }

    if (missingDew > 0 || missingCogs > 0 || hasMissingCrop) {
      return {
        ok: false,
        recipe,
        reason: 'missing_resources',
        missing: {
          sparkleDew: missingDew,
          brassCogs: missingCogs,
          crops: missingCrops,
        },
      };
    }

    return { ok: true, recipe };
  }

  craftOrUpgradeGadget(gadgetId: GadgetId): CraftGadgetResult {
    const check = this.canCraftOrUpgradeGadget(gadgetId);
    if (!check.ok || !check.recipe) {
      return { ok: false, gadgetId, reason: check.reason };
    }

    const recipe = check.recipe;
    const prev = this.gadgets.get(gadgetId);
    const newlyUnlocked = !prev || !prev.unlocked;

    this.sparkleDew -= recipe.sparkleDew;
    this.brassCogs -= recipe.brassCogs;
    for (const [cid, reqCount] of Object.entries(recipe.crops)) {
      if (typeof reqCount !== 'number' || reqCount <= 0) continue;
      const owned = this.cropInventory.get(cid as CropId) ?? 0;
      this.cropInventory.set(cid as CropId, Math.max(0, owned - reqCount));
    }

    this.gadgets.set(gadgetId, {
      unlocked: true,
      tier: recipe.tier,
      fuelCharge: 1,
    });

    if (newlyUnlocked) {
      this.equippedGadget = gadgetId;
    }

    this.emit({ type: 'gadget_unlocked', gadgetId, tier: recipe.tier });

    if (gadgetId === 'suds_cannon' && newlyUnlocked) {
      this.unlockStoryBeat('suds_cannon_fixed');
      this.enqueueAmbientLine(this.nextFromPool('sudsCannonFixed'));
    } else if (gadgetId === 'pressure_lance' && newlyUnlocked) {
      this.enqueueAmbientLine(this.nextFromPool('pressureLanceFixed'));
    } else if (gadgetId === 'kettle_hopper' && newlyUnlocked) {
      this.enqueueAmbientLine(this.nextFromPool('kettleHopperFixed'));
    } else if (gadgetId === 'steam_wand' && newlyUnlocked) {
      this.enqueueAmbientLine(this.nextFromPool('steamWandFixed'));
    } else if (gadgetId === 'whisk_spinner' && newlyUnlocked) {
      this.enqueueAmbientLine(this.nextFromPool('whiskSpinnerFixed'));
    } else if (gadgetId === 'gale_bellows' && newlyUnlocked) {
      this.enqueueAmbientLine(this.nextFromPool('galeBellowsFixed'));
    } else if (gadgetId === 'prism_sprayer' && newlyUnlocked) {
      this.enqueueAmbientLine(this.nextFromPool('prismSprayerFixed'));
    }

    return {
      ok: true,
      gadgetId,
      newTier: recipe.tier,
      newlyUnlocked,
    };
  }

  // -------------------------------------------------------------------------
  // Curio Teacups, Sticky Notes, Charm Perks & Farm Almanac / Fast-Travel
  // -------------------------------------------------------------------------

  getCurioTeacupsFound(): readonly string[] {
    return Array.from(this.curioTeacupsFound).sort();
  }

  readStickyNote(noteId: string): StickyNoteDefinition | null {
    const def = STICKY_NOTE_MAP.get(noteId);
    if (!def) return null;
    if (!this.stickyNotesRead.has(noteId)) {
      this.stickyNotesRead.add(noteId);
      this.emit({ type: 'sticky_note_read', noteId });
    }
    if (noteId === 'note:harbour_lighthouse' && this.unlockStoryBeat('harbour_notebook_found')) {
      this.enqueueAmbientLine(this.nextFromPool('harbourNotebookFound'));
    } else if (
      noteId === 'note:greenhouse_recipe' &&
      this.unlockStoryBeat('greenhouse_pip_confession')
    ) {
      this.enqueueAmbientLine(this.nextFromPool('pipConfession'));
    }
    return def;
  }

  getStickyNotesRead(): readonly string[] {
    return Array.from(this.stickyNotesRead).sort();
  }

  getActiveCharmPerks(): readonly CharmPerkStatus[] {
    return CHARM_PERKS_CATALOG.map((perk) => ({
      ...perk,
      unlocked: this.goldenKettleCharms >= perk.requiredCharms,
    }));
  }

  isZoneFastTravelUnlocked(zoneId: ZoneId): boolean {
    if (zoneId === 'kitchen' || zoneId === 'farmstead_yard') return true;
    if (zoneId === 'sunmallow_orchard') {
      return (
        this.unlockedShortcuts.has('orchard_gate') ||
        this.unlockedShortcuts.has('orchard_bridge_shortcut') ||
        this.unlockedRegions.has('sunmallow_orchard')
      );
    }
    if (zoneId === 'shrine_turning_wheel') {
      return (
        this.unlockedShortcuts.has('orchard_gate') ||
        Boolean(this.shrines.get('shrine_turning_wheel')?.discovered)
      );
    }
    if (zoneId === 'shrine_foam_bridge') {
      return (
        this.unlockedRegions.has('sunmallow_orchard') ||
        Boolean(this.shrines.get('shrine_foam_bridge')?.discovered)
      );
    }
    if (zoneId === 'shrine_three_kettles') {
      return (
        this.unlockedRegions.has('sunmallow_orchard') ||
        Boolean(this.shrines.get('shrine_three_kettles')?.discovered)
      );
    }
    if (zoneId === 'pebblecove_harbour') {
      return (
        this.unlockedRegions.has('pebblecove_harbour') ||
        this.storyBeats.has('orchard_restored') ||
        this.unlockedShortcuts.has('orchard_bridge_shortcut') ||
        this.unlockedShortcuts.has('harbour_cliff_shortcut')
      );
    }
    if (
      zoneId === 'shrine_cracked_shell' ||
      zoneId === 'shrine_harbour_rooftops' ||
      zoneId === 'shrine_singing_bell'
    ) {
      const sid = SHRINE_BY_ZONE[zoneId];
      return (
        this.isZoneFastTravelUnlocked('pebblecove_harbour') ||
        Boolean(sid && this.shrines.get(sid)?.discovered)
      );
    }
    if (zoneId === 'mossglass_greenhouse') {
      return (
        this.unlockedRegions.has('mossglass_greenhouse') ||
        this.storyBeats.has('harbour_restored') ||
        this.unlockedShortcuts.has('harbour_cliff_shortcut') ||
        this.unlockedShortcuts.has('greenhouse_canopy_shortcut')
      );
    }
    if (
      zoneId === 'shrine_steamed_glass' ||
      zoneId === 'shrine_whirling_brush' ||
      zoneId === 'shrine_lantern_grove'
    ) {
      const sid = SHRINE_BY_ZONE[zoneId];
      return (
        this.isZoneFastTravelUnlocked('mossglass_greenhouse') ||
        Boolean(sid && this.shrines.get(sid)?.discovered)
      );
    }
    if (zoneId === 'teapot_peak') {
      return (
        this.unlockedRegions.has('teapot_peak') ||
        this.storyBeats.has('greenhouse_restored') ||
        this.unlockedShortcuts.has('greenhouse_canopy_shortcut') ||
        this.unlockedShortcuts.has('peak_cablecar_shortcut')
      );
    }
    if (
      zoneId === 'shrine_four_winds' ||
      zoneId === 'shrine_prism_arch' ||
      zoneId === 'shrine_grand_kettle'
    ) {
      const sid = SHRINE_BY_ZONE[zoneId];
      return (
        this.isZoneFastTravelUnlocked('teapot_peak') ||
        Boolean(sid && this.shrines.get(sid)?.discovered)
      );
    }
    return false;
  }

  getUnlockedFastTravelZones(): readonly FastTravelZoneEntry[] {
    const mountedZones = new Set<ZoneId>();
    for (const rt of this.surfaceMap.values()) {
      mountedZones.add(rt.zoneId);
    }
    return ACTIVE_ZONES.filter((zoneId) => mountedZones.has(zoneId)).map((zoneId) => {
      const prog = this.getZoneProgress(zoneId);
      return {
        zoneId,
        label: ALL_ZONE_LABELS[zoneId],
        regionId: regionForZone(zoneId),
        unlocked: this.isZoneFastTravelUnlocked(zoneId),
        cleanRatio: prog.overallRatio,
        spotlessCount: prog.spotlessCount,
        totalCount: prog.totalCount,
      };
    });
  }

  getAlmanacSummary(): AlmanacSummary {
    const overall = this.getRegionProgress();
    const rescuedCreaturesCount = Array.from(this.creatures.values()).filter((c) => c.rescued).length;
    const completedShrinesCount = Array.from(this.shrines.values()).filter((s) => s.completed).length;

    return {
      overallCleanRatio: overall.overallRatio,
      spotlessSurfaces: overall.spotlessCount,
      totalSurfaces: overall.totalCount,
      zones: this.getUnlockedFastTravelZones(),
      rescuedCreaturesCount,
      totalCreaturesCount: CREATURES_CATALOG.length,
      completedShrinesCount,
      totalShrinesCount: SHRINES_CATALOG.length,
      curiosFoundCount: this.curioTeacupsFound.size,
      totalCuriosCount: CURIO_TEACUPS_CATALOG.length,
      mealsTastedCount: MEALS_CATALOG.filter((m) => this.mealsTasted.has(m.mealId)).length,
      totalMealsCount: MEALS_CATALOG.length,
      stickyNotesReadCount: this.stickyNotesRead.size,
      totalStickyNotesCount: STICKY_NOTES_CATALOG.length,
      goldenKettleCharms: this.goldenKettleCharms,
      charmPerks: this.getActiveCharmPerks(),
      mugSwaps: this.teaRitual.totalSwaps,
    };
  }

  // -------------------------------------------------------------------------
  // Gentle Farming (Zero Death, Zero Deadlines, Splash Boosts Growth 2x!)
  // -------------------------------------------------------------------------

  getFarmBeds(): readonly FarmBedState[] {
    return Array.from(this.farmBeds.values()).map((b) => ({ ...b }));
  }

  getFarmBed(bedId: string): FarmBedState | null {
    const bed = this.farmBeds.get(bedId);
    return bed ? { ...bed } : null;
  }

  getUnlockedSeeds(): readonly CropId[] {
    return Array.from(this.unlockedSeeds);
  }

  getCropInventory(): Readonly<Partial<Record<CropId, number>>> {
    const out: Partial<Record<CropId, number>> = {};
    for (const [cid, count] of this.cropInventory.entries()) {
      if (count > 0) out[cid] = count;
    }
    return out;
  }

  getCropCount(cropId: CropId): number {
    return this.cropInventory.get(cropId) ?? 0;
  }

  unlockSeed(cropId: CropId): boolean {
    if (this.unlockedSeeds.has(cropId)) return false;
    this.unlockedSeeds.add(cropId);
    this.emit({ type: 'seed_unlocked', cropId });
    return true;
  }

  plantCrop(bedId: string, cropId: CropId): boolean {
    const bed = this.farmBeds.get(bedId);
    if (!bed || !bed.unlocked || bed.cropId !== null) return false;
    if (!this.unlockedSeeds.has(cropId) || !CROP_MAP.has(cropId)) return false;

    bed.cropId = cropId;
    bed.growth = 0;
    bed.wateredBoostSec = 0;
    this.emit({ type: 'crop_planted', bedId, cropId });
    return true;
  }

  waterFarmBed(bedId: string, boostSec: number = WATER_BOOST_DEFAULT_SEC): boolean {
    const bed = this.farmBeds.get(bedId);
    if (!bed || !bed.unlocked || !bed.cropId || bed.growth >= 1) return false;

    const alreadyBoosted = bed.wateredBoostSec > boostSec * 0.6;
    bed.wateredBoostSec = Math.max(bed.wateredBoostSec, boostSec);
    if (!alreadyBoosted) {
      if (this.hasBuff('warm_glow')) {
        bed.growth = Math.min(1, bed.growth + (1 - bed.growth) * 0.5);
      } else {
        bed.growth = Math.min(1, bed.growth + WATER_SPLASH_GROWTH_NUDGE);
      }
      this.emit({ type: 'crop_watered', bedId, cropId: bed.cropId });
    }
    return true;
  }

  harvestCrop(bedId: string): { ok: boolean; cropId?: CropId; count: number } {
    const bed = this.farmBeds.get(bedId);
    if (!bed || !bed.unlocked || !bed.cropId || bed.growth < 1) {
      return { ok: false, count: 0 };
    }
    const def = CROP_MAP.get(bed.cropId);
    const yieldCount = def?.harvestYield ?? 4;
    const harvestedCrop = bed.cropId;

    this.cropInventory.set(harvestedCrop, (this.cropInventory.get(harvestedCrop) ?? 0) + yieldCount);
    bed.cropId = null;
    bed.growth = 0;
    bed.wateredBoostSec = 0;

    this.emit({ type: 'crop_harvested', bedId, cropId: harvestedCrop, count: yieldCount });
    if (this.unlockStoryBeat('first_crop_harvested')) {
      this.enqueueAmbientLine(this.nextFromPool('cropHarvested'));
    }

    return { ok: true, cropId: harvestedCrop, count: yieldCount };
  }

  // -------------------------------------------------------------------------
  // Bram's Terrible Meals (3-min Cosy Buffs — Stack Cleanly with Proper Cuppa!)
  // -------------------------------------------------------------------------

  canCookMeal(mealId: MealId): boolean {
    const def = MEAL_MAP.get(mealId);
    if (!def) return false;
    if (!def.cropId) return true;
    return this.getCropCount(def.cropId) >= 1;
  }

  cookAndEatMeal(mealId: MealId): CookMealResult {
    const def = MEAL_MAP.get(mealId);
    if (!def) return { ok: false, mealId, reason: 'unknown_meal' };

    if (def.cropId) {
      const owned = this.getCropCount(def.cropId);
      if (owned < 1) {
        return { ok: false, mealId, reason: 'missing_crop' };
      }
      this.cropInventory.set(def.cropId, owned - 1);
    }

    this.mealsTasted.add(mealId);
    const durationMultiplier = this.goldenKettleCharms >= 6 ? 1.5 : 1.0;
    const durationSec = Math.round(def.durationSec * durationMultiplier);
    const buff: ActiveBuff = {
      kind: def.buffKind,
      label: def.buffLabel,
      sourceMealId: mealId,
      remainingSec: durationSec,
      durationSec,
    };

    // Preserve Proper Cuppa (stacks!), swap any prior Terrible Meal buff cleanly
    this.activeBuffs = [
      ...this.activeBuffs.filter((b) => b.kind === 'proper_cuppa'),
      buff,
    ];

    this.emit({ type: 'meal_eaten', mealId, buffKind: def.buffKind });
    this.unlockStoryBeat('first_meal_tasted');
    if (!this.isSpraying) {
      this.emitDialogueLine(this.nextFromPool('terribleMeal'));
    }

    return {
      ok: true,
      mealId,
      buff,
      pipNote: def.pipNote,
    };
  }

  getMealsTasted(): readonly MealId[] {
    return Array.from(this.mealsTasted);
  }

  hasTastedMeal(mealId: MealId): boolean {
    return this.mealsTasted.has(mealId);
  }

  // -------------------------------------------------------------------------
  // Cosy Farm Spruce-Ups (Joyful Sparkle Dew Sink!)
  // -------------------------------------------------------------------------

  getUnlockedSpruceUps(): readonly string[] {
    return Array.from(this.farmSpruceUps);
  }

  canUnlockFarmSpruceUp(spruceId: string): boolean {
    const def = FARM_SPRUCE_UP_MAP.get(spruceId);
    if (!def || this.farmSpruceUps.has(spruceId)) return false;
    return this.sparkleDew >= def.dewCost;
  }

  unlockFarmSpruceUp(spruceId: string): boolean {
    const def = FARM_SPRUCE_UP_MAP.get(spruceId);
    if (!def || this.farmSpruceUps.has(spruceId) || this.sparkleDew < def.dewCost) {
      return false;
    }
    this.sparkleDew -= def.dewCost;
    this.farmSpruceUps.add(spruceId);
    this.emit({ type: 'spruce_up_unlocked', spruceId });
    this.enqueueAmbientLine(this.nextFromPool('spruceUp'));
    return true;
  }

  // -------------------------------------------------------------------------
  // Grime Creatures -> Sweet Farm Animals (Wash to Befriend & Pet)
  // -------------------------------------------------------------------------

  getCreatureState(creatureId: CreatureId): CreatureState | null {
    const cs = this.creatures.get(creatureId);
    return cs ? { ...cs } : null;
  }

  getAllCreatureStates(): readonly CreatureState[] {
    return Array.from(this.creatures.values()).map((c) => ({ ...c }));
  }

  washCreature(
    creatureId: CreatureId,
    amount: number,
    gadgetId: GadgetId = this.equippedGadget,
    nowMs: number = this.clockMs,
  ): CreatureWashResult {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.lastSprayMs = this.clockMs;

    const def = CREATURE_MAP.get(creatureId);
    let state = this.creatures.get(creatureId);
    if (!def) {
      return { creatureId, previousProgress: 0, washProgress: 0, becameRescued: false };
    }
    if (!state) {
      state = { creatureId, rescued: false, washProgress: 0, timesPetted: 0 };
      this.creatures.set(creatureId, state);
    }
    if (state.rescued) {
      return { creatureId, previousProgress: 1, washProgress: 1, becameRescued: false };
    }

    if (!isGadgetEffectiveAgainstGrime(gadgetId, def.grimeType)) {
      const suggestedGadget = getRecommendedGadgetForGrime(def.grimeType);
      this.emit({
        type: 'grime_resisted',
        surfaceId: `creature:${creatureId}`,
        grimeType: def.grimeType,
        suggestedGadget,
      });
      return {
        creatureId,
        previousProgress: state.washProgress,
        washProgress: state.washProgress,
        becameRescued: false,
        resistedByGrimeType: def.grimeType,
        suggestedGadget,
      };
    }

    const previousProgress = state.washProgress;
    const charmBoost = this.hasBuff('critter_charm') ? 1.3 : 1.0;
    const nextProgress = Math.min(1, previousProgress + Math.max(0, amount) * charmBoost);
    state.washProgress = nextProgress;

    this.emit({ type: 'creature_progress', creatureId, washProgress: nextProgress });

    if (nextProgress >= 0.98) {
      state.washProgress = 1;
      state.rescued = true;
      const dewMult = this.hasBuff('dew_magnet') ? 1.25 : 1.0;
      this.sparkleDew += Math.round(def.dewReward * dewMult);
      this.unlockSeed(def.seedGift);
      this.emit({ type: 'creature_rescued', creatureId });
      this.unlockStoryBeat('first_creature_befriended');
      const rescuePool: AnyBanterPoolKey =
        creatureId === 'wool_lamb'
          ? 'barnabyRescued'
          : def.regionId === 'pebblecove_harbour'
            ? 'harbourCreatureRescued'
            : def.regionId === 'mossglass_greenhouse'
              ? 'greenhouseCreatureRescued'
              : def.regionId === 'teapot_peak'
                ? 'peakCreatureRescued'
                : 'orchardCreatureRescued';
      this.enqueueAmbientLine(this.nextFromPool(rescuePool));
      return {
        creatureId,
        previousProgress,
        washProgress: 1,
        becameRescued: true,
      };
    }

    return {
      creatureId,
      previousProgress,
      washProgress: nextProgress,
      becameRescued: false,
    };
  }

  petCreature(creatureId: CreatureId): CreaturePetResult {
    const def = CREATURE_MAP.get(creatureId);
    const state = this.creatures.get(creatureId);
    if (!def || !state || !state.rescued) {
      return { ok: false, creatureId, timesPetted: 0, dewBonus: 0 };
    }

    state.timesPetted += 1;
    const dewBonus = state.timesPetted === 1 || state.timesPetted % 3 === 0 ? def.petDewBonus : 0;
    if (dewBonus > 0) {
      this.sparkleDew += dewBonus;
    }

    const line = this.nextFromPool('barnabyPetted');
    this.emit({
      type: 'creature_petted',
      creatureId,
      timesPetted: state.timesPetted,
      dewBonus,
    });
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }

    return {
      ok: true,
      creatureId,
      timesPetted: state.timesPetted,
      dewBonus,
      line,
    };
  }

  // -------------------------------------------------------------------------
  // Pocket Shrines (Zero Stressful Timers)
  // -------------------------------------------------------------------------

  getShrineProgress(shrineId: ShrineId): ShrineProgressSummary | null {
    const def = SHRINE_MAP.get(shrineId);
    if (!def) return null;
    const state = this.shrines.get(shrineId) ?? {
      shrineId,
      discovered: false,
      completed: false,
    };

    const stepStates = def.stepSurfaceIds.map((sid) => {
      const rt = this.surfaceMap.get(sid);
      return {
        surfaceId: sid,
        displayName: rt?.def.displayName ?? sid,
        cleanRatio: rt?.cleanRatio ?? 0,
        spotless: rt?.spotless ?? false,
      };
    });
    const cleanSteps = stepStates.filter((s) => s.spotless).length;

    return {
      shrineId,
      name: def.name,
      discovered: state.discovered,
      completed: state.completed,
      cleanSteps,
      totalSteps: stepStates.length,
      stepStates,
    };
  }

  private checkShrineCompletions(): boolean {
    let anyCompleted = false;
    for (const def of SHRINES_CATALOG) {
      let state = this.shrines.get(def.shrineId);
      if (!state) {
        state = { shrineId: def.shrineId, discovered: true, completed: false };
        this.shrines.set(def.shrineId, state);
      }
      if (state.completed) continue;

      const allMounted = def.stepSurfaceIds.every((sid) => this.surfaceMap.has(sid));
      if (!allMounted) continue;

      const allClean = def.stepSurfaceIds.every((sid) => this.surfaceMap.get(sid)?.spotless);
      if (allClean) {
        anyCompleted = true;
        state.discovered = true;
        state.completed = true;
        const charmsBefore = this.goldenKettleCharms;
        this.goldenKettleCharms += def.charmReward;
        this.sparkleDew += def.dewReward;
        this.emit({
          type: 'shrine_completed',
          shrineId: def.shrineId,
          charmsTotal: this.goldenKettleCharms,
        });

        // Check passive Golden Kettle Charm backpack milestones (3 / 6 / 9 / 12)
        for (const perk of CHARM_PERKS_CATALOG) {
          if (charmsBefore < perk.requiredCharms && this.goldenKettleCharms >= perk.requiredCharms) {
            this.emit({
              type: 'charm_perk_unlocked',
              perkId: perk.id,
              requiredCharms: perk.requiredCharms,
            });
          }
        }

        if (def.shrineId === 'shrine_turning_wheel') {
          this.unlockStoryBeat('shrine_turning_wheel_completed');
          this.enqueueAmbientLine(this.nextFromPool('shrineWheelDone'));
        } else if (def.shrineId === 'shrine_foam_bridge') {
          this.enqueueAmbientLine(this.nextFromPool('shrineFoamDone'));
        } else if (def.shrineId === 'shrine_three_kettles') {
          this.enqueueAmbientLine(this.nextFromPool('shrineKettlesDone'));
        } else if (def.shrineId === 'shrine_cracked_shell') {
          this.enqueueAmbientLine(this.nextFromPool('shrineCrackedDone'));
        } else if (def.shrineId === 'shrine_harbour_rooftops') {
          this.enqueueAmbientLine(this.nextFromPool('shrineRooftopsDone'));
        } else if (def.shrineId === 'shrine_singing_bell') {
          this.enqueueAmbientLine(this.nextFromPool('shrineBellDone'));
        } else if (def.shrineId === 'shrine_steamed_glass') {
          this.enqueueAmbientLine(this.nextFromPool('shrineSteamedDone'));
        } else if (def.shrineId === 'shrine_whirling_brush') {
          this.enqueueAmbientLine(this.nextFromPool('shrineWhiskDone'));
        } else if (def.shrineId === 'shrine_lantern_grove') {
          this.enqueueAmbientLine(this.nextFromPool('shrineLanternDone'));
        } else if (def.shrineId === 'shrine_four_winds') {
          this.enqueueAmbientLine(this.nextFromPool('shrineWindsDone'));
        } else if (def.shrineId === 'shrine_prism_arch') {
          this.enqueueAmbientLine(this.nextFromPool('shrinePrismDone'));
        } else if (def.shrineId === 'shrine_grand_kettle') {
          this.enqueueAmbientLine(this.nextFromPool('shrineGrandKettleDone'));
        }
      }
    }
    return anyCompleted;
  }

  private checkOrchardRestored(): boolean {
    if (this.storyBeats.has('orchard_restored')) return false;
    const allMounted = ORCHARD_HERO_LANDMARK_IDS.every((id) => this.surfaceMap.has(id));
    if (!allMounted) return false;
    const allSpotless = ORCHARD_HERO_LANDMARK_IDS.every((id) => this.surfaceMap.get(id)?.spotless);
    if (!allSpotless) return false;

    this.unlockedRegions.add('pebblecove_harbour');
    this.unlockStoryBeat('orchard_restored');
    this.enqueueAmbientLine(this.nextFromPool('orchardRestored'));
    return true;
  }

  private checkHarbourRestored(): boolean {
    if (this.storyBeats.has('harbour_restored')) return false;
    const allMounted = HARBOUR_HERO_LANDMARK_IDS.every((id) => this.surfaceMap.has(id));
    if (!allMounted) return false;
    const allSpotless = HARBOUR_HERO_LANDMARK_IDS.every((id) => this.surfaceMap.get(id)?.spotless);
    if (!allSpotless) return false;

    this.unlockedRegions.add('mossglass_greenhouse');
    this.unlockStoryBeat('harbour_restored');
    this.enqueueAmbientLine(this.nextFromPool('harbourRestored'));
    return true;
  }

  private checkGreenhouseRestored(): boolean {
    if (this.storyBeats.has('greenhouse_restored')) return false;
    const allMounted = GREENHOUSE_HERO_LANDMARK_IDS.every((id) => this.surfaceMap.has(id));
    if (!allMounted) return false;
    const allSpotless = GREENHOUSE_HERO_LANDMARK_IDS.every((id) => this.surfaceMap.get(id)?.spotless);
    if (!allSpotless) return false;

    this.unlockedRegions.add('teapot_peak');
    this.unlockStoryBeat('greenhouse_restored');
    this.enqueueAmbientLine(this.nextFromPool('greenhouseRestored'));
    return true;
  }

  // -------------------------------------------------------------------------
  // Climax, Heartfelt Ending & Seamless Post-Ending Play
  // -------------------------------------------------------------------------

  isEndingCompleted(): boolean {
    return this.endingCompleted;
  }

  getClimaxState(): ClimaxStateSummary {
    const phase1Clean = Boolean(this.surfaceMap.get(CLIMAX_SURFACE_IDS.phase1)?.spotless);
    const phase2Clean = Boolean(this.surfaceMap.get(CLIMAX_SURFACE_IDS.phase2)?.spotless);
    const phase3Clean = Boolean(this.surfaceMap.get(CLIMAX_SURFACE_IDS.phase3)?.spotless);
    const completedCount = (phase1Clean ? 1 : 0) + (phase2Clean ? 1 : 0) + (phase3Clean ? 1 : 0);
    const cleaned =
      this.storyBeats.has('roast_climax_cleaned') ||
      (phase1Clean && phase2Clean && phase3Clean);
    const started = this.storyBeats.has('roast_climax_started') || completedCount > 0;
    return {
      started,
      phase1Clean,
      phase2Clean,
      phase3Clean,
      completedCount,
      cleaned,
      readyForEnding: cleaned && !this.endingCompleted,
      endingCompleted: this.endingCompleted,
    };
  }

  /**
   * Completes the heartfelt Ending in the Farmhouse Kitchen:
   * Bram serves Honest Buttered Leek & Potato Soup (zero AI!) and hands Maren
   * Her Mint-Green Bee Mug on the very first try, unlocking seamless post-ending play!
   */
  completeEnding(): CompleteEndingResult {
    const alreadyCompleted = this.endingCompleted;
    this.endingCompleted = true;
    this.teaRitual.wrongCupServed = false;
    this.teaRitual.trayReady = true;
    this.mealsTasted.add('meal_honest_soup');

    this.unlockStoryBeat('roast_climax_cleaned');
    this.unlockStoryBeat('ending_honest_soup');
    this.unlockStoryBeat('post_game_unlocked');

    const durationMultiplier = this.goldenKettleCharms >= 6 ? 1.5 : 1.0;
    const durationSec = Math.round(300 * durationMultiplier);
    const buff: ActiveBuff = {
      kind: 'proper_cuppa',
      label: 'Proper Cuppa (+15% Spray Fan)',
      sourceMealId: 'meal_honest_soup',
      remainingSec: durationSec,
      durationSec,
    };
    this.activeBuffs = [
      ...this.activeBuffs.filter((b) => b.kind !== 'proper_cuppa'),
      buff,
    ];

    return { ok: true, alreadyCompleted, buff };
  }

  private checkClimaxCompletion(justCleanedSurfaceId: string): boolean {
    if (!CLIMAX_ALL_SURFACE_IDS.includes(justCleanedSurfaceId)) return false;
    this.unlockStoryBeat('roast_climax_started');

    const allClean = CLIMAX_ALL_SURFACE_IDS.every((id) => this.surfaceMap.get(id)?.spotless);
    if (allClean) {
      if (this.unlockStoryBeat('roast_climax_cleaned')) {
        this.enqueueAmbientLine(this.nextFromPool('climaxCleaned'));
        return true;
      }
      return false;
    }

    this.enqueueAmbientLine(this.nextFromPool('climaxPhaseDone'));
    return true;
  }

  // -------------------------------------------------------------------------
  // Story Beats, Washing & Surface Progress
  // -------------------------------------------------------------------------

  hasStoryBeat(beatId: StoryBeatId): boolean {
    return this.storyBeats.has(beatId);
  }

  private unlockStoryBeat(beatId: StoryBeatId): boolean {
    if (this.storyBeats.has(beatId)) return false;
    this.storyBeats.add(beatId);
    this.emit({ type: 'story_beat', beatId });
    return true;
  }

  pickUpWasher(): void {
    if (this.unlockStoryBeat('kitchen_washer_picked_up')) {
      this.enqueueAmbientLine(this.nextFromPool('opening'));
    }
  }

  /**
   * Marks whether Maren is actively holding spray.
   * Enforces the hard rule: Bram & Pip NEVER interrupt active washing!
   */
  setSprayingState(active: boolean, nowMs: number = this.clockMs): void {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.isSpraying = active;
    if (active) {
      this.lastSprayMs = this.clockMs;
    }
  }

  canShowAmbientDialogue(nowMs: number = this.clockMs): boolean {
    if (this.isSpraying) return false;
    return nowMs - this.lastSprayMs >= AMBIENT_WASH_QUIET_MS;
  }

  getSpotlessThreshold(settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS): number {
    let threshold: number = settings.washAssist
      ? WASH_THRESHOLDS.assistSpotlessRatio
      : WASH_THRESHOLDS.normalSpotlessRatio;
    if (
      this.equippedGadget === 'gale_bellows' &&
      (this.gadgets.get('gale_bellows')?.tier ?? 1) >= 3
    ) {
      threshold = Math.min(threshold, 0.92);
    }
    if (this.hasBuff('spotless_snap')) {
      threshold = Math.max(0.8, threshold - 0.05);
    }
    return threshold;
  }

  getSurfaceDefinition(surfaceId: string): WashableSurfaceDefinition | undefined {
    return this.surfaceMap.get(surfaceId)?.def;
  }

  /** Returns a copy of the surface's raw grime bytes (0 = clean, 255 = full grime). */
  getSurfaceMaskBytes(surfaceId: string): Uint8Array | null {
    const rt = this.surfaceMap.get(surfaceId);
    return rt ? new Uint8Array(rt.bytes) : null;
  }

  getSurfaceCleanRatio(surfaceId: string): number {
    return this.surfaceMap.get(surfaceId)?.cleanRatio ?? 0;
  }

  isSurfaceSpotless(surfaceId: string): boolean {
    return this.surfaceMap.get(surfaceId)?.spotless ?? false;
  }

  private summarizeSurfaces(list: SurfaceRuntime[]): RegionProgressSummary {
    let weightedClean = 0;
    let totalWeight = 0;
    let spotlessCount = 0;
    const surfaces: SurfaceProgressSummary[] = [];

    for (const rt of list) {
      const weight = rt.def.weight ?? 1;
      totalWeight += weight;
      weightedClean += rt.cleanRatio * weight;
      if (rt.spotless) spotlessCount++;
      surfaces.push({
        surfaceId: rt.def.surfaceId,
        displayName: rt.def.displayName,
        zoneId: rt.zoneId,
        grimeType: rt.def.grimeType,
        cleanRatio: rt.cleanRatio,
        spotless: rt.spotless,
        maskWidth: rt.width,
        maskHeight: rt.height,
      });
    }

    const totalCount = surfaces.length;
    return {
      overallRatio: totalWeight > 0 ? weightedClean / totalWeight : 1,
      spotlessCount,
      totalCount,
      allSpotless: totalCount > 0 && spotlessCount === totalCount,
      surfaces,
    };
  }

  getZoneProgress(zoneId: ZoneId = this.playerZoneId): RegionProgressSummary {
    const filtered: SurfaceRuntime[] = [];
    for (const rt of this.surfaceMap.values()) {
      if (rt.zoneId === zoneId) filtered.push(rt);
    }
    return this.summarizeSurfaces(filtered);
  }

  getRegionProgress(): RegionProgressSummary {
    return this.summarizeSurfaces(Array.from(this.surfaceMap.values()));
  }

  private getActiveGadgetTierStats(gadgetId: GadgetId): { radiusMult: number; strengthMult: number } {
    const def = GADGET_MAP.get(gadgetId);
    const prog = this.gadgets.get(gadgetId);
    const tier = prog?.tier ?? 1;
    const tierDef = def?.tiers.find((t) => t.tier === tier);
    const charmBoost = this.goldenKettleCharms >= 3 ? 1.1 : 1.0;
    return {
      radiusMult: tierDef?.radiusMultiplier ?? 1.0,
      strengthMult: (tierDef?.strengthMultiplier ?? 1.0) * charmBoost,
    };
  }

  /**
   * Stamps a circular soft-edged wash brush in UV space onto a washable surface.
   * Automatically snaps the surface spotless when crossing 96% (or 90% with Wash Assist).
   */
  stampSurface(
    stamp: WashBrushStamp,
    settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS,
    nowMs: number = this.clockMs,
  ): WashStampResult {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.lastSprayMs = this.clockMs;

    const rt = this.surfaceMap.get(stamp.surfaceId);
    if (!rt) {
      return {
        surfaceId: stamp.surfaceId,
        previousRatio: 0,
        cleanRatio: 0,
        pixelsChanged: 0,
        becameSpotless: false,
      };
    }

    if (rt.spotless) {
      return {
        surfaceId: stamp.surfaceId,
        previousRatio: 1,
        cleanRatio: 1,
        pixelsChanged: 0,
        becameSpotless: false,
      };
    }

    if (!isGadgetEffectiveAgainstGrime(stamp.gadgetId, rt.def.grimeType)) {
      const suggestedGadget = getRecommendedGadgetForGrime(rt.def.grimeType);
      this.emit({
        type: 'grime_resisted',
        surfaceId: rt.def.surfaceId,
        grimeType: rt.def.grimeType,
        suggestedGadget,
      });
      if (rt.def.grimeType === 'sticky_glaze' && this.clockMs - this.lastGlazeHintMs > 8000) {
        this.lastGlazeHintMs = this.clockMs;
        this.enqueueAmbientLine(this.nextFromPool('stickyGlazeHint'));
      } else if (rt.def.grimeType === 'baked_crust' && this.clockMs - this.lastGlazeHintMs > 8000) {
        this.lastGlazeHintMs = this.clockMs;
        this.enqueueAmbientLine(this.nextFromPool('bakedCrustHint'));
      } else if (rt.def.grimeType === 'taffy_vine' && this.clockMs - this.lastGlazeHintMs > 8000) {
        this.lastGlazeHintMs = this.clockMs;
        this.enqueueAmbientLine(this.nextFromPool('taffyVineHint'));
      } else if (rt.def.grimeType === 'royal_crust' && this.clockMs - this.lastGlazeHintMs > 8000) {
        this.lastGlazeHintMs = this.clockMs;
        this.enqueueAmbientLine(this.nextFromPool('royalCrustHint'));
      }
      return {
        surfaceId: rt.def.surfaceId,
        previousRatio: rt.cleanRatio,
        cleanRatio: rt.cleanRatio,
        pixelsChanged: 0,
        becameSpotless: false,
        resistedByGrimeType: rt.def.grimeType,
      };
    }

    if (CLIMAX_ALL_SURFACE_IDS.includes(rt.def.surfaceId)) {
      this.unlockStoryBeat('roast_climax_started');
    }

    const previousRatio = rt.cleanRatio;
    const tierStats = this.getActiveGadgetTierStats(stamp.gadgetId);
    const whiskAuraMult =
      stamp.gadgetId === 'whisk_spinner' && this.hasBuff('luminous_aura') ? 1.2 : 1.0;
    const radiusMultiplier =
      tierStats.radiusMult *
      whiskAuraMult *
      (this.hasBuff('proper_cuppa') ? 1.15 : 1) *
      (this.hasBuff('wide_sweep') ? 1.25 : 1);
    const crustBuffMult =
      rt.def.grimeType === 'baked_crust' && this.hasBuff('crisp_pressure') ? 1.4 : 1.0;
    const jubileeMult = this.hasBuff('jubilee_shine') ? 1.2 : 1.0;
    const effectiveRadiusUv = Math.max(0.01, Math.min(0.5, stamp.radiusUv * radiusMultiplier));
    const effectiveStrength = Math.max(
      0.05,
      Math.min(1, stamp.strength * tierStats.strengthMult * crustBuffMult * jubileeMult),
    );

    const cx = stamp.u * rt.width;
    const cy = stamp.v * rt.height;
    const rx = effectiveRadiusUv * rt.width;
    const ry = effectiveRadiusUv * rt.height;
    const rSq = Math.max(1, rx * ry);

    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(rt.width - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(rt.height - 1, Math.ceil(cy + ry));

    let pixelsChanged = 0;
    for (let y = minY; y <= maxY; y++) {
      const dy = y + 0.5 - cy;
      const rowOffset = y * rt.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x + 0.5 - cx;
        const distSq = dx * dx + dy * dy;
        if (distSq > rSq) continue;

        const idx = rowOffset + x;
        const cur = rt.bytes[idx];
        if (cur === 0) continue;

        // Smooth circular falloff with solid clean core; snap pixels <= DIRTY_PIXEL_THRESHOLD (42)
        // straight to 0 so no faint invisible ghost grime can ever stall cleanRatio below 96%.
        const norm = Math.sqrt(distSq / rSq);
        const falloff = norm < 0.55 ? 1 : Math.max(0, 1 - (norm - 0.55) / 0.45);
        const delta = Math.max(1, Math.round(255 * effectiveStrength * falloff));
        const rawNext = cur > delta ? cur - delta : 0;
        const next = rawNext <= DIRTY_PIXEL_THRESHOLD ? 0 : rawNext;
        if (next !== cur) {
          rt.bytes[idx] = next;
          pixelsChanged++;
        }
      }
    }

    return this.finalizeSurfaceUpdate(rt, previousRatio, pixelsChanged, settings);
  }

  /**
   * Synchronizes raw grime mask bytes painted externally (e.g. by `world-art`'s
   * GPU material painter) back into GameState so thresholds, rewards, and
   * half-washed IndexedDB snapshots stay 100% authoritative.
   */
  importSurfaceMaskBytes(
    surfaceId: string,
    bytes: Uint8Array,
    settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS,
    nowMs: number = this.clockMs,
  ): WashStampResult {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.lastSprayMs = this.clockMs;

    const rt = this.surfaceMap.get(surfaceId);
    if (!rt || rt.spotless) {
      return {
        surfaceId,
        previousRatio: rt?.cleanRatio ?? 0,
        cleanRatio: rt?.cleanRatio ?? 0,
        pixelsChanged: 0,
        becameSpotless: false,
      };
    }

    if (bytes.length !== rt.bytes.length) {
      throw new Error(
        `Mask length mismatch for ${surfaceId}: expected ${rt.bytes.length}, got ${bytes.length}`,
      );
    }

    const previousRatio = rt.cleanRatio;
    let pixelsChanged = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (rt.bytes[i] !== bytes[i]) {
        rt.bytes[i] = bytes[i];
        pixelsChanged++;
      }
    }

    return this.finalizeSurfaceUpdate(rt, previousRatio, pixelsChanged, settings);
  }

  private finalizeSurfaceUpdate(
    rt: SurfaceRuntime,
    previousRatio: number,
    pixelsChanged: number,
    settings: PlayerSettings,
  ): WashStampResult {
    rt.cleanRatio = computeCleanRatio(rt.bytes);

    if (pixelsChanged > 0) {
      this.emit({
        type: 'surface_progress',
        surfaceId: rt.def.surfaceId,
        cleanRatio: rt.cleanRatio,
      });
    }

    const threshold = this.getSpotlessThreshold(settings);
    if (rt.cleanRatio >= threshold) {
      this.snapSurfaceSpotless(rt.def.surfaceId);
      return {
        surfaceId: rt.def.surfaceId,
        previousRatio,
        cleanRatio: 1,
        pixelsChanged,
        becameSpotless: true,
      };
    }

    return {
      surfaceId: rt.def.surfaceId,
      previousRatio,
      cleanRatio: rt.cleanRatio,
      pixelsChanged,
      becameSpotless: false,
    };
  }

  /**
   * Immediately snaps a surface to 100% spotless, awards rewards, unlocks any
   * attached farm beds / seeds / shortcuts / curio teacups, checks shrine &
   * regional completion, advances story beats, refreshes Bram's tea tray
   * cadence, and queues warm banter.
   */
  snapSurfaceSpotless(surfaceId: string): boolean {
    const rt = this.surfaceMap.get(surfaceId);
    if (!rt || rt.spotless) return false;

    rt.bytes.fill(0);
    rt.cleanRatio = 1;
    rt.spotless = true;

    const dewMult =
      this.hasBuff('dew_magnet') || this.hasBuff('jubilee_shine') ? 1.25 : 1.0;
    const awardedDew = Math.round(rt.def.dewReward * dewMult);
    this.sparkleDew += awardedDew;
    this.brassCogs += rt.def.cogReward;

    this.teaRitual.surfacesSinceLastTea += 1;
    if (!this.teaRitual.trayReady && this.teaRitual.surfacesSinceLastTea >= SURFACES_PER_FRESH_TEA_TRAY) {
      this.teaRitual.trayReady = true;
      this.teaRitual.wrongCupServed = !this.endingCompleted;
    }

    this.emit({
      type: 'surface_spotless',
      surfaceId: rt.def.surfaceId,
      dewReward: awardedDew,
      cogReward: rt.def.cogReward,
    });

    let unlockedBed = false;
    if (rt.def.unlocksFarmBedId) {
      const bed = this.farmBeds.get(rt.def.unlocksFarmBedId);
      if (bed && !bed.unlocked) {
        bed.unlocked = true;
        unlockedBed = true;
        this.emit({ type: 'farm_bed_unlocked', bedId: bed.bedId });
      }
    }

    if (rt.def.seedReward) {
      this.unlockSeed(rt.def.seedReward);
    }

    let foundCurio = false;
    if (rt.def.unlocksCurioId && !this.curioTeacupsFound.has(rt.def.unlocksCurioId)) {
      this.curioTeacupsFound.add(rt.def.unlocksCurioId);
      foundCurio = true;
      this.emit({ type: 'curio_found', curioId: rt.def.unlocksCurioId });
    }

    let unlockedShortcutId: string | null = null;
    if (rt.def.unlocksShortcutId && !this.unlockedShortcuts.has(rt.def.unlocksShortcutId)) {
      this.unlockedShortcuts.add(rt.def.unlocksShortcutId);
      unlockedShortcutId = rt.def.unlocksShortcutId;
      this.emit({ type: 'shortcut_unlocked', shortcutId: unlockedShortcutId });
      if (unlockedShortcutId === 'orchard_gate') {
        this.unlockedRegions.add('sunmallow_orchard');
        this.unlockStoryBeat('orchard_gate_opened');
      } else if (unlockedShortcutId === 'orchard_bridge_shortcut') {
        this.unlockedRegions.add('pebblecove_harbour');
      } else if (unlockedShortcutId === 'harbour_cliff_shortcut') {
        this.unlockedRegions.add('mossglass_greenhouse');
      } else if (unlockedShortcutId === 'greenhouse_canopy_shortcut') {
        this.unlockedRegions.add('teapot_peak');
      }
    }

    let foundLighthouseNotebook = false;
    if (rt.def.surfaceId === 'harbour:lighthouse' && this.unlockStoryBeat('harbour_notebook_found')) {
      foundLighthouseNotebook = true;
    }

    let foundPipConfession = false;
    if (
      rt.def.surfaceId === 'greenhouse:grand_dome' &&
      this.unlockStoryBeat('greenhouse_pip_confession')
    ) {
      foundPipConfession = true;
    }

    let clearedPeakMist = false;
    if (rt.def.surfaceId === 'peak:wool_windmills' && this.unlockStoryBeat('peak_mist_cleared')) {
      clearedPeakMist = true;
    }

    const climaxHandled = this.checkClimaxCompletion(rt.def.surfaceId);
    const completedShrine = this.checkShrineCompletions();
    const restoredOrchard = this.checkOrchardRestored();
    const restoredHarbour = this.checkHarbourRestored();
    const restoredGreenhouse = this.checkGreenhouseRestored();

    // Queue appropriate warm non-interrupting banter
    if (
      climaxHandled ||
      completedShrine ||
      restoredOrchard ||
      restoredHarbour ||
      restoredGreenhouse
    ) {
      // Already queued milestone banter
    } else if (clearedPeakMist) {
      this.enqueueAmbientLine(this.nextFromPool('peakMistCleared'));
    } else if (foundPipConfession) {
      this.enqueueAmbientLine(this.nextFromPool('pipConfession'));
    } else if (foundLighthouseNotebook) {
      this.enqueueAmbientLine(this.nextFromPool('harbourNotebookFound'));
    } else if (foundCurio) {
      this.enqueueAmbientLine(this.nextFromPool('curioFound'));
    } else if (unlockedShortcutId === 'orchard_gate') {
      this.enqueueAmbientLine(this.nextFromPool('orchardGateOpened'));
    } else if (unlockedShortcutId === 'orchard_bridge_shortcut') {
      this.enqueueAmbientLine(this.nextFromPool('orchardBridgeShortcut'));
    } else if (unlockedShortcutId === 'harbour_cliff_shortcut') {
      this.enqueueAmbientLine(this.nextFromPool('harbourCliffShortcut'));
    } else if (unlockedShortcutId === 'greenhouse_canopy_shortcut') {
      this.enqueueAmbientLine(this.nextFromPool('canopyShortcut'));
    } else if (unlockedShortcutId === 'peak_cablecar_shortcut') {
      this.enqueueAmbientLine(this.nextFromPool('peakCablecarShortcut'));
    } else if (unlockedBed && this.unlockStoryBeat('farm_bed_reclaimed')) {
      this.enqueueAmbientLine(this.nextFromPool('bedUnlocked'));
    } else if (rt.zoneId === 'kitchen' && this.unlockStoryBeat('kitchen_first_spotless')) {
      this.unlockStoryBeat('bram_and_pip_introduced');
      this.enqueueAmbientLine(this.nextFromPool('opening'));
    } else if (rt.def.surfaceId === 'kitchen:tea_table') {
      this.unlockStoryBeat('first_tea_swap_offered');
      this.enqueueAmbientLine(this.nextFromPool('spotless'));
    } else if (rt.zoneId === 'kitchen' && this.getZoneProgress('kitchen').allSpotless) {
      this.enqueueAmbientLine(this.nextFromPool('kitchenAllClean'));
    } else {
      const overridePool = SURFACE_SPOTLESS_OVERRIDES[rt.def.surfaceId] ?? 'spotless';
      this.enqueueAmbientLine(this.nextFromPool(overridePool));
    }

    return true;
  }

  getPipPingThreshold(): number {
    return this.hasBuff('sparkle_eye') ? 0.82 : WASH_THRESHOLDS.pipPingRatio;
  }

  /**
   * Pip's Ping: highlights the dirtiest remaining patch on a surface in the
   * current zone (or explicit target) that is >= 85% clean (82% with Sparkle Eye!).
   */
  requestPipPing(targetSurfaceId?: string): PipPingResult | null {
    const pingThreshold = this.getPipPingThreshold();
    let chosen: SurfaceRuntime | null = null;

    if (targetSurfaceId) {
      const candidate = this.surfaceMap.get(targetSurfaceId);
      if (candidate && !candidate.spotless && candidate.cleanRatio >= pingThreshold) {
        chosen = candidate;
      }
    }

    if (!chosen) {
      for (const rt of this.surfaceMap.values()) {
        if (rt.zoneId !== this.playerZoneId) continue;
        if (rt.spotless || rt.cleanRatio < pingThreshold) continue;
        if (!chosen || rt.cleanRatio > chosen.cleanRatio) {
          chosen = rt;
        }
      }
    }

    if (!chosen) {
      this.emit({ type: 'pip_ping_requested', surfaceId: null });
      return null;
    }

    const uv = findDirtiestUv(chosen.bytes, chosen.width, chosen.height) ?? { u: 0.5, v: 0.5 };
    const line = this.nextFromPool('pipPing');

    this.emit({ type: 'pip_ping_requested', surfaceId: chosen.def.surfaceId });
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }

    return {
      surfaceId: chosen.def.surfaceId,
      uv,
      cleanRatio: chosen.cleanRatio,
      line,
    };
  }

  /**
   * Swaps Her Cup and His Cup at the Kitchen Tea Table (or shares a post-ending
   * Cheers clink!), granting the Proper Cuppa buff (+15% wash fan width, stacks
   * cleanly alongside any Terrible Meal buff!).
   */
  swapTeaCups(): TeaSwapResult {
    this.unlockStoryBeat('first_tea_swap_offered');
    this.teaRitual.totalSwaps += 1;
    this.teaRitual.wrongCupServed = false;
    this.teaRitual.trayReady = false;
    this.teaRitual.surfacesSinceLastTea = 0;

    const durationMultiplier = this.goldenKettleCharms >= 6 ? 1.5 : 1.0;
    const durationSec = Math.round(PROPER_CUPPA_DURATION_SEC * durationMultiplier);
    const buff: ActiveBuff = {
      kind: 'proper_cuppa',
      label: 'Proper Cuppa (+15% Spray Fan)',
      remainingSec: durationSec,
      durationSec,
    };

    // Replace existing Proper Cuppa while preserving any active Terrible Meal buff
    this.activeBuffs = [
      ...this.activeBuffs.filter((b) => b.kind !== 'proper_cuppa'),
      buff,
    ];

    const line = this.nextFromPool(this.endingCompleted ? 'postGameTeaCheers' : 'teaSwap');
    this.emit({ type: 'tea_swapped', totalSwaps: this.teaRitual.totalSwaps });
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }

    return {
      ok: true,
      buff,
      totalSwaps: this.teaRitual.totalSwaps,
      line,
    };
  }

  /**
   * Drinking from His Cup without swapping carries zero penalty or guilt!
   */
  drinkTeaWithoutSwapping(): DialogueLine {
    this.teaRitual.trayReady = false;
    this.teaRitual.surfacesSinceLastTea = 0;
    const line = this.nextFromPool('teaNoSwap');
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }
    return line;
  }

  /**
   * Advances simulation timers, grows planted crops smoothly (zero death!),
   * drains active buffs, and releases any queued ambient dialogue ONLY once
   * washing has been quiet for >= 2.5 s.
   */
  tick(dtSec: number, nowMs?: number): void {
    if (!Number.isFinite(dtSec) || dtSec < 0) return;
    this.clockMs = nowMs !== undefined ? Math.max(this.clockMs, nowMs) : this.clockMs + dtSec * 1000;
    this.totalPlaySeconds += dtSec;

    for (const bed of this.farmBeds.values()) {
      if (!bed.unlocked || !bed.cropId || bed.growth >= 1) continue;
      const def = CROP_MAP.get(bed.cropId);
      const growTimeSec = def?.growTimeSec ?? 60;
      const speedMult = bed.wateredBoostSec > 0 ? 2.0 : 1.0;
      bed.growth = Math.min(1, bed.growth + (dtSec * speedMult) / growTimeSec);
      if (bed.wateredBoostSec > 0) {
        bed.wateredBoostSec = Math.max(0, bed.wateredBoostSec - dtSec);
      }
    }

    if (this.activeBuffs.length > 0) {
      const nextBuffs: ActiveBuff[] = [];
      for (const buff of this.activeBuffs) {
        const remaining = buff.remainingSec - dtSec;
        if (remaining > 0) {
          nextBuffs.push({ ...buff, remainingSec: remaining });
        }
      }
      this.activeBuffs = nextBuffs;
    }

    if (this.queuedBanter.length > 0 && this.canShowAmbientDialogue(this.clockMs)) {
      const nextLine = this.queuedBanter.shift();
      if (nextLine) {
        this.emitDialogueLine(nextLine);
      }
    }
  }

  /**
   * Returns the next line from a Kitchen, Stage 2, or Stage 3A banter pool
   * without repeating until every line in that pool has been shown.
   */
  nextFromPool(poolKey: AnyBanterPoolKey): DialogueLine {
    const pool =
      poolKey in KITCHEN_BANTER_POOLS
        ? KITCHEN_BANTER_POOLS[poolKey as KitchenBanterPoolKey]
        : poolKey in STAGE2_BANTER_POOLS
          ? STAGE2_BANTER_POOLS[poolKey as Stage2BanterPoolKey]
          : poolKey in STAGE3A_BANTER_POOLS
            ? STAGE3A_BANTER_POOLS[poolKey as Stage3ABanterPoolKey]
            : poolKey in STAGE3B_BANTER_POOLS
              ? STAGE3B_BANTER_POOLS[poolKey as Stage3BBanterPoolKey]
              : poolKey in STAGE3C_BANTER_POOLS
                ? STAGE3C_BANTER_POOLS[poolKey as Stage3CBanterPoolKey]
                : STAGE3D_BANTER_POOLS[poolKey as Stage3DBanterPoolKey];
    const cursor = this.poolCursor.get(poolKey) ?? 0;
    const line = pool[cursor % pool.length];
    this.poolCursor.set(poolKey, cursor + 1);
    return line;
  }

  private enqueueAmbientLine(line: DialogueLine): void {
    if (this.canShowAmbientDialogue(this.clockMs)) {
      this.emitDialogueLine(line);
    } else {
      this.queuedBanter.length = 0;
      this.queuedBanter.push(line);
    }
  }

  private emitDialogueLine(line: DialogueLine): void {
    this.emit({
      type: 'dialogue_pill',
      speaker: line.speaker,
      text: line.text,
      durationMs: 4500,
    });
  }

  /**
   * Produces a complete, canonical SaveData (v6) snapshot including compact RLE
   * masks for EVERY currently half-washed surface (omitting untouched & spotless).
   */
  toSaveData(nowIso: string = new Date().toISOString()): SaveData {
    const cleanedSurfaceIds: string[] = [];
    const halfWashedMasks: HalfWashedMaskSnapshot[] = [];

    for (const rt of this.surfaceMap.values()) {
      if (rt.spotless) {
        cleanedSurfaceIds.push(rt.def.surfaceId);
      } else if (rt.cleanRatio > 0) {
        halfWashedMasks.push(
          encodeHalfWashedMask(rt.def.surfaceId, rt.width, rt.height, rt.bytes),
        );
      }
    }

    for (const oldId of this.baseSave.cleanedSurfaceIds) {
      if (!this.surfaceMap.has(oldId) && !cleanedSurfaceIds.includes(oldId)) {
        cleanedSurfaceIds.push(oldId);
      }
    }
    for (const oldMask of this.baseSave.halfWashedMasks) {
      if (!this.surfaceMap.has(oldMask.surfaceId)) {
        halfWashedMasks.push(oldMask);
      }
    }

    cleanedSurfaceIds.sort();
    halfWashedMasks.sort((a, b) => a.surfaceId.localeCompare(b.surfaceId));

    const gadgetsOut: Partial<Record<GadgetId, GadgetProgress>> = {};
    for (const [gid, gp] of this.gadgets.entries()) {
      gadgetsOut[gid] = { ...gp };
    }

    const creaturesOut: Partial<Record<CreatureId, CreatureState>> = {};
    for (const [cid, cs] of this.creatures.entries()) {
      creaturesOut[cid] = {
        ...cs,
        washProgress: Number(cs.washProgress.toFixed(4)),
      };
    }

    const shrinesOut: Partial<Record<ShrineId, ShrineState>> = {};
    for (const [sid, ss] of this.shrines.entries()) {
      shrinesOut[sid] = { ...ss };
    }

    return {
      ...this.baseSave,
      updatedAt: nowIso,
      totalPlaySeconds: Number(this.totalPlaySeconds.toFixed(2)),
      player: {
        regionId: this.playerRegionId,
        zoneId: this.playerZoneId,
        position: { ...this.playerPosition },
        yawRad: this.playerYawRad,
        equippedGadget: this.equippedGadget,
      },
      resources: {
        sparkleDew: this.sparkleDew,
        brassCogs: this.brassCogs,
        goldenKettleCharms: this.goldenKettleCharms,
      },
      unlockedRegions: Array.from(this.unlockedRegions),
      unlockedShortcuts: Array.from(this.unlockedShortcuts).sort(),
      cleanedSurfaceIds,
      halfWashedMasks,
      farmBeds: Array.from(this.farmBeds.values()).map((b) => ({
        ...b,
        growth: Number(b.growth.toFixed(4)),
        wateredBoostSec: Number(b.wateredBoostSec.toFixed(2)),
      })),
      unlockedSeeds: Array.from(this.unlockedSeeds).sort(),
      cropInventory: this.getCropInventory(),
      gadgets: gadgetsOut,
      mealsTasted: Array.from(this.mealsTasted).sort(),
      activeBuffs: this.activeBuffs.map((b) => ({
        ...b,
        remainingSec: Number(b.remainingSec.toFixed(2)),
      })),
      teaRitual: { ...this.teaRitual },
      creatures: creaturesOut,
      shrines: shrinesOut,
      curioTeacupsFound: Array.from(this.curioTeacupsFound).sort(),
      stickyNotesRead: Array.from(this.stickyNotesRead).sort(),
      farmSpruceUps: Array.from(this.farmSpruceUps).sort(),
      storyBeats: Array.from(this.storyBeats),
      endingCompleted: this.endingCompleted,
    };
  }
}
