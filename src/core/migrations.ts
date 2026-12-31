import { INITIAL_STAGE2_FARM_BEDS } from '../data/farmstead';
import { decodeHalfWashedMask } from './maskCodec';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  type CreatureState,
  type FarmBedState,
  type HalfWashedMaskSnapshot,
  type RegionId,
  type SaveData,
  type ShrineState,
  type ZoneId,
} from './types';

export interface MigrationSuccess {
  readonly ok: true;
  readonly data: SaveData;
  readonly migratedFromVersion: number;
}

export interface MigrationFailure {
  readonly ok: false;
  readonly reason: 'invalid_structure' | 'future_version' | 'corrupt_mask';
  readonly message: string;
}

export type MigrationResult = MigrationSuccess | MigrationFailure;

const VALID_REGIONS = new Set<RegionId>([
  'farmstead',
  'sunmallow_orchard',
  'pebblecove_harbour',
  'mossglass_greenhouse',
  'teapot_peak',
]);

const VALID_ZONES = new Set<ZoneId>([
  'kitchen',
  'farmstead_yard',
  'shrine_turning_wheel',
  'orchard_main',
  'harbour_main',
  'greenhouse_main',
  'peak_main',
]);

function cloneInitialStage2Beds(): FarmBedState[] {
  return INITIAL_STAGE2_FARM_BEDS.map((b) => ({ ...b }));
}

function createInitialStage2Creatures(): Partial<Record<'wool_lamb', CreatureState>> {
  return {
    wool_lamb: {
      creatureId: 'wool_lamb',
      rescued: false,
      washProgress: 0,
      timesPetted: 0,
    },
  };
}

function createInitialStage2Shrines(): Partial<Record<'shrine_turning_wheel', ShrineState>> {
  return {
    shrine_turning_wheel: {
      shrineId: 'shrine_turning_wheel',
      discovered: false,
      completed: false,
    },
  };
}

/**
 * Creates a clean, fresh Stage 2 (schemaVersion = 2) save starting inside the
 * grimy Farmhouse Kitchen with all Stage 2 slice systems initialized.
 */
