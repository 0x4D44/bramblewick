import { canonicalStringify, computeChecksum, verifyChecksum } from './checksum';
import { createFreshSaveData, migrateSaveData } from './migrations';
import { ACTIVE_STORAGE_CONFIG } from './storageConfig';
import type {
  SaveData,
  SaveLoadResult,
  SaveSlotId,
  SaveSlotRecord,
  SaveWriteResult,
  StorageConfig,
} from './types';

export const SAVE_SLOT_IDS: readonly SaveSlotId[] = ['slot-0', 'slot-1', 'slot-2'] as const;
const SLOTS_STORE_NAME = 'slots';
const SETTINGS_MIRROR_STORE_NAME = 'settings';

export interface SaveStoreOptions {
  readonly config?: StorageConfig;
  readonly indexedDB?: IDBFactory | null;
  readonly storagePersist?: () => Promise<boolean>;
  /** Test hook to simulate QuotaExceededError / write failures cleanly. */
  readonly beforePutSlot?: (record: SaveSlotRecord) => void;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return true;
  }
  if (e.name === 'AbortError' && typeof e.message === 'string' && /quota/i.test(e.message)) {
    return true;
  }
  return false;
}

function slotIndexOf(slotId: SaveSlotId | null): number {
  if (!slotId) return -1;
  return SAVE_SLOT_IDS.indexOf(slotId);
}

/**
 * Production IndexedDB 3-slot atomic rolling save store.
 *
 * Guarantees:
 * - Strictly scoped to `config.idbName` (`bramblewick-saves` or `bramblewick-preview-saves`).
 * - Every write rotates to `(lastGoodSlot + 1) % 3` in a single atomic transaction,
 *   preserving the previous 2 slots untouched in case of mid-write crash or corruption.
 * - Verifies checksum + schema migration on load; automatically falls back to the newest
 *   intact previous slot with calm recovery details if the newest slot is damaged.
 * - Catches `QuotaExceededError` safely without ever deleting existing good slots.
 * - Politely calls `navigator.storage.persist()` once after the first successful save.
 */
export class SaveStore {
  private readonly config: StorageConfig;
  private readonly idbFactory: IDBFactory | null;
  private readonly persistFn: (() => Promise<boolean>) | null;
  private readonly beforePutSlot?: (record: SaveSlotRecord) => void;

  private dbPromise: Promise<IDBDatabase> | null = null;
  private lastGoodSlotId: SaveSlotId | null = null;
  private lastGeneration = 0;
  private persistAttempted = false;
  private persistedResult: boolean | null = null;

  constructor(options?: SaveStoreOptions) {
    this.config = options?.config ?? ACTIVE_STORAGE_CONFIG;
    this.idbFactory =
      options?.indexedDB !== undefined
        ? options.indexedDB
        : typeof globalThis !== 'undefined' && 'indexedDB' in globalThis
          ? globalThis.indexedDB
          : null;
    this.persistFn =
      options?.storagePersist !== undefined
        ? options.storagePersist
        : typeof navigator !== 'undefined' &&
            navigator.storage &&
            typeof navigator.storage.persist === 'function'
          ? () => navigator.storage.persist()
          : null;
    this.beforePutSlot = options?.beforePutSlot;
  }

  getDatabaseName(): string {
    return this.config.idbName;
  }

  getPersistenceState(): boolean | null {
    return this.persistedResult;
  }

  getLastGeneration(): number {
    return this.lastGeneration;
  }

