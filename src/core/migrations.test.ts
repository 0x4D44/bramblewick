import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAndValidateBackup } from './backup';
import { GameState } from './gameState';
import { createFreshSaveData, migrateSaveData } from './migrations';
import { CURRENT_SAVE_SCHEMA_VERSION } from './types';

const GOLDEN_DIR = path.resolve(process.cwd(), 'tests/fixtures/golden-saves');

describe('Save schema migrations & golden-save fixtures', () => {
  it('loads, verifies checksum, migrates, and hydrates Stage 1 golden save (including half-washed masks)', () => {
    const fixturePath = path.join(GOLDEN_DIR, 'stage1-v1.json');
    const rawText = fs.readFileSync(fixturePath, 'utf8');

    const parsed = parseAndValidateBackup(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const migrated = migrateSaveData(parsed.envelope.data);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    expect(migrated.migratedFromVersion).toBe(1);
    expect(migrated.data.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);

    const hydrated = new GameState(migrated.data);
    // 3 spotless kitchen surfaces
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.isSurfaceSpotless('kitchen:copper_kettle')).toBe(true);
    expect(hydrated.isSurfaceSpotless('kitchen:spice_shelf')).toBe(true);

    // 2 half-washed surfaces restored accurately from compact RLE masks
    const stoveRatio = hydrated.getSurfaceCleanRatio('kitchen:stove');
    const tableRatio = hydrated.getSurfaceCleanRatio('kitchen:tea_table');
    expect(stoveRatio).toBeGreaterThan(0.3);
    expect(stoveRatio).toBeLessThan(0.8);
    expect(tableRatio).toBeGreaterThan(0.4);
    expect(tableRatio).toBeLessThan(0.9);

    // Tea ritual & Proper Cuppa buff survived cleanly
    expect(hydrated.getTeaRitual().totalSwaps).toBe(1);
    expect(hydrated.hasBuff('proper_cuppa')).toBe(true);
    expect(hydrated.getResources().sparkleDew).toBe(50);

    // Round-trip serialization remains losslessly valid
    const reserialized = hydrated.toSaveData(migrated.data.updatedAt);
    expect(reserialized.cleanedSurfaceIds).toEqual(migrated.data.cleanedSurfaceIds);
    expect(reserialized.halfWashedMasks.map((m) => m.surfaceId)).toEqual([
      'kitchen:stove',
      'kitchen:tea_table',
    ]);
  });

  it('defensively backfills optional arrays when migrating minimal v1 saves', () => {
    const fresh = createFreshSaveData('2026-12-31T02:00:00Z');
    const legacyLike: Record<string, unknown> = { ...fresh };
    delete legacyLike.farmSpruceUps;
    delete legacyLike.curioTeacupsFound;
    delete legacyLike.unlockedShortcuts;

    const migrated = migrateSaveData(legacyLike);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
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
