import { ACTIVE_STORAGE_CONFIG } from './storageConfig';
import {
  DEFAULT_PLAYER_SETTINGS,
  type FrameRatePreference,
  type PlayerSettings,
  type StorageConfig,
  type TextScaleOption,
} from './types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type SettingsListener = (settings: PlayerSettings) => void;

const VALID_TEXT_SCALES = new Set<TextScaleOption>(['normal', 'large', 'extra_large']);
const VALID_FPS_PREFS = new Set<FrameRatePreference>(['auto_120', 'cosy_60']);

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function sanitizePlayerSettings(raw: unknown): PlayerSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_PLAYER_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const textScale =
    typeof obj.textScale === 'string' && VALID_TEXT_SCALES.has(obj.textScale as TextScaleOption)
      ? (obj.textScale as TextScaleOption)
      : DEFAULT_PLAYER_SETTINGS.textScale;
  const frameRatePreference =
    typeof obj.frameRatePreference === 'string' &&
    VALID_FPS_PREFS.has(obj.frameRatePreference as FrameRatePreference)
      ? (obj.frameRatePreference as FrameRatePreference)
      : DEFAULT_PLAYER_SETTINGS.frameRatePreference;

  return {
    version: 1,
    textScale,
    cameraSensitivity: clamp(
      obj.cameraSensitivity as number,
      0.4,
      2.0,
      DEFAULT_PLAYER_SETTINGS.cameraSensitivity,
    ),
    invertCameraY:
      typeof obj.invertCameraY === 'boolean'
        ? obj.invertCameraY
        : DEFAULT_PLAYER_SETTINGS.invertCameraY,
    washAssist:
      typeof obj.washAssist === 'boolean' ? obj.washAssist : DEFAULT_PLAYER_SETTINGS.washAssist,
    autoAimSpray:
      typeof obj.autoAimSpray === 'boolean'
        ? obj.autoAimSpray
        : DEFAULT_PLAYER_SETTINGS.autoAimSpray,
    reducedMotion:
      typeof obj.reducedMotion === 'boolean'
        ? obj.reducedMotion
        : DEFAULT_PLAYER_SETTINGS.reducedMotion,
    frameRatePreference,
    masterVolume: clamp(obj.masterVolume as number, 0, 1, DEFAULT_PLAYER_SETTINGS.masterVolume),
    musicVolume: clamp(obj.musicVolume as number, 0, 1, DEFAULT_PLAYER_SETTINGS.musicVolume),
    sfxVolume: clamp(obj.sfxVolume as number, 0, 1, DEFAULT_PLAYER_SETTINGS.sfxVolume),
  };
}

/**
 * Manages player preferences completely independently of save slots.
 * Starting a new game, recovering from corruption, or restoring a farm backup
 * NEVER overwrites or resets these settings.
 */
export class SettingsStore {
  private readonly storageKey: string;
  private readonly storage: StorageLike | null;
  private current: PlayerSettings;
  private readonly listeners = new Set<SettingsListener>();

  constructor(options?: { config?: StorageConfig; storage?: StorageLike | null }) {
    const config = options?.config ?? ACTIVE_STORAGE_CONFIG;
    this.storageKey = config.settingsStorageKey;
    this.storage =
      options?.storage !== undefined
        ? options.storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;
    this.current = this.loadFromStorage();
  }

  getStorageKey(): string {
    return this.storageKey;
  }

  get(): PlayerSettings {
    return { ...this.current };
  }

  update(patch: Partial<Omit<PlayerSettings, 'version'>>): PlayerSettings {
    this.current = sanitizePlayerSettings({ ...this.current, ...patch });
    this.persist();
    this.notify();
    return this.get();
  }

  resetDefaults(): PlayerSettings {
    this.current = { ...DEFAULT_PLAYER_SETTINGS };
    this.persist();
    this.notify();
    return this.get();
  }

  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private loadFromStorage(): PlayerSettings {
    if (!this.storage) return { ...DEFAULT_PLAYER_SETTINGS };
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return { ...DEFAULT_PLAYER_SETTINGS };
      return sanitizePlayerSettings(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_PLAYER_SETTINGS };
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.current));
    } catch {
      // Graceful refusal (e.g. Safari private mode or full localStorage):
      // keep active settings working in memory without throwing.
    }
  }

  private notify(): void {
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
