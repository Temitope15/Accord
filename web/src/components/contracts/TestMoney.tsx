"use client";

// Home card: the wallet's test balances. tQDAY (network fees) and tUSD8 come from the QDay faucet; sandbox
// dollars (sbUSD) are minted here in any amount up to 10,000,000 at a time, in a real on-chain transaction.
import { useState } from "react";
import { useBalance, useReadContract } from "wagmi";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { withCommas } from "@/components/jobs/parts";
import { FAUCET_URL } from "@/lib/aevum";
import { ITUSD8_ABI, SANDBOX_USD_ABI } from "@/lib/contracts/abis";
import { AEVUM_CHAIN_ID, TUSD8_ADDRESS } from "@/lib/contracts/config";
import { CURRENCY, isSandboxEnabled } from "@/lib/currency";
import { formatTUSD8, parseTUSD8 } from "@/lib/decimals";
import { TxStages, useWalletTx } from "./tx";
import "@/components/jobs/jobs.css";
import "./contracts.css";

export const MAX_SANDBOX_MINT = 10_000_000n * 1_000_000n;

/** Mints sandbox dollars to the signed-in wallet (anyone may mint; the token caps one mint at 10M). */
export function useSandboxMint() {
  const { address } = useAuth();
  const tx = useWalletTx();
  const mint = (raw: bigint) =>
    tx.run(async () => {
      await tx.send({
        address: CURRENCY.sandbox.token,
        abi: SANDBOX_USD_ABI,
        functionName: "mint",
        args: [address as `0x${string}`, raw],
      });
    });
  return { ...tx, mint };
}

/** Live balance of one of our 6-decimal tokens for the signed-in wallet. */
export function useTokenBalance(token: `0x${string}`, enabled = true) {
  const { address } = useAuth();
  return useReadContract({
    address: token,
    abi: ITUSD8_ABI,
    functionName: "balanceOf",
    args: address ? [address as `0x${string}`] : undefined,
    chainId: AEVUM_CHAIN_ID,
    query: { enabled: enabled && !!address },
  });
}

const PRESETS = ["10000", "100000", "1000000"];

export function TestMoney() {
  const { address, user } = useAuth();
  const owner = address as `0x${string}` | undefined;
  const sandbox = isSandboxEnabled();
  const gas = useBalance({ address: owner, chainId: AEVUM_CHAIN_ID, query: { enabled: !!owner } });
  const usd = useTokenBalance(TUSD8_ADDRESS);
  const sb = useTokenBalance(CURRENCY.sandbox.token, sandbox);
  const minter = useSandboxMint();
  const [amount, setAmount] = useState("1000000");

  if (!user || gas.data === undefined || usd.data === undefined) return null;

  const noGas = gas.data.value === 0n;
  const noUsd = (usd.data as bigint) === 0n;
  let raw: bigint | null = null;
  try {
    raw = parseTUSD8(amount.replace(/,/g, "").trim());
  } catch {}
  const amountOk = raw !== null && raw > 0n && raw <= MAX_SANDBOX_MINT;
  const refresh = () => {
    void gas.refetch();
    void usd.refetch();
    void sb.refetch();
  };
  const fund = async () => {
    if (!amountOk) return;
    if (await minter.mint(raw!)) refresh();
  };

  return (
    <section className="db-panel" aria-labelledby="money-h" style={noGas || (user.role === "client" && noUsd) ? { background: "var(--ctrl-lemonade-card)" } : undefined}>
      <div className="db-panel-head">
        <div>
          <h2 id="money-h" className="db-panel-title">Your test wallet</h2>
          <p className="db-panel-sub" style={{ color: "var(--ctrl-grey1)" }}>
            Accord runs on the QDay Aevum testnet. Network fees are paid in tQDAY.{" "}
            {user.role === "client"
              ? "Pay for jobs in tUSD8 from the QDay faucet, or in sandbox dollars you can add here in any amount."
              : "Clients pay you in tUSD8 or sandbox dollars, straight to this wallet."}
          </p>
        </div>
        <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="db-btn db-btn-dark db-btn-sm">
          QDay faucet <Icon name="arrow" size={14} />
        </a>
      </div>

      <div className="ct-wallet">
        <div className={noGas ? "is-empty" : ""}>
          <span>tQDAY (fees)</span>
          <strong>{Number(gas.data.formatted).toLocaleString(undefined, { maximumFractionDigits: 4 })}</strong>
        </div>
        <div className={user.role === "client" && noUsd ? "is-empty" : ""}>
          <span>tUSD8</span>
          <strong>{withCommas(formatTUSD8(usd.data as bigint))}</strong>
        </div>
        {sandbox && (
          <div className="is-sandbox">
            <span>Sandbox $ (sbUSD)</span>
            <strong>{sb.data === undefined ? "…" : withCommas(formatTUSD8(sb.data as bigint))}</strong>
          </div>
        )}
        <button type="button" className="db-link-btn" onClick={refresh}>Refresh</button>
      </div>

      {noGas && (
        <p className="jb-note" style={{ marginTop: 12 }}>
          You have no tQDAY, so you can&apos;t send transactions yet. Get some free from the QDay faucet first.
        </p>
      )}

      {sandbox && user.role === "client" && (
        <form
          className="ct-fund"
          onSubmit={(e) => {
            e.preventDefault();
            void fund();
          }}
        >
          <strong>Fund wallet with sandbox dollars</strong>
          <p className="jb-muted">
            Try Accord with real-size budgets. Sandbox dollars are free test money (not tUSD8), minted to your wallet on-chain.
            Post a job in sandbox dollars to pay with them.
          </p>
          <div className="ct-fund-row">
            <span className="jb-suffix">
              <input
                className="jb-input"
                inputMode="decimal"
                aria-label="Amount of sandbox dollars"
                value={amount}
                disabled={minter.busy}
                onChange={(e) => setAmount(e.target.value)}
              />
              <span>sbUSD</span>
            </span>
            {PRESETS.map((p) => (
              <button key={p} type="button" className="jb-chip-btn" disabled={minter.busy} onClick={() => setAmount(p)}>
                {withCommas(p)}
              </button>
            ))}
            <button type="submit" className="db-btn db-btn-primary db-btn-sm" disabled={minter.busy || !amountOk || noGas}>
              {minter.busy ? "Funding…" : "Fund wallet"}
            </button>
          </div>
          {!amountOk && amount.trim() !== "" && <p className="jb-error">Enter an amount from 0.000001 up to 10,000,000.</p>}
          <TxStages stage={minter.stage} txHash={minter.txHash} />
          {minter.error && <p className="jb-error" role="alert">{minter.error}</p>}
        </form>
      )}
    </section>
  );
}
