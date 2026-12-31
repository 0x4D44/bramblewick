import type { HalfWashedMaskSnapshot } from './types';

/**
 * Compact 2-bit quantized RLE + Base64 codec for half-washed grime masks.
 *
 * Byte convention shared with `src/render/washableMaterial.ts`:
 *   - 0   = spotless clean
 *   - 255 = full gravy grime
 *
 * Encoding format (codecVersion = 1):
 *   Each pixel byte is quantized into 2 bits:
 *     0 (<= 42)  -> 0
 *     1 (<= 127) -> 85
 *     2 (<= 212) -> 170
 *     3 (> 212)  -> 255
 *   Consecutive pixels of the same 2-bit level are run-length encoded into
 *   1 byte per run: `(level << 6) | (runLength - 1)` where `runLength` is 1..64.
 *   The RLE byte stream is Base64-encoded for compact JSON/IndexedDB storage.
 */

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPHABET.length; i++) {
  B64_LOOKUP[B64_ALPHABET.charCodeAt(i)] = i;
}

export const DIRTY_PIXEL_THRESHOLD = 42;

export function quantizeByteTo2Bit(byte: number): 0 | 1 | 2 | 3 {
  if (byte <= 42) return 0;
  if (byte <= 127) return 1;
  if (byte <= 212) return 2;
  return 3;
}

export function dequantize2BitToByte(level: number): 0 | 85 | 170 | 255 {
  switch (level & 0x03) {
    case 0:
      return 0;
    case 1:
      return 85;
    case 2:
      return 170;
    default:
      return 255;
  }
}

/**
 * Computes continuous cleanliness ratio in [0..1] from raw grime bytes
 * (0 = spotless clean, 255 = full grime).
 */
export function computeCleanRatio(bytes: Uint8Array): number {
  if (bytes.length === 0) return 1;
  let grimeSum = 0;
  for (let i = 0; i < bytes.length; i++) {
    grimeSum += bytes[i];
  }
  const ratio = 1 - grimeSum / (bytes.length * 255);
  return Math.max(0, Math.min(1, ratio));
}

/**
 * Locates the UV centroid of remaining dirty pixels (byte > DIRTY_PIXEL_THRESHOLD)
 * so Pip's Ping can zip straight to the last stubborn smudge.
 */
export function findDirtiestUv(
  bytes: Uint8Array,
  width: number,
  height: number,
): { u: number; v: number } | null {
  if (bytes.length !== width * height || width <= 0 || height <= 0) {
    return null;
  }
  let weightedX = 0;
  let weightedY = 0;
  let totalWeight = 0;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const val = bytes[rowOffset + x];
      if (val > DIRTY_PIXEL_THRESHOLD) {
        weightedX += (x + 0.5) * val;
        weightedY += (y + 0.5) * val;
        totalWeight += val;
      }
    }
  }

  if (totalWeight === 0) {
    return null;
  }

  return {
    u: Math.max(0, Math.min(1, weightedX / totalWeight / width)),
    v: Math.max(0, Math.min(1, weightedY / totalWeight / height)),
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triple >> 18) & 0x3f];
    out += B64_ALPHABET[(triple >> 12) & 0x3f];
    out += has1 ? B64_ALPHABET[(triple >> 6) & 0x3f] : '=';
    out += has2 ? B64_ALPHABET[triple & 0x3f] : '=';
  }
  return out;
}

export function base64ToBytes(encoded: string): Uint8Array {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length % 4 !== 0) {
    throw new Error('Invalid Base64 mask payload length');
  }
  let pad = 0;
  if (encoded.endsWith('==')) pad = 2;
  else if (encoded.endsWith('=')) pad = 1;

  const outLen = (encoded.length / 4) * 3 - pad;
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < encoded.length; i += 4) {
    const c0 = decodeB64Char(encoded.charCodeAt(i));
    const c1 = decodeB64Char(encoded.charCodeAt(i + 1));
    const isPad2 = encoded.charCodeAt(i + 2) === 61;
    const isPad3 = encoded.charCodeAt(i + 3) === 61;
    const c2 = isPad2 ? 0 : decodeB64Char(encoded.charCodeAt(i + 2));
    const c3 = isPad3 ? 0 : decodeB64Char(encoded.charCodeAt(i + 3));

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triple & 0xff;
  }
  return out;
}

function decodeB64Char(code: number): number {
  if (code < 0 || code >= 128 || B64_LOOKUP[code] === -1) {
    throw new Error(`Invalid Base64 character code: ${code}`);
  }
  return B64_LOOKUP[code];
}

export function encodeHalfWashedMask(
  surfaceId: string,
  width: 32 | 64 | 128,
  height: 32 | 64 | 128,
  bytes: Uint8Array,
): HalfWashedMaskSnapshot {
  const expectedPixels = width * height;
  if (bytes.length !== expectedPixels) {
    throw new Error(
      `Mask byte length mismatch for ${surfaceId}: expected ${expectedPixels}, got ${bytes.length}`,
    );
  }

  const runs: number[] = [];
  let i = 0;
  while (i < expectedPixels) {
    const level = quantizeByteTo2Bit(bytes[i]);
    let runLen = 1;
    while (
      i + runLen < expectedPixels &&
      runLen < 64 &&
      quantizeByteTo2Bit(bytes[i + runLen]) === level
    ) {
      runLen++;
    }
    runs.push((level << 6) | (runLen - 1));
    i += runLen;
  }

  const rleBytes = new Uint8Array(runs);
  return {
    surfaceId,
    width,
    height,
    codecVersion: 1,
    encodedMask: bytesToBase64(rleBytes),
    cleanRatio: Number(computeCleanRatio(bytes).toFixed(4)),
  };
}

export function decodeHalfWashedMask(snapshot: HalfWashedMaskSnapshot): Uint8Array {
  if (snapshot.codecVersion !== 1) {
    throw new Error(`Unsupported mask codecVersion: ${String(snapshot.codecVersion)}`);
  }
  const expectedPixels = snapshot.width * snapshot.height;
  if (
    (snapshot.width !== 32 && snapshot.width !== 64 && snapshot.width !== 128) ||
    (snapshot.height !== 32 && snapshot.height !== 64 && snapshot.height !== 128)
  ) {
    throw new Error(`Invalid mask dimensions: ${snapshot.width}x${snapshot.height}`);
  }

  const rleBytes = base64ToBytes(snapshot.encodedMask);
  const out = new Uint8Array(expectedPixels);
  let cursor = 0;

  for (let i = 0; i < rleBytes.length; i++) {
    const token = rleBytes[i];
    const level = (token >> 6) & 0x03;
    const runLen = (token & 0x3f) + 1;
    const byteVal = dequantize2BitToByte(level);

    if (cursor + runLen > expectedPixels) {
      throw new Error(`Corrupt RLE mask overflow for ${snapshot.surfaceId}`);
    }
    out.fill(byteVal, cursor, cursor + runLen);
    cursor += runLen;
  }

  if (cursor !== expectedPixels) {
    throw new Error(
      `Corrupt RLE mask underflow for ${snapshot.surfaceId}: decoded ${cursor}/${expectedPixels}`,
    );
  }

  return out;
}
