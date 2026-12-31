import { CREATURES_CATALOG, SHRINES_CATALOG } from '../data/catalog';
import { INITIAL_STAGE2_FARM_BEDS } from '../data/farmstead';
import { INITIAL_STAGE3C_FARM_BEDS } from '../data/greenhouse';
import { INITIAL_STAGE3B_FARM_BEDS } from '../data/harbour';
import { INITIAL_STAGE3A_FARM_BEDS } from '../data/orchard';
import { INITIAL_STAGE3D_FARM_BEDS } from '../data/peak';
import { decodeHalfWashedMask } from './maskCodec';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  type CreatureId,
  type CreatureState,
  type FarmBedState,
  type HalfWashedMaskSnapshot,
  type RegionId,
  type SaveData,
  type ShrineId,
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
  'sunmallow_orchard',
  'shrine_foam_bridge',
  'shrine_three_kettles',
  'pebblecove_harbour',
  'shrine_cracked_shell',
  'shrine_harbour_rooftops',
  'shrine_singing_bell',
  'mossglass_greenhouse',
  'shrine_steamed_glass',
  'shrine_whirling_brush',
  'shrine_lantern_grove',
  'teapot_peak',
  'shrine_four_winds',
  'shrine_prism_arch',
  'shrine_grand_kettle',
]);

const LEGACY_ZONE_REMAP: Readonly<Record<string, ZoneId>> = {
  orchard_main: 'sunmallow_orchard',
  harbour_main: 'pebblecove_harbour',
  greenhouse_main: 'mossglass_greenhouse',
  peak_main: 'teapot_peak',
};

function cloneInitialBeds(): FarmBedState[] {
  return INITIAL_STAGE3D_FARM_BEDS.map((b) => ({ ...b }));
}

function createInitialCreatures(): Partial<Record<CreatureId, CreatureState>> {
  const out: Partial<Record<CreatureId, CreatureState>> = {};
  for (const def of CREATURES_CATALOG) {
    out[def.creatureId] = {
      creatureId: def.creatureId,
      rescued: false,
      washProgress: 0,
      timesPetted: 0,
    };
  }
  return out;
}

function createInitialShrines(): Partial<Record<ShrineId, ShrineState>> {
  const out: Partial<Record<ShrineId, ShrineState>> = {};
  for (const def of SHRINES_CATALOG) {
    out[def.shrineId] = {
      shrineId: def.shrineId,
      discovered: false,
      completed: false,
    };
  }
  return out;
}

/**
 * Creates a clean, fresh Stage 3A (schemaVersion = 3) save starting inside the
 * grimy Farmhouse Kitchen with all Farmstead & Sunmallow Orchard systems initialized.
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
    farmBeds: cloneInitialBeds(),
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
    creatures: createInitialCreatures(),
    shrines: createInitialShrines(),
    curioTeacupsFound: [],
    stickyNotesRead: [],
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

function mergeMissingBeds(working: Record<string, unknown>, defaults: readonly FarmBedState[]): void {
  const existingBeds = Array.isArray(working.farmBeds)
    ? (working.farmBeds as Array<Record<string, unknown>>)
    : [];
  const existingBedIds = new Set(
    existingBeds.map((b) => (typeof b?.bedId === 'string' ? b.bedId : '')),
  );
  const mergedBeds: unknown[] = [...existingBeds];
  for (const defBed of defaults) {
    if (!existingBedIds.has(defBed.bedId)) {
      mergedBeds.push({ ...defBed });
    }
  }
  working.farmBeds = mergedBeds;
}

/**
 * Lossless v1 -> v2 migration step (Stage 1 -> Stage 2 Vertical Slice).
 */
