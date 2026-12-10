"use client";

// Payments: every escrow money movement on my contracts, read from verified on-chain events, with a link to
// each transaction on the QDay explorer. tUSD8 and sandbox dollars are totalled separately, never mixed.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import { Money, SandboxTag, api, withCommas } from "@/components/jobs/parts";
import { explorerTxUrl } from "@/lib/aevum";
import type { PaymentItem, PaymentTotals } from "@/lib/types";
import "@/components/jobs/jobs.css";
import "@/components/contracts/contracts.css";

export default function Payments() {
  const { user } = useAuth();
  const isClient = user?.role === "client";
  const [data, setData] = useState<{ items: PaymentItem[]; totals: PaymentTotals[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ items: PaymentItem[]; totals: PaymentTotals[] }>("/api/my/payments").then(setData).catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="jb-page">
      <section className="db-panel">
        <h1 className="jb-title">Payments</h1>
        <p className="jb-sub">
          {isClient
            ? "Money you paid into escrow, what was released to freelancers, and what came back to you."
            : "Every milestone payment you've received through escrow."}{" "}
          Each one is a transaction you can check on the QDay explorer.
        </p>
        {data && data.totals.length > 0 && (
          <div className="ct-wallet" style={{ marginTop: 16 }}>
            {data.totals.map((t) =>
              isClient ? (
                [
                  <div key={t.currency + "in"} className={t.currency === "sandbox" ? "is-sandbox" : ""}>
                    <span>Paid into escrow ({t.symbol})</span>
                    <strong>{withCommas(t.paidIn)}</strong>
                  </div>,
                  <div key={t.currency + "rel"} className={t.currency === "sandbox" ? "is-sandbox" : ""}>
                    <span>Released to freelancers ({t.symbol})</span>
                    <strong>{withCommas(t.released)}</strong>
                  </div>,
                  <div key={t.currency + "ref"} className={t.currency === "sandbox" ? "is-sandbox" : ""}>
                    <span>Refunded to you ({t.symbol})</span>
                    <strong>{withCommas(t.refunded)}</strong>
                  </div>,
                ]
              ) : (
                <div key={t.currency} className={t.currency === "sandbox" ? "is-sandbox" : ""}>
                  <span>Received ({t.symbol})</span>
                  <strong>{withCommas(t.received)}</strong>
                </div>
              )
            )}
          </div>
        )}
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      {!data && !error ? (
        <div className="db-skeleton" style={{ minHeight: 200 }} />
      ) : data && data.items.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="wallet" size={28} />
          <span>
            {isClient ? "No payments yet. When you hire someone, the money you pay into escrow shows up here." : "No payments yet. Every milestone a client approves pays you, and shows up here."}
          </span>
          <Link href={isClient ? "/dashboard/jobs" : "/jobs"} className="db-btn db-btn-primary db-btn-sm">
            {isClient ? "My jobs" : "Find work"}
          </Link>
        </div>
      ) : (
        <section className="db-panel db-panel--flush">
          <table className="db-table">
            <thead>
              <tr>
                <th scope="col">Payment</th>
                <th scope="col">Amount</th>
                <th scope="col">When</th>
                <th scope="col"><span className="db-sr">Transaction</span></th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((p) => (
                <tr key={p.txHash + p.kind + p.label}>
                  <td>
                    <Link href={`/dashboard/contracts/${p.contractId}`} className="db-table-title" style={{ color: "var(--ctrl-black)", fontWeight: 700 }}>
                      {p.label}
                    </Link>
                    <span className="jb-muted" style={{ display: "flex", gap: 8, alignItems: "center", fontSize: "0.82rem", marginTop: 2 }}>
                      <SandboxTag currency={p.currency} />
                      {p.title}
                      {p.counterparty && ` · ${isClient ? "freelancer" : "client"}: ${p.counterparty}`}
                    </span>
                  </td>
                  <td style={{ color: p.direction === "in" ? "#04A126" : undefined }}>
                    {p.direction === "in" ? "+" : "−"}
                    <Money display={p.display} currency={p.currency} />
                  </td>
                  <td className="db-table-muted">{timeAgo(p.at)}</td>
                  <td className="db-table-action">
                    <a href={explorerTxUrl(p.txHash)} target="_blank" rel="noopener noreferrer" className="db-link-btn">
                      View ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
