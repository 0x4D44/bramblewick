#!/usr/bin/env node
/**
 * Generates original PNG app icons (180x180 apple-touch-icon, 192x192 & 512x512 PWA icons)
 * for Bramblewick using pure Node.js (zero external image binaries required).
 * Visual motif: warm parchment backdrop, sunlit emerald island hill, terracotta teacup,
 * and sparkling sea-blue water droplet.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function sampleColor(u, v) {
  let r = mix(244, 232, v);
  let g = mix(234, 218, v);
  let b = mix(213, 186, v);

  const sunD = Math.hypot(u - 0.25, v - 0.24);
  const sunGlow = 1 - smoothstep(0.05, 0.36, sunD);
  r = mix(r, 255, sunGlow * 0.6);
  g = mix(g, 238, sunGlow * 0.55);
  b = mix(b, 182, sunGlow * 0.35);

  const seaEdge = 0.68 + 0.015 * Math.sin(u * Math.PI * 3);
  const seaMask = smoothstep(seaEdge - 0.01, seaEdge + 0.01, v);
  r = mix(r, 78, seaMask);
  g = mix(g, 162, seaMask);
  b = mix(b, 178, seaMask);

  const hillDx = (u - 0.5) / 0.42;
  const hillDy = (v - 0.72) / 0.24;
  const hillD = Math.hypot(hillDx, hillDy);
  const hillMask = (1 - smoothstep(0.96, 1.04, hillD)) * (1 - smoothstep(0.76, 0.80, v));
  const hillShade = clamp01(1 - (v - 0.48) * 1.4);
  r = mix(r, mix(59, 98, hillShade), hillMask);
  g = mix(g, mix(107, 158, hillShade), hillMask);
  b = mix(b, mix(89, 106, hillShade), hillMask);

  const saucerD = Math.hypot((u - 0.5) / 0.24, (v - 0.64) / 0.055);
  const saucerMask = 1 - smoothstep(0.92, 1.06, saucerD);
  r = mix(r, 248, saucerMask);
  g = mix(g, 241, saucerMask);
  b = mix(b, 224, saucerMask);

  const hD = Math.hypot((u - 0.665) / 0.075, (v - 0.505) / 0.085);
  const handleMask = (1 - smoothstep(0.85, 1.05, hD)) * smoothstep(0.45, 0.62, hD);
  r = mix(r, 201, handleMask);
  g = mix(g, 106, handleMask);
  b = mix(b, 66, handleMask);

  const cupTop = 0.38;
  const cupBot = 0.63;
  const cupT = clamp01((v - cupTop) / (cupBot - cupTop));
  const halfW = mix(0.175, 0.125, cupT * cupT);
  const inCupX = 1 - smoothstep(halfW - 0.01, halfW + 0.01, Math.abs(u - 0.5));
  const inCupY = smoothstep(cupTop - 0.008, cupTop + 0.008, v) * (1 - smoothstep(cupBot - 0.01, cupBot + 0.01, v));
  const cupMask = inCupX * inCupY;
  const cupHighlight = clamp01(1 - Math.abs(u - 0.43) * 5.5);
  r = mix(r, mix(196, 226, cupHighlight), cupMask);
  g = mix(g, mix(96, 134, cupHighlight), cupMask);
  b = mix(b, mix(60, 88, cupHighlight), cupMask);

  const bandMask = cupMask * smoothstep(0.47, 0.485, v) * (1 - smoothstep(0.53, 0.545, v));
  r = mix(r, 245, bandMask);
  g = mix(g, 232, bandMask);
  b = mix(b, 206, bandMask);

  const dropDx = u - 0.5;
  const dropDy = v - 0.255;
  const dropRadius = 0.072 * (1 + clamp01(dropDy * 6));
  const dropD = Math.hypot(dropDx, dropDy * 0.85) / Math.max(0.02, dropRadius);
  const dropMask = (1 - smoothstep(0.88, 1.05, dropD)) * smoothstep(0.145, 0.17, v);
  const dropSpec = 1 - smoothstep(0.01, 0.032, Math.hypot(u - 0.478, v - 0.245));
  r = mix(r, mix(82, 235, dropSpec), dropMask);
  g = mix(g, mix(184, 250, dropSpec), dropMask);
  b = mix(b, mix(214, 255, dropSpec), dropMask);

  const sx = Math.abs(u - 0.72);
  const sy = Math.abs(v - 0.27);
  const starDist = Math.min(Math.hypot(sx * 4.5, sy), Math.hypot(sx, sy * 4.5));
  const starMask = 1 - smoothstep(0.045, 0.068, starDist);
  r = mix(r, 255, starMask * 0.95);
  g = mix(g, 250, starMask * 0.95);
  b = mix(b, 224, starMask * 0.95);

  return [Math.round(r), Math.round(g), Math.round(b), 255];
}

function generateIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0, sg = 0, sb = 0;
      for (let oy = 0.25; oy <= 0.75; oy += 0.5) {
        for (let ox = 0.25; ox <= 0.75; ox += 0.5) {
          const [r, g, b] = sampleColor((x + ox) / size, (y + oy) / size);
          sr += r;
          sg += g;
          sb += b;
        }
      }
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(sr / 4);
      rgba[idx + 1] = Math.round(sg / 4);
      rgba[idx + 2] = Math.round(sb / 4);
      rgba[idx + 3] = 255;
    }
  }
  const png = encodePng(size, size, rgba);
  const outPath = path.join(OUT_DIR, `icon-${size}.png`);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${png.length} bytes)`);
}

for (const size of [180, 192, 512]) {
  generateIcon(size);
}
