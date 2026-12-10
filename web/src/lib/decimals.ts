// TypeScript utilities for 6-decimal tUSD8 stablecoin (QDay Aevum Chain ID 44005)
// CRITICAL: tUSD8 uses 6 decimals, NEVER 18 (parseEther inflates amounts by 10^12x).

export const TUSD8_DECIMALS = 6;
export const USD8_SCALE = 1_000_000n;
export const TUSD8_PER_ETHER = 6;

/**
 * Parses a human-readable tUSD8 string or number (up to 6 decimal places) into raw bigint units.
 * Uses pure string splitting rather than floating-point multiplication to guarantee exact integer precision.
 */
export function parseTUSD8(value: string | number): bigint {
  const rawStr = (typeof value === "number" ? value.toString() : value).trim();
  if (!/^\d+(\.\d{1,6})?$/.test(rawStr)) {
    throw new Error(
      "Invalid tUSD8 amount: enter a non-negative number with up to 6 decimal places."
    );
  }
  const [whole, frac = ""] = rawStr.split(".");
  const paddedFrac = frac.padEnd(TUSD8_DECIMALS, "0");
  return BigInt(whole) * USD8_SCALE + BigInt(paddedFrac);
}

/**
 * Formats raw on-chain tUSD8 bigint units into a human-readable decimal string.
 * @param raw Raw token units (6 decimals)
 * @param minDecimals Minimum decimal places to show (default 2)
 */
export function formatTUSD8(raw: bigint | number, minDecimals = 2): string {
  const value = typeof raw === "bigint" ? raw : BigInt(Math.trunc(raw));
  const negative = value < 0n;
  const abs = negative ? -value : value;

  const whole = abs / USD8_SCALE;
  const fracRaw = (abs % USD8_SCALE).toString().padStart(TUSD8_DECIMALS, "0");
  const trimmed = fracRaw.replace(/0+$/, "");

  let fracOut = trimmed;
  if (fracOut.length < minDecimals) {
    fracOut = fracRaw.slice(0, minDecimals);
  }

  const sign = negative ? "-" : "";
  return fracOut.length > 0 ? `${sign}${whole}.${fracOut}` : `${sign}${whole}`;
}

export function formatTUSD8Exact(raw: bigint, exactDecimals: number): string {
  return formatTUSD8(raw, exactDecimals);
}

export function isValidTUSD8Amount(value: string | number): boolean {
  try {
    const parsed = parseTUSD8(value);
    return parsed >= 0n && parsed < 1_000_000n * USD8_SCALE;
  } catch {
    return false;
  }
}
