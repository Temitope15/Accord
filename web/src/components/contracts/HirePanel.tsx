"use client";

// Hire slide-over: confirm the verified name, adjust milestone amounts, see the money rules, then
// approve the job's token (only if needed) and hire. The full price moves into escrow in the hire transaction.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useBalance } from "wagmi";
import { useAuth } from "@/components/AuthProvider";
import { Money, api, withCommas } from "@/components/jobs/parts";
import { FAUCET_URL, publicClient } from "@/lib/aevum";
import { ACCORD_ESCROW_ABI, ITUSD8_ABI } from "@/lib/contracts/abis";
import { AEVUM_CHAIN_ID } from "@/lib/contracts/config";
import { CURRENCY, type Currency, isSandboxEnabled } from "@/lib/currency";
import { formatTUSD8, parseTUSD8 } from "@/lib/decimals";
import type { HirePlan, Job, ReceivedProposal } from "@/lib/types";
import { MAX_SANDBOX_MINT, useSandboxMint, useTokenBalance } from "./TestMoney";
import { TxStages, recordHire, savePendingHire, useWalletTx } from "./tx";

const toRaw = (v: string): bigint | null => {
  try {
    const n = parseTUSD8(v.trim());
    return n > 0n ? n : null;
  } catch {
    return null;
  }
};

/** Duration in words: "7 days", "10 minutes". */
export function duration(seconds: number): string {
  if (seconds % 86_400 === 0) return seconds === 86_400 ? "1 day" : `${seconds / 86_400} days`;
  if (seconds % 3600 === 0) return seconds === 3600 ? "1 hour" : `${seconds / 3600} hours`;
  return `${Math.round(seconds / 60)} minutes`;
}

