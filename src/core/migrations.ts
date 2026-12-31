import { decodeHalfWashedMask } from './maskCodec';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  type HalfWashedMaskSnapshot,
  type RegionId,
  type SaveData,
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

/**
 * Creates a clean, fresh Stage 1 save inside the grimy Farmhouse Kitchen.
 */
export function createFreshSaveData(nowIso: string = new Date().toISOString()): SaveData {
  return {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    createdAt: nowIso,
    updatedAt: nowIso,
    totalPlaySeconds: 0,
    player: {
      regionId: 'farmstead',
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
    farmBeds: [],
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
    creatures: {},
    shrines: {},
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
 * Pure, non-mutating migration & validation pipeline.
 * Always steps forward from historical golden saves (v1 -> CURRENT) without
 * losing player progress, and rejects unknown future schema versions cleanly.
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

  // --- Forward migration steps go here as schema evolves in future stages ---
  // Currently CURRENT_SAVE_SCHEMA_VERSION === 1; backfill optional Stage 0->1
  // additions defensively (e.g. farmSpruceUps, curioTeacupsFound) without loss.
  if (!Array.isArray(working.curioTeacupsFound)) {
    working.curioTeacupsFound = [];
  }
  if (!Array.isArray(working.farmSpruceUps)) {
    working.farmSpruceUps = [];
  }
  if (!Array.isArray(working.unlockedShortcuts)) {
    working.unlockedShortcuts = [];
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
    !isFiniteNumber(pos.x) ||
    !isFiniteNumber(pos.y) ||
    !isFiniteNumber(pos.z) ||
    !isFiniteNumber(working.player.yawRad) ||
    typeof working.player.equippedGadget !== 'string'
  ) {
    return {
      ok: false,
      reason: 'invalid_structure',
      message: 'Save player coordinates, region, or equipped gadget are invalid.',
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
