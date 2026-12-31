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

### Stage 0 — Design, Visual Bible, Architecture & Live Scaffold
**Deliverables:**
- `docs/DESIGN.md`, `docs/VISUAL_DIRECTION.md`, `docs/TECH_RISKS.md`, `docs/STAGE_PLAN.md`
- `src/data/personal.ts` (4 charming public-safe defaults + editing guide) and `src/core/types.ts` (shared TypeScript contracts)
- Repo `0x4D44/bramblewick`, Vite + TS + Three.js + Vitest scaffold, `VITE_CHANNEL=preview|release`, GitHub Pages live at `/bramblewick/` & `/bramblewick/preview/`, operational root docs (`STATUS.md`, `DECISIONS.md`, `CHANGELOG.md`, `KNOWN_PROBLEMS.md`, `ASSETS_LICENSES.md`).

**Exit Gates:**
- [ ] `nice -n 19 npm run build` and `npm test` pass cleanly with zero warnings/errors.
- [ ] `@verifier`: Stage 0 architecture audit **PASS** (every mandate item mapped to concrete testable gates; Pages live; storage prefixing and standalone Almanac rules defined).
- [ ] `@playtester`: Stage 0 design & tone review **PASS** (tight loop, distinct content catalog, lovable Bram & dry Pip, clear cup contrast, heartfelt ending).

---

### Stage 1 — The Joyful Kitchen Washing Toy + Bulletproof Save & Offline Core
**Goal:** Deliver a genuinely irresistible standalone 5–10 minute washing toy inside the Farmhouse Kitchen, backed by the complete production save, backup, settings, and offline PWA engine.

**Deliverables:**
- **`architect`:** Complete `src/core/` (`storageConfig.ts`, `maskCodec.ts`, `checksum.ts`, `migrations.ts`, `saveStore.ts` with 3-slot atomic rotation + corruption recovery + QuotaExceeded resilience, `settingsStore.ts`, `backup.ts` with Share Sheet + fallback, `gameState.ts` deterministic headless core) + `src/sw/` (offline precache SW + next-launch update flow + progress screen hooks) + `src/data/kitchen.ts` & opening dialogue pool + Vitest unit suite + Golden Save `tests/fixtures/golden-saves/stage1-v1.json`.
- **`world-art`:** Handmade 3D Farmhouse Kitchen diorama (stone walls, terracotta floor, sage Dutch door, copper kettle, stove, sink, cupboards, tea table, workbench corner, steaming **Her Mint-Green Bee Mug** & **His Tall Striped Tin Tankard**), procedural ceramic/wood/copper micro-textures, `WashableSurfaceMaterial` shader with scalloped gravy-grime, suds frontier, wet sheen, Pip's Ping highlight, water jet & sparkle particles, Maren + Bram + Pip toy characters, adaptive DPR & startup shader pre-warm.
- **`gameplay`:** Touch-first controls (floating left thumbstick, direct spray/drag aim, `≥ 48 pt` buttons, top-left Almanac safe zone), Apple Pencil (`pointerType === 'pen'`) precision aim, Gamepad support, live wash-to-96% Sparkle Snap (`90%` with Wash Assist), Pip's "Ping Last Speck" at ≥85%, Tea-Cup Swap ritual with **Proper Cuppa** buff, non-interrupting Bram/Pip speech pills, procedural WebAudio water spray (pitch-rising with clean %) + spotless harp/marimba chord + gentle kitchen loop, Settings / Backup / Restore / Corruption-Recovery UI, friendly first-load progress screen.

**Exit Gates:**
- [ ] Time from launch to first joyful water spray `< 60 s` (zero text wall).
- [ ] **Mid-Wash Persistence:** Half-washing the kitchen stove (~45%), closing/reloading tab restores the exact grime mask and percentage.
- [ ] **3-Slot Corruption Recovery:** Corrupting newest IndexedDB slot falls back cleanly to previous valid slot with calm toast.
- [ ] **QuotaExceeded & Separate Settings:** Mocked full storage keeps existing slots intact and surfaces Backup prompt; changing settings survives save reset/restore.
- [ ] **Backup/Restore & Prefix Isolation:** Export → wipe → restore round-trips exact mid-wash state; preview uses `bramblewick-preview*` exclusively, touching zero foreign keys.
- [ ] **Offline & Almanac:** Plays 100% offline after first load; Almanac pill clear of `[0,0 109×41]` in browser mode and absent in standalone mode.
- [ ] **Golden Save:** `stage1-v1.json` committed and passing migration tests.
- [ ] `@verifier` PASS (WebKit + Chromium iPad Pro `1194×834` & `834×1194`, zero console errors, draw calls ≤ 120, smooth FPS) + `@playtester` PASS (washing feels irresistible on its own!).

