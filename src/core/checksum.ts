/**
 * Deterministic, synchronous, zero-dependency integrity checksum (FNV-1a 64-bit
 * over UTF-8 bytes + byte length) and canonical JSON serialization.
 */

const FNV_OFFSET_BASIS_64 = 0xcbf29ce484222325n;
const FNV_PRIME_64 = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

const utf8Encoder = new TextEncoder();

/**
 * Produces canonical JSON with lexicographically sorted object keys so two
 * structurally identical payloads always serialize to identical bytes.
 */
export function canonicalStringify(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    if (obj[key] !== undefined) {
      sorted[key] = sortKeysDeep(obj[key]);
    }
  }
  return sorted;
}

/**
 * Computes a deterministic checksum string `fnv64v1:<16-hex>:<byteLength>`
 * for a UTF-8 string payload.
 */
export function computeChecksum(payload: string): string {
  const bytes = utf8Encoder.encode(payload);
  let hash = FNV_OFFSET_BASIS_64;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * FNV_PRIME_64) & MASK_64;
  }
  const hex = hash.toString(16).padStart(16, '0');
  return `fnv64v1:${hex}:${bytes.length}`;
}

/**
 * Verifies that `expectedChecksum` matches the computed digest of `payload`.
 */
export function verifyChecksum(payload: string, expectedChecksum: string): boolean {
  if (typeof expectedChecksum !== 'string' || !expectedChecksum.startsWith('fnv64v1:')) {
    return false;
  }
  return computeChecksum(payload) === expectedChecksum;
}
