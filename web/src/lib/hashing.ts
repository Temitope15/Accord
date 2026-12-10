import { keccak256, toBytes } from "viem";

/**
 * Deterministically serializes arbitrary JSON-compatible data by sorting object
 * keys lexicographically at every nesting depth and omitting undefined fields.
 */
function normalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : normalizeValue(item)));
  }

  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    const val = record[key];
    if (val !== undefined) {
      sorted[key] = normalizeValue(val);
    }
  }
  return sorted;
}

export function canonicalizeJson(value: unknown): string {
  return JSON.stringify(normalizeValue(value));
}

export function hashCanonicalJson(value: unknown): `0x${string}` {
  return keccak256(toBytes(canonicalizeJson(value)));
}

/**
 * Matches AccordPayeeRegistry.computeIdentityHash(displayName) = keccak256(bytes(displayName)).
 */
export function computePayeeIdentityHash(displayName: string): `0x${string}` {
  return keccak256(toBytes(displayName));
}

export function verifyCanonicalHash(
  value: unknown,
  expectedHash: `0x${string}`
): boolean {
  if (!/^0x[a-fA-F0-9]{64}$/.test(expectedHash)) {
    return false;
  }
  return hashCanonicalJson(value).toLowerCase() === expectedHash.toLowerCase();
}
