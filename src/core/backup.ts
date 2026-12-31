import { APP_CHANNEL, type AppChannel } from '../env';
import { canonicalStringify, computeChecksum, verifyChecksum } from './checksum';
import { migrateSaveData } from './migrations';
import type { StorageLike } from './settingsStore';
import { ACTIVE_STORAGE_CONFIG } from './storageConfig';
import type { BackupEnvelope, BackupSummary, SaveData, StorageConfig } from './types';

export const BACKUP_MAGIC = 'BRAMBLEWICK_BACKUP_V1' as const;
const REMINDER_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface BackupMetaState {
  readonly savesSinceBackup: number;
  readonly lastBackupAt: string | null;
  readonly reminderSnoozedUntil: string | null;
}

export const DEFAULT_BACKUP_META: BackupMetaState = {
  savesSinceBackup: 0,
  lastBackupAt: null,
  reminderSnoozedUntil: null,
};

export interface BackupParseSuccess {
  readonly ok: true;
  readonly envelope: BackupEnvelope;
  readonly migratedFromVersion: number;
}

export interface BackupParseFailure {
  readonly ok: false;
  readonly reason: 'invalid_json' | 'bad_magic' | 'checksum_mismatch' | 'migration_failed';
  readonly message: string;
}

export type BackupParseResult = BackupParseSuccess | BackupParseFailure;

export interface BackupExportResult {
  readonly ok: boolean;
  readonly method: 'share_sheet' | 'download' | 'cancelled' | 'failed';
  readonly filename: string;
  readonly error?: string;
}

export function buildBackupSummary(data: SaveData, exportedAt: string): BackupSummary {
  const rescuedCreaturesCount = Object.values(data.creatures).filter((c) => c?.rescued).length;
  const completedShrinesCount = Object.values(data.shrines).filter((s) => s?.completed).length;

  return {
    exportedAt,
    regionId: data.player.regionId,
    cleanedSurfacesCount: data.cleanedSurfaceIds.length,
    rescuedCreaturesCount,
    completedShrinesCount,
    mugSwapsCount: data.teaRitual.totalSwaps,
    endingCompleted: data.endingCompleted,
  };
}

export function createBackupEnvelope(
  data: SaveData,
  channel: AppChannel = APP_CHANNEL,
  exportedAt: string = new Date().toISOString(),
): BackupEnvelope {
  const canonicalData = canonicalStringify(data);
  return {
    magic: BACKUP_MAGIC,
    channel,
    exportedAt,
    schemaVersion: data.schemaVersion,
    checksum: computeChecksum(canonicalData),
    summary: buildBackupSummary(data, exportedAt),
    data,
  };
}

export function serializeBackup(envelope: BackupEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}

export function buildBackupFilename(
  channel: AppChannel = APP_CHANNEL,
  exportedAt: string = new Date().toISOString(),
): string {
  const day = exportedAt.slice(0, 10);
  const tag = channel === 'preview' ? 'bramblewick-preview-farm' : 'bramblewick-farm';
  return `${tag}-${day}.bramblewick.json`;
}

/**
 * Validates a backup file's JSON, magic header, checksum, and schema migration
 * BEFORE touching any save slot.
 */
export function parseAndValidateBackup(jsonText: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      reason: 'invalid_json',
      message: 'This file is not a readable Bramblewick farm backup.',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      reason: 'bad_magic',
      message: 'This file does not look like a Bramblewick farm backup.',
    };
  }

  const candidate = parsed as Partial<BackupEnvelope>;
  if (candidate.magic !== BACKUP_MAGIC || !candidate.data || typeof candidate.checksum !== 'string') {
    return {
      ok: false,
      reason: 'bad_magic',
      message: 'This file is not a Bramblewick v1 farm backup.',
    };
  }

  const canonicalData = canonicalStringify(candidate.data);
  if (!verifyChecksum(canonicalData, candidate.checksum)) {
    return {
      ok: false,
      reason: 'checksum_mismatch',
      message: 'This backup file appears smudged or incomplete (checksum mismatch).',
    };
  }

  const migrated = migrateSaveData(candidate.data);
  if (!migrated.ok) {
    return {
      ok: false,
      reason: 'migration_failed',
      message: migrated.message,
    };
  }

  const exportedAt =
    typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString();
  const channel: AppChannel = candidate.channel === 'preview' ? 'preview' : 'release';

  return {
    ok: true,
    migratedFromVersion: migrated.migratedFromVersion,
    envelope: {
      magic: BACKUP_MAGIC,
      channel,
      exportedAt,
      schemaVersion: migrated.data.schemaVersion,
      checksum: candidate.checksum,
      summary: buildBackupSummary(migrated.data, exportedAt),
      data: migrated.data,
    },
  };
}

export interface ShareNavigatorLike {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[]; title?: string; text?: string }) => Promise<void>;
}

/**
 * Exports a single `.bramblewick.json` backup file using iPadOS Share Sheet when
 * supported, seamlessly falling back to a direct browser download otherwise.
 */