export function createFreshSaveData(nowIso: string = new Date().toISOString()): SaveData {
  return {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    createdAt: nowIso,
    updatedAt: nowIso,
    totalPlaySeconds: 0,
    player: {
      regionId: 'farmstead',
      zoneId: 'kitchen',
      position: { x: 0, y: 0, z: 1.8 },
      yawRad: Math.PI,
      equippedGadget: 'brass_nozzle',
    },
    resources: {
      sparkleDew: 0,
      brassCogs: 0,
      goldenKettleCharms: 0,
    },
    unlockedRegions: ['farmstead'],
    unlockedShortcuts: [],
    cleanedSurfaceIds: [],
    halfWashedMasks: [],
    farmBeds: cloneInitialStage2Beds(),
    unlockedSeeds: [],
    cropInventory: {},
    gadgets: {
      brass_nozzle: {
        unlocked: true,
        tier: 1,
        fuelCharge: 1,
      },
    },
    mealsTasted: [],
    activeBuffs: [],
    teaRitual: {
      trayReady: true,
      wrongCupServed: true,
      totalSwaps: 0,
      surfacesSinceLastTea: 0,
    },
    creatures: createInitialStage2Creatures(),
    shrines: createInitialStage2Shrines(),
    curioTeacupsFound: [],
    farmSpruceUps: [],
    storyBeats: ['intro_cold_open'],
    endingCompleted: false,
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

function validateHalfWashedMasks(masks: unknown): masks is HalfWashedMaskSnapshot[] {
  if (!Array.isArray(masks)) return false;
  for (const item of masks) {
    if (!isPlainObject(item)) return false;
    if (typeof item.surfaceId !== 'string' || item.surfaceId.length === 0) return false;
    if (item.codecVersion !== 1) return false;
    if (typeof item.encodedMask !== 'string' || !isFiniteNumber(item.cleanRatio)) return false;
    try {
      decodeHalfWashedMask(item as unknown as HalfWashedMaskSnapshot);
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Lossless v1 -> v2 migration step (Stage 1 -> Stage 2 Vertical Slice).
 * Preserves every Stage 1 cleaned surface, half-washed RLE mask, resource,
 * tea swap, active buff, and story beat while initializing Stage 2 zone,
 * farm beds, Barnaby creature record, and Turning Wheel shrine record.
 */
function migrateV1ToV2(working: Record<string, unknown>): void {
  if (isPlainObject(working.player)) {
    const player = working.player as Record<string, unknown>;
    if (typeof player.zoneId !== 'string' || !VALID_ZONES.has(player.zoneId as ZoneId)) {
      player.zoneId = 'kitchen';
    }
  }

  // Merge Stage 2 garden beds without overwriting any existing bed state
  const existingBeds = Array.isArray(working.farmBeds)
    ? (working.farmBeds as Array<Record<string, unknown>>)
    : [];
  const existingBedIds = new Set(
    existingBeds.map((b) => (typeof b?.bedId === 'string' ? b.bedId : '')),
  );
  const mergedBeds: unknown[] = [...existingBeds];
  for (const defBed of INITIAL_STAGE2_FARM_BEDS) {
    if (!existingBedIds.has(defBed.bedId)) {
      mergedBeds.push({ ...defBed });
    }
  }
  working.farmBeds = mergedBeds;

  // Ensure starter Brass Nozzle gadget entry exists
  if (!isPlainObject(working.gadgets)) {
    working.gadgets = {};
  }
  const gadgets = working.gadgets as Record<string, unknown>;
  if (!isPlainObject(gadgets.brass_nozzle)) {
    gadgets.brass_nozzle = { unlocked: true, tier: 1, fuelCharge: 1 };
  }

  // Ensure Barnaby creature record exists
  if (!isPlainObject(working.creatures)) {
    working.creatures = {};
  }
  const creatures = working.creatures as Record<string, unknown>;
  if (!isPlainObject(creatures.wool_lamb)) {
    creatures.wool_lamb = {
      creatureId: 'wool_lamb',
      rescued: false,
      washProgress: 0,
      timesPetted: 0,
    };
  }

  // Ensure Shrine of the Turning Wheel record exists
  if (!isPlainObject(working.shrines)) {
    working.shrines = {};
  }
  const shrines = working.shrines as Record<string, unknown>;
  if (!isPlainObject(shrines.shrine_turning_wheel)) {
    shrines.shrine_turning_wheel = {
      shrineId: 'shrine_turning_wheel',
      discovered: false,
      completed: false,
    };
  }

  working.schemaVersion = 2;
}

/**
 * Pure, non-mutating migration & validation pipeline.
 * Always steps forward from historical golden saves (v1 -> v2 -> CURRENT)
 * without losing player progress, and rejects unknown future schema versions cleanly.
 */
export function migrateSaveData(raw: unknown): MigrationResult {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save payload is not a JSON object.',
    };
  }

  const version = raw.schemaVersion;
  if (!isFiniteNumber(version) || !Number.isInteger(version) || version < 1) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save payload is missing a valid positive integer schemaVersion.',
    };
  }

  if (version > CURRENT_SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'future_version',
      message: `Save schemaVersion ${version} is newer than supported version ${CURRENT_SAVE_SCHEMA_VERSION}.`,
    };
  }

  // Deep clone via JSON so callers never experience input mutation.
  let working: Record<string, unknown>;
  try {
    working = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save payload could not be safely cloned.',
    };
  }

  // Defensive backfill for early Stage 0/1 optional arrays
  if (!Array.isArray(working.curioTeacupsFound)) {
    working.curioTeacupsFound = [];
  }
  if (!Array.isArray(working.farmSpruceUps)) {
    working.farmSpruceUps = [];
  }
  if (!Array.isArray(working.unlockedShortcuts)) {
    working.unlockedShortcuts = [];
  }

  // Step forward cleanly through schema versions
  let stepVersion = version;
  if (stepVersion === 1) {
    migrateV1ToV2(working);
    stepVersion = 2;
  }

  // Validate required top-level fields
  if (
    typeof working.createdAt !== 'string' ||
    typeof working.updatedAt !== 'string' ||
    !isFiniteNumber(working.totalPlaySeconds) ||
    working.totalPlaySeconds < 0
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save timestamps or play time are invalid.',
    };
  }

  if (!isPlainObject(working.player) || !isPlainObject(working.player.position)) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save player pose is missing or malformed.',
    };
  }

  const pos = working.player.position as Record<string, unknown>;
  if (
    typeof working.player.regionId !== 'string' ||
    !VALID_REGIONS.has(working.player.regionId as RegionId) ||
    typeof working.player.zoneId !== 'string' ||
    !VALID_ZONES.has(working.player.zoneId as ZoneId) ||
    !isFiniteNumber(pos.x) ||
    !isFiniteNumber(pos.y) ||
    !isFiniteNumber(pos.z) ||
    !isFiniteNumber(working.player.yawRad) ||
    typeof working.player.equippedGadget !== 'string'
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save player coordinates, region, zone, or equipped gadget are invalid.',
    };
  }

  if (!isPlainObject(working.resources)) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save resources block is missing.',
    };
  }
  if (
    !isFiniteNumber(working.resources.sparkleDew) ||
    !isFiniteNumber(working.resources.brassCogs) ||
    !isFiniteNumber(working.resources.goldenKettleCharms)
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save resource counters must be finite numbers.',
    };
  }

  if (
    !isStringArray(working.unlockedRegions) ||
    !isStringArray(working.unlockedShortcuts) ||
    !isStringArray(working.cleanedSurfaceIds) ||
    !isStringArray(working.unlockedSeeds) ||
    !isStringArray(working.mealsTasted) ||
    !isStringArray(working.curioTeacupsFound) ||
    !isStringArray(working.farmSpruceUps) ||
    !isStringArray(working.storyBeats)
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'One or more save string arrays are malformed.',
    };
  }

  if (!validateHalfWashedMasks(working.halfWashedMasks)) {
    return {
      ok: false,
      reason: 'corrupt_mask',
      message: 'One or more half-washed surface masks failed RLE validation.',
    };
  }

  if (
    !Array.isArray(working.farmBeds) ||
    !Array.isArray(working.activeBuffs) ||
    !isPlainObject(working.cropInventory) ||
    !isPlainObject(working.gadgets) ||
    !isPlainObject(working.creatures) ||
    !isPlainObject(working.shrines) ||
    !isPlainObject(working.teaRitual) ||
    typeof working.endingCompleted !== 'boolean'
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save subsystem blocks are missing or malformed.',
    };
  }

  const tea = working.teaRitual as Record<string, unknown>;
  if (
    typeof tea.trayReady !== 'boolean' ||
    typeof tea.wrongCupServed !== 'boolean' ||
    !isFiniteNumber(tea.totalSwaps) ||
    !isFiniteNumber(tea.surfacesSinceLastTea)
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save teaRitual state is malformed.',
    };
  }

  working.schemaVersion = CURRENT_SAVE_SCHEMA_VERSION;

  return {
    ok: true,
    data: working as unknown as SaveData,
    migratedFromVersion: version,
  };
}
