import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const SW_TEMPLATE_PATH = path.resolve(process.cwd(), 'src/sw/sw-template.js');

interface MockResponse {
  ok: boolean;
  type: string;
  body: string;
  clone: () => MockResponse;
}

function makeResponse(body: string, ok = true, type = 'basic'): MockResponse {
  return {
    ok,
    type,
    body,
    clone() {
      return makeResponse(body, ok, type);
    },
  };
}

function loadServiceWorker(opts: {
  storagePrefix: 'bramblewick' | 'bramblewick-preview';
  buildId: string;
  scopeUrl: string;
  initialCaches?: Record<string, Record<string, MockResponse>>;
}) {
  const rawTemplate = fs.readFileSync(SW_TEMPLATE_PATH, 'utf8');
  const rendered = rawTemplate
    .replaceAll('__STORAGE_PREFIX__', opts.storagePrefix)
    .replaceAll('__BUILD_ID__', opts.buildId)
    .replace('__PRECACHE_URLS__', JSON.stringify(['./', './index.html', './assets/app.js']));

  const cacheStore = new Map<string, Map<string, MockResponse>>();
  for (const [cacheName, entries] of Object.entries(opts.initialCaches ?? {})) {
    cacheStore.set(cacheName, new Map(Object.entries(entries)));
  }

  const originWideMatchSpy = vi.fn(() => {
    throw new Error('Origin-wide caches.match() is forbidden — read only from CACHE_NAME');
  });

  const cachesApi = {
    match: originWideMatchSpy,
    open: vi.fn(async (name: string) => {
      let bucket = cacheStore.get(name);
      if (!bucket) {
        bucket = new Map();
        cacheStore.set(name, bucket);
      }
      return {
        add: async (url: string) => {
          bucket.set(url, makeResponse(`precached:${name}:${url}`));
        },
        addAll: async (urls: string[]) => {
          for (const u of urls) {
            bucket.set(u, makeResponse(`precached:${name}:${u}`));
          }
        },
        match: async (req: string | { url: string }) => {
          const key = typeof req === 'string' ? req : req.url;
          return bucket.get(key);
        },
        put: async (req: string | { url: string }, res: MockResponse) => {
          const key = typeof req === 'string' ? req : req.url;
          bucket.set(key, res);
        },
      };
    }),
    keys: vi.fn(async () => Array.from(cacheStore.keys())),
    delete: vi.fn(async (name: string) => cacheStore.delete(name)),
  };

  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const fetchSpy = vi.fn(async (req: { url: string }) => makeResponse(`network:${req.url}`));

  const clientMessages: unknown[] = [];
  const selfMock = {
    location: new URL(`${opts.scopeUrl}sw.js`),
    registration: { scope: opts.scopeUrl },
    clients: {
      claim: vi.fn(async () => undefined),
      matchAll: vi.fn(async () => [
        {
          postMessage: (msg: unknown) => clientMessages.push(msg),
        },
      ]),
    },
    skipWaiting: vi.fn(async () => undefined),
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
  };

  const runner = new Function('self', 'caches', 'fetch', rendered);
  runner(selfMock, cachesApi, fetchSpy);

  async function dispatchFetch(
    url: string,
    mode: 'navigate' | 'cors' = 'cors',
  ): Promise<{ intercepted: boolean; response: MockResponse | undefined }> {
    let responsePromise: Promise<MockResponse | undefined> | undefined;
    const event = {
      request: { method: 'GET', url, mode },
      respondWith: (p: Promise<MockResponse | undefined>) => {
        responsePromise = p;
      },
    };
    for (const fn of listeners.get('fetch') ?? []) {
      fn(event);
    }
    const response = responsePromise ? await responsePromise : undefined;
    return {
      intercepted: responsePromise !== undefined,
      response,
    };
  }

  async function dispatchActivate() {
    const waits: Promise<unknown>[] = [];
    const event = {
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    };
    for (const fn of listeners.get('activate') ?? []) {
      fn(event);
    }
    await Promise.all(waits);
  }

  async function dispatchInstall() {
    const waits: Promise<unknown>[] = [];
    const event = {
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    };
    for (const fn of listeners.get('install') ?? []) {
      fn(event);
    }
    await Promise.all(waits);
  }

  return {
    rendered,
    cacheStore,
    cachesApi,
    originWideMatchSpy,
    fetchSpy,
    clientMessages,
    skipWaitingSpy: selfMock.skipWaiting,
    dispatchFetch,
    dispatchInstall,
    dispatchActivate,
  };
}

