import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { createFreshSaveData } from './migrations';
import { SaveStore } from './saveStore';
import { SettingsStore, type StorageLike } from './settingsStore';
import { createStorageConfig } from './storageConfig';
import type { SaveSlotRecord } from './types';

function createMemoryStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

async function rawPutSlot(
  idbFactory: IDBFactory,
  dbName: string,
  record: Record<string, unknown>,
): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = idbFactory.open(dbName, 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('slots', 'readwrite');
    tx.objectStore('slots').put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

describe('SaveStore (3-slot rolling IndexedDB, recovery, quota & isolation)', () => {
  it('rotates atomically across slot-0, slot-1, slot-2 without overwriting prior slots', async () => {
    const idb = new IDBFactory();
    const persistSpy = vi.fn(async () => true);
    const store = new SaveStore({
      config: createStorageConfig('release'),
      indexedDB: idb,
      storagePersist: persistSpy,
    });

    const base = createFreshSaveData('2026-12-31T02:00:00Z');
    const r1 = await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 10 } }, '2026-12-31T02:01:00Z');
    const r2 = await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 25 } }, '2026-12-31T02:02:00Z');
    const r3 = await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 50 } }, '2026-12-31T02:03:00Z');
    const r4 = await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 80 } }, '2026-12-31T02:04:00Z');

    expect(r1).toMatchObject({ ok: true, slotId: 'slot-0', generation: 1 });
    expect(r2).toMatchObject({ ok: true, slotId: 'slot-1', generation: 2 });
    expect(r3).toMatchObject({ ok: true, slotId: 'slot-2', generation: 3 });
    expect(r4).toMatchObject({ ok: true, slotId: 'slot-0', generation: 4 });
    // Persistent storage requested politely ONCE after first save
    expect(persistSpy).toHaveBeenCalledTimes(1);
    expect(store.getPersistenceState()).toBe(true);

    const loaded = await store.loadLatestSave();
    expect(loaded.status).toBe('loaded_latest');
    expect(loaded.loadedSlotId).toBe('slot-0');
    expect(loaded.generation).toBe(4);
    expect(loaded.data?.resources.sparkleDew).toBe(80);
    await store.close();
  });

  it('detects checksum/payload corruption in newest slot and recovers previous valid slot calmly', async () => {
    const idb = new IDBFactory();
    const config = createStorageConfig('preview');
    const store = new SaveStore({
      config,
      indexedDB: idb,
      storagePersist: async () => false, // graceful refusal
    });

    const base = createFreshSaveData('2026-12-31T02:00:00Z');
    await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 35 } }, '2026-12-31T02:05:00Z');
    await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 90 } }, '2026-12-31T02:10:00Z');
    expect(store.getPersistenceState()).toBe(false);

    // Corrupt slot-1 (newest generation = 2) with tampered payload JSON
    await rawPutSlot(idb, config.idbName, {
      slotId: 'slot-1',
      generation: 2,
      schemaVersion: 1,
      savedAt: '2026-12-31T02:10:00Z',
      checksum: 'fnv64v1:deadbeefdeadbeef:12',
      payloadJson: '{"corrupt":true',
    });

    const freshReader = new SaveStore({ config, indexedDB: idb, storagePersist: async () => false });
    const result = await freshReader.loadLatestSave();

    expect(result.status).toBe('recovered_previous_slot');
    expect(result.loadedSlotId).toBe('slot-0');
    expect(result.generation).toBe(1);
    expect(result.recoveredFromSavedAt).toBe('2026-12-31T02:05:00Z');
    expect(result.corruptedSlotIds).toEqual(['slot-1']);
    expect(result.data?.resources.sparkleDew).toBe(35);

    await store.close();
    await freshReader.close();
  });

  it('reports all_slots_corrupt without auto-deleting damaged slots', async () => {
    const idb = new IDBFactory();
    const config = createStorageConfig('release');
    const store = new SaveStore({ config, indexedDB: idb, storagePersist: async () => true });
    await store.saveGame(createFreshSaveData());

    await rawPutSlot(idb, config.idbName, {
      slotId: 'slot-0',
      generation: 1,
      schemaVersion: 1,
      savedAt: '2026-12-31T02:00:00Z',
      checksum: 'fnv64v1:0000000000000000:5',
      payloadJson: 'not-json',
    });

    const result = await store.loadLatestSave();
    expect(result.status).toBe('all_slots_corrupt');
    expect(result.data).toBeNull();
    expect(result.corruptedSlotIds).toEqual(['slot-0']);
    // Damaged slot is still preserved until player chooses Restore or New Game
    expect((await store.inspectAllSlots()).length).toBe(1);
    await store.close();
  });

  it('handles QuotaExceededError cleanly while keeping prior good slots intact', async () => {
    const idb = new IDBFactory();
    const config = createStorageConfig('release');
    let failNext = false;

    const store = new SaveStore({
      config,
      indexedDB: idb,
      storagePersist: async () => true,
      beforePutSlot: (_rec: SaveSlotRecord) => {
        if (failNext) {
          const err = new Error('Storage quota exceeded');
          err.name = 'QuotaExceededError';
          throw err;
        }
      },
    });

    const base = createFreshSaveData('2026-12-31T02:00:00Z');
    const okWrite = await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 45 } });
    expect(okWrite.ok).toBe(true);

    failNext = true;
    const quotaWrite = await store.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 99 } });
    expect(quotaWrite.ok).toBe(false);
    expect(quotaWrite.errorKind).toBe('quota_exceeded');

    // Prior valid save is completely intact
    const reloaded = await store.loadLatestSave();
    expect(reloaded.status).toBe('loaded_latest');
    expect(reloaded.data?.resources.sparkleDew).toBe(45);
    await store.close();
  });

  it('strictly isolates preview vs release channels and preserves settings across New Game', async () => {
    const idb = new IDBFactory();
    const memStorage = createMemoryStorage();
    memStorage.setItem('0x4d44.listing.v1', 'foreign-sentinel');

    const releaseCfg = createStorageConfig('release');
    const previewCfg = createStorageConfig('preview');

    const releaseStore = new SaveStore({ config: releaseCfg, indexedDB: idb, storagePersist: async () => true });
    const previewStore = new SaveStore({ config: previewCfg, indexedDB: idb, storagePersist: async () => true });
    const releaseSettings = new SettingsStore({ config: releaseCfg, storage: memStorage });
    const previewSettings = new SettingsStore({ config: previewCfg, storage: memStorage });

    releaseSettings.update({ textScale: 'extra_large', washAssist: true, frameRatePreference: 'cosy_60' });
    previewSettings.update({ textScale: 'large', washAssist: false });

    const base = createFreshSaveData();
    await releaseStore.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 200 } });
    await previewStore.saveGame({ ...base, resources: { ...base.resources, sparkleDew: 77 } });

    // Preview reset for New Game must NOT touch Release saves, Preview settings, or foreign localStorage
    await previewStore.resetForNewGame();

    const relLoaded = await releaseStore.loadLatestSave();
    const prevLoaded = await previewStore.loadLatestSave();
    expect(relLoaded.data?.resources.sparkleDew).toBe(200);
    expect(prevLoaded.data?.resources.sparkleDew).toBe(0);

    // Settings remain 100% preserved & isolated
    const relSettingsReload = new SettingsStore({ config: releaseCfg, storage: memStorage });
    const prevSettingsReload = new SettingsStore({ config: previewCfg, storage: memStorage });
    expect(relSettingsReload.get()).toMatchObject({
      textScale: 'extra_large',
      washAssist: true,
      frameRatePreference: 'cosy_60',
    });
    expect(prevSettingsReload.get()).toMatchObject({
      textScale: 'large',
      washAssist: false,
    });
    expect(memStorage.getItem('0x4d44.listing.v1')).toBe('foreign-sentinel');

    await releaseStore.close();
    await previewStore.close();
  });
});
