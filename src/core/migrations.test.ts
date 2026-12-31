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

describe('Save schema migrations & golden-save fixtures (v1 -> v2 -> v3)', () => {
  it('migrates Stage 1 golden save (stage1-v1.json) losslessly v1 -> v2 -> v3 preserving all masks & progress', () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage1-v1.json');
    const rawText = fs.readFileSync(fixturePath, 'utf8');

    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(1);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.player.zoneId).toBe('kitchen');
    expect(parsed.envelope.data.farmBeds).toHaveLength(6);
    expect(parsed.envelope.data.stickyNotesRead).toEqual([]);
    expect(parsed.envelope.data.creatures.wool_lamb?.rescued).toBe(false);
    expect(parsed.envelope.data.creatures.speckled_hen?.rescued).toBe(false);
    expect(parsed.envelope.data.creatures.hedge_piglet?.rescued).toBe(false);
    expect(parsed.envelope.data.creatures.orchard_bunny?.rescued).toBe(false);
    expect(parsed.envelope.data.shrines.shrine_turning_wheel?.completed).toBe(false);
    expect(parsed.envelope.data.shrines.shrine_foam_bridge?.completed).toBe(false);
    expect(parsed.envelope.data.shrines.shrine_three_kettles?.completed).toBe(false);

    const hydrated = new GameState(parsed.envelope.data);
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.isSurfaceSpotless('kitchen:copper_kettle')).toBe(true);
    expect(hydrated.isSurfaceSpotless('kitchen:spice_shelf')).toBe(true);

    const stoveRatio = hydrated.getSurfaceCleanRatio('kitchen:stove');
    const tableRatio = hydrated.getSurfaceCleanRatio('kitchen:tea_table');
    expect(stoveRatio).toBeGreaterThan(0.3);
    expect(stoveRatio).toBeLessThan(0.8);
    expect(tableRatio).toBeGreaterThan(0.4);
    expect(tableRatio).toBeLessThan(0.9);

    expect(hydrated.getTeaRitual().totalSwaps).toBe(1);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.getResources().sparkleDew).toBe(50);

    const reserialized = hydrated.toSaveData(parsed.envelope.data.updatedAt);
    expect(reserialized.schemaVersion).toBe(3);
    expect(reserialized.cleanedSurfaceIds).toEqual(parsed.envelope.data.cleanedSurfaceIds);
    expect(reserialized.halfWashedMasks.map((m) => m.surfaceId)).toEqual([
      'kitchen:stove',
      'kitchen:tea_table',
    ]);
  });

  it('migrates Stage 2 golden save (stage2-v2.json) losslessly v2 -> v3 preserving all Yard progress & masks', () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage2-v2.json');
    const rawText = fs.readFileSync(fixturePath, 'utf8');

    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(2);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.farmBeds).toHaveLength(6);

    const hydrated = new GameState(parsed.envelope.data);
    expect(hydrated.getCurrentZone()).toBe('farmstead_yard');
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('kitchen:stove')).toBeGreaterThan(0.2);
    expect(hydrated.getSurfaceCleanRatio('kitchen:stove')).toBeLessThan(0.8);
    expect(hydrated.getSurfaceCleanRatio('yard:orchard_gate')).toBeGreaterThan(0.2);
    expect(hydrated.getSurfaceCleanRatio('yard:orchard_gate')).toBeLessThan(0.8);

    expect(hydrated.getCreatureState('wool_lamb')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('wool_lamb')?.timesPetted).toBeGreaterThanOrEqual(1);
    expect(hydrated.getCreatureState('speckled_hen')?.rescued).toBe(false);
    expect(hydrated.getFarmBed('bed:garden_nw')?.cropId).toBe('fizzberry');
    expect(hydrated.getFarmBed('bed:garden_ne')?.growth).toBe(1);
    expect(hydrated.getFarmBed('bed:orchard_west')?.unlocked).toBe(false);
    expect(hydrated.getGadgetProgress('suds_cannon')).toMatchObject({ unlocked: true, tier: 1 });
    expect(hydrated.getUnlockedSpruceUps()).toContain('spruce_flowerboxes');
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.hasBuff('bubble_boots')).toBe(true);
  });

  it('migrates a persisted v1 IndexedDB slot non-destructively into the next rolling v3 slot', async () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage1-v1.json');
    const rawFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    const v1Data = rawFixture.data;
    expect(v1Data.schemaVersion).toBe(1);

    const idb = new IDBFactory();
    const config = createStorageConfig('release');
    const store = new SaveStore({ config, indexedDB: idb, storagePersist: async () => true });

    await store.saveGame(createFreshSaveData());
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
    expect(loaded.data?.schemaVersion).toBe(3);
    expect(loaded.data?.player.zoneId).toBe('kitchen');
    expect(loaded.data?.resources.sparkleDew).toBe(50);

    const allSlots = (await reader.inspectAllSlots()) as Array<{
      slotId: string;
      schemaVersion: number;
    }>;
    expect(allSlots).toHaveLength(2);
    expect(allSlots.find((s) => s.slotId === 'slot-0')?.schemaVersion).toBe(1);
    expect(allSlots.find((s) => s.slotId === 'slot-1')?.schemaVersion).toBe(3);

    await store.close();
    await reader.close();
  });

  it('loads, verifies checksum, and hydrates Stage 3A golden save (stage3a-v3.json) cleanly', () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage3a-v3.json');
    const rawText = fs.readFileSync(fixturePath, 'utf8');

    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(3);
    const hydrated = new GameState(parsed.envelope.data);

    expect(hydrated.getCurrentZone()).toBe('sunmallow_orchard');
    expect(hydrated.isSurfaceSpotless('orchard:waterwheel_mill')).toBe(true);
    expect(hydrated.isSurfaceSpotless('orchard:old_stone_bridge')).toBe(true);
    expect(hydrated.isShortcutUnlocked('orchard_bridge_shortcut')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('orchard:picnic_gazebo')).toBeGreaterThan(0.25);
    expect(hydrated.getSurfaceCleanRatio('orchard:picnic_gazebo')).toBeLessThan(0.8);

    expect(hydrated.getCurioTeacupsFound()).toEqual([
      'curio:orchard_blossom',
      'curio:orchard_honeycomb',
      'curio:orchard_lavender',
    ]);
    expect(hydrated.getStickyNotesRead()).toContain('note:orchard_anniversary');
    expect(hydrated.getCreatureState('wool_lamb')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('speckled_hen')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('hedge_piglet')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('orchard_bunny')?.rescued).toBe(true);
    expect(hydrated.getResources().goldenKettleCharms).toBe(3);
    expect(hydrated.getActiveCharmPerks().find((p) => p.id === 'copper_polish')?.unlocked).toBe(true);
    expect(hydrated.getGadgetProgress('brass_nozzle')).toMatchObject({ unlocked: true, tier: 3 });
    expect(hydrated.hasStoryBeat('orchard_restored')).toBe(true);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.hasBuff('dew_magnet')).toBe(true);
  });

  it('defensively backfills optional arrays and remaps legacy zone names cleanly', () => {
    const fresh = createFreshSaveData('2026-12-31T02:00:00Z');
    const legacyLike: Record<string, unknown> = {
      ...fresh,
      schemaVersion: 2,
      player: {
        regionId: 'sunmallow_orchard',
        zoneId: 'orchard_main',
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
    delete legacyLike.stickyNotesRead;
    delete legacyLike.unlockedShortcuts;

    const migrated = migrateSaveData(legacyLike);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.migratedFromVersion).toBe(2);
    expect(migrated.data.schemaVersion).toBe(3);
    expect(migrated.data.player.zoneId).toBe('sunmallow_orchard');
    expect(migrated.data.farmBeds).toHaveLength(6);
    expect(migrated.data.stickyNotesRead).toEqual([]);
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
          encodedMask: 'AAAA',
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
