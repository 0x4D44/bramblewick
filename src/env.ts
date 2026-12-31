export type AppChannel = 'preview' | 'release';

export const APP_CHANNEL: AppChannel = __BRAMBLEWICK_CHANNEL__;
export const STORAGE_PREFIX: 'bramblewick-preview' | 'bramblewick' = __BRAMBLEWICK_STORAGE_PREFIX__;
export const APP_VERSION: string = __BRAMBLEWICK_VERSION__;
export const APP_BUILD_ID: string = __BRAMBLEWICK_BUILD_ID__;
export const IS_PREVIEW: boolean = APP_CHANNEL === 'preview';

export interface StandaloneCheckEnv {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { standalone?: boolean };
}

/**
 * Returns true when running as an installed Home Screen standalone PWA (iPadOS Safari
 * `navigator.standalone === true` or standard `(display-mode: standalone)` media query).
 */
export function isStandaloneMode(env?: StandaloneCheckEnv): boolean {
  const nav = env?.navigator ?? (typeof navigator !== 'undefined' ? (navigator as Navigator & { standalone?: boolean }) : undefined);
  if (nav?.standalone === true) {
    return true;
  }
  const mm = env?.matchMedia ?? (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : undefined);
  if (mm && mm('(display-mode: standalone)').matches) {
    return true;
  }
  return false;
}

/**
 * Load /almanac-back.js in regular browser tabs; omit it in Home Screen standalone PWA mode
 * so a stray top-left tap cannot accidentally navigate out of the game.
 */
export function shouldLoadAlmanacBack(env?: StandaloneCheckEnv): boolean {
  return !isStandaloneMode(env);
}

/**
 * Applies channel metadata and conditionally injects /almanac-back.js when in browser mode.
 * Safe to call multiple times (idempotent).
 */
export function initBrowserAlmanac(
  doc: Document = document,
  env?: StandaloneCheckEnv,
): { standalone: boolean; almanacEnabled: boolean } {
  const standalone = isStandaloneMode(env);
  const almanacEnabled = !standalone;

  if (doc.documentElement) {
    doc.documentElement.dataset.bramblewickChannel = APP_CHANNEL;
    doc.documentElement.dataset.bramblewickStandalone = standalone ? 'true' : 'false';
  }

  if (almanacEnabled) {
    const existing = doc.querySelector('script[data-bramblewick-almanac="1"]');
    if (!existing) {
      const script = doc.createElement('script');
      script.defer = true;
      script.src = '/almanac-back.js';
      script.dataset.bramblewickAlmanac = '1';
      (doc.head || doc.documentElement).appendChild(script);
    }
  } else {
    const pill = doc.getElementById('almanac-back-host');
    if (pill && pill.parentNode) {
      pill.parentNode.removeChild(pill);
    }
  }

  return { standalone, almanacEnabled };
}

/**
 * Builds a storage-isolated localStorage key prefixed for the active channel.
 * Preview builds use `bramblewick-preview:*`; release builds use `bramblewick:*`.
 */
export function prefixedStorageKey(suffix: string, prefix: string = STORAGE_PREFIX): string {
  return `${prefix}:${suffix}`;
}

/**
 * Builds a storage-isolated IndexedDB database name prefixed for the active channel.
 */
export function prefixedDatabaseName(suffix: string, prefix: string = STORAGE_PREFIX): string {
  return `${prefix}-${suffix}`;
}

/**
 * Builds a storage-isolated Cache API name prefix for the active channel.
 */
export function prefixedCachePrefix(prefix: string = STORAGE_PREFIX): string {
  return `${prefix}-cache-`;
}
