import {
  APP_CHANNEL,
  type AppChannel,
  prefixedCachePrefix,
  prefixedDatabaseName,
  prefixedStorageKey,
} from '../env';
import type { StorageConfig } from './types';

export const IDB_SCHEMA_VERSION = 1;

/**
 * Creates a strictly isolated StorageConfig for the given channel.
 * Release uses prefix `bramblewick`; preview uses `bramblewick-preview`.
 * Never touches foreign keys, databases, or caches on origin `0x4d44.github.io`.
 */
export function createStorageConfig(channel: AppChannel = APP_CHANNEL): StorageConfig {
  const prefix: 'bramblewick' | 'bramblewick-preview' =
    channel === 'release' ? 'bramblewick' : 'bramblewick-preview';

  return {
    channel,
    prefix,
    idbName: prefixedDatabaseName('saves', prefix),
    idbVersion: IDB_SCHEMA_VERSION,
    settingsStorageKey: prefixedStorageKey('settings:v1', prefix),
    metaStorageKey: prefixedStorageKey('meta:v1', prefix),
    cachePrefix: prefixedCachePrefix(prefix),
  };
}

/** Active channel's immutable storage configuration. */
export const ACTIVE_STORAGE_CONFIG: StorageConfig = createStorageConfig(APP_CHANNEL);