describe('Service Worker channel & cache isolation (src/sw/sw-template.js)', () => {
  it('never calls origin-wide caches.match() anywhere in sw-template.js', () => {
    const src = fs.readFileSync(SW_TEMPLATE_PATH, 'utf8');
    expect(src).not.toMatch(/\bcaches\.match\s*\(/);
  });

  it('prevents Release SW (/bramblewick/) from hijacking /preview/ or /rollback/ sub-channels', async () => {
    const sw = loadServiceWorker({
      storagePrefix: 'bramblewick',
      buildId: 'rel-1',
      scopeUrl: 'https://0x4d44.github.io/bramblewick/',
      initialCaches: {
        'bramblewick-cache-rel-1': {
          './index.html': makeResponse('release-index'),
          'https://0x4d44.github.io/bramblewick/assets/app.js': makeResponse('release-js'),
        },
      },
    });

    // Must NOT intercept preview or rollback sub-paths (with or without trailing slash)
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/preview', 'navigate')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/preview/', 'navigate')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/preview/index.html', 'navigate')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/preview/assets/app.js', 'cors')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/rollback', 'navigate')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/rollback/', 'navigate')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/rollback/index.html', 'navigate')).intercepted).toBe(false);

    // Must NOT intercept shared Almanac back pill or out-of-scope routes
    expect((await sw.dispatchFetch('https://0x4d44.github.io/almanac-back.js', 'cors')).intercepted).toBe(false);
    expect((await sw.dispatchFetch('https://0x4d44.github.io/other-app/', 'navigate')).intercepted).toBe(false);

    // MUST still handle its own Release routes from its own cache
    const relNav = await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/', 'navigate');
    expect(relNav.intercepted).toBe(true);
    expect(relNav.response?.body).toBe('release-index');

    const relAsset = await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/assets/app.js', 'cors');
    expect(relAsset.intercepted).toBe(true);
    expect(relAsset.response?.body).toBe('release-js');
    expect(sw.originWideMatchSpy).not.toHaveBeenCalled();
  });

  it('reads strictly from its own CACHE_NAME and never serves foreign origin caches', async () => {
    const sw = loadServiceWorker({
      storagePrefix: 'bramblewick-preview',
      buildId: 'prev-2',
      scopeUrl: 'https://0x4d44.github.io/bramblewick/preview/',
      initialCaches: {
        // Foreign site cache & release cache on the same origin containing matching URLs
        'foreign-almanac-cache-v1': {
          './index.html': makeResponse('FOREIGN_POISON_HTML'),
          'https://0x4d44.github.io/bramblewick/preview/assets/app.js': makeResponse('FOREIGN_POISON_JS'),
        },
        'bramblewick-cache-rel-1': {
          './index.html': makeResponse('RELEASE_HTML'),
        },
        'bramblewick-preview-cache-prev-2': {
          './index.html': makeResponse('PREVIEW_HTML'),
        },
      },
    });

    const nav = await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/preview/', 'navigate');
    expect(nav.intercepted).toBe(true);
    expect(nav.response?.body).toBe('PREVIEW_HTML');

    // Asset missing from own cache must go to network, NEVER read foreign-almanac-cache-v1
    const asset = await sw.dispatchFetch('https://0x4d44.github.io/bramblewick/preview/assets/app.js', 'cors');
    expect(asset.intercepted).toBe(true);
    expect(asset.response?.body).toBe('network:https://0x4d44.github.io/bramblewick/preview/assets/app.js');
    expect(sw.originWideMatchSpy).not.toHaveBeenCalled();
  });

  it('purges only stale caches for its own channel prefix on activate', async () => {
    const sw = loadServiceWorker({
      storagePrefix: 'bramblewick-preview',
      buildId: 'prev-2',
      scopeUrl: 'https://0x4d44.github.io/bramblewick/preview/',
      initialCaches: {
        'foreign-almanac-cache-v1': {},
        'bramblewick-cache-rel-1': {},
        'bramblewick-preview-cache-prev-1': {},
        'bramblewick-preview-cache-prev-2': {},
      },
    });

    await sw.dispatchActivate();

    expect(sw.cacheStore.has('foreign-almanac-cache-v1')).toBe(true);
    expect(sw.cacheStore.has('bramblewick-cache-rel-1')).toBe(true);
    expect(sw.cacheStore.has('bramblewick-preview-cache-prev-2')).toBe(true);
    expect(sw.cacheStore.has('bramblewick-preview-cache-prev-1')).toBe(false);
  });

  it('broadcasts precache progress during install without calling skipWaiting mid-session', async () => {
    const sw = loadServiceWorker({
      storagePrefix: 'bramblewick',
      buildId: 'rel-2',
      scopeUrl: 'https://0x4d44.github.io/bramblewick/',
    });

    await sw.dispatchInstall();

    expect(sw.skipWaitingSpy).not.toHaveBeenCalled();
    expect(sw.clientMessages).toEqual([
      { type: 'SW_PRECACHE_PROGRESS', cached: 1, total: 3, buildId: 'rel-2' },
      { type: 'SW_PRECACHE_PROGRESS', cached: 2, total: 3, buildId: 'rel-2' },
      { type: 'SW_PRECACHE_PROGRESS', cached: 3, total: 3, buildId: 'rel-2' },
      { type: 'SW_OFFLINE_READY', buildId: 'rel-2' },
    ]);
  });
});
