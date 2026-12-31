import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

type Channel = 'preview' | 'release';

function resolveChannel(): Channel {
  return process.env.VITE_CHANNEL === 'release' ? 'release' : 'preview';
}

function resolveGitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .trim();
  } catch {
    return 'local';
  }
}

function readPackageVersion(): string {
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  return pkg.version ?? '0.1.0';
}

function buildManifest(channel: Channel) {
  const isPreview = channel === 'preview';
  return {
    id: './',
    name: isPreview ? 'Bramblewick (Preview)' : 'Bramblewick',
    short_name: isPreview ? 'Bramblewick Prev' : 'Bramblewick',
    description: 'A cosy 3D washing, farming, and tinkering island adventure.',
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    background_color: '#f4ead5',
    theme_color: '#3b6b59',
    icons: [
      {
        src: './icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: './icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
  };
}

/**
 * Local dev/preview-only Almanac pill shim matching /almanac-back.js on 0x4d44.github.io.
 * Never emitted into dist/ — production GitHub Pages serves the real root /almanac-back.js.
 */
const LOCAL_ALMANAC_SHIM = `(function () {
  "use strict";
  if (document.getElementById("almanac-back-host")) return;
  function mount() {
    if (document.getElementById("almanac-back-host")) return;
    var host = document.createElement("div");
    host.id = "almanac-back-host";
    host.style.cssText =
      "position:fixed;top:0;left:0;z-index:2147483647;" +
      "padding:max(10px,env(safe-area-inset-top)) 0 0 max(10px,env(safe-area-inset-left));";
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    root.innerHTML =
      '<style>:host{all:initial}a{display:inline-flex;align-items:center;gap:7px;padding:7px 12px 7px 10px;' +
      'font:600 13px/1 ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.04em;text-decoration:none;' +
      'color:#f1e9d0;background:rgba(20,17,9,.82);border:1px solid rgba(241,233,208,.35);border-radius:7px;' +
      'box-shadow:0 2px 12px rgba(0,0,0,.32)}</style>' +
      '<a href="/" aria-label="Back to the 0x4D44 almanac"><span>←</span>Almanac</a>';
    (document.body || document.documentElement).appendChild(host);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
`;

function renderServiceWorker(storagePrefix: string, buildId: string, precacheUrls: string[]): string {
  const templatePath = path.resolve(process.cwd(), 'src', 'sw', 'sw-template.js');
  const template = fs.readFileSync(templatePath, 'utf8');
  return template
    .replaceAll('__STORAGE_PREFIX__', storagePrefix)
    .replaceAll('__BUILD_ID__', buildId)
    .replace('__PRECACHE_URLS__', JSON.stringify(precacheUrls, null, 2));
}

function bramblewickPlugin(channel: Channel, storagePrefix: string, buildId: string): Plugin {
  const manifestJson = JSON.stringify(buildManifest(channel), null, 2) + '\n';
  const isPreview = channel === 'preview';
  const title = isPreview ? 'Bramblewick (Preview)' : 'Bramblewick';

  function devMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const urlPath = (req.url ?? '').split('?')[0];
    if (urlPath === '/almanac-back.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.end(LOCAL_ALMANAC_SHIM);
      return;
    }
    if (urlPath.endsWith('/manifest.webmanifest') || urlPath === '/manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.end(manifestJson);
      return;
    }
    if (urlPath.endsWith('/sw.js') || urlPath === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.end(renderServiceWorker(storagePrefix, `${buildId}-dev`, ['./', './index.html']));
      return;
    }
    next();
  }

  return {
    name: 'bramblewick-channel-pwa',
    transformIndexHtml(html) {
      return html
        .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
        .replaceAll('__BRAMBLEWICK_TITLE__', title)
        .replaceAll('__BRAMBLEWICK_CHANNEL__', channel)
        .replaceAll('__BRAMBLEWICK_STORAGE_PREFIX__', storagePrefix);
    },
    configureServer(server) {
      server.middlewares.use(devMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(devMiddleware);
    },
    generateBundle(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: manifestJson,
      });

      const bundleFiles = Object.keys(bundle)
        .filter((file) => !file.endsWith('.map'))
        .map((file) => `./${file}`);

      const precacheUrls = Array.from(
        new Set([
          './',
          './index.html',
          './manifest.webmanifest',
          './icons/icon-180.png',
          './icons/icon-192.png',
          './icons/icon-512.png',
          ...bundleFiles,
        ]),
      );

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: renderServiceWorker(storagePrefix, buildId, precacheUrls),
      });
    },
  };
}

const channel = resolveChannel();
const storagePrefix = channel === 'release' ? 'bramblewick' : 'bramblewick-preview';
const version = readPackageVersion();
const buildId = `${version}-${resolveGitSha()}`;

// Relative base './' ensures identical resolution under /bramblewick/, /bramblewick/preview/,
// /bramblewick/rollback/, and local dev/preview servers without custom server headers.
const base = process.env.VITE_BASE ?? './';

export default defineConfig({
  base,
  define: {
    __BRAMBLEWICK_CHANNEL__: JSON.stringify(channel),
    __BRAMBLEWICK_STORAGE_PREFIX__: JSON.stringify(storagePrefix),
    __BRAMBLEWICK_VERSION__: JSON.stringify(version),
    __BRAMBLEWICK_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [bramblewickPlugin(channel, storagePrefix, buildId)],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
});