---

### Stage 2 — 20-Minute Vertical Slice: Farmstead Exterior + Sunmallow Orchard
**Goal:** Prove the full **Wash → Grow → Tinker → Explore** loop end-to-end in a rich, replayable 20–30 minute vertical slice.

**Deliverables:**
- **`architect`:** Complete data catalogs in `src/data/` for Farmstead + Region 1 (Orchard surfaces, 3 crops `fizzberry`/`honey_turnip`/`cloud_mint`, Gadgets 1–2 `brass_nozzle`/`suds_cannon` Mk I–III, Meals 1–3, Shrines 1–3, Creatures 1–4 `wool_lamb`/`speckled_hen`/`hedge_piglet`/`orchard_bunny`, Act 0–1 story beats & varied banter pools), schema `v2` migration if needed + Golden Save `stage2-v2.json`.
- **`world-art`:** Cottage exterior, 6 Garden Raised Beds + crop growth stages (sprout → leafy → plump ripe), Animal Meadow, full **Region 1: Sunmallow Orchard & Millstream** (Waterwheel Mill, Cider Press, Honeybee Pergola, Old Stone Bridge shortcut), Sticky Glaze shader mode, 3 Orchard Pocket Shrines, 4 Grime Creatures + adorable clean animal forms.
- **`gameplay`:** Full teach-by-playing opening (Kitchen → Tea Swap → Porch → Barnaby Lamb → Raised Beds → Suds Cannon → Orchard Gate), gentle crop planting/splashing/harvesting, Bram's Workbench crafting & upgrading, Bram's Terrible Meals cooking + 3-minute cosy buffs, Grime Creature wash-and-befriend + farm roaming & petting, 3 Orchard Shrines, seamless Farm ↔ Orchard shortcut + Pip Signpost travel.

**Exit Gates:**
- [ ] Complete Wash → Grow → Tinker → Explore loop playable with zero dead ends or placeholders.
- [ ] Golden Save `stage1-v1.json` migrates cleanly into Stage 2; `stage2-v2.json` committed & verified.
- [ ] `@verifier` PASS + `@playtester` PASS (effortless 10-minute stop/resume, charming humour, irresistible loop handoffs).

---

### Stage 3 — Mid-Island Expansion: Pebblecove Harbour & Mossglass Greenhouse
**Goal:** Deliver the middle half of the 5–6 hour journey with distinct visual biomes, 4 inventive new gadgets, deeper story warmth, and physical island-spanning shortcuts.

**Deliverables:**
- **`architect`:** Data tables, dialogue, Act 2 story beats (Bram's anniversary dinner notebook + Pip's greenhouse confession), and deterministic logic for Regions 2 & 3: Gadgets 3–6 (`pressure_lance`, `kettle_hopper`, `steam_wand`, `whisk_spinner` Mk I–III), Crops 4–9, Meals 4–9, Shrines 4–9, Creatures 5–12, Golden Save `stage3-v3.json`.
- **`world-art`:** **Region 2: Pebblecove Harbour & Tidepools** (coral/seafoam cottages, boathouse, tidal clocktower, sea-glass conservatory +2 coastal beds, striped lighthouse with sweeping beam, Baked Crust shader mode, 4 coastal creatures) + **Region 3: Mossglass Greenhouse & Briar Woods** (curved glasshouse dome +2 exotic beds, fern pavilion, clockwork apiary, canopy rope-way shortcut, Taffy-Vines & Gravy-Geysers, 4 woodland creatures) + Shrines 4–9.
- **`gameplay`:** Pressure Lance crust-cracking & crank-spinning, Kettle-Jet Hopper jump & umbrella glide, Sun-Steam Wand vine-melting & geyser-calming, deployable Pip-Beacon Whisk Spinner, all 6 new meals & buffs, 6 new shrines, 8 rescued animals settling into Pond/Greenhouse/Eaves farm nooks, regional WebAudio themes.

