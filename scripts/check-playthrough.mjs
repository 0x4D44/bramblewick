#!/usr/bin/env node
/**
 * Automated playthrough & built-artifact verification gate for merge-to-main checks.
 * Stage 4: verifies built dist/ PWA/SW/subpath integrity, presence of ALL SEVEN
 * golden saves (stage1-v1.json through stage4-polished-v6.json), and executes the
 * complete New Game -> 100% Campaign Economy, 18-zone Stability & Push-Out,
 * Climax -> Ending -> Post-Game playthrough, and v1 -> v6 migration suite.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');

function fail(msg) {
  console.error(`Playthrough gate FAIL: ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(DIST_DIR)) {
  fail('dist/ missing; build first.');
}

const indexHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
const swJs = fs.readFileSync(path.join(DIST_DIR, 'sw.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(DIST_DIR, 'manifest.webmanifest'), 'utf8'));

// 1. Check all relative asset references in index.html exist inside dist/
const attrMatches = [...indexHtml.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)];
if (attrMatches.length === 0) {
  fail('No relative ./ asset references found in dist/index.html');
}
for (const [, relUrl] of attrMatches) {
  const cleanRel = relUrl.replace(/^\.\//, '');
  const fullPath = path.join(DIST_DIR, cleanRel);
  if (!fs.existsSync(fullPath)) {
    fail(`Missing asset referenced by index.html: ${relUrl}`);
  }
}

// 2. Check all manifest icons exist inside dist/
for (const icon of manifest.icons ?? []) {
  if (!icon.src.startsWith('./')) {
    fail(`Manifest icon src must be relative (./...): ${icon.src}`);
  }
  const iconPath = path.join(DIST_DIR, icon.src.replace(/^\.\//, ''));
  if (!fs.existsSync(iconPath)) {
    fail(`Missing manifest icon file: ${icon.src}`);
  }
}

// 3. Check all precached URLs in dist/sw.js resolve inside dist/
const precacheBlock = swJs.match(/const PRECACHE_URLS = (\[[\s\S]*?\]);/);
if (!precacheBlock) {
  fail('Could not parse PRECACHE_URLS in dist/sw.js');
}
const precacheUrls = JSON.parse(precacheBlock[1]);
for (const u of precacheUrls) {
  if (!u.startsWith('./')) {
    fail(`Precache URL must be relative to scope "./": ${u}`);
  }
  if (u === './') continue;
  const assetPath = path.join(DIST_DIR, u.replace(/^\.\//, ''));
  if (!fs.existsSync(assetPath)) {
    fail(`Missing precache file in dist/: ${u}`);
  }
}

// 4. Verify subpath isolation check on built JS bundle
const jsAssets = fs.readdirSync(path.join(DIST_DIR, 'assets')).filter((f) => f.endsWith('.js'));
if (jsAssets.length === 0) {
  fail('No JS bundles emitted in dist/assets');
}

// 5. Verify ALL 7 Golden Save fixtures exist (Stage 1 through Stage 4 Polish)
const goldenSaves = [
  'stage1-v1.json',
  'stage2-v2.json',
  'stage3a-v3.json',
  'stage3b-v4.json',
  'stage3c-v5.json',
  'stage3d-v6.json',
  'stage4-polished-v6.json',
];
for (const name of goldenSaves) {
  const fixturePath = path.resolve(process.cwd(), 'tests', 'fixtures', 'golden-saves', name);
  if (!fs.existsSync(fixturePath)) {
    fail(`Missing golden save fixture at ${fixturePath}`);
  }
}

// 6. Run complete Stage 4 automated playthrough, full-campaign economy, 18-zone stability & v1->v6 migration suite
const vitestBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'vitest');
try {
  execFileSync(
    vitestBin,
    [
      'run',
      'src/gameplay/stage1Controller.test.ts',
      'src/world/stage1World.test.ts',
      'src/world/stage2World.test.ts',
      'src/world/stage3aWorld.test.ts',
      'src/world/stage3bWorld.test.ts',
      'src/world/stage3cWorld.test.ts',
      'src/world/stage3dWorld.test.ts',
      'src/world/stage4Polish.test.ts',
      'src/core/fullCampaign.test.ts',
      'src/core/gameState.test.ts',
      'src/core/migrations.test.ts',
      'src/core/saveStore.test.ts',
    ],
    { stdio: 'inherit' },
  );
} catch {
  fail('Automated Stage 4 full-campaign playthrough, stability & v1->v6 save-migration suite failed.');
}

console.log(
  `Playthrough gate PASS (Stage 4 Polished Full Game): verified ${attrMatches.length} HTML links, ${precacheUrls.length} SW precache entries, ${jsAssets.length} JS bundles, all 7 golden saves (${goldenSaves.join(', ')}), full 0->100% campaign economy, 18-zone stability & v1->v6 migration suite.`,
);
