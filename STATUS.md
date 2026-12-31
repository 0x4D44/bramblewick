# Bramblewick — Project Status

**Current stage:** Stage 0 — Foundation, Repository, Hosting & Design Architecture
**Repository:** `https://github.com/0x4D44/bramblewick`
**Live release URL:** `https://0x4d44.github.io/bramblewick/` *(populated at first playable release; no placeholder page)*
**Preview URL:** `https://0x4d44.github.io/bramblewick/preview/` *(updated on every green merge to `main`)*

## Stage Checklist

| Stage | Milestone | Status | Notes |
| --- | --- | --- | --- |
| 0 | Repo, Vite/TS/Three.js/Vitest scaffold, Pages preview, worktrees | In progress | Integrator scaffold landing; awaiting `architect` docs & contracts |
| 0 | Design, Visual Direction, Tech Risks, Stage Plan, `personal.ts`, `core/types.ts` | Pending | Owned by `architect` |
| 0 | Independent Stage 0 audit & playtest review | Pending | Owned by `verifier` and `playtester` |
| 1 | Kitchen Washing Toy (standalone joyful wash feel) | Queued | Starts after Stage 0 PASS |
| 2 | 20-Minute Vertical Slice (Wash > Grow > Tinker > Explore) | Queued | |
| 3 | Regions 1–2 + Gadgets/Crops/Meals/Shrines/Creatures | Queued | |
| 4 | Regions 3–4 + Story Ending + Post-Game | Queued | |
| 5 | Polish, Accessibility, Offline/Save Stress Tests, Almanac Entry & Handover | Queued | |

## Merge-to-`main` Quality Gates

Every merge to `main` must pass `npm run check`:
1. `npm run typecheck` (`tsc --noEmit`)
2. `npm run test` (Vitest unit + save-migration suite)
3. `npm run build:preview` & `npm run build:release` (production builds under `nice -n 19`)
4. `npm run check:size` (well under 100 MB cap; verifies PWA manifest, SW prefix isolation, relative URLs, zero placeholders)
5. `npm run check:playthrough` (automated artifact + playthrough gate)

## Personal Details (`src/data/personal.ts`)

*Awaiting `architect` Stage 0 landing of `src/data/personal.ts`. Once landed, all four defaults will be summarized here for easy editing before release:*
1. Her cup
2. His cup
3. His most infamous cooking disaster
4. What she says when he talks about AI

## Verification Coverage Matrix

| Area | Emulated (WebKit / Chromium iPad Pro) | Real iPad Pro Hardware |
| --- | --- | --- |
| Build, unit tests, storage-prefix isolation | Covered in CI / Vitest | N/A |
| Touch input, viewport (`1194x834` / `834x1194`), WebGL2 | Verified by `verifier` | Pending handover |
| Standalone Home Screen PWA (Almanac pill omitted) | Emulated via display-mode / standalone checks | Pending handover |
| 60–120fps thermal stability & Apple Pencil feel | Emulated baseline only | Pending handover |
| iPad Share Sheet save backup/restore | Emulated download/upload path | Pending handover |