  getLastGoodSlotId(): SaveSlotId | null {
    return this.lastGoodSlotId;
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    if (!this.idbFactory) {
      return Promise.reject(new Error('IndexedDB is not available in this environment.'));
    }

    const factory = this.idbFactory;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(this.config.idbName, this.config.idbVersion);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SLOTS_STORE_NAME)) {
          db.createObjectStore(SLOTS_STORE_NAME, { keyPath: 'slotId' });
        }
        if (!db.objectStoreNames.contains(SETTINGS_MIRROR_STORE_NAME)) {
          db.createObjectStore(SETTINGS_MIRROR_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.dbPromise = null;
        reject(req.error ?? new Error('Failed to open IndexedDB database.'));
      };
    });

    return this.dbPromise;
  }

  /** Reads raw slot records for diagnostics or verification tests. */
  async inspectAllSlots(): Promise<readonly unknown[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SLOTS_STORE_NAME, 'readonly');
      const store = tx.objectStore(SLOTS_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read save slots.'));
    });
  }

  /**
   * Loads the newest valid save across all 3 rolling slots.
   * Automatically falls back to the next valid previous slot if the newest slot
   * is corrupted, and migrates older schemas non-destructively into the next slot.
   */
  async loadLatestSave(): Promise<SaveLoadResult> {
    let rawRecords: unknown[];
    try {
      rawRecords = [...(await this.inspectAllSlots())];
    } catch {
      return {
        status: 'fresh',
        data: null,
        loadedSlotId: null,
        generation: 0,
        corruptedSlotIds: [],
      };
    }

    if (rawRecords.length === 0) {
      this.lastGoodSlotId = null;
      this.lastGeneration = 0;
      return {
        status: 'fresh',
        data: null,
        loadedSlotId: null,
        generation: 0,
        corruptedSlotIds: [],
      };
    }

    // Sort descending by generation; malformed records without numeric generation
    // are checked first as suspicious so corruption is always noticed.
    const sorted = rawRecords.sort((a, b) => {
      const genA =
        typeof (a as { generation?: unknown })?.generation === 'number' &&
        Number.isFinite((a as { generation: number }).generation)
          ? (a as { generation: number }).generation
          : Number.MAX_SAFE_INTEGER;
      const genB =
        typeof (b as { generation?: unknown })?.generation === 'number' &&
        Number.isFinite((b as { generation: number }).generation)
          ? (b as { generation: number }).generation
          : Number.MAX_SAFE_INTEGER;
      return genB - genA;
    });

    const corruptedSlotIds: SaveSlotId[] = [];
    let highestObservedGen = 0;
    let firstValid: {
      record: SaveSlotRecord;
      data: SaveData;
      migratedFromVersion: number;
    } | null = null;

    for (const raw of sorted) {
      const candidate = raw as Partial<SaveSlotRecord> | null;
      const slotId: SaveSlotId =
        candidate && SAVE_SLOT_IDS.includes(candidate.slotId as SaveSlotId)
          ? (candidate.slotId as SaveSlotId)
          : 'slot-0';

      if (
        typeof candidate?.generation === 'number' &&
        Number.isFinite(candidate.generation) &&
        candidate.generation > highestObservedGen
      ) {
        highestObservedGen = candidate.generation;
      }

      if (
        !candidate ||
        !SAVE_SLOT_IDS.includes(candidate.slotId as SaveSlotId) ||
        typeof candidate.generation !== 'number' ||
        !Number.isInteger(candidate.generation) ||
        candidate.generation < 1 ||
        typeof candidate.payloadJson !== 'string' ||
        typeof candidate.checksum !== 'string' ||
        typeof candidate.savedAt !== 'string'
      ) {
        corruptedSlotIds.push(slotId);
        continue;
      }

      if (!verifyChecksum(candidate.payloadJson, candidate.checksum)) {
        corruptedSlotIds.push(slotId);
        continue;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(candidate.payloadJson);
      } catch {
        corruptedSlotIds.push(slotId);
        continue;
      }

      const migrated = migrateSaveData(parsed);
      if (!migrated.ok) {
        corruptedSlotIds.push(slotId);
        continue;
      }

      if (!firstValid) {
        firstValid = {
          record: candidate as SaveSlotRecord,
          data: migrated.data,
          migratedFromVersion: migrated.migratedFromVersion,
        };
      }
    }

    if (!firstValid) {
      return {
        status: 'all_slots_corrupt',
        data: null,
        loadedSlotId: null,
        generation: highestObservedGen,
        corruptedSlotIds,
      };
    }

    this.lastGoodSlotId = firstValid.record.slotId;
    this.lastGeneration = Math.max(highestObservedGen, firstValid.record.generation);

    // Non-destructive schema upgrade: write migrated data into the NEXT rolling slot
    // so the original pre-migration slot remains untouched as a fallback.
    if (firstValid.migratedFromVersion < firstValid.data.schemaVersion) {
      await this.saveGame(firstValid.data);
    }

    if (corruptedSlotIds.length > 0) {
      return {
        status: 'recovered_previous_slot',
        data: firstValid.data,
        loadedSlotId: firstValid.record.slotId,
        generation: firstValid.record.generation,
        recoveredFromSavedAt: firstValid.record.savedAt,
        corruptedSlotIds,
      };
    }

    return {
      status: 'loaded_latest',
      data: firstValid.data,
      loadedSlotId: firstValid.record.slotId,
      generation: firstValid.record.generation,
      corruptedSlotIds: [],
    };
  }

  /**
   * Writes `data` atomically to the next rolling slot `(lastGoodSlot + 1) % 3`.
   * Never overwrites the previous valid slot in place.
   */
  async saveGame(data: SaveData, nowIso: string = new Date().toISOString()): Promise<SaveWriteResult> {
    let db: IDBDatabase;
    try {
      db = await this.openDb();
    } catch (err) {
      return {
        ok: false,
        errorKind: 'idb_unavailable',
        message: err instanceof Error ? err.message : 'IndexedDB unavailable.',
      };
    }

    const nextIdx = (slotIndexOf(this.lastGoodSlotId) + 1) % SAVE_SLOT_IDS.length;
    const nextSlotId = SAVE_SLOT_IDS[nextIdx];
    const nextGeneration = this.lastGeneration + 1;

    const stampedData: SaveData = {
      ...data,
      updatedAt: nowIso,
    };
    const payloadJson = canonicalStringify(stampedData);
    const record: SaveSlotRecord = {
      slotId: nextSlotId,
      generation: nextGeneration,
      schemaVersion: stampedData.schemaVersion,
      savedAt: nowIso,
      checksum: computeChecksum(payloadJson),
      payloadJson,
    };

    try {
      this.beforePutSlot?.(record);

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SLOTS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(SLOTS_STORE_NAME);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Save transaction failed.'));
        tx.onabort = () => reject(tx.error ?? new Error('Save transaction aborted.'));
      });
    } catch (err) {
      if (isQuotaError(err)) {
        return {
          ok: false,
          errorKind: 'quota_exceeded',
          message:
            "Browser storage is full — your previous saves are untouched. Tap 'Back up my farm' to save a copy to Files.",
        };
      }
      return {
        ok: false,
        errorKind: 'unknown',
        message: err instanceof Error ? err.message : 'Could not write save slot.',
      };
    }

    this.lastGoodSlotId = nextSlotId;
    this.lastGeneration = nextGeneration;
    await this.requestPersistentStorageOnce();

    return {
      ok: true,
      slotId: nextSlotId,
      generation: nextGeneration,
    };
  }

  /**
   * Restores a validated backup into the NEXT rolling slot so the player's
   * pre-restore farm remains safely available in the prior slot as fallback.
   */
  async restoreFromBackup(data: SaveData): Promise<SaveWriteResult> {
    return this.saveGame(data);
  }

  /**
   * Clears ONLY this channel's `slots` store and writes a fresh Stage 1 save.
   * Never touches Settings (`settingsStorageKey` or `settings` store) or foreign DBs.
   */
  async resetForNewGame(freshData: SaveData = createFreshSaveData()): Promise<SaveWriteResult> {
    let db: IDBDatabase;
    try {
      db = await this.openDb();
    } catch (err) {
      return {
        ok: false,
        errorKind: 'idb_unavailable',
        message: err instanceof Error ? err.message : 'IndexedDB unavailable.',
      };
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SLOTS_STORE_NAME, 'readwrite');
        tx.objectStore(SLOTS_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear save slots.'));
      });
    } catch (err) {
      return {
        ok: false,
        errorKind: isQuotaError(err) ? 'quota_exceeded' : 'unknown',
        message: err instanceof Error ? err.message : 'Could not reset save slots.',
      };
    }

    this.lastGoodSlotId = null;
    this.lastGeneration = 0;
    return this.saveGame(freshData);
  }

  /**
   * Requests persistent browser storage politely once after the first real save.
   * Gracefully handles Safari refusal or missing StorageManager API without error.
   */
  async requestPersistentStorageOnce(): Promise<boolean | null> {
    if (this.persistAttempted) {
      return this.persistedResult;
    }
    this.persistAttempted = true;
    if (!this.persistFn) {
      this.persistedResult = null;
      return null;
    }
    try {
      const granted = await this.persistFn();
      this.persistedResult = Boolean(granted);
    } catch {
      this.persistedResult = false;
    }
    return this.persistedResult;
  }

  async close(): Promise<void> {
    if (!this.dbPromise) return;
    try {
      const db = await this.dbPromise;
      db.close();
    } catch {
      // Ignore close error if open failed
    } finally {
      this.dbPromise = null;
    }
  }
}
