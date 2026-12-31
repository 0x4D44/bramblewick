# Bramblewick — Project Status

**Current stage:** Stage 5 — **COMPLETE** (`v1.0.2` Live at `/bramblewick/`, `v1.0.1` snapshotted in `rollback/`, Almanac entry live on `0x4d44.github.io`)
**Repository:** `https://github.com/0x4D44/bramblewick`
**Live release URL:** `https://0x4d44.github.io/bramblewick/` *(v1.0.2 live release — commit `04e9f45`, storage prefix `bramblewick`, zero `PREVIEW` badge)*
**Almanac URL:** `https://0x4d44.github.io/` *(listed under The Games Room & `games` filter, linking to `/bramblewick/`)*
**Preview URL:** `https://0x4d44.github.io/bramblewick/preview/` *(updated on every green merge to `main` — isolated storage prefix `bramblewick-preview`)*
**Rollback Snapshot:** `https://0x4d44.github.io/bramblewick/rollback/` *(auto-archived `v1.0.1` at `cfbc1e7`; immutable tags `v1.0.0`, `v1.0.1`, `v1.0.2` preserved)*

## Stage Checklist

| Stage | Milestone | Status | Notes |
| --- | --- | --- | --- |
| 0 | Repo, Vite/TS/Three.js/Vitest scaffold, Pages preview, worktrees | Complete | Live on `origin/main` & `/preview/` (`stage-0`) |
| 0 | Design doc (`docs/DESIGN.md`), visual direction (`docs/VISUAL_DIRECTION.md`), tech risks (`docs/TECH_RISKS.md`), stage plan (`docs/STAGE_PLAN.md`), `src/data/personal.ts`, `src/core/types.ts` | Complete | Landed on `origin/main` (`stage-0`) |
| 0 | Independent Stage 0 audit (`@verifier`) & playtest review (`@playtester`) | Complete | Both PASS (emulated WebKit/Chromium iPad Pro + full design review) |
| 1 | Washing toy (filthy kitchen, husband, robot, tea) + bulletproof save & offline core | Complete | Both `@verifier` & `@playtester` PASS; tagged `stage-1` (`programs: 8`, `drawCalls: 87`, 0.78 MB raw) |
| 2 | Vertical slice (one field, 2 crops, 2 gadgets, 1 shrine, 1 creature; 20 mins at final quality) | Complete | Both `@verifier` & `@playtester` PASS; tagged `stage-2` (`programs: 8`, `drawCalls: 43–87`, 0.88 MB raw, lossless `v1->v2`) |
| 3 | Full island — one region at a time (3A, 3B, 3C, 3D), each finished & integrated before the next, then full story, ending & post-ending play | Complete | **3A** (`stage-3a`), **3B** (`stage-3b`), **3C** (`stage-3c`), **3D** (`stage-3d`) ALL first-shot PASS (`programs: 9`, `drawCalls: 35–91` across all 18 zones, 101 surfaces, 1.18 MB raw, lossless `v1->v6`) |
| 4 | Polish (pacing, balance, sound, performance, accessibility, personal touches) | Complete | Both `@verifier` & `@playtester` first-shot PASS; tagged `stage-4` (`101/101` tests, 7 golden saves, 0%→100% economy proof) |
| 5 | Release (v1.0 live at `/bramblewick/`, rollback snapshot, Almanac entry in `0x4d44.github.io`, `HANDOVER.md`) | Complete | `v1.0.2` (`04e9f45`) live at `/bramblewick/` (1.18 MB raw / 0.36 MB gzipped, `v1.0.1` in `rollback/`); full live brand-new-save → 3-Phase Climax → Ending touch-only playthrough PASS (WebKit 27.2, `0` errors); Almanac entry added to `0x4d44.github.io`; `HANDOVER.md` complete |

## Merge-to-`main` Quality Gates

Every merge to `main` must pass `npm run check` (plus release build verification):
1. `npm run typecheck` (`tsc --noEmit`)
2. `npm run test` (Vitest unit + contract + save-migration suite)
3. `npm run build:preview` & `npm run build:release` (production builds under `nice -n 19`)
4. `npm run check:size` (well under 100 MB cap; verifies PWA manifest, SW prefix isolation, relative URLs, zero placeholders)
5. `npm run check:playthrough` (automated artifact + playthrough gate)

## Personal Details (`src/data/personal.ts`)

All four personal details live in one easy-to-edit file ([`src/data/personal.ts`](src/data/personal.ts)). Because the repository is public, the current defaults are 100% fictional, warm, family-friendly defaults with zero real names or private details:

1. **Her cup:** **Mint-Green Bee Mug** — stout, cosy pale-mint ceramic mug (`#8ED6B8`) with a wide cream rim, rounded D-handle, and bright painted bumblebee.
2. **His cup:** **Tall Striped Tin Tankard** — tall, narrow navy-and-ochre striped enamel camp mug (`#233D63` / `#E5A23C`, ~1.5x taller and visibly slimmer than hers) with a boxy handle and crooked rocket.
3. **His most infamous cooking disaster:** **The Great Meringue Cloud Incident** — the Tuesday he wired a hairdryer to an electric whisk "for machine-learned stiff peaks" and foamed the hallway ceiling for three days.
4. **What she says when he talks about AI:** **"Put the kettle on, love."** *(variants: `"Right. Kettle's on."`, `"Sounds lovely. Pass the bucket."`)*

## Verification Coverage Matrix

| Area | Emulated (WebKit / Chromium iPad Pro) | Real iPad Pro Hardware |
| --- | --- | --- |
| Build, unit tests, contract tests, storage-prefix isolation | Covered in Vitest & `npm run check` | N/A |
| Touch input, viewport (`1194x834` / `834x1194`), WebGL2 | Verified by `verifier` | Pending handover |
| Standalone Home Screen PWA (Almanac pill omitted) | Emulated via display-mode / standalone checks | Pending handover |
| 60–120fps thermal stability & Apple Pencil feel | Emulated baseline only | Pending handover |
| iPad Share Sheet save backup/restore | Emulated download/upload path | Pending handover |
