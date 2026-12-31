# Changelog

All notable changes to Bramblewick are documented in this file.

## [1.0.2] - 2026-12-31

### Final Climax & 101-Surface Touch-Reachability Fixes
- Fixed `worldCenter` transform across all 15 scene builders to apply `propGroup.matrixWorld` after `updateWorldMatrix(true, false)`, correcting the 4.35m world-center offset on Teapot Peak Final Climax surfaces (`peak:roast_mist_vents`, `peak:roast_royal_shell`, `peak:roast_gravy_core`) for accurate Pip Ping, Wash Assist, and Spotless bursts.
- Fixed Climax cross-mesh occlusion and unreachable downward/overhead `LatheGeometry` UV caps across `peak:roast_royal_shell`, `peak:roast_gravy_core`, `shrine12:kettle_crown`, `shrineThreeKettles`, `shrine6:brass_fogbell`, `kitchen:copper_kettle`, `kitchen:roast_machine`, and all 12 Curio Teacups (keeping static non-washable shells/skirts intact).
- Added automated 101-surface `worldCenter` (`< 0.05m` drift) and true player-camera UV-texel reachability (`>= 96.5%` unobstructed front-facing coverage from player camera heights) regression tests across all 18 zones (`src/world/stage4Polish.test.ts`).
- Published `v1.0.2` live to `https://0x4d44.github.io/bramblewick/`, automatically snapshotting `v1.0.1` into `rollback/` on `gh-pages` (tags `v1.0.0` and `v1.0.1` preserved intact).

## [1.0.1] - 2026-12-31

### Live Touch-Only Verification Fixes
- Fixed buried washable `+Y` top-face geometry on `harbour:cliff_steps` (shrank lower washable step to exposed front tread with static stone plinth under upper step), `orchard:honeybee_pergola` (exposed front tread with static timber base under upper bench), and `kitchen:roast_machine` (removed buried breadmaker top face beneath the copper cauldron) so 100% of washable pixels across all 101 surfaces are cleanly touch-reachable.
- Added automated 101-surface 5-ray self-occlusion regression test across all 18 zones (`src/world/stage4Polish.test.ts`, asserting `< 2%` buried `+Y` area).
- Dismissed non-critical backup/update reminder toasts (`toast-backup-reminder`, `banner-update-ready`) whenever any HUD drawer (Settings, Workbench, Meals, Almanac) opens so top-layer toasts never intercept drawer button taps on portrait or landscape iPad Pro viewports (`src/ui/hud.ts`, `src/ui/hud.test.ts`).
- Published `v1.0.1` live to `https://0x4d44.github.io/bramblewick/`, automatically snapshotting `v1.0.0` into `rollback/` on `gh-pages`.

## [1.0.0] - 2026-12-31

### Release Highlights
- Published **Bramblewick v1.0.0** live at `https://0x4d44.github.io/bramblewick/` (isolated `bramblewick` storage prefix, zero `PREVIEW` badge, offline PWA scoped to `./`, `~1.18 MB` raw / `~0.36 MB` gzipped total first download) alongside the isolated preview sandbox at `https://0x4d44.github.io/bramblewick/preview/`.
- Authored `HANDOVER.md` with iPad Pro Safari Home Screen installation, honest physical-hardware verification checklist, `src/data/personal.ts` customization guide, and release/rollback commands.

