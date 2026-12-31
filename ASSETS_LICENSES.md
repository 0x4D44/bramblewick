# Assets & Third-Party Licenses

Every external library, font, sound, shader, and art asset used in Bramblewick is tracked here.
Bramblewick ships **zero third-party binary art, audio, 3D model, or font files** — all visual textures, 3D geometry, shaders, music, sound effects, icons, and writing are 100% original procedural or hand-authored works created for Bramblewick (`0x4D44`).

## Runtime Dependencies

| Package | Version | License | Purpose | Source |
| --- | --- | --- | --- | --- |
| `three` | 0.175.0 | MIT | 3D WebGL2 rendering engine | https://github.com/mrdoob/three.js |

## Build & Test Tooling (Dev Dependencies)

| Package | Version | License | Purpose | Source |
| --- | --- | --- | --- | --- |
| `vite` | 6.4.6 | MIT | Bundler and dev/preview server | https://github.com/vitejs/vite |
| `typescript` | 5.9.3 | Apache-2.0 | Static typechecking | https://github.com/microsoft/TypeScript |
| `vitest` | 3.2.7 | MIT | Unit and save-migration test runner | https://github.com/vitest-dev/vitest |
| `@types/three` | 0.175.0 | MIT | TypeScript definitions for Three.js | https://github.com/three-types/three-ts-types |
| `@types/node` | 22.20.8 | MIT | TypeScript definitions for Node.js tooling | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `jsdom` | 26.1.0 | MIT | DOM test environment for Vitest | https://github.com/jsdom/jsdom |
| `fake-indexeddb` | 6.2.9 | Apache-2.0 | In-memory IndexedDB shim for save/migration tests | https://github.com/dumbmatter/fakeIndexedDB |

## Original Assets & Procedural Systems

| Asset / System | License / Author | Notes |
| --- | --- | --- |
| `public/icons/icon-180.png`, `icon-192.png`, `icon-512.png` | Original (`0x4D44`) | Deterministically generated via `scripts/generate-icons.mjs` (pure Node.js PNG encoder) |
| Procedural Canvas Micro-Textures (`src/render/textures.ts`) | Original (`0x4D44`) | Seeded painted plaster, terracotta tiles, sage wood, copper, ceramic glaze, meadow grass, cobble, and `personal.ts`-driven cup motifs |
| Washable Surface Shaders & Particles (`src/render/washableMaterial.ts`, `src/render/particles.ts`) | Original (`0x4D44`) | Custom GLSL extensions for Roast-Grime, Sticky Glaze, Baked Crust, Taffy-Vines, Royal Crust, suds frontier, Pip's Ping & Sparkle Snap |
| 3D Handmade Toy Worlds, Characters & Animals (`src/world/`) | Original (`0x4D44`) | Procedural Three.js geometry across all 18 zones, Maren, Bram, Pip, all 16 rescued farm animals, all 12 crops & 12 curio teacups |
| Procedural Web Audio Music & SFX (`src/audio/audioEngine.ts`) | Original (`0x4D44`) | 100% Web Audio API synthesis: regional & shrine loops, climax swell, ending lullaby, spray foley, creature voices & UI chimes |
| Storybook UI & Cup/Portrait SVG Icons (`src/ui/`) | Original (`0x4D44`) | Inline original SVG emblems (`src/ui/cupIcons.ts`) and system rounded UI font stack (zero external font downloads) |
| Game Writing, Story & Personal Defaults (`src/data/`) | Original (`0x4D44`) | Public-safe fictional defaults in `src/data/personal.ts`; zero real names or private details |
| Shared Navigation Script `/almanac-back.js` | Original (`0x4D44`) | Hosted at `https://0x4d44.github.io/almanac-back.js`; loaded in browser tabs only and omitted in Home Screen standalone PWA mode |
