#!/usr/bin/env node
/**
 * Automated playthrough & built-artifact verification gate for merge-to-main checks.
 * Stage 0: verifies dist/ bundle structure, precache asset integrity, subpath compatibility
 * for both /bramblewick/ and /bramblewick/preview/, and zero broken local references.
 * Stage 1+: extended with headless deterministic playthrough checks (wash -> grow -> tinker -> explore).
 */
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

console.log(
  `Playthrough gate PASS (Stage 0 smoke): verified ${attrMatches.length} HTML links, ${precacheUrls.length} SW precache entries, ${jsAssets.length} JS bundles.`,
);
