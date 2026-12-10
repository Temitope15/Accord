"use client";

// My proposals (freelancer): tabs by status. Each row links to the job.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import { JobStatusPill, Money, api } from "@/components/jobs/parts";
import { symbolOf } from "@/lib/currency";
import type { ContractSummary, MyProposal, ProposalStatus } from "@/lib/types";
import "@/components/jobs/jobs.css";

const TABS: { key: ProposalStatus; label: string; empty: string }[] = [
  { key: "submitted", label: "Active", empty: "No active proposals. Find a job you'd be great at." },
  { key: "hired", label: "Hired", empty: "No hires yet. When a client hires you, it shows here." },
  { key: "declined", label: "Declined", empty: "Nothing declined." },
  { key: "withdrawn", label: "Withdrawn", empty: "Nothing withdrawn." },
];

export default function MyProposals() {
  const [items, setItems] = useState<MyProposal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProposalStatus>("submitted");
  const [contractFor, setContractFor] = useState<Record<string, number>>({});

  useEffect(() => {
    api<{ items: MyProposal[] }>("/api/my/proposals")
      .then((r) => setItems(r.items))
      .catch((e: Error) => setError(e.message));
    // Hired proposals link to their contract.
    api<{ items: ContractSummary[] }>("/api/my/contracts")
      .then((r) => setContractFor(Object.fromEntries(r.items.map((c) => [c.jobId, c.id]))))
      .catch(() => {});
  }, []);
  const hrefFor = (p: MyProposal) => (contractFor[p.job.id] ? `/dashboard/contracts/${contractFor[p.job.id]}` : `/jobs/${p.job.id}`);

  const shown = items?.filter((p) => p.status === tab) ?? [];
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <div className="jb-page">
      <section className="db-panel">
        <div className="jb-head">
          <div>
            <h1 className="jb-title">My proposals</h1>
            <p className="jb-sub">Only you and each job&apos;s client can see your proposals.</p>
          </div>
          <Link href="/jobs" className="db-btn db-btn-primary"><Icon name="search" size={16} /> Find work</Link>
        </div>
        <div className="jb-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`jb-tab${tab === t.key ? " is-active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label} <b>{items?.filter((p) => p.status === t.key).length ?? "–"}</b>
            </button>
          ))}
        </div>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      {!items && !error ? (
        <div className="db-skeleton" />
      ) : shown.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="send" size={28} />
          <span>{current.empty}</span>
        </div>
      ) : (
        <section className="db-panel db-panel--flush">
          <table className="db-table">
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Your price</th>
                <th scope="col">Delivery</th>
                <th scope="col">Sent</th>
                <th scope="col">Job status</th>
                <th scope="col"><span className="db-sr">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={hrefFor(p)} className="db-table-title" style={{ color: "var(--ctrl-black)", fontWeight: 700 }}>
                      {p.job.title}
                    </Link>
                    <span className="jb-muted" style={{ display: "block", fontSize: "0.82rem", marginTop: 2 }}>{p.job.clientName} · budget {p.job.budgetDisplay} {symbolOf(p.job.currency)}</span>
                  </td>
                  <td><Money display={p.priceDisplay} currency={p.job.currency} /></td>
                  <td className="db-table-muted">{p.deliveryDays} days</td>
                  <td className="db-table-muted">{timeAgo(p.createdAt)}</td>
                  <td><JobStatusPill status={p.job.status} /></td>
                  <td className="db-table-action">
                    <Link href={hrefFor(p)} className="db-icon-btn db-icon-btn--sm" aria-label={`Open ${p.job.title}`}>
                      <Icon name="arrow" size={16} />
                    </Link>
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