**Exit Gates:**
- [ ] Regions 2 & 3 fully connected with working physical shortcuts and zero performance regression (draw calls ≤ 120, smooth 60–120 fps).
- [ ] Golden Saves `stage1-v1.json` & `stage2-v2.json` migrate cleanly; `stage3-v3.json` committed & verified.
- [ ] `@verifier` PASS + `@playtester` PASS (each region feels fresh, every gadget is distinct and silly-useful, shrines stay brisk at 2–4 min).

---

### Stage 4 — Teapot Peak, Climax, Heartfelt Ending & Post-Game
**Goal:** Deliver the complete 5–6 hour game with all 4 regions, all 8 gadgets, all 12 crops/meals/shrines, all 16 farm animals, the **Sunday Roast 2.0** climax, the **Honest Soup + Right Mug** ending, and joyous post-ending play.

**Deliverables:**
- **`architect`:** Complete Region 4 & Finale data (`gale_bellows`, `prism_sprayer`, Crops 10–12 including `frost_leek` & `star_rhubarb`, Meals 10–12 + Honest Ending Soup, Shrines 10–12, Creatures 13–16, Climax & Ending script, Trophy Tea-Shelf & 100% completion tracker), Golden Save `stage4-v4.json`.
- **`world-art`:** **Region 4: Teapot Peak & Cloud Bakery** (heather terraces, wool windmills, bell-arch, alpine tea-terrace, Roast-Mist & Layered Royal Crust, Rainbow Prism Sprayer visual ribbons, **Sunday Roast 2.0** animated copper-cauldron set-piece, 4 highland creatures, Shrines 10–12, Ending Kitchen scene with unplugged cauldron + cast-iron soup pot + Her Cup handed right away).
- **`gameplay`:** Gale-Bellows gust/mist/bubble-sailing, Rainbow Prism Sprayer all-grime sweep, 3-phase joyful zero-death Sunday Roast 2.0 wash-and-tinker climax, Ending cutscene + warm postcard credits + seamless **Keep Playing** post-game transition, Farm Trophy Tea-Shelf & 100% Island Cleanliness celebration.

**Exit Gates:**
- [ ] Full story playable from Cold Open → Ending → Post-Ending 100% mode with zero placeholders, zero dead ends, and all content counts verified (4 regions + Home, 8 gadgets, 12 crops, 12 terrible meals + honest soup, 12 shrines, 16 creatures).
- [ ] Golden Saves `stage1`..`stage3` migrate cleanly; `stage4-v4.json` committed & verified.
- [ ] `@verifier` PASS + `@playtester` PASS (climax is joyous, ending lands warmly and earns its laugh + tear, post-game invites relaxed lingering).

---

### Stage 5 — Polish, Thermal/Perf Sweep, Full Verification & Almanac Launch
**Goal:** Ship a lovingly polished, rock-solid release to `https://0x4d44.github.io/bramblewick/`, preserve rollback, publish the Almanac entry, and hand over `HANDOVER.md`.

**Deliverables:**
- Full thermal & 60–120 fps pass (dynamic DPR verification, zero shader hitches, zero memory leaks across region travel & reload).
- Accessibility & sofa-comfort audit (text scaling `100%`/`120%`/`140%`, camera sensitivity, Wash Assist, Auto-Aim, Reduced Motion, `Cool & Cosy 60fps` toggle, landscape & portrait layout).
- First-download payload check (`< 100 MB`, target `< 15 MB`), zero-placeholder/zero-dead-end sweep, Golden Save `stage5-v5.json` (100% post-ending farm) + full migration matrix test.
- Production release publish + rollback snapshot, Almanac entry in `0x4d44.github.io`, complete `HANDOVER.md` clearly separating verified WebKit/Chromium checks from final real-iPad smoke steps.

**Exit Gates:**
- [ ] Full `@verifier` Sign-Off (every single technical gate GREEN with screenshots & evidence).
- [ ] Full `@playtester` Sign-Off ("Ready to hand to Arthur's wife on her iPad Pro tonight!").
- [ ] Live release URL, preview URL, rollback snapshot, and Almanac entry all verified live.