export async function exportFarmBackup(
  data: SaveData,
  options?: {
    channel?: AppChannel;
    exportedAt?: string;
    navigator?: ShareNavigatorLike;
    triggerDownload?: (filename: string, contents: string) => void;
  },
): Promise<BackupExportResult> {
  const channel = options?.channel ?? APP_CHANNEL;
  const exportedAt = options?.exportedAt ?? new Date().toISOString();
  const envelope = createBackupEnvelope(data, channel, exportedAt);
  const jsonText = serializeBackup(envelope);
  const filename = buildBackupFilename(channel, exportedAt);

  const nav: ShareNavigatorLike | undefined =
    options?.navigator ??
    (typeof navigator !== 'undefined' ? (navigator as unknown as ShareNavigatorLike) : undefined);

  if (typeof File !== 'undefined' && nav?.share && nav?.canShare) {
    try {
      const file = new File([jsonText], filename, { type: 'application/json' });
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: 'My Bramblewick Farm Backup',
          text: `Bramblewick farm backup (${envelope.summary.cleanedSurfacesCount} spotless places).`,
        });
        return { ok: true, method: 'share_sheet', filename };
      }
    } catch (err) {
      if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') {
        return { ok: false, method: 'cancelled', filename };
      }
      // Fall through gracefully to download fallback
    }
  }

  try {
    if (options?.triggerDownload) {
      options.triggerDownload(filename, jsonText);
      return { ok: true, method: 'download', filename };
    }
    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { ok: true, method: 'download', filename };
    }
    return { ok: false, method: 'failed', filename, error: 'Download API unavailable.' };
  } catch (err) {
    return {
      ok: false,
      method: 'failed',
      filename,
      error: err instanceof Error ? err.message : 'Could not export backup file.',
    };
  }
}

/**
 * Tracks gentle backup-reminder cadence strictly under `config.metaStorageKey`.
 */
export class BackupReminderTracker {
  private readonly metaKey: string;
  private readonly storage: StorageLike | null;
  private state: BackupMetaState;

  constructor(options?: { config?: StorageConfig; storage?: StorageLike | null }) {
    const config = options?.config ?? ACTIVE_STORAGE_CONFIG;
    this.metaKey = config.metaStorageKey;
    this.storage =
      options?.storage !== undefined
        ? options.storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;
    this.state = this.load();
  }

  getState(): BackupMetaState {
    return { ...this.state };
  }

  recordSave(): BackupMetaState {
    this.state = {
      ...this.state,
      savesSinceBackup: this.state.savesSinceBackup + 1,
    };
    this.persist();
    return this.getState();
  }

  recordBackupCompleted(nowIso: string = new Date().toISOString()): BackupMetaState {
    this.state = {
      savesSinceBackup: 0,
      lastBackupAt: nowIso,
      reminderSnoozedUntil: null,
    };
    this.persist();
    return this.getState();
  }

  snoozeReminder(days = 3, nowMs: number = Date.now()): BackupMetaState {
    const untilIso = new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString();
    this.state = {
      ...this.state,
      savesSinceBackup: 0,
      reminderSnoozedUntil: untilIso,
    };
    this.persist();
    return this.getState();
  }

  /**
   * Returns true when Pip should gently offer a one-tap backup card in the Kitchen.
   * Shows slightly sooner (7 saves vs 12) when Safari declines persistent storage.
   */
  isReminderDue(storagePersisted: boolean | null, nowMs: number = Date.now()): boolean {
    if (this.state.reminderSnoozedUntil) {
      const snoozeMs = Date.parse(this.state.reminderSnoozedUntil);
      if (Number.isFinite(snoozeMs) && nowMs < snoozeMs) {
        return false;
      }
    }

    const saveThreshold = storagePersisted === false ? 7 : 12;
    if (this.state.savesSinceBackup >= saveThreshold) {
      return true;
    }

    if (this.state.lastBackupAt && this.state.savesSinceBackup >= 2) {
      const lastMs = Date.parse(this.state.lastBackupAt);
      if (Number.isFinite(lastMs) && nowMs - lastMs >= REMINDER_DAYS_MS) {
        return true;
      }
    }

    return false;
  }

  private load(): BackupMetaState {
    if (!this.storage) return { ...DEFAULT_BACKUP_META };
    try {
      const raw = this.storage.getItem(this.metaKey);
      if (!raw) return { ...DEFAULT_BACKUP_META };
      const parsed = JSON.parse(raw) as Partial<BackupMetaState>;
      return {
        savesSinceBackup:
          typeof parsed.savesSinceBackup === 'number' && parsed.savesSinceBackup >= 0
            ? Math.floor(parsed.savesSinceBackup)
            : 0,
        lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
        reminderSnoozedUntil:
          typeof parsed.reminderSnoozedUntil === 'string' ? parsed.reminderSnoozedUntil : null,
      };
    } catch {
      return { ...DEFAULT_BACKUP_META };
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.metaKey, JSON.stringify(this.state));
    } catch {
      // Ignore storage write errors gracefully
    }
  }
}
