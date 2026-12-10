"use client";

// Home card: the wallet's test balances, with a faucet link. Shown only when something is missing:
// no tQDAY for network fees, or (clients) no tUSD8 to pay into escrow.
import { useBalance, useReadContract } from "wagmi";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { withCommas } from "@/components/jobs/parts";
import { FAUCET_URL } from "@/lib/aevum";
import { ITUSD8_ABI } from "@/lib/contracts/abis";
import { AEVUM_CHAIN_ID, TUSD8_ADDRESS } from "@/lib/contracts/config";
import { formatTUSD8 } from "@/lib/decimals";

export function TestMoney() {
  const { address, user } = useAuth();
  const owner = address as `0x${string}` | undefined;
  const gas = useBalance({ address: owner, chainId: AEVUM_CHAIN_ID, query: { enabled: !!owner } });
  const usd = useReadContract({
    address: TUSD8_ADDRESS,
    abi: ITUSD8_ABI,
    functionName: "balanceOf",
    args: owner ? [owner] : undefined,
    chainId: AEVUM_CHAIN_ID,
    query: { enabled: !!owner },
  });
  if (!user || gas.data === undefined || usd.data === undefined) return null;

  const noGas = gas.data.value === 0n;
  const noUsd = (usd.data as bigint) === 0n;
  if (!noGas && !(user.role === "client" && noUsd)) return null;

  return (
    <section className="db-panel" aria-labelledby="money-h" style={{ background: "var(--ctrl-lemonade-card)" }}>
      <div className="db-panel-head">
        <div>
          <h2 id="money-h" className="db-panel-title">Get free test money</h2>
          <p className="db-panel-sub" style={{ color: "var(--ctrl-grey1)" }}>
            Accord runs on the QDay Aevum testnet.{" "}
            {user.role === "client"
              ? "You need tUSD8 to pay into escrow when you hire, and a little tQDAY for network fees."
              : "You need a little tQDAY for network fees when you accept contracts and submit work."}
          </p>
        </div>
        <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="db-btn db-btn-dark db-btn-sm">
          Open the faucet <Icon name="arrow" size={14} />
        </a>
      </div>
      <div className="jb-actions" style={{ gap: 16, fontWeight: 700 }}>
        <span>tQDAY: {Number(gas.data.formatted).toLocaleString(undefined, { maximumFractionDigits: 4 })}</span>
        <span>tUSD8: {withCommas(formatTUSD8(usd.data as bigint))}</span>
        <button type="button" className="db-link-btn" onClick={() => { void gas.refetch(); void usd.refetch(); }}>Refresh</button>
      </div>
    </section>
  );
}
