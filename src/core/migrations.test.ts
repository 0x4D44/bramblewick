import fs from 'node:fs';
import path from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { parseAndValidateBackup } from './backup';
import { canonicalStringify, computeChecksum } from './checksum';
import { GameState } from './gameState';
import { createFreshSaveData, migrateSaveData } from './migrations';
import { SaveStore } from './saveStore';
import { createStorageConfig } from './storageConfig';
import { CURRENT_SAVE_SCHEMA_VERSION } from './types';

const GOLDEN_DIR = path.resolve(process.cwd(), 'tests/fixtures/golden-saves');

describe('Save schema migrations & golden-save fixtures (Stage 1 v1 -> Stage 2 v2)', () => {
  it('migrates Stage 1 golden save (stage1-v1.json) losslessly to v2 and preserves all masks & progress', () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage1-v1.json');
    const rawText = fs.readFileSync(fixturePath, 'utf8');

    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(1);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.player.zoneId).toBe('kitchen');
    expect(parsed.envelope.data.farmBeds).toHaveLength(4);
    expect(parsed.envelope.data.creatures.wool_lamb?.rescued).toBe(false);
    expect(parsed.envelope.data.shrines.shrine_turning_wheel?.completed).toBe(false);

    const hydrated = new GameState(parsed.envelope.data);
    // All 3 Stage 1 spotless kitchen surfaces preserved
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.isSurfaceSpotless('kitchen:copper_kettle')).toBe(true);
    expect(hydrated.isSurfaceSpotless('kitchen:spice_shelf')).toBe(true);

    // Both Stage 1 half-washed kitchen surfaces restored accurately from compact RLE masks
    const stoveRatio = hydrated.getSurfaceCleanRatio('kitchen:stove');
    const tableRatio = hydrated.getSurfaceCleanRatio('kitchen:tea_table');
    expect(stoveRatio).toBeGreaterThan(0.3);
    expect(stoveRatio).toBeLessThan(0.8);
    expect(tableRatio).toBeGreaterThan(0.4);
    expect(tableRatio).toBeLessThan(0.9);

    // Tea ritual & Proper Cuppa buff & Sparkle Dew survived v1 -> v2 intact
    expect(hydrated.getTeaRitual().totalSwaps).toBe(1);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.getResources().sparkleDew).toBe(50);

    // Round-trip serialization produces valid v2 save
    const reserialized = hydrated.toSaveData(parsed.envelope.data.updatedAt);
    expect(reserialized.schemaVersion).toBe(2);
    expect(reserialized.cleanedSurfaceIds).toEqual(parsed.envelope.data.cleanedSurfaceIds);
    expect(reserialized.halfWashedMasks.map((m) => m.surfaceId)).toEqual([
      'kitchen:stove',
      'kitchen:tea_table',
    ]);
  });

  it('migrates a persisted v1 IndexedDB slot non-destructively into the next rolling slot', async () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage1-v1.json');
    const rawFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    const v1Data = rawFixture.data;
    expect(v1Data.schemaVersion).toBe(1);

    const idb = new IDBFactory();
    const config = createStorageConfig('release');
    const store = new SaveStore({ config, indexedDB: idb, storagePersist: async () => true });

    // Seed slot-0 with raw v1 record directly
    await store.saveGame(createFreshSaveData()); // opens schema
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open(config.idbName, config.idbVersion);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const payloadJson = canonicalStringify(v1Data);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('slots', 'readwrite');
      const slots = tx.objectStore('slots');
      slots.clear();
      slots.put({
        slotId: 'slot-0',
        generation: 1,
        schemaVersion: 1,
        savedAt: v1Data.updatedAt,
        checksum: computeChecksum(payloadJson),
        payloadJson,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    const reader = new SaveStore({ config, indexedDB: idb, storagePersist: async () => true });
    const loaded = await reader.loadLatestSave();
    expect(loaded.status).toBe('loaded_latest');
    expect(loaded.data?.schemaVersion).toBe(2);
    expect(loaded.data?.player.zoneId).toBe('kitchen');
    expect(loaded.data?.resources.sparkleDew).toBe(50);

    // Migrated v2 copy was written non-destructively into slot-1 while slot-0 kept v1 fallback!
    const allSlots = (await reader.inspectAllSlots()) as Array<{
      slotId: string;
      schemaVersion: number;
    }>;
    expect(allSlots).toHaveLength(2);
    expect(allSlots.find((s) => s.slotId === 'slot-0')?.schemaVersion).toBe(1);
    expect(allSlots.find((s) => s.slotId === 'slot-1')?.schemaVersion).toBe(2);

    await store.close();
    await reader.close();
  });

  it('loads, verifies checksum, and hydrates Stage 2 golden save (stage2-v2.json) cleanly', () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage2-v2.json');
    const rawText = fs.readFileSync(fixturePath, 'utf8');

    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(2);
    const hydrated = new GameState(parsed.envelope.data);

    // Verify Stage 2 slice progress across Kitchen + Farmyard + Shrine
    expect(hydrated.getCurrentZone()).toBe('farmstead_yard');
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('kitchen:stove')).toBeGreaterThan(0.25);
    expect(hydrated.getSurfaceCleanRatio('kitchen:stove')).toBeLessThan(0.8);
    expect(hydrated.getSurfaceCleanRatio('yard:orchard_gate')).toBeGreaterThan(0.2);
    expect(hydrated.getSurfaceCleanRatio('yard:orchard_gate')).toBeLessThan(0.8);

    // Farming, Barnaby, Suds Cannon, Terrible Meal + Proper Cuppa stacking, and Farm Spruce-Up
    expect(hydrated.getCreatureState('wool_lamb')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('wool_lamb')?.timesPetted).toBeGreaterThanOrEqual(1);
    expect(hydrated.getFarmBed('bed:garden_nw')?.unlocked).toBe(true);
    expect(hydrated.getFarmBed('bed:garden_nw')?.cropId).toBe('fizzberry');
    expect(hydrated.getFarmBed('bed:garden_ne')?.growth).toBe(1);
    expect(hydrated.getGadgetProgress('suds_cannon')).toMatchObject({ unlocked: true, tier: 1 });
    expect(hydrated.getUnlockedSpruceUps()).toContain('spruce_flowerboxes');
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.hasBuff('bubble_boots')).toBe(true);
  });

  it('defensively backfills optional arrays when migrating minimal v1 saves', () => {
    const fresh = createFreshSaveData('2026-12-31T02:00:00Z');
    const legacyLike: Record<string, unknown> = {
      ...fresh,
      schemaVersion: 1,
      player: {
        regionId: 'farmstead',
        position: { x: 0, y: 0, z: 1.8 },
        yawRad: Math.PI,
        equippedGadget: 'brass_nozzle',
      },
      farmBeds: [],
      creatures: {},
      shrines: {},
    };
    delete legacyLike.farmSpruceUps;
    delete legacyLike.curioTeacupsFound;
    delete legacyLike.unlockedShortcuts;

    const migrated = migrateSaveData(legacyLike);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.migratedFromVersion).toBe(1);
    expect(migrated.data.schemaVersion).toBe(2);
    expect(migrated.data.player.zoneId).toBe('kitchen');
    expect(migrated.data.farmBeds).toHaveLength(4);
    expect(migrated.data.farmSpruceUps).toEqual([]);
    expect(migrated.data.curioTeacupsFound).toEqual([]);
    expect(migrated.data.unlockedShortcuts).toEqual([]);
  });

  it('rejects unknown future schema versions and corrupted RLE masks cleanly', () => {
    const future = {
      ...createFreshSaveData(),
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION + 99,
    };
    const futureRes = migrateSaveData(future);
    expect(futureRes.ok).toBe(false);
    if (!futureRes.ok) {
      expect(futureRes.reason).toBe('future_version');
    }

    const corruptMask = {
      ...createFreshSaveData(),
      halfWashedMasks: [
        {
          surfaceId: 'kitchen:stove',
          width: 64,
          height: 64,
          codecVersion: 1,
          encodedMask: 'AAAA', // way too short for 4096 pixels!
          cleanRatio: 0.5,
        },
      ],
    };
    const maskRes = migrateSaveData(corruptMask);
    expect(maskRes.ok).toBe(false);
    if (!maskRes.ok) {
      expect(maskRes.reason).toBe('corrupt_mask');
    }
  });
});
