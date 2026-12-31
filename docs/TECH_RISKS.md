# BRAMBLEWICK — Technical Architecture & Risk Mitigations

> Every high-risk surface (live grime painting, mid-wash persistence, Safari IndexedDB durability, 120 fps iPad thermals, offline PWA caching, preview isolation, Almanac clearance) has a concrete, testable architecture below.

---

## 1. Real-Time Grime Paint-Mask & Half-Washed Persistence

### Risk
High-resolution per-object textures exhaust WebGL VRAM and create multi-megabyte saves; naïve `gl.readPixels` stalls Safari frames; dropping mask state on autosave ruins mid-wash resume.

### Architecture
- **Deterministic `WashableSurface` Registry:** Every washable object in the world has a stable string `surfaceId` (e.g. `kitchen:stove`, `orchard:waterwheel:drum`) and a fixed UV-unwrapped mask tier:
  - `small` (`32×32` = 1,024 px) — kettles, tea tables, signs, garden beds
  - `medium` (`64×64` = 4,096 px) — stove, sink, cottages, bridges, windmills
  - `hero` (`128×128` = 16,384 px) — Grand Glasshouse dome, Lighthouse tower, Sunday Roast 2.0
- **CPU Mirror + Sub-Rect Upload:**
  - Each active surface holds a `Uint8Array(w * h * 2)` (`R = grime 0..255`, `G = foam/wetness 0..255`) mirroring a WebGL2 `RGBA` or `RG8` `THREE.DataTexture`.
  - Spray raycasts return UV `(u, v)`; brush stamping loops only over the tight pixel bounding box (`~6×6` to `14×14` pixels), decrements `dirtyPixelCount` incrementally in O(brush), and marks a dirty rect.
  - Once per frame, only dirty surfaces call `texSubImage2D` (or `needsUpdate` on small textures) — **zero `gl.readPixels` calls ever**.
  - On `webglcontextlost` → `webglcontextrestored`, all masks re-upload seamlessly from their CPU `Uint8Array` mirrors!
- **Crisp Visuals from Compact Masks:** The fragment shader perturbs the bilinear-sampled `R` channel with procedural UV-space noise (`smoothstep(0.42, 0.58, mask + noise * 0.14)`), producing organic hand-painted scalloped gravy edges at `64×64`.
- **Ultra-Compact Half-Washed Serialization:**
  - Untouched (`0%`) surfaces: omitted from save (`0 bytes`).
  - Spotless (`100%`) surfaces: listed by `surfaceId` in `cleanedSurfaceIds` (`~18 bytes`).
  - **Half-washed surfaces (`0 < progress < 1`):** Quantize `R` to **2 bits/pixel** (`0=clean, 1=thin, 2=medium, 3=thick`) and compress with simple deterministic **RLE + Base64** (`src/core/maskCodec.ts`).
    - Typical `64×64` half-washed surface compresses to **120–380 bytes**!
    - Even 30 simultaneously half-washed surfaces add `< 12 KB` to a save slot.
- **Zero-Loss Mid-Wash Autosave:**
  - Autosaves run on: (a) every spotless completion, harvest, craft, meal, animal rescue, mug swap, or region change; (b) a 15-second debounce while actively washing; and (c) immediately on `document.visibilitychange` (`hidden`) and `pagehide` (using an in-flight IDB write flushed cleanly without blocking).

---

## 2. Storage Isolation, 3-Slot Rolling IndexedDB, Corruption Recovery & Migrations

### Risk
Origin `0x4d44.github.io` hosts many unrelated pages AND both Bramblewick Release (`/bramblewick/`) and Preview (`/bramblewick/preview/`). Data loss, cross-channel pollution, Safari storage eviction, or broken schema upgrades would betray the player's trust.

### Strict Storage Prefix Isolation (`src/env.ts` + `src/core/storageConfig.ts`)
Build-time env `VITE_CHANNEL` (`'release'` or `'preview'`) defines `APP_CHANNEL` and `STORAGE_PREFIX` in `src/env.ts` (`prefixedDatabaseName`, `prefixedStorageKey`, `prefixedCachePrefix`):