### Stage 4 — Polish (Pacing, Balance, Personal Touches, Sound, Performance & Accessibility)
- Verified `src/data/personal.ts` as the single source of truth across all code, data, dialogue, and UI (`endingOverlay.ts` fixed to `PERSONAL_DETAILS.herCup.name`, zero hardcoded mug/disaster/catchphrase duplicates), pinned by automated source-scan & runtime tests (`src/core/fullCampaign.test.ts`).
- Added deterministic 0% → 100% New Game full-campaign economy & pacing test (`src/core/fullCampaign.test.ts`) proving zero Dew/Cog/crop deadlocks across all 101 surfaces, 18 zones, 8 Mk III gadgets, 8 spruce-ups, 12 meals + Honest Soup, 12 shrines, 12 curios, and 16 creatures, plus zero-interruption banter verification.
- Added Alpine Tea-Terrace & Cloud Bakery colliders plus a 3-pass outward restore push-out solver (`src/world/stage1World.ts`) so no restored save can clip inside furniture/props, polished Sunday Roast 2.0 copper flanks with bevelled brass waist collars (0 new shader programs), and added an 18-zone budget + memory/dispose stability sweep (`src/world/stage4Polish.test.ts`).
- Polished Safari touch & accessibility (`touch-action: none` / `-webkit-touch-callout: none` on `.bw-stage`, smooth `pan-y` scrollable drawers, OS `prefers-reduced-motion` fresh-boot default), cleared stale Target Progress pills on zone/Ending transitions, added non-nagging **"Pip's Note"** guidance in the Farm Almanac, and hardened click-free music crossfades during volume adjustments.
- Fixed `stage3d-v6.json` metadata/position, added Golden Save `tests/fixtures/golden-saves/stage4-polished-v6.json`, and upgraded `scripts/check-playthrough.mjs` to verify all 7 golden saves, full campaign economy, and 18-zone stability.
- Stage 4 verified first-shot PASS across WebKit & Chromium iPad Pro emulation (`@verifier`, 101/101 tests, 7 golden saves, all 18 zones `programs: 9`, `drawCalls: 37–92`, ~61 fps) and cosy playtest (`@playtester`), tagged `stage-4`.

