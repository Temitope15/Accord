// Server-only: public on-chain track records (AccordEscrow.getRecord), cached briefly so a page of cards
// costs one RPC call per wallet at most once a minute. A failed read shows as null, never as an error page.
import { isEscrowDeployed, publicClient } from "@/lib/aevum";
import { ACCORD_ESCROW_ABI } from "@/lib/contracts/abis";
import { ACCORD_ESCROW_ADDRESS } from "@/lib/contracts/config";
import { CURRENCY, isSandboxEnabled } from "@/lib/currency";
import type { TrackRecord } from "@/lib/types";

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: Promise<TrackRecord | null> }>();

type RawRecord = Awaited<ReturnType<typeof readOne>>;
const readOne = (escrow: `0x${string}`, address: string) =>
  publicClient.readContract({ address: escrow, abi: ACCORD_ESCROW_ABI, functionName: "getRecord", args: [address as `0x${string}`] });

/**
 * Jobs, ratings and disputes count across both escrows (tUSD8 and sandbox dollars). Money earned and spent is
 * tUSD8 only, so play money never inflates a real-looking total.
 */
async function read(address: string): Promise<TrackRecord | null> {
  if (!isEscrowDeployed()) return null;
  try {
    const sandbox: Promise<RawRecord | null> = isSandboxEnabled()
      ? readOne(CURRENCY.sandbox.escrow, address).catch(() => null)
      : Promise.resolve(null);
    const [r, s] = await Promise.all([readOne(ACCORD_ESCROW_ADDRESS, address), sandbox]);
    const sum = (k: "jobsCompletedAsFreelancer" | "jobsCompletedAsClient" | "ratingSum" | "ratingCount" | "disputes" | "contractsEnded") =>
      Number(r[k]) + Number(s?.[k] ?? 0);
    const ratingCount = sum("ratingCount");
    return {
      jobsAsFreelancer: sum("jobsCompletedAsFreelancer"),
      jobsAsClient: sum("jobsCompletedAsClient"),
      earned: r.earned.toString(),
      spent: r.spent.toString(),
      rating: ratingCount > 0 ? Math.round((sum("ratingSum") / ratingCount) * 10) / 10 : null,
      ratingCount,
      disputes: sum("disputes"),
      contractsEnded: sum("contractsEnded"),
    };
  } catch {
    return null;
  }
}

export function getRecord(address: string): Promise<TrackRecord | null> {
  const key = address.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = read(key);
  cache.set(key, { at: Date.now(), value });
  // Don't keep a failure for a whole minute.
  void value.then((v) => v === null && cache.delete(key));
  return value;
}

/** Records for many wallets at once (deduplicated). */
export async function getRecords(addresses: string[]): Promise<Map<string, TrackRecord | null>> {
  const unique = [...new Set(addresses.map((a) => a.toLowerCase()))];
  const values = await Promise.all(unique.map(getRecord));
  return new Map(unique.map((a, i) => [a, values[i]]));
}
