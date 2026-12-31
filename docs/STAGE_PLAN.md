# BRAMBLEWICK — Stage Plan, Module Ownership & Acceptance Gates

> Every stage leaves `main` playable, deploys cleanly to `/bramblewick/preview/`, commits a golden save fixture verified across all future migrations, and passes **both** `@verifier` (technical gates) and `@playtester` (fun, warmth & tactile craft).

---

## 1. Module Ownership & Clean Boundaries

To let builders work in parallel with zero merge collisions, every directory has one clear owner:

| Directory | Owner | Responsibility |
|---|---|---|
| `docs/`, `src/data/`, `src/core/`, `src/sw/` | **`architect`** | Design docs, all game data catalogs (`personal.ts`, regions, gadgets, crops, meals, shrines, creatures, dialogue), save/IndexedDB/backup/migration/settings engine, headless deterministic sim interfaces, offline Service Worker |
| `src/render/`, `src/world/` | **`world-art`** | Three.js renderer, adaptive DPR & thermal guard, handmade procedural textures, `WashableSurfaceMaterial` shader & live mask painter, character/cup/animal/prop meshes, Farmstead & Regions 1–4 3D environments, particles & lighting |
| `src/gameplay/`, `src/input/`, `src/audio/`, `src/ui/` | **`gameplay`** | Player controller, wash/farm/tinker/meal/shrine/creature/tea-swap interactions, Touch + Apple Pencil + Gamepad input, procedural WebAudio & regional music, storybook HUD, Workbench/Kitchen/Almanac/Settings/Backup/Recovery UI |
| `index.html`, `vite.config.ts`, `scripts/`, root ops docs | **`integrator`** | Build/CI/Pages/preview/rollback pipelines, `STATUS.md`, `DECISIONS.md`, `CHANGELOG.md`, `KNOWN_PROBLEMS.md`, `ASSETS_LICENSES.md`, `HANDOVER.md`, merging green PRs to `main` |
| `/Users/md/language/bramblewick-verify/` *(outside repo)* | **`verifier`** | Independent Playwright WebKit/Chromium harness, offline/force-quit/corruption/QuotaExceeded/isolation/FPS/Almanac verification |
| Cosy Playtest Rubric & reviews *(zero code edits)* | **`playtester`** | Sofa-comfort, tactile joy, humour, clarity, handmade art, and pacing sign-off at every stage |

### Shared Contract Rule
All cross-module types live in [`src/core/types.ts`](../src/core/types.ts) and editable personal defaults live in [`src/data/personal.ts`](../src/data/personal.ts). Any contract change is proposed cleanly via `@architect` so `world-art` and `gameplay` never break mid-sprint.

---

## 2. Stage-by-Stage Plan & Exit Criteria

### Stage 0 — Design Doc, Visual Direction, Tech Risks & Plan
**Deliverables:**
- `docs/DESIGN.md`, `docs/VISUAL_DIRECTION.md`, `docs/TECH_RISKS.md`, `docs/STAGE_PLAN.md`
- `src/data/personal.ts` (4 charming public-safe defaults + editing guide) and `src/core/types.ts` (shared TypeScript contracts)
- Repo `0x4D44/bramblewick`, Vite + TS + Three.js + Vitest scaffold, `VITE_CHANNEL=preview|release`, GitHub Pages live at `/bramblewick/preview/`, operational root docs (`STATUS.md`, `DECISIONS.md`, `CHANGELOG.md`, `KNOWN_PROBLEMS.md`, `ASSETS_LICENSES.md`).

**Exit Gates:**
- [ ] `nice -n 19 npm run check`, `build:release`, and `test:migrations` pass cleanly with zero warnings/errors.
- [ ] `@verifier`: Stage 0 architecture audit **PASS** (every mandate item mapped to concrete testable gates; preview Pages live; storage prefixing and standalone Almanac rules verified).
- [ ] `@playtester`: Stage 0 design & tone review **PASS** (tight loop, distinct content catalog, lovable Bram & dry Pip, clear cup contrast, heartfelt ending).

---

### Stage 1 — Washing Toy (Filthy Kitchen, Husband, Robot, Tea)
**Goal:** Deliver a genuinely irresistible standalone 5–10 minute washing toy inside the filthy Farmhouse Kitchen, backed by the complete production save, backup, settings, and offline PWA engine.