function migrateV1ToV2(working: Record<string, unknown>): void {
  if (isPlainObject(working.player)) {
    const player = working.player as Record<string, unknown>;
    if (typeof player.zoneId !== 'string' || !VALID_ZONES.has(player.zoneId as ZoneId)) {
      player.zoneId = 'kitchen';
    }
  }

  mergeMissingBeds(working, INITIAL_STAGE2_FARM_BEDS);

  if (!isPlainObject(working.gadgets)) {
    working.gadgets = {};
  }
  const gadgets = working.gadgets as Record<string, unknown>;
  if (!isPlainObject(gadgets.brass_nozzle)) {
    gadgets.brass_nozzle = { unlocked: true, tier: 1, fuelCharge: 1 };
  }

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
 * Lossless v2 -> v3 migration step (Stage 2 -> Stage 3A Sunmallow Orchard).
 * Preserves every Stage 1 & 2 surface, RLE mask, farm bed, gadget, meal,
 * creature, shrine, and buff while adding Orchard beds, Creatures 2-4,
 * Shrines 2-3, and stickyNotesRead tracking.
 */
function migrateV2ToV3(working: Record<string, unknown>): void {
  if (isPlainObject(working.player)) {
    const player = working.player as Record<string, unknown>;
    if (typeof player.zoneId === 'string' && player.zoneId in LEGACY_ZONE_REMAP) {
      player.zoneId = LEGACY_ZONE_REMAP[player.zoneId];
    }
  }

  if (!Array.isArray(working.stickyNotesRead)) {
    working.stickyNotesRead = [];
  }

  mergeMissingBeds(working, INITIAL_STAGE3A_FARM_BEDS);

  if (!isPlainObject(working.creatures)) {
    working.creatures = {};
  }
  const creatures = working.creatures as Record<string, unknown>;
  for (const def of CREATURES_CATALOG) {
    if (!isPlainObject(creatures[def.creatureId])) {
      creatures[def.creatureId] = {
        creatureId: def.creatureId,
        rescued: false,
        washProgress: 0,
        timesPetted: 0,
      };
    }
  }

  if (!isPlainObject(working.shrines)) {
    working.shrines = {};
  }
  const shrines = working.shrines as Record<string, unknown>;
  for (const def of SHRINES_CATALOG) {
    if (!isPlainObject(shrines[def.shrineId])) {
      shrines[def.shrineId] = {
        shrineId: def.shrineId,
        discovered: false,
        completed: false,
      };
    }
  }

  working.schemaVersion = 3;
}

/**
 * Lossless v3 -> v4 migration step (Stage 3A -> Stage 3B Pebblecove Harbour).
 * Preserves every Stage 1, 2 & 3A surface, mask, bed, gadget, curio, note,
 * creature, shrine, and buff while merging Harbour beds, Creatures #5-8,
 * and Shrines #4-6.
 */
function migrateV3ToV4(working: Record<string, unknown>): void {
  mergeMissingBeds(working, INITIAL_STAGE3B_FARM_BEDS);

  if (!isPlainObject(working.creatures)) {
    working.creatures = {};
  }
  const creatures = working.creatures as Record<string, unknown>;
  for (const def of CREATURES_CATALOG) {
    if (!isPlainObject(creatures[def.creatureId])) {
      creatures[def.creatureId] = {
        creatureId: def.creatureId,
        rescued: false,
        washProgress: 0,
        timesPetted: 0,
      };
    }
  }

  if (!isPlainObject(working.shrines)) {
    working.shrines = {};
  }
  const shrines = working.shrines as Record<string, unknown>;
  for (const def of SHRINES_CATALOG) {
    if (!isPlainObject(shrines[def.shrineId])) {
      shrines[def.shrineId] = {
        shrineId: def.shrineId,
        discovered: false,
        completed: false,
      };
    }
  }

  working.schemaVersion = 4;
}

/**
 * Lossless v4 -> v5 migration step (Stage 3B -> Stage 3C Mossglass Greenhouse).
 * Preserves every Stage 1-3B surface, mask, bed, gadget, curio, note, creature,
 * shrine, and buff while merging Greenhouse beds, Creatures #9-12, and Shrines #7-9.
 */
function migrateV4ToV5(working: Record<string, unknown>): void {
  mergeMissingBeds(working, INITIAL_STAGE3C_FARM_BEDS);

  if (!isPlainObject(working.creatures)) {
    working.creatures = {};
  }
  const creatures = working.creatures as Record<string, unknown>;
  for (const def of CREATURES_CATALOG) {
    if (!isPlainObject(creatures[def.creatureId])) {
      creatures[def.creatureId] = {
        creatureId: def.creatureId,
        rescued: false,
        washProgress: 0,
        timesPetted: 0,
      };
    }
  }

  if (!isPlainObject(working.shrines)) {
    working.shrines = {};
  }
  const shrines = working.shrines as Record<string, unknown>;
  for (const def of SHRINES_CATALOG) {
    if (!isPlainObject(shrines[def.shrineId])) {
      shrines[def.shrineId] = {
        shrineId: def.shrineId,
        discovered: false,
        completed: false,
      };
    }
  }

  working.schemaVersion = 5;
}

/**
 * Lossless v5 -> v6 migration step (Stage 3C -> Stage 3D Teapot Peak & Ending).
 * Preserves every Stage 1-3C surface, mask, bed, gadget, curio, note, creature,
 * shrine, and buff while merging Teapot Peak beds (12 total), Creatures #13-16
 * (16 total), and Shrines #10-12 (12 total).
 */
function migrateV5ToV6(working: Record<string, unknown>): void {
  mergeMissingBeds(working, INITIAL_STAGE3D_FARM_BEDS);

  if (!isPlainObject(working.creatures)) {
    working.creatures = {};
  }
  const creatures = working.creatures as Record<string, unknown>;
  for (const def of CREATURES_CATALOG) {
    if (!isPlainObject(creatures[def.creatureId])) {
      creatures[def.creatureId] = {
        creatureId: def.creatureId,
        rescued: false,
        washProgress: 0,
        timesPetted: 0,
      };
    }
  }

  if (!isPlainObject(working.shrines)) {
    working.shrines = {};
  }
  const shrines = working.shrines as Record<string, unknown>;
  for (const def of SHRINES_CATALOG) {
    if (!isPlainObject(shrines[def.shrineId])) {
      shrines[def.shrineId] = {
        shrineId: def.shrineId,
        discovered: false,
        completed: false,
      };
    }
  }

  working.schemaVersion = 6;
}

/**
 * Pure, non-mutating migration & validation pipeline.
 * Steps forward cleanly from historical golden saves (v1 -> v2 -> v3 -> CURRENT)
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

  // Defensive backfill for optional arrays across versions
  if (!Array.isArray(working.curioTeacupsFound)) {
    working.curioTeacupsFound = [];
  }
  if (!Array.isArray(working.stickyNotesRead)) {
    working.stickyNotesRead = [];
  }
  if (!Array.isArray(working.farmSpruceUps)) {
    working.farmSpruceUps = [];
  }
  if (!Array.isArray(working.unlockedShortcuts)) {
    working.unlockedShortcuts = [];
  }

  let stepVersion = version;
  if (stepVersion === 1) {
    migrateV1ToV2(working);
    stepVersion = 2;
  }
  if (stepVersion === 2) {
    migrateV2ToV3(working);
    stepVersion = 3;
  }
  if (stepVersion === 3) {
    migrateV3ToV4(working);
    stepVersion = 4;
  }
  if (stepVersion === 4) {
    migrateV4ToV5(working);
    stepVersion = 5;
  }
  if (stepVersion === 5) {
    migrateV5ToV6(working);
    stepVersion = 6;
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
    !isStringArray(working.stickyNotesRead) ||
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
