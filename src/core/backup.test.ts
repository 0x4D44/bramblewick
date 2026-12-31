import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import {
  BackupReminderTracker,
  buildBackupFilename,
  createBackupEnvelope,
  exportFarmBackup,
  parseAndValidateBackup,
  serializeBackup,
} from './backup';
import { GameState } from './gameState';
import { SaveStore } from './saveStore';
import type { StorageLike } from './settingsStore';
import { createStorageConfig } from './storageConfig';
import { DEFAULT_PLAYER_SETTINGS } from './types';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Single-file farm backup, restore, Share Sheet & gentle reminder', () => {
  it('round-trips a mid-wash kitchen save through backup export & restore preserving prior slot', async () => {
    const state = new GameState();
    state.snapSurfaceSpotless('kitchen:sink');
    state.swapTeaCups();
    state.stampSurface(
      {
        surfaceId: 'kitchen:stove',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.35,
        strength: 1,
        gadgetId: 'brass_nozzle',
      },
      DEFAULT_PLAYER_SETTINGS,
    );
    const stoveRatioBefore = state.getSurfaceCleanRatio('kitchen:stove');
    expect(stoveRatioBefore).toBeGreaterThan(0.25);
    expect(stoveRatioBefore).toBeLessThan(0.8);

    const exportedSave = state.toSaveData('2026-12-31T02:30:00Z');
    const envelope = createBackupEnvelope(exportedSave, 'release', '2026-12-31T02:30:00Z');
    const rawJson = serializeBackup(envelope);

    const parsed = parseAndValidateBackup(rawJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope.summary.cleanedSurfacesCount).toBe(1);
    expect(parsed.envelope.summary.mugSwapsCount).toBe(1);

    // Restore into a store that already has an older farm -> rotates to next slot
    const idb = new IDBFactory();
    const store = new SaveStore({
      config: createStorageConfig('release'),
      indexedDB: idb,
      storagePersist: async () => true,
    });
    await store.saveGame(new GameState().toSaveData('2026-12-31T02:00:00Z'));
    const restoredWrite = await store.restoreFromBackup(parsed.envelope.data);
    expect(restoredWrite).toMatchObject({ ok: true, slotId: 'slot-1', generation: 2 });

    const loaded = await store.loadLatestSave();
    expect(loaded.status).toBe('loaded_latest');
    const hydrated = new GameState(loaded.data!);
    expect(hydrated.isSurfaceSpotless('kitchen:sink')).toBe(true);
    expect(hydrated.getTeaRitual().totalSwaps).toBe(1);
    expect(Math.abs(hydrated.getSurfaceCleanRatio('kitchen:stove') - stoveRatioBefore)).toBeLessThan(0.02);
    await store.close();
  });

  it('rejects tampered backup checksums and non-backup files cleanly', () => {
    const envelope = createBackupEnvelope(new GameState().toSaveData(), 'release');
    const tampered = JSON.stringify({
      ...envelope,
      data: {
        ...envelope.data,
        resources: { ...envelope.data.resources, sparkleDew: 99999 },
      },
    });

    const badChecksum = parseAndValidateBackup(tampered);
    expect(badChecksum.ok).toBe(false);
    if (!badChecksum.ok) {
      expect(badChecksum.reason).toBe('checksum_mismatch');
    }

    const notJson = parseAndValidateBackup('<html>oops</html>');
    expect(notJson.ok).toBe(false);
    if (!notJson.ok) {
      expect(notJson.reason).toBe('invalid_json');
    }

    const wrongMagic = parseAndValidateBackup(JSON.stringify({ magic: 'OTHER_V1', data: {} }));
    expect(wrongMagic.ok).toBe(false);
    if (!wrongMagic.ok) {
      expect(wrongMagic.reason).toBe('bad_magic');
    }
  });

  it('uses iPad Share Sheet when available and falls back to download cleanly otherwise', async () => {
    const save = new GameState().toSaveData('2026-12-31T02:40:00Z');
    const shareSpy = vi.fn(async () => undefined);
    const shareRes = await exportFarmBackup(save, {
      channel: 'release',
      exportedAt: '2026-12-31T02:40:00Z',
      navigator: {
        canShare: () => true,
        share: shareSpy,
      },
    });
    expect(shareRes.ok).toBe(true);
    expect(shareRes.method).toBe('share_sheet');
    expect(shareRes.filename).toBe(buildBackupFilename('release', '2026-12-31T02:40:00Z'));
    expect(shareSpy).toHaveBeenCalledTimes(1);

    let downloadedName = '';
    let downloadedBody = '';
    const dlRes = await exportFarmBackup(save, {
      channel: 'preview',
      exportedAt: '2026-12-31T02:40:00Z',
      navigator: { canShare: () => false },
      triggerDownload: (name, body) => {
        downloadedName = name;
        downloadedBody = body;
      },
    });
    expect(dlRes.ok).toBe(true);
    expect(dlRes.method).toBe('download');
    expect(downloadedName).toBe('bramblewick-preview-farm-2026-12-31.bramblewick.json');
    expect(downloadedBody).toContain('BRAMBLEWICK_BACKUP_V1');
  });

  it('tracks gentle backup reminders earlier when persistent storage is declined and supports snoozing', () => {
    const storage = createMemoryStorage();
    const tracker = new BackupReminderTracker({
      config: createStorageConfig('release'),
      storage,
    });

    for (let i = 0; i < 6; i++) tracker.recordSave();
    expect(tracker.isReminderDue(true)).toBe(false);
    expect(tracker.isReminderDue(false)).toBe(false);

    tracker.recordSave(); // 7 saves
    expect(tracker.isReminderDue(false)).toBe(true);
    expect(tracker.isReminderDue(true)).toBe(false);

    for (let i = 0; i < 5; i++) tracker.recordSave(); // 12 saves
    expect(tracker.isReminderDue(true)).toBe(true);

    const nowMs = Date.parse('2026-12-31T03:00:00Z');
    tracker.snoozeReminder(3, nowMs);
    expect(tracker.isReminderDue(false, nowMs + 60_000)).toBe(false);

    tracker.recordBackupCompleted('2026-12-31T03:00:00Z');
    tracker.recordSave();
    tracker.recordSave();
    expect(tracker.isReminderDue(true, nowMs + 8 * 24 * 60 * 60 * 1000)).toBe(true);
  });
});