**Deliverables:**
- **`architect`:** Complete `src/core/` (`storageConfig.ts`, `maskCodec.ts`, `checksum.ts`, `migrations.ts`, `saveStore.ts` with 3-slot atomic rotation + corruption recovery + QuotaExceeded resilience, `settingsStore.ts`, `backup.ts` with Share Sheet + fallback, `gameState.ts` deterministic headless core) + `src/sw/` (offline precache SW + next-launch update flow + progress screen hooks) + `src/data/kitchen.ts` & opening banter pool + Vitest suite + Golden Save `tests/fixtures/golden-saves/stage1-v1.json`.
- **`world-art`:** Handmade 3D Farmhouse Kitchen diorama (stone walls, terracotta floor, sage Dutch door, copper kettle, stove, sink, cupboards, tea table, workbench corner, steaming **Her Mint-Green Bee Mug** & **His Tall Striped Tin Tankard**), procedural ceramic/wood/copper micro-textures, `WashableSurfaceMaterial` shader with scalloped gravy-grime, suds frontier, wet sheen, Pip's Ping highlight, water jet & sparkle particles, Maren + Bram + Pip toy characters, adaptive DPR & startup shader pre-warm.
- **`gameplay`:** Touch-first controls (floating left thumbstick, direct spray/drag aim, `≥ 48 pt` buttons, top-left Almanac safe zone), Apple Pencil (`pointerType === 'pen'`) precision aim, Gamepad support, live wash-to-96% Sparkle Snap (`90%` with Wash Assist), Pip's "Ping Last Speck" at ≥85%, Tea-Cup Swap ritual with **Proper Cuppa** buff, non-interrupting Bram/Pip speech pills, procedural WebAudio water spray (pitch-rising with clean %) + spotless harp/marimba chord + gentle kitchen loop, Settings / Backup / Restore / Corruption-Recovery UI, friendly first-load progress screen.

**Exit Gates:**
- [ ] Time from launch to first joyful water spray `< 60 s` (zero text wall).
- [ ] **Mid-Wash Persistence:** Half-washing the kitchen stove (~45%) and force-reloading restores the exact grime mask and percentage.
- [ ] **3-Slot Corruption Recovery:** Corrupting newest IndexedDB slot falls back cleanly to previous valid slot with calm toast.
- [ ] **QuotaExceeded & Separate Settings:** Mocked full storage keeps existing slots intact and surfaces Backup prompt; changing settings survives save reset/restore.
- [ ] **Backup/Restore & Prefix Isolation:** Export → wipe → restore round-trips exact mid-wash state; preview uses `bramblewick-preview*` exclusively, touching zero foreign keys.
- [ ] **Offline & Almanac:** Plays 100% offline after first load; Almanac pill clear of `[0,0 109×41]` in browser mode and absent in standalone mode.
- [ ] **Golden Save:** `stage1-v1.json` committed and passing migration tests.
- [ ] `@verifier` PASS (WebKit + Chromium iPad Pro `1194×834` & `834×1194`, zero console errors, draw calls ≤ 120, smooth FPS) + `@playtester` PASS (washing feels irresistible on its own!).

---

### Stage 2 — Vertical Slice (20 Minutes at Final Quality)
**Goal:** Prove the full **Wash → Grow → Tinker → Explore** loop end-to-end at final-game polish: **one field, 2 crops, 2 gadgets, 1 shrine, 1 creature** — a crisp, self-contained 20-minute slice playable from Cold Open through first shrine celebration.

**Deliverables:**
- **`architect`:** Slice data catalogs & dialogue (`farmstead` garden field, 2 crops `fizzberry` & `honey_turnip`, 2 gadgets `brass_nozzle` & `suds_cannon` Mk I–II, 2 Bram Terrible Meals `meal_fizzberry` & `meal_turnip`, 1 shrine `shrine_turning_wheel`, 1 creature `wool_lamb` → Barnaby the Woolly Lamb, Opening + Slice Act beats), schema migration verification + Golden Save `tests/fixtures/golden-saves/stage2-v2.json`.
- **`world-art`:** Cottage exterior, reclaimed Farmstead garden field (raised beds + crop growth stages + duck pond + lamb meadow), Sticky Glaze shader mode, Orchard Gate & *Shrine of the Turning Wheel* puzzle alcove, Gravy Puffball → Barnaby the Woolly Lamb transformation & farm animations.
- **`gameplay`:** Full teach-by-playing opening (Kitchen → Tea Swap → Porch → wash Gravy Puffball into Barnaby → wash raised beds → plant/splash/harvest Fizzberries & Honey-Turnips → Bram's Workbench to fix & upgrade Suds Cannon → Bram's Terrible Meals + 3-minute buffs → clear Sticky Glaze on Orchard Gate → complete *Shrine of the Turning Wheel*).