| Store | Release (`VITE_CHANNEL=release`) | Preview (`VITE_CHANNEL=preview`) |
|---|---|---|
| Base prefix | `bramblewick` | `bramblewick-preview` |
| IndexedDB database (`prefixedDatabaseName('saves')`) | `bramblewick-saves` | `bramblewick-preview-saves` |
| Settings localStorage key (`prefixedStorageKey('settings:v1')`) | `bramblewick:settings:v1` | `bramblewick-preview:settings:v1` |
| Meta localStorage key (`prefixedStorageKey('meta:v1')`) | `bramblewick:meta:v1` | `bramblewick-preview:meta:v1` |
| Cache API prefix (`prefixedCachePrefix()`) | `bramblewick-cache-` | `bramblewick-preview-cache-` |

- **Hard Isolation Invariant:** Code NEVER calls `indexedDB.databases()` to wipe unknown DBs, NEVER calls `localStorage.clear()`, and Cache API cleanup ONLY deletes caches whose name starts with `${STORAGE_PREFIX}-cache-`. Preview can NEVER read or write Release saves, and neither touches any other page on `0x4d44.github.io`.
- **Preview Labelling:** Preview builds display a calm, clear `PREVIEW` badge (positioned clear of the top-left Almanac safe zone) and ship a distinct manifest name (`"Bramblewick (Preview)"`) so preview is never mistaken for the live release.
- **Zero External Network Calls / Privacy:** Zero ads, zero accounts, zero analytics/tracking, zero third-party CDNs or remote fonts at runtime. Every asset is bundled locally under the subpath so offline launch is 100% deterministic.

### 3-Slot Atomic Rolling Saves (`src/core/saveStore.ts`)
- IndexedDB object stores:
  - `slots`: keys `'slot-0'`, `'slot-1'`, `'slot-2'`. Each record stores:
    ```ts
    interface SaveSlotRecord {
      slotId: 'slot-0' | 'slot-1' | 'slot-2';
      generation: number;        // strictly monotonic (1, 2, 3...)
      schemaVersion: number;     // e.g. 1, 2, ...
      savedAt: string;           // ISO timestamp
      checksum: string;          // FNV-1a 64-bit hex + byte length over canonical payload JSON
      payloadJson: string;       // canonical JSON of SaveData
    }
    ```
  - `settings`: key `'current'` (mirror of settings stored separately from save slots).
- **Atomic Rotation:** Every save picks `nextSlot = (lastGoodSlotIndex + 1) % 3`, increments `generation`, computes checksum, and commits in a single `readwrite` transaction. Because previous slots are never overwritten in place, any power cut or force-quit mid-write preserves the previous 2 slots intact.
- **Corruption Detection & Friendly Recovery:**
  1. On load, read all 3 slots and sort by `generation` descending.
  2. For each slot, verify: JSON parses → `checksum` matches `computeChecksum(payloadJson)` → `migrateSave()` succeeds and validates required fields.
  3. If newest slot is valid: load silently.
  4. If newest slot is damaged/corrupt and an older slot is valid: load the older valid slot and emit a `recoveryNotice` event so UI displays a calm toast: *"Pip spotted a smudge on your newest save and opened your cosy backup from [time]. Your farm is safe!"*
  5. If all 3 slots are damaged: NEVER auto-delete them; present a calm recovery card with **"Restore from Backup File"** and **"Start a Fresh Farm"**.

