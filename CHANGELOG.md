# Changelog

All notable changes to Bramblewick are documented in this file.

## [Unreleased]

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