**Exit Gates:**
- [ ] Complete Wash → Grow → Tinker → Explore 20-minute vertical slice at final visual, audio, and touch quality with zero dead ends or placeholders.
- [ ] Golden Save `stage1-v1.json` migrates cleanly into Stage 2; `stage2-v2.json` committed & verified.
- [ ] `@verifier` PASS + `@playtester` PASS (irresistible loop handoffs, effortless 10-minute stop/resume, charming humour).

---

### Stage 3 — Full Island (One Region at a Time: 3A → 3B → 3C → 3D + Story & Ending)
**Rule:** Build, integrate to `main`, verify (`@verifier` + `@playtester`), and capture a golden save for **each region in order** before starting the next. `main` remains playable and complete at every checkpoint.

#### Stage 3A — Region 1: Sunmallow Orchard & Millstream
- Full Region 1 world (Waterwheel Mill, Cider Press, Honeybee Pergola, Old Stone Bridge shortcut to Farm, 3 Porcelain Curio Teacups, sticky notes).
- Remaining Orchard content: 3rd crop (`cloud_mint`), `meal_mint`, Mk III upgrades for `brass_nozzle` & `suds_cannon`, Shrines 2–3 (`shrine_foam_bridge`, `shrine_three_kettles`), Creatures 2–4 (`speckled_hen`, `hedge_piglet`, `orchard_bunny` living on Farm), Act 1 story beats.
- **Gate:** Golden Save `stage3a.json` + migrations from `stage1`/`stage2` PASS; `@verifier` + `@playtester` PASS.

