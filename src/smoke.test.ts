import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  APP_CHANNEL,
  STORAGE_PREFIX,
  initBrowserAlmanac,
  isStandaloneMode,
  prefixedCachePrefix,
  prefixedDatabaseName,
  prefixedStorageKey,
  shouldLoadAlmanacBack,
} from './env';

describe('Bramblewick environment & channel isolation', () => {
  it('sets a valid channel and matching storage prefix', () => {
    expect(['preview', 'release']).toContain(APP_CHANNEL);
    if (APP_CHANNEL === 'release') {
      expect(STORAGE_PREFIX).toBe('bramblewick');
    } else {
      expect(STORAGE_PREFIX).toBe('bramblewick-preview');
    }
  });

  it('prefixes localStorage, IndexedDB, and Cache API identifiers cleanly per channel', () => {
    expect(prefixedStorageKey('settings', 'bramblewick')).toBe('bramblewick:settings');
    expect(prefixedStorageKey('settings', 'bramblewick-preview')).toBe('bramblewick-preview:settings');
    expect(prefixedDatabaseName('saves', 'bramblewick')).toBe('bramblewick-saves');
    expect(prefixedDatabaseName('saves', 'bramblewick-preview')).toBe('bramblewick-preview-saves');
    expect(prefixedCachePrefix('bramblewick')).toBe('bramblewick-cache-');
    expect(prefixedCachePrefix('bramblewick-preview')).toBe('bramblewick-preview-cache-');
  });

  it('detects standalone PWA mode on iPadOS navigator.standalone and display-mode media query', () => {
    expect(isStandaloneMode({ navigator: { standalone: true } })).toBe(true);
    expect(
      isStandaloneMode({
        navigator: { standalone: false },
        matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
      }),
    ).toBe(true);
    expect(
      isStandaloneMode({
        navigator: { standalone: false },
        matchMedia: () => ({ matches: false }),
      }),
    ).toBe(false);
  });

  it('loads /almanac-back.js in browser mode and omits it in standalone Home Screen mode', () => {
    expect(
      shouldLoadAlmanacBack({
        navigator: { standalone: false },
        matchMedia: () => ({ matches: false }),
      }),
    ).toBe(true);

    expect(
      shouldLoadAlmanacBack({
        navigator: { standalone: true },
      }),
    ).toBe(false);

    // Browser DOM injection check
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    const browserResult = initBrowserAlmanac(document, {
      navigator: { standalone: false },
      matchMedia: () => ({ matches: false }),
    });
    expect(browserResult).toEqual({ standalone: false, almanacEnabled: true });
    expect(document.querySelectorAll('script[data-bramblewick-almanac="1"]')).toHaveLength(1);

    // Idempotent second call does not duplicate script
    initBrowserAlmanac(document, {
      navigator: { standalone: false },
      matchMedia: () => ({ matches: false }),
    });
    expect(document.querySelectorAll('script[data-bramblewick-almanac="1"]')).toHaveLength(1);

    // Standalone mode omits script and cleans any stale pill host
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="almanac-back-host"></div>';
    const standaloneResult = initBrowserAlmanac(document, {
      navigator: { standalone: true },
    });
    expect(standaloneResult).toEqual({ standalone: true, almanacEnabled: false });
    expect(document.querySelectorAll('script[data-bramblewick-almanac="1"]')).toHaveLength(0);
    expect(document.getElementById('almanac-back-host')).toBeNull();
  });

  it('constructs a valid Three.js scene graph', () => {
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#c96a42' }),
    );
    scene.add(mesh);
    expect(scene.children).toHaveLength(1);
  });
});
