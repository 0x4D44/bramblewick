#!/usr/bin/env node
/**
 * Verifies dist/ stays well under the 100 MB first-download cap, has valid relative PWA
 * artifacts (manifest.webmanifest + sw.js), preserves storage-prefix isolation, and
 * contains zero placeholder/coming-soon copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const HARD_LIMIT_BYTES = 80 * 1024 * 1024; // 80 MB raw hard cap (< 100 MB mandate)
const WARN_BYTES = 50 * 1024 * 1024;

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, acc);
    } else {
      acc.push(full);
    }
  }
  return acc;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error(`FAIL: dist directory missing at ${DIST_DIR}. Run npm run build first.`);
  process.exit(1);
}

const files = walk(DIST_DIR);
let totalRaw = 0;
let totalGzip = 0;

for (const file of files) {
  const buf = fs.readFileSync(file);
  totalRaw += buf.length;
  totalGzip += zlib.gzipSync(buf).length;
}

const requiredFiles = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

for (const rel of requiredFiles) {
  if (!fs.existsSync(path.join(DIST_DIR, rel))) {
    console.error(`FAIL: required dist artifact missing: ${rel}`);
    process.exit(1);
  }
}

// Verify manifest scoping
const manifest = JSON.parse(fs.readFileSync(path.join(DIST_DIR, 'manifest.webmanifest'), 'utf8'));
if (manifest.scope !== './' || manifest.start_url !== './') {
  console.error(`FAIL: manifest scope/start_url must be "./" (got scope=${manifest.scope}, start_url=${manifest.start_url})`);
  process.exit(1);
}

// Verify index.html channel metadata, relative URLs, and zero forbidden placeholders
const indexHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
const channelMatch = indexHtml.match(/<meta\s+name="bramblewick-channel"\s+content="(preview|release)"/i);
const prefixMatch = indexHtml.match(/<meta\s+name="bramblewick-storage-prefix"\s+content="(bramblewick(?:-preview)?)"/i);
if (!channelMatch || !prefixMatch) {
  console.error('FAIL: index.html missing bramblewick-channel or bramblewick-storage-prefix meta tags.');
  process.exit(1);
}

const channel = channelMatch[1];
const expectedPrefix = channel === 'release' ? 'bramblewick' : 'bramblewick-preview';
if (prefixMatch[1] !== expectedPrefix) {
  console.error(`FAIL: channel=${channel} expects storage prefix ${expectedPrefix}, got ${prefixMatch[1]}`);
  process.exit(1);
}

if (/\b(src|href)="\/assets\//.test(indexHtml)) {
  console.error('FAIL: index.html contains absolute /assets/ paths; must be relative ./assets/ for /bramblewick/ & /bramblewick/preview/.');
  process.exit(1);
}

if (/coming soon|placeholder/i.test(indexHtml)) {
  console.error('FAIL: forbidden placeholder or "coming soon" text found in dist/index.html.');
  process.exit(1);
}

// Verify sw.js contains the matching prefix and no unreplaced tokens
const swText = fs.readFileSync(path.join(DIST_DIR, 'sw.js'), 'utf8');
if (swText.includes('__STORAGE_PREFIX__') || swText.includes('__BUILD_ID__') || swText.includes('__PRECACHE_URLS__')) {
  console.error('FAIL: dist/sw.js contains unreplaced template placeholders.');
  process.exit(1);
}
if (!swText.includes(`'${expectedPrefix}'`)) {
  console.error(`FAIL: dist/sw.js does not isolate caches with prefix '${expectedPrefix}'.`);
  process.exit(1);
}
if (!swText.includes('caches.open(CACHE_NAME)')) {
  console.error('FAIL: dist/sw.js must read/write strictly through caches.open(CACHE_NAME).');
  process.exit(1);
}
if (/\bcaches\.match\s*\(/.test(swText)) {
  console.error('FAIL: dist/sw.js contains origin-wide caches.match(); must scope reads to CACHE_NAME.');
  process.exit(1);
}

// Ensure dev-only /almanac-back.js shim was NOT emitted into dist/
if (fs.existsSync(path.join(DIST_DIR, 'almanac-back.js'))) {
  console.error('FAIL: dist/almanac-back.js must not exist; GitHub Pages serves the shared root /almanac-back.js.');
  process.exit(1);
}

const rawMB = (totalRaw / (1024 * 1024)).toFixed(2);
const gzipMB = (totalGzip / (1024 * 1024)).toFixed(2);
console.log(`Bundle check PASS [${channel} / ${expectedPrefix}]: ${files.length} files, ${rawMB} MB raw (${gzipMB} MB gzipped)`);

if (totalRaw > HARD_LIMIT_BYTES) {
  console.error(`FAIL: bundle raw size ${rawMB} MB exceeds hard gate (${HARD_LIMIT_BYTES / (1024 * 1024)} MB).`);
  process.exit(1);
}
if (totalRaw > WARN_BYTES) {
  console.warn(`WARN: bundle raw size ${rawMB} MB exceeds 50 MB soft warning threshold.`);
}
