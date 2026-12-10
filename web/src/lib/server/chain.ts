// Server-only: reads from AccordEscrow and verified transaction receipts. The chain is the source of truth for
// money and statuses; nothing here trusts what the browser says happened.
import { parseEventLogs, type TransactionReceipt } from "viem";
import { publicClient } from "@/lib/aevum";
import { ACCORD_ESCROW_ABI, ACCORD_PAYEE_REGISTRY_ABI } from "@/lib/contracts/abis";
import { ACCORD_ESCROW_ADDRESS, PAYEE_REGISTRY_ADDRESS } from "@/lib/contracts/config";
import { CURRENCY, type Currency, currencyOfEscrow, fromContractKey } from "@/lib/currency";
import { HttpError } from "@/lib/server/http";
import type { ContractStatus, EscrowWindows, MilestoneStatus } from "@/lib/types";

export const CONTRACT_STATUS: (ContractStatus | "none")[] = [
  "none",
  "offered",
  "active",
  "completed",
  "declined",
  "withdrawn",
  "ended",
];
export const MILESTONE_STATUS: MilestoneStatus[] = [
  "in_progress",
  "submitted",
  "changes_requested",
  "paid",
  "disputed",
  "in_arbitration",
  "resolved",
  "refunded",
];

export interface ChainDispute {
  openedAt: number;
  arbitrationAt: number;
  offerBy: string | null;
  offerToFreelancer: bigint;
  offerNonce: number;
  reasonHash: string;
}

export interface ChainMilestone {
  dispute: ChainDispute | null;
  amount: bigint;
  dueDate: number;
  submittedAt: number;
  submissionHash: string;
  revisions: number;
  status: MilestoneStatus;
}

export interface ChainContract {
  /** The app's contract key (see contractKey); chainId is the id inside its escrow. */
  id: number;
  chainId: number;
  currency: Currency;
  client: string;
  freelancer: string;
  jobIdHash: string;
  termsHash: string;
  total: bigint;
  paid: bigint;
  refunded: bigint;
  hiredAt: number;
  acceptedAt: number;
  windows: EscrowWindows;
  status: ContractStatus | "none";
  milestones: ChainMilestone[];
}

const TTL_MS = 4_000;
const cache = new Map<number, { at: number; value: Promise<ChainContract> }>();
/** Per contract, the newest block a verified tx touched it in. Reads never come from a node behind that. */
const minBlock = new Map<number, bigint>();

/** Remember that `id` changed in `block`, and drop any cached state from before it. */
export function touched(id: number, block: bigint) {
  if (block > (minBlock.get(id) ?? 0n)) minBlock.set(id, block);
  cache.delete(id);
}