### Stage 3D — Region 4: Teapot Peak, 3-Phase Climax, Heartfelt Ending & Post-Ending Play
- Bumped save schema to `v6` (`CURRENT_SAVE_SCHEMA_VERSION = 6`) with lossless multi-hop `v1 -> v6` migration verified against ALL 5 prior golden saves (`stage1-v1.json` through `stage3c-v5.json`), plus added Golden Save `tests/fixtures/golden-saves/stage3d-v6.json`.
- Completed the full Bramblewick island catalog: **18 active zones**, **101 washable surfaces**, **8 gadgets** (`gale_bellows`, `prism_sprayer` Mk I–III + `2×4` roomy tray), **12 crops** (`frost_leek`, `cloud_oat`, `star_rhubarb`), **12 terrible meals + Honest Ending Soup** (`meal_honest_soup`), **12 shrines** (`shrine_four_winds`, `shrine_prism_arch`, `shrine_grand_kettle` + 12-Charm **Gran's Master Shine**), **16 living farm animals** (`Hamish`, `Thistle`, `Heather`, `Larkin` joining the Farmstead Yard at `<= 95` draw calls), **12 Curio Teacups** on the Kitchen Trophy Tea-Shelf, **12 Bram Sticky Notes**, and **8 Farm Spruce-Ups**.
- Built the 3-Phase zero-death **Sunday Roast 2.0** climax on Teapot Peak (`roast_mist_vents`, `roast_royal_shell`, `roast_gravy_core`), the **Heartfelt Ending Kitchen** (unplugged cauldron wearing a blooming daisy planter, steaming Honest Leek & Potato Soup, Bram bringing Her Mint-Green Bee Mug first try), illustrated 3-page **Storybook Ending & Island Keepsake Postcard Credits** (`src/ui/endingOverlay.ts`), seamless **Keep Playing Bramblewick** post-ending mode, original Teapot Peak / Climax / Ending lullaby music & SFX, and Stage 3C polish (`#106`/`#108` dynamic portrait top-HUD clearance, open Farmstead courtyard spawn, Pip confession continuity).
- Upgraded `scripts/check-playthrough.mjs` to verify all 6 golden saves (`stage1-v1.json` through `stage3d-v6.json`) and execute the full 18-zone Climax → Ending → Post-Game playthrough & `v1 -> v6` migration suite.
- Stage 3D (Region 4: Teapot Peak, 3-Phase Climax, Heartfelt Ending & Seamless Post-Ending Play) verified first-shot PASS across WebKit & Chromium iPad Pro emulation (`@verifier`, 9 shader programs, 35–91 draw calls across all 18 zones, ~60.5 fps) and cosy playtest (`@playtester`), tagged `stage-3d`.
- Completed pre-release operational doc audit (`ASSETS_LICENSES.md`, `DECISIONS.md`, `KNOWN_PROBLEMS.md`) ahead of Stage 4 Polish and Stage 5 v1.0 release.

### Stage 3C — Region 3: Mossglass Greenhouse & Briar Woods
- Bumped save schema to `v5` (`CURRENT_SAVE_SCHEMA_VERSION = 5`) with lossless multi-hop `v1 -> v5` migration verified against `stage1-v1.json` through `stage3b-v4.json`, plus added Golden Save `tests/fixtures/golden-saves/stage3c-v5.json`.
- Built Region 3 (`mossglass_greenhouse`) and Shrines 7–9 (`shrine_steamed_glass`, `shrine_whirling_brush`, `shrine_lantern_grove`) with 20 new washable surfaces (79 total across 14 zones), twisted `taffy_vine` shader tendrils, Grand Glasshouse Dome (+6 animated butterflies & 2 exotic beds, 10 beds total), Fern Tea Pavilion, Clockwork Apiary, Canopy Rope-Way shortcut, Gravy-Geyser spring, Crops #7–9 (`sun_ginger`, `glow_chamomile`, `velvet_plum`), Meals #7–9 (`warm_glow`, `luminous_aura`, `critter_charm`), Gadgets #5–6 (`steam_wand`, `whisk_spinner` Mk I–III), Creatures #9–12 (`Biscuit`, `Russet`, `Teacosy`, `Marmalade` — 12 living animals on Farmstead Yard kept `<= 95` draw calls), 9 Curio Teacups on Kitchen Tea-Shelf, 9 batched Golden Kettle Charms (**Gentle Glow** 88% auto-ping perk), 2 botanical Farm Spruce-Ups, Act 2B beats (`greenhouse_pip_confession`, `greenhouse_restored`), responsive 2-row 6–8 Gadget Tray (`#94`), and original botanical woodwind/harp/celesta music & SFX.
- Upgraded `scripts/check-playthrough.mjs` to verify `stage1-v1.json` through `stage3c-v5.json` and run the 14-zone playthrough + `v1 -> v5` migration suite.
- Stage 3C (Region 3: Mossglass Greenhouse & Briar Woods) verified first-shot PASS across WebKit & Chromium iPad Pro emulation (`@verifier`, 9 shader programs, 35–89 draw calls across all 14 zones, ~60.3 fps) and cosy playtest (`@playtester`), tagged `stage-3c`.

### Stage 3B — Region 2: Pebblecove Harbour & Tidepools
- Bumped save schema to `v4` (`CURRENT_SAVE_SCHEMA_VERSION = 4`) with lossless multi-hop `v1 -> v2 -> v3 -> v4` migration verified against `stage1-v1.json`, `stage2-v2.json`, and `stage3a-v3.json`, plus added Golden Save `tests/fixtures/golden-saves/stage3b-v4.json`.
- Built Region 2 (`pebblecove_harbour`) and Shrines 4–6 (`shrine_cracked_shell`, `shrine_harbour_rooftops`, `shrine_singing_bell`) with 19 new washable surfaces (59 total across 10 zones), cracked `baked_crust` shader veins, Striped Boathouse, Tidal Clocktower, Sea-Glass Conservatory (+2 coastal beds), sweeping-beam Lighthouse, Cliff Steps shortcut, Crops #4–6 (`snap_pea`, `puff_kelp`, `salt_fig`), Meals #4–6 (`crisp_pressure`, `feather_hop`, `sparkle_eye`), Gadgets #3–4 (`pressure_lance`, `kettle_hopper` Mk I–III + 1-thumb Hop & umbrella glide), Creatures #5–8 (`Mackerel`, `Pebble`, `Crumpet`, `Salty`) relocating to Farmstead Yard/Pond, 6 Curio Teacups on Kitchen Tea-Shelf, 6 batched Golden Kettle Charms (**Sunny Reservoir** perk), 2 coastal Farm Spruce-Ups, Act 2A story beats (`harbour_notebook_found`, `harbour_restored`), and original coastal concertina/wave music & SFX.
- Included polish fixes: open center-south Kitchen fast-travel spawn (`#83`) and transient info-toast deduplication/auto-clear when opening drawers (`#82`).
- Upgraded `scripts/check-playthrough.mjs` to verify `stage1-v1.json` through `stage3b-v4.json` and run the 10-zone playthrough + `v1 -> v4` migration suite.
- Stage 3B (Region 2: Pebblecove Harbour & Tidepools) verified first-shot PASS across WebKit & Chromium iPad Pro emulation (`@verifier`, 9 shader programs, 35–89 draw calls across all 10 zones, ~60.7 fps) and cosy playtest (`@playtester`), tagged `stage-3b`.

### Stage 3A — Region 1: Sunmallow Orchard & Millstream
- Bumped save schema to `v3` (`CURRENT_SAVE_SCHEMA_VERSION = 3`) with lossless multi-hop `v1 -> v2 -> v3` migration verified against both `stage1-v1.json` and `stage2-v2.json`, plus added Golden Save `tests/fixtures/golden-saves/stage3a-v3.json`.
- Built Region 1 (`sunmallow_orchard`) and Shrines 2–3 (`shrine_foam_bridge`, `shrine_three_kettles`) with 16 new washable surfaces (40 total across 6 zones), Waterwheel Mill, Cider Press, Honeybee Pergola, Old Stone Bridge shortcut, 2 Orchard raised beds (`cloud_mint`), Meal #3 (`meal_mint` / `Dew Magnet`), Mk III upgrades (`brass_nozzle`, `suds_cannon`), 3 Porcelain Curio Teacups synced to the Kitchen Trophy Tea-Shelf, 3 Bram Sticky Notes, Creatures #2–4 (`Dot`, `Bramble`, `Clover`) moving to Farmstead Yard nooks once rescued, 3-Charm Copper Polish passive perk, and Act 1 `orchard_restored` beat.
- Added compact Farm Almanac & Island Map drawer (`src/ui/almanacDrawer.ts`) with 1-tap Pip's Signpost fast travel across unlocked zones, original Sunmallow Orchard & Shrines 2–3 procedural music/SFX, and lower-left direct creature touch wash priority.
- Upgraded `scripts/check-playthrough.mjs` to verify `stage1-v1.json`, `stage2-v2.json`, and `stage3a-v3.json` and execute the Stage 3A 6-zone playthrough & multi-hop migration suite.
- Stage 3A (Region 1: Sunmallow Orchard & Millstream) verified first-shot PASS across WebKit & Chromium iPad Pro emulation (`@verifier`, 9 shader programs, 38–87 draw calls across all 6 zones, ~60.4 fps) and cosy playtest (`@playtester`), tagged `stage-3a`.

### Stage 2 — Vertical Slice (Wash → Grow → Tinker → Explore)
- Bumped save schema to `v2` (`CURRENT_SAVE_SCHEMA_VERSION = 2`) with lossless `v1 -> v2` migration verified directly against `tests/fixtures/golden-saves/stage1-v1.json`, plus added Stage 2 Golden Save `tests/fixtures/golden-saves/stage2-v2.json`.
- Built modular Stage 2 catalogs (`src/data/catalog.ts`, `src/data/farmstead.ts`) and deterministic `GameState` support across 3 zones (`kitchen`, `farmstead_yard`, `shrine_turning_wheel`), 24 total washable surfaces, 4 raised garden beds, 2 crops (`fizzberry`, `honey_turnip`), 2 gadgets (`brass_nozzle`, `suds_cannon` Mk I–II), 2 stacking Terrible Meals (`Bubble Boots`, `Wide Sweep`), Barnaby the Woolly Lamb rescue & petting, 2 Farm Spruce-Ups, and the zero-timer Shrine of the Turning Wheel.
- Built handmade 3D Farmstead Yard & Shrine of the Turning Wheel scenes (`src/world/farmsteadYardScene.ts`, `src/world/shrineTurningWheelScene.ts`), glistened Sticky Glaze shader mode, 3D crop stages, sculpted Gravy Puffball -> Barnaby, Suds Cannon foam particles, and dangling backpack Golden Kettle Charm — keeping compiled shaders `<= 10` and draw calls `<= 95` in every zone.
- Wired seamless Dutch Door / Orchard Gate / Shrine traversal, 1-tap Gadget Tray & Sticky Glaze Smart-Swap pill, Workbench & Terrible Meals drawers, 1-tap Plant/Harvest farming, Barnaby 1-finger touch wash & petting, and crossfading Kitchen / Garden / Shrine procedural music themes.
- Upgraded `scripts/check-playthrough.mjs` to verify both `stage1-v1.json` and `stage2-v2.json` and execute the Stage 2 Wash → Grow → Tinker → Explore automated playthrough & migration suite.
- Fixed Farmstead Yard camera clamping (open south-garden framing, never enters cottage wall/roof), relocated perimeter yard trees outside camera orbit paths for clear Duck Pond & Orchard Gate sightlines, anchored Maren's shoulder/arm joint cleanly, and suppressed stale Kitchen cold-open banter on save restore.
- Stage 2 Vertical Slice verified PASS across WebKit & Chromium iPad Pro emulation (`@verifier`, 8 shader programs, 43–87 draw calls, ~61 fps) and full cosy playtest (`@playtester`), tagged `stage-2`.

### Stage 1 — Filthy Kitchen Washing Toy & Production Save/Offline Core
- Built complete `src/core/` save & simulation engine: strict channel prefixing, FNV-1a checksums, compact 2-bit RLE + Base64 half-washed grime masks, 3-slot atomic IndexedDB rotation with corruption fallback and `QuotaExceededError` preservation, separate `localStorage` settings, single-file `BRAMBLEWICK_BACKUP_V1` export/restore with iPad Share Sheet support, versioned migrations, and Golden Save fixture `tests/fixtures/golden-saves/stage1-v1.json`.
- Built `src/data/kitchen.ts` with 12 distinct washable Farmhouse Kitchen surfaces and warm, non-interrupting Bram & Pip banter pools driven from `src/data/personal.ts`.
- Built `src/render/` and `src/world/` handmade 3D Farmhouse Kitchen diorama: iPad Pro WebGL2 adaptive-DPR renderer, procedural clay/wood/copper/ceramic/cup textures, live `DataTexture` washable gravy-grime shader with scalloped edges, suds frontier, Pip's Ping highlight, and Sparkle Snap shimmer, pooled water-jet/suds/sparkle/steam particles, sculpted Maren, Bram, Pip, and unmistakable Mint-Green Bee Mug vs Tall Striped Tin Tankard animated swap ritual.
- Built `src/input/`, `src/audio/`, `src/ui/`, and `src/gameplay/stage1Controller.ts`: unified Touch + Apple Pencil + Gamepad + desktop controls, 100% original procedural Web Audio spray/foley/chimes/Kitchen loop, storybook HUD with Almanac top-left safe zone, settings/backup/recovery UI, and `mountStage1Game` wired into `src/main.ts`.
- Upgraded `scripts/check-playthrough.mjs` to execute the Stage 1 automated kitchen washing, mid-wash persistence, corruption recovery, and golden-save migration suite on every merge to `main`.
- Resolved Stage 1 visual, performance, and playtest review polish: unified WebGL shaders (`programs: 8`, `drawCalls: 87`), eliminated invisible ghost grime and hidden-overlay grime traps, added direct 1-finger touch-to-wash, unblocked all-slots-corrupt backup restore, and tuned single-pass wash feel.
- Stage 1 verified PASS across WebKit & Chromium iPad Pro emulation (`@verifier`) and cosy playtest sign-off (`@playtester`), tagged `stage-1`.

### Stage 0 — Foundation & Infrastructure
- Created public repository `0x4D44/bramblewick` and enabled GitHub Pages on `gh-pages` with `.nojekyll`.
- Scaffolded Vite + TypeScript + Three.js + Vitest project with `VITE_CHANNEL=preview|release` and relative `./` subpath support.
- Added strict channel storage prefix isolation (`bramblewick-preview` vs `bramblewick`) across runtime config, Web App Manifest, and Service Worker cache prefixing.
- Added browser-only `/almanac-back.js` loading with automatic omission in Home Screen standalone PWA mode.
- Added original procedurally generated PNG app icons (`180x180`, `192x192`, `512x512`).
- Added interactive sunlit teacup-isle Three.js WebGL2 smoke scene for initial preview verification.
- Added atomic `scripts/deploy-pages.mjs` (supporting `--channel preview`, `--channel release` with automatic `rollback/` snapshotting, and `--rollback`), `scripts/check-bundle-size.mjs`, and `scripts/check-playthrough.mjs`.
- Established root operational docs (`STATUS.md`, `DECISIONS.md`, `CHANGELOG.md`, `KNOWN_PROBLEMS.md`, `ASSETS_LICENSES.md`).
- Landed Stage 0 game design (`docs/DESIGN.md`), art bible (`docs/VISUAL_DIRECTION.md`), technical architecture (`docs/TECH_RISKS.md`), stage roadmap (`docs/STAGE_PLAN.md`), editable personal defaults (`src/data/personal.ts`), and shared TypeScript contracts (`src/core/types.ts`, `src/core/contracts.test.ts`).
- Hardened Service Worker cross-channel isolation (`caches.open(CACHE_NAME)` + Release bypass of `/preview/` and `/rollback/` sub-paths) with unit tests (`src/sw/sw-isolation.test.ts`).
- Stage 0 verified PASS (independent WebKit/Chromium iPad Pro audit + cosy playtest sign-off) and tagged `stage-0`.