export function HirePanel({
  job,
  proposal,
  open,
  onClose,
  onHired,
}: {
  job: Job;
  proposal: ReceivedProposal;
  open: boolean;
  onClose: () => void;
  onHired: (contractId: number) => void;
}) {
  const reduce = useReducedMotion();
  const { address } = useAuth();
  const tx = useWalletTx();
  const [amounts, setAmounts] = useState<string[]>([]);
  const [preview, setPreview] = useState<HirePlan | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const owner = address as `0x${string}` | undefined;
  const [currency, setCurrency] = useState<Currency>(job.currency);
  const cur = CURRENCY[currency];
  const sandbox = currency === "sandbox";
  const minter = useSandboxMint();
  const gas = useBalance({ address: owner, chainId: AEVUM_CHAIN_ID, query: { enabled: open && !!owner } });
  const usd = useTokenBalance(cur.token, open);

  // Fresh numbers and a preview (verified name, due dates, windows) every time the panel opens.
  useEffect(() => {
    if (!open) return;
    tx.reset();
    minter.reset();
    setCurrency(job.currency);
    setAmounts(job.milestones.map((m) => m.display));
    setPreview(null);
    setPreviewError(null);
    api<HirePlan>("/api/contracts/prepare", { method: "POST", body: JSON.stringify({ proposalId: proposal.id }) })
      .then(setPreview)
      .catch((e: Error) => setPreviewError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !tx.busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, tx.busy]);

  const raws = amounts.map(toRaw);
  const valid = raws.length > 0 && raws.every((r) => r !== null && r <= 1_000_000n * 1_000_000n);
  const total = useMemo(() => raws.reduce<bigint>((s, r) => s + (r ?? 0n), 0n), [raws]);
  const balance = usd.data as bigint | undefined;
  const short = balance !== undefined && balance < total;
  const noGas = gas.data?.value === 0n;
  const price = BigInt(proposal.price);
  const budget = BigInt(job.budget);

  /** Scale the job's milestone amounts so they add up to the freelancer's price exactly. */
  const matchPrice = () => {
    const base = job.milestones.map((m) => BigInt(m.amount));
    const scaled = base.map((a) => (a * price) / budget);
    scaled[scaled.length - 1] += price - scaled.reduce((s, a) => s + a, 0n);
    if (scaled.some((a) => a <= 0n)) return;
    setAmounts(scaled.map((a) => formatTUSD8(a)));
  };

  const hire = () =>
    tx.run(async () => {
      const plan = await api<HirePlan>("/api/contracts/prepare", {
        method: "POST",
        body: JSON.stringify({ proposalId: proposal.id, amounts: amounts.map((a) => a.trim()), currency }),
      });
      // Always the escrow for the currency the server planned (the job's), never a client-side guess.
      const { token, escrow: escrowAddress } = CURRENCY[plan.currency];
      const escrow = { address: escrowAddress, abi: ACCORD_ESCROW_ABI };
      const totalRaw = BigInt(plan.total);
      const allowance = await publicClient.readContract({
        address: token,
        abi: ITUSD8_ABI,
        functionName: "allowance",
        args: [owner!, escrowAddress],
      });
      if (allowance < totalRaw) {
        await tx.send({ address: token, abi: ITUSD8_ABI, functionName: "approve", args: [escrowAddress, totalRaw] });
      }
      const t = plan.terms;
      const hash = await tx.send({
        ...escrow,
        functionName: "hire",
        args: [
          t.freelancer,
          plan.nameHash,
          plan.jobIdHash,
          plan.termsHash,
          t.milestones.map((m) => BigInt(m.amount)),
          t.milestones.map((m) => BigInt(m.dueDate)),
          t.windows,
        ],
      });
      // The money is in escrow now: remember the hire until our server has recorded it.
      savePendingHire({ txHash: hash, terms: t });
      tx.setStage("saving");
      const id = await recordHire({ txHash: hash, terms: t });
      onHired(id);
    });

  const name = preview?.terms.freelancerName ?? proposal.freelancer.name;
  const windows = preview?.terms.windows;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="jb-scrim" onClick={() => !tx.busy && onClose()} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div
            className="jb-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hire-h"
            initial={reduce ? { opacity: 0 } : { x: "105%" }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: "105%" }}
            transition={{ type: "tween", duration: 0.24 }}
          >
            <div className="jb-panel-head">
              <div>
                <h2 id="hire-h" className="jb-section-title">Hire {name}</h2>
                <p className="jb-sub">{job.title}</p>
              </div>
              <button type="button" className="db-icon-btn db-icon-btn--sm" aria-label="Close" disabled={tx.busy} onClick={onClose}>✕</button>
            </div>

            <div className="jb-panel-body">
              {previewError ? (
                <p className="jb-error" role="alert">{previewError}</p>
              ) : (
                <div className="ct-verified">
                  <span className="db-verified" aria-hidden="true">✔</span>
                  <span>
                    <strong>{name}</strong> is the verified name on this wallet. Payments can only ever go to it.
                  </span>
                </div>
              )}

              {isSandboxEnabled() && (
                <div className="jb-currency" role="radiogroup" aria-label="Pay in" style={{ marginBottom: 0 }}>
                  {(
                    [
                      ["tusd8", "Pay in tUSD8", "From the QDay faucet"],
                      ["sandbox", "Pay in sandbox dollars", "Test money you can fund in any amount"],
                    ] as const
                  ).map(([c, name, help]) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={currency === c}
                      disabled={tx.busy || minter.busy}
                      className={`jb-cat jb-currency-opt${currency === c ? " is-selected" : ""}`}
                      onClick={() => {
                        setCurrency(c);
                        minter.reset();
                      }}
                    >
                      <strong>{name}</strong>
                      <small>{help}</small>
                    </button>
                  ))}
                </div>
              )}

              <div className="jb-head">
                <h3 className="jb-label" style={{ margin: 0 }}>Milestones</h3>
                {price !== budget && (
                  <button type="button" className="db-link-btn" disabled={tx.busy} onClick={matchPrice}>
                    Match their price ({withCommas(proposal.priceDisplay)} {cur.symbol})
                  </button>
                )}
              </div>
              <ol className="jb-milestones">
                {job.milestones.map((m, i) => (
                  <li key={i} className="jb-milestone" style={{ gridTemplateColumns: "34px minmax(0, 1fr) 150px" }}>
                    <span className="jb-milestone-num">{i + 1}</span>
                    <div>
                      <strong>{m.title}</strong>
                      <p>
                        Due{" "}
                        {preview
                          ? new Date(preview.terms.milestones[i].dueDate * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                          : `in ${m.dueInDays} days`}
                      </p>
                    </div>
                    <span className="jb-suffix">
                      <input
                        className="jb-input"
                        aria-label={`Amount for milestone ${i + 1}`}
                        inputMode="decimal"
                        value={amounts[i] ?? ""}
                        disabled={tx.busy}
                        onChange={(e) => setAmounts((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
                      />
                      <span>{cur.symbol}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <div className="jb-total">
                <span>Paid into escrow now</span>
                <Money display={formatTUSD8(total)} currency={currency} />
              </div>

              <div className="ct-rules">
                <strong>How your money is protected</strong>
                <ul>
                  <li>The full amount is held in escrow. {name} is paid only for milestones you approve.</li>
                  <li>
                    You have {windows ? duration(windows.review) : "7 days"} to review each submission. If you don&apos;t respond, it
                    is approved automatically.
                  </li>
                  <li>If {name} doesn&apos;t accept, you can withdraw the offer and get everything back.</li>
                  <li>If you reject a milestone, only that milestone is held. You can agree a split, or an Accord arbitrator decides. There is no fee.</li>
                </ul>
              </div>

              {sandbox && short && !noGas ? (
                <div className="ct-mint-hint">
                  <span>
                    Your wallet has {withCommas(formatTUSD8(balance!))} sandbox dollars. Add{" "}
                    <strong>{withCommas(formatTUSD8(total - balance!))}</strong> more to hire.
                  </span>
                  <button
                    type="button"
                    className="db-btn db-btn-dark db-btn-sm"
                    disabled={minter.busy || tx.busy || total - balance! > MAX_SANDBOX_MINT}
                    onClick={async () => {
                      if (await minter.mint(total - balance!)) void usd.refetch();
                    }}
                  >
                    {minter.busy ? "Funding…" : "Fund wallet"}
                  </button>
                  <TxStages stage={minter.stage} txHash={minter.txHash} />
                  {minter.error && <p className="jb-error" role="alert">{minter.error}</p>}
                </div>
              ) : (
                (short || noGas) && (
                  <p className="jb-error" role="alert">
                    {short && <>Your wallet has {withCommas(formatTUSD8(balance!))} {cur.symbol}, which isn&apos;t enough. </>}
                    {noGas && <>Your wallet has no tQDAY for network fees. </>}
                    <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer">Get free test tokens ↗</a>
                  </p>
                )
              )}

              <TxStages stage={tx.stage} txHash={tx.txHash} />
              {tx.error && <p className="jb-error" role="alert">{tx.error}</p>}
            </div>

            <div className="jb-panel-foot">
              <button type="button" className="db-btn db-btn-outline" disabled={tx.busy} onClick={onClose}>Cancel</button>
              <button
                type="button"
                className="db-btn db-btn-primary"
                disabled={tx.busy || !valid || !!previewError || short || tx.stage === "done"}
                onClick={() => void hire()}
              >
                {tx.busy ? "Hiring…" : `Hire & pay ${withCommas(formatTUSD8(total))} ${cur.symbol} into escrow`}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
