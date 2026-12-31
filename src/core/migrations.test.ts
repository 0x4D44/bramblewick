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

describe('Save schema migrations & golden-save fixtures (v1 -> v2 -> v3 -> v4 -> v5 -> v6)', () => {
  it('migrates Stage 1 golden save (stage1-v1.json) losslessly v1 -> v6 preserving all masks & progress', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage1-v1.json'), 'utf8');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(1);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.player.zoneId).toBe('kitchen');
    expect(parsed.envelope.data.farmBeds).toHaveLength(12);
    expect(parsed.envelope.data.creatures.meadow_skylark?.rescued).toBe(false);
    expect(parsed.envelope.data.shrines.shrine_grand_kettle?.completed).toBe(false);
    expect(parsed.envelope.data.endingCompleted).toBe(false);

    const hydrated = new GameState(parsed.envelope.data);
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('kitchen:stove')).toBeGreaterThan(0.3);
    expect(hydrated.getTeaRitual().totalSwaps).toBe(1);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.getResources().sparkleDew).toBe(50);
  });

  it('migrates Stage 2 golden save (stage2-v2.json) losslessly v2 -> v6 preserving all Yard progress & masks', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage2-v2.json'), 'utf8');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(2);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.farmBeds).toHaveLength(12);

    const hydrated = new GameState(parsed.envelope.data);
    expect(hydrated.getCurrentZone()).toBe('farmstead_yard');
    expect(hydrated.getSurfaceCleanRatio('yard:orchard_gate')).toBeGreaterThan(0.2);
    expect(hydrated.getCreatureState('wool_lamb')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('woodland_fox')?.rescued).toBe(false);
    expect(hydrated.getGadgetProgress('suds_cannon')).toMatchObject({ unlocked: true, tier: 1 });
  });

  it('migrates Stage 3A golden save (stage3a-v3.json) losslessly v3 -> v6 preserving all Orchard progress & masks', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage3a-v3.json'), 'utf8');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(3);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.farmBeds).toHaveLength(12);

    const hydrated = new GameState(parsed.envelope.data);
    expect(hydrated.getCurrentZone()).toBe('sunmallow_orchard');
    expect(hydrated.getSurfaceCleanRatio('orchard:picnic_gazebo')).toBeGreaterThan(0.25);
    expect(hydrated.getCurioTeacupsFound()).toHaveLength(3);
    expect(hydrated.getResources().goldenKettleCharms).toBe(3);
  });

  it('migrates Stage 3B golden save (stage3b-v4.json) losslessly v4 -> v6 preserving all Harbour progress & masks', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage3b-v4.json'), 'utf8');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(4);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.farmBeds).toHaveLength(12);

    const hydrated = new GameState(parsed.envelope.data);
    expect(hydrated.getCurrentZone()).toBe('pebblecove_harbour');
    expect(hydrated.getSurfaceCleanRatio('harbour:tidal_clocktower')).toBeGreaterThan(0.25);
    expect(hydrated.getCurioTeacupsFound()).toHaveLength(6);
    expect(hydrated.getResources().goldenKettleCharms).toBe(6);
    expect(hydrated.getGadgetProgress('pressure_lance')).toMatchObject({ unlocked: true, tier: 2 });
    expect(hydrated.isZoneFastTravelUnlocked('mossglass_greenhouse')).toBe(true);
  });

  it('migrates a persisted v1 IndexedDB slot non-destructively into the next rolling v6 slot', async () => {
    const rawFixture = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, 'stage1-v1.json'), 'utf8'));
    const v1Data = rawFixture.data;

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
    expect(loaded.data?.schemaVersion).toBe(6);
    expect(loaded.data?.resources.sparkleDew).toBe(50);

    const allSlots = (await reader.inspectAllSlots()) as Array<{
      slotId: string;
      schemaVersion: number;
    }>;
    expect(allSlots).toHaveLength(2);
    expect(allSlots.find((s) => s.slotId === 'slot-0')?.schemaVersion).toBe(1);
    expect(allSlots.find((s) => s.slotId === 'slot-1')?.schemaVersion).toBe(6);

    await store.close();
    await reader.close();
  });

  it('migrates Stage 3C golden save (stage3c-v5.json) losslessly v5 -> v6 preserving all Greenhouse progress & masks', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage3c-v5.json'), 'utf8');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(5);
    expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(parsed.envelope.data.farmBeds).toHaveLength(12);
    const hydrated = new GameState(parsed.envelope.data);

    expect(hydrated.getCurrentZone()).toBe('mossglass_greenhouse');
    expect(hydrated.isSurfaceSpotless('greenhouse:grand_dome')).toBe(true);
    expect(hydrated.isShortcutUnlocked('greenhouse_canopy_shortcut')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('greenhouse:gravy_geyser')).toBeGreaterThan(0.25);
    expect(hydrated.getSurfaceCleanRatio('greenhouse:gravy_geyser')).toBeLessThan(0.8);
    expect(hydrated.getCurioTeacupsFound()).toHaveLength(9);
    expect(hydrated.getResources().goldenKettleCharms).toBe(9);
    expect(hydrated.getActiveCharmPerks().find((p) => p.id === 'gentle_glow')?.unlocked).toBe(true);
    expect(hydrated.getGadgetProgress('steam_wand')).toMatchObject({ unlocked: true, tier: 2 });
    expect(hydrated.getGadgetProgress('whisk_spinner')).toMatchObject({ unlocked: true, tier: 1 });
    expect(hydrated.getCreatureState('barn_owlet')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('woodland_fox')?.rescued).toBe(true);
    expect(hydrated.hasStoryBeat('greenhouse_pip_confession')).toBe(true);
    expect(hydrated.hasStoryBeat('greenhouse_restored')).toBe(true);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.hasBuff('luminous_aura')).toBe(true);
    expect(hydrated.isZoneFastTravelUnlocked('teapot_peak')).toBe(true);
  });

  it('loads, verifies checksum, and hydrates Stage 3D golden save (stage3d-v6.json) cleanly', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage3d-v6.json'), 'utf8');
    const rawJson = JSON.parse(rawText) as { channel: string };
    expect(rawJson.channel).toBe('release');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(6);
    expect(parsed.envelope.channel).toBe('release');
    const hydrated = new GameState(parsed.envelope.data);

    expect(hydrated.getCurrentZone()).toBe('teapot_peak');
    expect(hydrated.getPlayerPose().position).toEqual({ x: 0, y: 0, z: 1.25 });
    expect(hydrated.isEndingCompleted()).toBe(true);
    expect(hydrated.getTeaRitual().wrongCupServed).toBe(false);
    expect(hydrated.hasTastedMeal('meal_honest_soup')).toBe(true);
    expect(hydrated.getClimaxState().cleaned).toBe(true);
    expect(hydrated.isShortcutUnlocked('peak_cablecar_shortcut')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('peak:bakery_hearth')).toBeGreaterThan(0.25);
    expect(hydrated.getSurfaceCleanRatio('peak:bakery_hearth')).toBeLessThan(0.8);
    expect(hydrated.getCurioTeacupsFound()).toHaveLength(12);
    expect(hydrated.getResources().goldenKettleCharms).toBe(12);
    expect(hydrated.getActiveCharmPerks().find((p) => p.id === 'grans_master_shine')?.unlocked).toBe(true);
    expect(hydrated.getGadgetProgress('gale_bellows')).toMatchObject({ unlocked: true, tier: 1 });
    expect(hydrated.getGadgetProgress('prism_sprayer')).toMatchObject({ unlocked: true, tier: 2 });
    expect(hydrated.getCreatureState('highland_calf')?.rescued).toBe(true);
    expect(hydrated.getCreatureState('meadow_skylark')?.rescued).toBe(true);
    expect(hydrated.getAlmanacSummary().rescuedCreaturesCount).toBe(16);
    expect(hydrated.hasStoryBeat('peak_mist_cleared')).toBe(true);
    expect(hydrated.hasStoryBeat('roast_climax_cleaned')).toBe(true);
    expect(hydrated.hasStoryBeat('ending_honest_soup')).toBe(true);
    expect(hydrated.hasStoryBeat('post_game_unlocked')).toBe(true);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.hasBuff('jubilee_shine')).toBe(true);
  });

  it('loads, verifies checksum, and hydrates Stage 4 polished golden save (stage4-polished-v6.json) cleanly', () => {
    const rawText = fs.readFileSync(path.join(GOLDEN_DIR, 'stage4-polished-v6.json'), 'utf8');
    const rawJson = JSON.parse(rawText) as { channel: string };
    expect(rawJson.channel).toBe('release');
    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromVersion).toBe(6);
    expect(parsed.envelope.channel).toBe('release');
    const hydrated = new GameState(parsed.envelope.data);

    expect(hydrated.getCurrentZone()).toBe('teapot_peak');
    expect(hydrated.getPlayerPose().position).toEqual({ x: 0, y: 0, z: 1.25 });
    expect(hydrated.isEndingCompleted()).toBe(true);
    expect(hydrated.getTeaRitual().wrongCupServed).toBe(false);
    expect(hydrated.hasTastedMeal('meal_honest_soup')).toBe(true);
    expect(hydrated.getSurfaceCleanRatio('peak:bakery_hearth')).toBeGreaterThan(0.25);
    expect(hydrated.getSurfaceCleanRatio('peak:bakery_hearth')).toBeLessThan(0.8);
    expect(hydrated.getGadgetProgress('brass_nozzle')).toMatchObject({ unlocked: true, tier: 3 });
    expect(hydrated.getGadgetProgress('gale_bellows')).toMatchObject({ unlocked: true, tier: 3 });
    expect(hydrated.getGadgetProgress('prism_sprayer')).toMatchObject({ unlocked: true, tier: 3 });
    expect(hydrated.getUnlockedSpruceUps()).toHaveLength(8);
    const almanac = hydrated.getAlmanacSummary();
    expect(almanac.spotlessSurfaces).toBe(100);
    expect(almanac.totalSurfaces).toBe(101);
    expect(almanac.rescuedCreaturesCount).toBe(16);
    expect(almanac.completedShrinesCount).toBe(12);
    expect(almanac.curiosFoundCount).toBe(12);
    expect(almanac.mealsTastedCount).toBe(12);
    expect(almanac.stickyNotesReadCount).toBe(12);
    expect(almanac.goldenKettleCharms).toBe(12);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.hasBuff('jubilee_shine')).toBe(true);
  });

  it('verifies every golden save fixture carries valid channel metadata and migrates cleanly to v6', () => {
    const expectedFiles = [
      'stage1-v1.json',
      'stage2-v2.json',
      'stage3a-v3.json',
      'stage3b-v4.json',
      'stage3c-v5.json',
      'stage3d-v6.json',
      'stage4-polished-v6.json',
    ];
    for (const file of expectedFiles) {
      const rawText = fs.readFileSync(path.join(GOLDEN_DIR, file), 'utf8');
      const rawJson = JSON.parse(rawText) as { channel: string };
      expect(rawJson.channel, `${file} must have channel=release`).toBe('release');
      const parsed = parseAndValidateBackup(rawText);
      expect(parsed.ok, `${file} must validate cleanly`).toBe(true);
      if (parsed.ok) {
        expect(parsed.envelope.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
      }
    }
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
