"use client";

// Wallet transactions for the escrow, with the three stages every wallet action shows:
// Confirm in your wallet → Processing on QDay Aevum → Done ✔.
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useCallback, useState } from "react";
import type { Abi } from "viem";
import { useAccount, useSwitchChain, useWriteContract } from "wagmi";
import { useAuth } from "@/components/AuthProvider";
import { api } from "@/components/jobs/parts";
import { explorerTxUrl, publicClient } from "@/lib/aevum";
import { AEVUM_CHAIN_ID } from "@/lib/contracts/config";
import { formatContractError } from "@/lib/errors";
import type { HireTerms } from "@/lib/types";

export type Stage = "idle" | "wallet" | "chain" | "saving" | "done";

/** An error whose message is already plain English (from our API or our own checks). */
class PlainError extends Error {}

export function useWalletTx() {
  const auth = useAuth();
  const account = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const { openConnectModal } = useConnectModal();
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  /** Sends one contract call and waits until it's confirmed. Returns the tx hash. */
  const send = useCallback(
    async (req: { address: `0x${string}`; abi: Abi; functionName: string; args: readonly unknown[] }) => {
      if (!account.address) {
        openConnectModal?.();
        throw new PlainError("Connect your wallet, then try again.");
      }
      if (account.address.toLowerCase() !== auth.address) {
        throw new PlainError("Your wallet is on a different account from the one you signed in with. Switch back and try again.");
      }
      if (account.chainId !== AEVUM_CHAIN_ID) await switchChainAsync({ chainId: AEVUM_CHAIN_ID });
      setStage("wallet");
      const hash = await writeContractAsync({ ...req, chainId: AEVUM_CHAIN_ID } as Parameters<typeof writeContractAsync>[0]);
      setTxHash(hash);
      setStage("chain");
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new PlainError("The transaction failed on-chain. Nothing was changed.");
      return hash;
    },
    [account.address, account.chainId, auth.address, openConnectModal, switchChainAsync, writeContractAsync]
  );

  /** Runs a whole action; any failure becomes one plain sentence and the stages reset. */
  const run = useCallback(async (fn: () => Promise<void>) => {
    setError(null);
    setTxHash(null);
    try {
      await fn();
      setStage("done");
      return true;
    } catch (err) {
      setStage("idle");
      const status = (err as { status?: number }).status;
      setError(err instanceof PlainError || status ? (err as Error).message : formatContractError(err));
      return false;
    }
  }, []);

  const reset = useCallback(() => {
    setStage("idle");
    setError(null);
    setTxHash(null);
  }, []);

  return { send, run, stage, setStage, error, txHash, reset, busy: stage === "wallet" || stage === "chain" || stage === "saving" };
}

const STAGES: { key: Stage; label: string }[] = [
  { key: "wallet", label: "Confirm in your wallet" },
  { key: "chain", label: "Processing on QDay Aevum" },
  { key: "done", label: "Done" },
];
const ORDER: Stage[] = ["idle", "wallet", "chain", "saving", "done"];

export function TxStages({ stage, txHash }: { stage: Stage; txHash: string | null }) {
  if (stage === "idle") return null;
  const at = ORDER.indexOf(stage);
  return (
    <div className="ct-stages" role="status" aria-live="polite">
      {STAGES.map((s) => {
        const i = ORDER.indexOf(s.key);
        const state = at > i || stage === "done" ? "is-done" : at === i || (s.key === "chain" && stage === "saving") ? "is-now" : "";
        return (
          <span key={s.key} className={`ct-stage ${state}`}>
            <i aria-hidden="true">{state === "is-done" ? "✔" : ""}</i>
            {s.label}
          </span>
        );
      })}
      {txHash && (
        <a href={explorerTxUrl(txHash)} target="_blank" rel="noopener noreferrer" className="ct-txlink">
          View transaction ↗
        </a>
      )}
    </div>
  );
}

/** Tells our API about a confirmed tx so the other side is notified. Retries while the network catches up. */
export async function syncTx(contractId: number, txHash: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api(`/api/contracts/${contractId}/sync`, { method: "POST", body: JSON.stringify({ txHash }) });
    } catch (err) {
      if ((err as { status?: number }).status !== 404 || attempt >= 2) throw err;
    }
  }
}

// ---- Hires that were paid but not yet recorded (tab closed, network blip) ----

const PENDING_KEY = "accord.pendingHires";
type Pending = { txHash: string; terms: HireTerms };

export function savePendingHire(p: Pending) {
  const all = readPending().filter((x) => x.txHash !== p.txHash);
  localStorage.setItem(PENDING_KEY, JSON.stringify([...all, p]));
}
function readPending(): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]") as Pending[];
  } catch {
    return [];
  }
}
function dropPending(txHash: string) {
  localStorage.setItem(PENDING_KEY, JSON.stringify(readPending().filter((x) => x.txHash !== txHash)));
}

/** Records a paid hire; retries while the network catches up. Returns the contract id. */
export async function recordHire(p: Pending): Promise<number> {
  for (let attempt = 0; ; attempt++) {
    try {
      const { id } = await api<{ id: number }>("/api/contracts", { method: "POST", body: JSON.stringify(p) });
      dropPending(p.txHash);
      return id;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 422 || status === 403) dropPending(p.txHash); // never going to succeed
      if (status !== 404 || attempt >= 2) throw err;
    }
  }
}

/** Finishes recording any hire this browser paid for but couldn't record. Returns how many were recorded. */
export async function recoverPendingHires(): Promise<number> {
  let n = 0;
  for (const p of readPending()) {
    try {
      await recordHire(p);
      n++;
    } catch {}
  }
  return n;
}