### Persistent Storage & `QuotaExceededError` Resilience
- **Persistent Storage:** After the first successful player save, call `navigator.storage?.persist?.()` once (stored in session flag). If denied or unsupported, continue silently without nagging and show the gentle backup reminder slightly sooner (every 7 saves instead of 12).
- **`QuotaExceededError` Handling:** Catch `QuotaExceededError` (and Safari's quota `AbortError`). Retry once after compacting any non-essential cache entries; if still blocked, keep the live game fully playable in memory, never overwrite or delete valid older slots, and show a friendly banner: *"Browser storage is full — tap 'Back up my farm' to save a safe copy to Files."*

### Settings Separated from Save Slots (`src/core/settingsStore.ts`)
- Stored in `localStorage` (`${STORAGE_PREFIX}:settings:v1`) and mirrored to the IDB `settings` store.
- Contains ONLY preferences: text size, camera sensitivity, invert Y, wash assist, auto-aim, reduced motion, frame-rate mode, audio volumes, backup reminder snooze.
- Restoring a backup or starting a new farm **never** resets accessibility or control settings.

### Versioned Migrations & Golden Saves (`src/core/migrations.ts`)
- Pure, deterministic pipeline: `migrateSave(raw)` validates `schemaVersion`, steps cleanly `v1 → v2 → ... → CURRENT_SCHEMA_VERSION`, fills new defaults without losing existing progress, and rejects unknown future versions gracefully (offering backup export rather than clobbering!).
- **Safe Non-Destructive Upgrade:** When an older save migrates on load, the upgraded record writes into the **next rolling slot**, keeping the original pre-migration slot intact as a fallback.
- **Golden Save Gate:** Every playable milestone (`Stage 1`, `Stage 2`, `Stage 3A`–`3D`, `Stage 4`) commits an immutable golden save JSON fixture under `tests/fixtures/golden-saves/` (including mid-wash masks, planted beds, gadgets, rescued animals, mug swaps). Vitest runs migration + round-trip checksum checks on ALL previous golden saves on every merge.

### Single-File "Back Up My Farm" & "Restore My Farm" (`src/core/backup.ts`)
- Export produces one tidy JSON file named `bramblewick-farm-YYYY-MM-DD.bramblewick.json` containing `{ magic: 'BRAMBLEWICK_BACKUP_V1', channel, exportedAt, schemaVersion, checksum, summary, data }`.
- **iPad Share Sheet:** Uses `navigator.share({ files: [file], title: 'My Bramblewick Farm Backup' })` when `navigator.canShare?.({ files: [file] })` is true, falling back cleanly to Blob `<a download>` on desktop/unsupported browsers.
- **Safe Restore:** Parses, verifies magic + checksum, runs `migrateSave()`, displays a clear preview (date, island %, animals rescued) for one-tap confirmation, then writes into the **next rolling slot** (keeping existing slots intact as fallback!).
- **Gentle Reminder:** Track `savesSinceBackup` & `lastBackupAt` in `meta`. After 12 saves or 7 days (never during washing!), Pip shows a gentle dismissible note in the Cottage Kitchen offering one-tap backup.

---

## 3. iPad Pro 60–120 fps Thermal & Safari WebGL2 Discipline

### Risks
1. ProMotion 120 Hz renders twice the frames of 60 Hz; heavy fragments or high retina DPR (`2.0` at `2388×1668` or `2732×2048`) heats an iPad Pro within 15 minutes and causes sudden thermal throttling.
2. First-time shader compilation causes multi-second freezes in WebKit.
3. Safari GC pauses from per-frame allocations cause micro-stutter.

### Mitigations
- **Adaptive Dynamic DPR + Frame Cap Setting:**
  - Start at `Math.min(window.devicePixelRatio, 1.75)` (visually razor-sharp on iPad Pro while cutting fragment work ~25% vs raw 2.0!).
  - Rolling 30-frame monitor: if average frame time exceeds `1.15×` target budget (`16.6 ms` or `8.3 ms` on 120 Hz) for 2 seconds, step DPR smoothly down by `0.125` (floor `1.15`); step back up gently when frame time stays below `0.75×` budget for 6 seconds.
  - Settings include **Display Pace**: `Smooth (Up to 120 fps)` (default) and `Cool & Cosy (60 fps)` (frame-paced accumulator for long sofa sessions with zero warmth).
- **Zero-Hitch Pre-Warm:** All shared shader variants (`WashableSurfaceMaterial`, `WaterJetMaterial`, `FoamParticleMaterial`, `SkyMaterial`, `CharacterMaterial`) compile during the loading bar via `renderer.compile(warmupScene, camera)` before gameplay begins.
- **Zero Per-Frame Garbage:** All simulation, raycasting, and particle systems use preallocated scratch objects and fixed `Float32Array` typed pools.
- **Instant Background Pause:** On `document.hidden`, cancel `requestAnimationFrame`, suspend WebAudio cleanly, and flush autosave.

---

## 4. Input Architecture: Touch-First, Apple Pencil & Gamepad

### Risks
- iPad Safari steals touch drags for rubber-band scrolling, text selection, or Apple Pencil Scribble.
- Tiny buttons or awkward dual-stick claw grips cause hand fatigue over a 1-hour sofa session.

### Architecture
- **Canvas Lockdown:** Full-viewport canvas with CSS `touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overscroll-behavior: none;`.
- **Touch-First Ergonomics (1-Hour Sofa Comfort):**
  - **Left Thumb Zone (bottom-left 45%):** Floating dynamic virtual thumbstick — spawns wherever the thumb lands (zero reaching!), soft deadzone, gentle auto-walk assist option.
  - **Right Side — Direct Wash & Look:**
    - Hold the large `68×68 pt` ergonomic **Wash** button to spray with gentle magnetic aim-assist onto nearby grime, OR drag directly anywhere on the right viewport to sweep the water nozzle smoothly across surfaces!
    - Quick swipe on upper-right gently orbits camera; single tap on a nearby interactive prop (Tea Table, Garden Bed, Bram, Pip, Workbench) triggers its context action (`≥ 48 pt` floating pill).
- **Apple Pencil Precision Aim (`event.pointerType === 'pen'`):**
  - Explicitly distinguishes `pointerType === 'pen'` from `'touch'` and `'mouse'`.
  - Hover/drag with Apple Pencil projects a crisp, ultra-responsive direct aim reticle under the nib and activates precision spray straight onto the exact spot pointed at — never hijacking camera rotation! Pencil tilt/pressure subtly narrows or widens the water fan for extra delight.
- **Gamepad Support:** Polls `navigator.getGamepads()` cleanly every frame with standard mapping (`LS` move, `RS` camera, `RT` wash, `LT` alt/aim-zoom, `A` interact/hop, `B` swap/back, `LB/RB` cycle gadgets, `Y` Pip Ping, `Start` pause). Touch controls gently fade to 0 opacity while gamepad input is active and reappear on any touch.

---

## 5. iOS Safari WebAudio Lifecycle

### Risk
Safari blocks audio until a user gesture and transitions `AudioContext.state` to `'interrupted'` after screen lock, notifications, or switching apps, leaving audio permanently silent if unhandled.

### Mitigation
- Single `AudioEngine` wrapper creates/resumes `AudioContext` on the very first `pointerdown` / `keydown`.
- Listens to `visibilitychange`, `pageshow`, `focus`, and `pointerdown`: whenever `ctx.state === 'suspended' || ctx.state === 'interrupted'`, calls `ctx.resume()` safely (swallowing rejected promises silently).
- **Procedural Cosy Soundscape:** Lightweight WebAudio synthesis (bandpass-filtered pink/white noise water stream whose resonant filter pitch rises gently with surface cleanliness %, bubbly FM pops, pentatonic marimba/harp spotless chords, warm acoustic plucked loops per region) — **zero** heavy MP3 downloads, crisp latency, original music throughout!

---

## 6. PWA Offline Lifecycle, Subpath Hosting & Almanac Button

### Subpath & Offline Service Worker (`src/sw/`)
- Vite sets `base: './'` so identical built artifacts run seamlessly under `/bramblewick/`, `/bramblewick/preview/`, or localhost without custom HTTP headers.
- `manifest.webmanifest` uses relative `start_url: "./"`, `scope: "./"`, `display: "standalone"`, warm theme colour `#FBF2DC`, and crisp SVG/PNG app icons (distinct badge on Preview icon/title!).
- Service Worker (`src/sw/sw-template.js` emitted as `sw.js` beside `index.html`) registers with `{ scope: './' }`:
  - **Strict Cross-Channel & Origin Cache Isolation:**
    - Cache lookups ALWAYS read strictly from this build's own `CACHE_NAME` via `caches.open(CACHE_NAME).then((c) => c.match(...))` — NEVER origin-wide `caches.match(...)` — so Bramblewick can never read or serve cached entries belonging to other pages or channels on `0x4d44.github.io`.
    - Release SW (`scope: /bramblewick/`, `STORAGE_PREFIX === 'bramblewick'`) explicitly returns without intercepting `${scopePath}preview`, `${scopePath}preview/*`, `${scopePath}rollback`, or `${scopePath}rollback/*`, preventing Release SW from ever hijacking Preview or Rollback navigations under its scope.
    - `/almanac-back.js` is always bypassed untouched.
  - **First Launch Progress Screen:** Client listens to SW install messages reporting real cached-file counts (`cached / total`) and shows a cosy illustrated progress bar (*"Warming up the kettle..."*). Once installed, the game boots and plays **100% offline**!
  - **Background Updates, Next-Launch Activation:** New SW installs into a fresh `${STORAGE_PREFIX}-cache-<buildId>` cache and enters `waiting` state **without** calling `skipWaiting()` mid-session (never disrupts washing!). On the next cold launch, the waiting SW activates automatically and purges ONLY older `${STORAGE_PREFIX}-cache-*` entries.
  - **Download Budget:** Target `< 15 MB` total precache (hard gate `< 100 MB`).

### Browser vs Home Screen Standalone (`/almanac-back.js`)
- Implemented centrally in `src/env.ts` (`isStandaloneMode`, `shouldLoadAlmanacBack`, `initBrowserAlmanac`):
  - Checks `navigator.standalone === true` (iPadOS Safari Home Screen) AND `window.matchMedia('(display-mode: standalone)').matches`.
  - **Browser mode:** Dynamically injects `<script defer src="/almanac-back.js" data-bramblewick-almanac="1">` (idempotent); Bramblewick's CSS reserves `[0, 0, max(124px, 109px + safe-left + 12px), max(54px, 41px + safe-top + 12px)]` with zero overlapping controls.
  - **Home Screen Standalone mode:** `/almanac-back.js` is NOT requested or mounted (and any stale `#almanac-back-host` is removed) — a stray top-left tap can never exit her game.
  - **SW Exclusion:** `src/sw/sw-template.js` explicitly skips `/almanac-back.js` and only caches requests strictly within `./` scope.

---

## 7. Risk Summary Matrix

| Risk | Likelihood | Impact | Automated Verification Gate |
|---|---|---|---|
| Half-washed grime lost on iPad force-quit | High without mitigation | High | Playwright force-quit mid-wash reload test verifying exact clean % & mask pixels restored |
| Save corruption / partial IDB write | Medium | Critical | Unit + Playwright test corrupting newest slot → verifies automatic fallback to slot N-1 + friendly toast |
| Safari `QuotaExceededError` wipes save | Medium | Critical | Mocked QuotaExceeded test verifying existing slots untouched & backup prompt shown |
| Preview build touches Release save or Almanac keys | Medium | Critical | Isolation test asserting `bramblewick-preview*` writes zero `bramblewick*` or foreign keys |
| Schema update breaks player's existing save | High over 5 stages | Critical | Golden save fixture from EVERY stage (`stage1`..`stage5`) migrated in Vitest on every PR |
| Mid-game shader stutter or <60 fps thermal drop | Medium | High | Startup shader pre-warm + draw-call (`≤ 120`) & FPS telemetry check in Playwright |
| Offline relaunch fails on subpath `/bramblewick/` | Medium | High | Playwright offline route-cut test after first SW install verifying full playable boot |
| Almanac pill overlaps HUD or appears in standalone | Medium | Medium | Playwright bounding-box check (`[0,0,109,41]` clear in browser; `#almanac-back-host` absent in standalone) |