#### Stage 3B — Region 2: Pebblecove Harbour & Tidepools
- Full Region 2 world (coral/seafoam cottages, Striped Boathouse, Tidal Clocktower, Sea-Glass Conservatory +2 coastal beds, Pebblecove Lighthouse with sweeping beam, Cliff Steps shortcut, Baked Crust shader mode, 3 Curio Teacups).
- Harbour content: Gadgets 3–4 (`pressure_lance`, `kettle_hopper` Mk I–III), Crops 4–6 (`snap_pea`, `puff_kelp`, `salt_fig`), Meals 4–6, Shrines 4–6, Creatures 5–8 (`harbour_seal`, `puffin_chick`, `teacup_crab`, `coastal_otter`), Act 2A story beat (Bram's anniversary dinner notebook in the lighthouse).
- **Gate:** Golden Save `stage3b.json` + all prior migrations PASS; `@verifier` + `@playtester` PASS.

#### Stage 3C — Region 3: Mossglass Greenhouse & Briar Woods
- Full Region 3 world (Grand Glasshouse Dome +2 exotic beds + butterflies, Fern Tea Pavilion, Clockwork Apiary, Canopy Rope-Way shortcut to Orchard & Farm, Taffy-Vines & Gravy-Geysers, 3 Curio Teacups).
- Greenhouse content: Gadgets 5–6 (`steam_wand`, `whisk_spinner` Mk I–III), Crops 7–9 (`sun_ginger`, `glow_chamomile`, `velvet_plum`), Meals 7–9, Shrines 7–9, Creatures 9–12 (`barn_owlet`, `red_squirrel`, `moss_tortoise`, `woodland_fox`), Act 2B story beat (Pip's quiet greenhouse confession).
- **Gate:** Golden Save `stage3c.json` + all prior migrations PASS; `@verifier` + `@playtester` PASS.

#### Stage 3D — Region 4: Teapot Peak, Climax, Ending & Post-Ending Play
- Full Region 4 world (Wool Windmills, Highland Bell-Arch, Alpine Tea-Terrace, Roast-Mist & Layered Royal Crust, Bram's Summit Test Kitchen & **Sunday Roast 2.0** animated cauldron, 3 Curio Teacups).
- Finale content: Gadgets 7–8 (`gale_bellows`, `prism_sprayer` Mk I–III), Crops 10–12 (`frost_leek`, `cloud_oat`, `star_rhubarb`), Meals 10–12 + **Bram's Honest Leek & Potato Soup**, Shrines 10–12, Creatures 13–16 (`highland_calf`, `mountain_goat`, `pine_marten`, `meadow_skylark` — all 16 on the Farm!).
- **Full Story Climax, Ending & Post-Game:** 3-phase joyful zero-death wash-and-tinker climax on Sunday Roast 2.0 → return to sunlit Kitchen where Bram cooks honest plain soup with zero AI and hands Maren **Her Mint-Green Bee Mug** right away → warm postcard credits → seamless **Keep Playing** post-game for 100% island cleanup & Trophy Tea-Shelf completion.
- **Gate:** Full 5–6 hour game playable start-to-post-game with all exact content counts (4 regions + Home, 8 gadgets, 12 crops, 12 terrible meals + honest soup, 12 shrines, 16 farm creatures, 12 curio teacups), zero placeholders/dead ends, Golden Save `stage3d.json` + all prior migrations PASS, `@verifier` + `@playtester` PASS.

---

### Stage 4 — Polish (Pacing, Balance, Sound, Performance, Accessibility, Personal Touches)
**Goal:** Elevate the complete game from feature-complete to genuinely beloved sofa-session perfection.

**Deliverables:**
- **Pacing & Balance:** Tune wash speeds, crop grow times (45–105 s), Brass Cog/Dew economy, shrine pacing (2–4 min each), non-repeating banter pools (never interrupting washing), and 10-minute session satisfaction.
- **Sound & Music:** Original regional acoustic themes, smooth crossfades, crisp foley polish across every gadget, material, creature shake-off, and tea clink, Safari `'interrupted'` recovery check.
- **Performance & Thermals:** 60–120 fps audit on WebKit/Chromium iPad Pro (`1194×834` & `834×1194`), dynamic DPR & `Cool & Cosy (60 fps)` toggle verification, draw calls ≤ 120, zero shader hitches, zero memory leaks across region hops & reloads, bundle size well under 100 MB (target < 15 MB).
- **Accessibility & Comfort:** Full sweep of text scaling (`Normal`/`Large`/`Extra Large`), camera sensitivity, Invert Y, Wash Assist (90% snap + auto-ping), Auto-Aim Spray, Reduced Motion, Touch + Apple Pencil + Gamepad ergonomics, `≥ 48 pt` touch targets, Almanac top-left clearance in browser & omission in standalone.
- **Personal Touches:** Verify `src/data/personal.ts` drives all 3D cup meshes, UI icons, kitchen wall plaque, and AI catchphrase cleanly with zero hardcoded duplicates.
- **Gate:** Golden Save `stage4-polished.json` + full migration matrix PASS (`stage1` through `stage4`), full stress suite (offline reload, force-quit mid-wash, slot corruption recovery, QuotaExceeded, backup/restore, preview/release prefix isolation), `@verifier` PASS + `@playtester` final fun/cosy sign-off.

---

### Stage 5 — Release (`v1.0` Live at `/bramblewick/` + Almanac Entry + Handover)
**Goal:** Ship `v1.0` cleanly to the permanent live address, preserve rollback, list Bramblewick in the 0x4D44 Almanac, and prepare `HANDOVER.md` for the maintainer.

**Deliverables:**
- Publish production `VITE_CHANNEL=release` build (`bramblewick` storage prefix) to `https://0x4d44.github.io/bramblewick/` (preserving rollback snapshot on `gh-pages`), keep `/bramblewick/preview/` cleanly isolated (`bramblewick-preview`).
- Verify live Release URLs (HTTP 200, offline SW, zero placeholders, standalone Home Screen omits `/almanac-back.js`, browser mode loads it with top-left clear).
- Add Bramblewick entry + SVG illustration + shelf placement to `/Users/md/language/0x4d44.github.io` (owned by `integrator`).
- Finalize `STATUS.md`, `CHANGELOG.md`, `ASSETS_LICENSES.md`, `KNOWN_PROBLEMS.md`, and `HANDOVER.md` (explicitly separating WebKit/Chromium emulated checks from final real-iPad smoke checks and linking `src/data/personal.ts`).

**Exit Gates:**
- [ ] Live `/bramblewick/`, `/bramblewick/preview/`, rollback snapshot, and `0x4d44.github.io` Almanac entry all verified GREEN by `@verifier`.
- [ ] Final `@playtester` confirmation on the live release build.
- [ ] `@coordinator` declares Stage 5 complete and publishes `HANDOVER.md` for the maintainer.
