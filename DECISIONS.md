# Bramblewick — Engineering & Hosting Decisions

All non-trivial architecture, build, hosting, and process decisions are logged here.

## D-001: Relative Vite `base: './'` for Subpath & Rollback Portability
- **Decision:** Build with Vite `base: './'` by default (overridable via `VITE_BASE`) and keep `manifest.webmanifest` (`id`, `start_url`, `scope`) and Service Worker registration (`./sw.js`, scope `./`) relative.
- **Why:** The app must run identically under `/bramblewick/`, `/bramblewick/preview/`, `/bramblewick/rollback/`, and local preview servers with zero custom HTTP server headers on GitHub Pages.

## D-002: Strict Preview vs Release Channel & Storage Prefix Isolation
- **Decision:** `VITE_CHANNEL=preview` (default) compiles `__BRAMBLEWICK_STORAGE_PREFIX__ = 'bramblewick-preview'`, renders a clearly visible top-right `PREVIEW` badge, and builds a separate manifest title (`Bramblewick (Preview)`). `VITE_CHANNEL=release` compiles `'bramblewick'` with no preview badge.
- **Why:** Preview builds at `/bramblewick/preview/` must NEVER read, write, or migrate the player's live release save under `/bramblewick/`, and must never touch any other storage/caches on origin `0x4d44.github.io`.
- **Enforcement:** `scripts/deploy-pages.mjs` inspects `<meta name="bramblewick-channel">` in `dist/index.html` and refuses to deploy a preview build to `--channel release` or a release build to `--channel preview`.

## D-003: Atomic `gh-pages` Layout with Built-In Rollback Snapshot
- **Decision:** Deploy via `scripts/deploy-pages.mjs` using pure Git object/index plumbing (`hash-object`, `update-index`, `write-tree`, `commit-tree`, `update-ref`) onto `gh-pages` without mutating the working tree, creating extra raw worktrees, or force-pushing.
- **Layout:**
  - `.nojekyll` always preserved at root.
  - `preview/` updated on every green merge to `main`, leaving root `/` and `rollback/` untouched.
  - Root `/` updated only on explicit release deploys; any existing root release is atomically snapshotted into `rollback/` first (with `rollback/rollback-meta.json`) so `npm run rollback:release` restores the prior live build in one command.
  - No "coming soon" placeholder page is placed at root `/` before the first playable release.

## D-004: Browser vs Home Screen Standalone `/almanac-back.js` Handling
- **Decision:** Detect standalone Home Screen mode via `navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches`. Load `<script defer src="/almanac-back.js">` dynamically ONLY in browser tabs; omit it completely in standalone PWA mode.
- **UI Clearance:** Keep all interactive and static controls clear of top-left `[0, 0, 109x41]` (plus `env(safe-area-inset-*)`) in browser mode. The preview badge is pinned top-right.
- **Local Dev Shim:** Vite dev/preview middleware serves a faithful `/almanac-back.js` shim locally (never emitted into `dist/`) so local Playwright and manual browser tests avoid 404 console errors and verify top-left clearance accurately.

## D-005: Original Procedurally Generated PNG Icons
- **Decision:** Generate `public/icons/icon-{180,192,512}.png` via `scripts/generate-icons.mjs` using pure Node.js (`zlib`) so iOS Safari `apple-touch-icon` (PNG required) and Web App Manifest icons work offline with zero third-party binary assets or license ambiguity.

## D-006: Deltic-Managed Worktree Layout
- **Decision:** All agent worktrees for `0x4D44/bramblewick` are created with `deltic start-task --repo /Users/md/language/bramblewick` (residing under `/Users/md/worktrees/bramblewick/<slug>`) rather than raw `git worktree add`, complying with FLUX's worktree-first guard and Deltic lifecycle tracking.

## D-007: Service Worker Cross-Channel & Cache-Scoped Isolation
- **Decision:** In `src/sw/sw-template.js`, every cache lookup reads strictly from `caches.open(CACHE_NAME).then((c) => c.match(...))` (forbidding origin-wide `caches.match()`), `activate` prunes only `${STORAGE_PREFIX}-cache-*`, and Release SW (`/bramblewick/`) explicitly bypasses `/preview/` and `/rollback/` sub-paths under its scope.
- **Why:** Prevents Release SW from hijacking Preview navigations or reading unrelated caches on `0x4d44.github.io`, enforced in both `src/sw/sw-isolation.test.ts` and `scripts/check-bundle-size.mjs`.

## D-008: 3-Slot Atomic IndexedDB Saves, 2-Bit RLE Half-Washed Masks & Chained Migrations
- **Decision:** Persist saves into 3 rolling IndexedDB slots (`slot-0`, `slot-1`, `slot-2`) with deterministic FNV-1a 64-bit checksums, automatic fallback to the newest intact prior slot on corruption, `QuotaExceededError` preservation of existing slots, separate `localStorage` settings, and 2-bit quantized RLE+Base64 half-washed grime mask snapshots. Every schema bump (`v1 -> v2 -> v3 -> v4 -> v5 -> v6`) preserves an immutable golden save fixture verified in CI and live browser tests.
- **Why:** Guarantees mid-wash progress survives force-quit, storage pressure, and future updates without ever losing the player's farm.

## D-009: Unified Shader Budget (`<= 10` Programs) & Draw-Call Discipline (`<= 95` Per Zone)
- **Decision:** Share one `WashableSurfaceMaterial` shader program across all 5 grime types (`roast_grime`, `sticky_glaze`, `baked_crust`, `taffy_vine`, `royal_crust`), unify opaque PBR material flags, batch static accents/curio shelves/backpack charms, and cache shared crop geometries.
- **Why:** Keeps all 18 zones — including the 16-animal + 8-spruce-up Farmstead Yard and Ending Kitchen — at `9` compiled WebGL shader programs and `35–91` draw calls for smooth 60–120 fps on iPad Pro without thermal throttling.

## D-010: Zero-External-Asset Procedural Pipeline (`~1.2 MB` Total First Download)
- **Decision:** Synthesize all textures, 3D toy geometry, Web Audio music/SFX, and SVG/PNG icons procedurally in TypeScript/Node rather than shipping multi-megabyte binary asset packs.
- **Why:** Keeps the complete 18-zone, 101-surface game around ~1.2 MB raw (~0.36 MB gzipped) — under 1.5% of the 100 MB cap — enabling near-instant first load and reliable offline PWA precaching on iPad Safari.
