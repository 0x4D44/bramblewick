# Assets & Third-Party Licenses

Every external library, font, sound, shader, and art asset used in Bramblewick is tracked here.
All original game code, procedural shaders, audio, 3D geometry, icons, and writing are original works created for Bramblewick (`0x4D44`).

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

## Original Assets

| Asset | License / Author | Notes |
| --- | --- | --- |
| `public/icons/icon-180.png`, `icon-192.png`, `icon-512.png` | Original (`0x4D44`) | Deterministically generated via `scripts/generate-icons.mjs` |
| Shared navigation script `/almanac-back.js` | Original (`0x4D44`) | Hosted at `https://0x4d44.github.io/almanac-back.js`; loaded in browser tabs only |