async function readFresh(id: number): Promise<ChainContract> {
  const { currency, chainId } = fromContractKey(id);
  const base = { address: CURRENCY[currency].escrow, abi: ACCORD_ESCROW_ABI } as const;
  const min = minBlock.get(id) ?? 0n;
  // Aevum's RPC is load-balanced: pin both reads to one block that is at least `min`, retrying while the
  // node we reach is behind (a node without that block errors, and we try again).
  const until = Date.now() + 12_000;
  for (;;) {
    try {
      const blockNumber = await publicClient.getBlockNumber({ cacheTime: 0 });
      if (blockNumber >= min) {
        const [job, ms] = await Promise.all([
          publicClient.readContract({ ...base, functionName: "getJob", args: [BigInt(chainId)], blockNumber }),
          publicClient.readContract({ ...base, functionName: "getMilestones", args: [BigInt(chainId)], blockNumber }),
        ]);
        // Dispute details only for milestones that have (or had) a dispute, read at the same block.
        const disputes = await Promise.all(
          ms.map((m, i) =>
            DISPUTE_STATES.has(MILESTONE_STATUS[m.status])
              ? publicClient.readContract({ ...base, functionName: "getDispute", args: [BigInt(chainId), i], blockNumber })
              : Promise.resolve(null)
          )
        );
        return toChainContract(id, job, ms, disputes);
      }
    } catch (err) {
      if (Date.now() > until) throw err;
    }
    if (Date.now() > until) throw new HttpError(503, "The network is slow to update. Please refresh in a moment.");
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const DISPUTE_STATES = new Set<MilestoneStatus>(["disputed", "in_arbitration", "resolved"]);
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

type RawDispute = Awaited<ReturnType<typeof readDisputeAbi>>;
type RawJob = Awaited<ReturnType<typeof readJobAbi>>;
type RawMilestones = Awaited<ReturnType<typeof readMilestonesAbi>>;
// Type helpers only (never called): give the raw struct types viem infers from the ABI.
const readJobAbi = () => publicClient.readContract({ address: ACCORD_ESCROW_ADDRESS, abi: ACCORD_ESCROW_ABI, functionName: "getJob", args: [0n] });
const readMilestonesAbi = () => publicClient.readContract({ address: ACCORD_ESCROW_ADDRESS, abi: ACCORD_ESCROW_ABI, functionName: "getMilestones", args: [0n] });

const readDisputeAbi = () => publicClient.readContract({ address: ACCORD_ESCROW_ADDRESS, abi: ACCORD_ESCROW_ABI, functionName: "getDispute", args: [0n, 0] });

function toChainContract(id: number, job: RawJob, ms: RawMilestones, disputes: (RawDispute | null)[]): ChainContract {
  return {
    id,
    ...fromContractKey(id),
    client: job.client.toLowerCase(),
    freelancer: job.freelancer.toLowerCase(),
    jobIdHash: job.jobId.toLowerCase(),
    termsHash: job.termsHash.toLowerCase(),
    total: job.totalAmount,
    paid: job.paidOut,
    refunded: job.refunded,
    hiredAt: Number(job.hiredAt),
    acceptedAt: Number(job.acceptedAt),
    windows: {
      review: Number(job.windows.review),
      negotiation: Number(job.windows.negotiation),
      arbitration: Number(job.windows.arbitration),
      endNotice: Number(job.windows.endNotice),
    },
    status: CONTRACT_STATUS[job.status] ?? "none",
    milestones: ms.map((m, i) => ({
      dispute: disputes[i]
        ? {
            openedAt: Number(disputes[i]!.openedAt),
            arbitrationAt: Number(disputes[i]!.arbitrationAt),
            offerBy: disputes[i]!.offerBy === ZERO_ADDRESS ? null : disputes[i]!.offerBy.toLowerCase(),
            offerToFreelancer: disputes[i]!.offerToFreelancer,
            offerNonce: Number(disputes[i]!.offerNonce),
            reasonHash: disputes[i]!.reasonHash.toLowerCase(),
          }
        : null,
      amount: m.amount,
      dueDate: Number(m.dueDate),
      submittedAt: Number(m.submittedAt),
      submissionHash: m.submissionHash.toLowerCase(),
      revisions: Number(m.revisions),
      status: MILESTONE_STATUS[m.status],
    })),
  };
}

/** A contract's on-chain state, cached for a few seconds so lists and dashboards stay fast. */
export function readEscrowContract(id: number, { fresh = false } = {}): Promise<ChainContract> {
  const hit = cache.get(id);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = readFresh(id);
  cache.set(id, { at: Date.now(), value });
  void value.catch(() => cache.delete(id));
  return value;
}

/** The verified name a wallet registered on-chain, or null. */
export async function verifiedName(address: string): Promise<string | null> {
  const r = await publicClient.readContract({
    address: PAYEE_REGISTRY_ADDRESS,
    abi: ACCORD_PAYEE_REGISTRY_ABI,
    functionName: "getPayee",
    args: [address as `0x${string}`],
  });
  return r.exists ? r.displayName : null;
}

export const isTxHash = (v: unknown): v is `0x${string}` => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);

/**
 * A successful receipt for a tx sent to the escrow. The browser calls us right after its wallet saw the receipt,
 * but Aevum's RPC is load-balanced and the node we reach can lag several seconds behind, so keep asking for
 * up to ~15 s (serverless functions here allow 26 s).
 */
export async function escrowReceipt(txHash: string): Promise<TransactionReceipt & { currency: Currency }> {
  if (!isTxHash(txHash)) throw new HttpError(400, "Invalid transaction hash.");
  const until = Date.now() + 15_000;
  let receipt: TransactionReceipt | null = null;
  while (!receipt) {
    receipt = await publicClient.getTransactionReceipt({ hash: txHash }).catch(() => null);
    if (receipt || Date.now() > until) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!receipt) throw new HttpError(404, "We couldn't find that transaction yet. Please try again in a moment.");
  if (receipt.status !== "success") throw new HttpError(422, "That transaction failed on-chain.");
  const currency = currencyOfEscrow(receipt.to ?? "");
  if (!currency) throw new HttpError(422, "That transaction wasn't sent to an Accord escrow.");
  return { ...receipt, currency };
}

/** Escrow events in a receipt (logs emitted by any other contract are ignored). */
export function escrowEvents(receipt: TransactionReceipt & { currency: Currency }) {
  const escrow = CURRENCY[receipt.currency].escrow.toLowerCase();
  return parseEventLogs({
    abi: ACCORD_ESCROW_ABI,
    logs: receipt.logs.filter((l) => l.address.toLowerCase() === escrow),
  });
}

/** Escrow windows used for new hires. `ESCROW_WINDOWS=demo` makes them minutes, for live demos. */
export function hireWindows(): EscrowWindows {
  // "fast": the contract's 1-minute minimum, for automated tests only.
  if (process.env.ESCROW_WINDOWS === "fast") return { review: 60, negotiation: 60, arbitration: 60, endNotice: 60 };
  if (process.env.ESCROW_WINDOWS === "demo") {
    return { review: 600, negotiation: 300, arbitration: 600, endNotice: 300 };
  }
  const day = 86_400;
  return { review: 7 * day, negotiation: 3 * day, arbitration: 7 * day, endNotice: 3 * day };
}

const arbitratorCache = new Map<string, { at: number; value: Promise<boolean> }>();

/** Whether `address` is an Accord arbitrator on the escrow for `currency` (cached for a minute). */
export function isArbitratorOn(currency: Currency, address: string): Promise<boolean> {
  const key = `${currency}:${address.toLowerCase()}`;
  const hit = arbitratorCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const escrow = CURRENCY[currency].escrow;
  const value =
    escrow.toLowerCase() === ZERO_ADDRESS
      ? Promise.resolve(false)
      : publicClient
          .readContract({ address: escrow, abi: ACCORD_ESCROW_ABI, functionName: "isArbitrator", args: [address as `0x${string}`] })
          .catch(() => {
            arbitratorCache.delete(key);
            return false;
          });
  arbitratorCache.set(key, { at: Date.now(), value });
  return value;
}
