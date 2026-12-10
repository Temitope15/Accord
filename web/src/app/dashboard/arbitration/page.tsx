"use client";

// Arbitration queue (Accord arbitrators only): disputed milestones waiting for a ruling, oldest first.
// The ruling itself is made in the contract room, where the arbitrator sees the work and both sides' notes.
import Link from "next/link";
import { useEffect, useState } from "react";
import { countdown } from "@/components/contracts/parts";
import { Icon } from "@/components/dashboard/icons";
import { Money, SandboxTag, api } from "@/components/jobs/parts";
import type { ArbitrationCase } from "@/lib/types";
import "@/components/jobs/jobs.css";
import "@/components/contracts/contracts.css";

export default function Arbitration() {
  const [data, setData] = useState<{ isArbitrator: boolean; items: ArbitrationCase[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ isArbitrator: boolean; items: ArbitrationCase[] }>("/api/arbitration").then(setData).catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="jb-page">
      <section className="db-panel">
        <h1 className="jb-title">Arbitration</h1>
        <p className="jb-sub">
          Disputed milestones the two sides couldn&apos;t settle. Read the work and both sides&apos; notes, then decide how to split the
          held money. If you don&apos;t rule before the deadline, it splits 50/50 automatically.
        </p>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      {!data && !error ? (
        <div className="db-skeleton" style={{ minHeight: 140 }} />
      ) : data && !data.isArbitrator ? (
        <div className="db-empty db-empty--center">
          <Icon name="shield" size={28} />
          <span>This page is for Accord arbitrators.</span>
        </div>
      ) : data && data.items.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="shield" size={28} />
          <span>No disputes waiting for a ruling.</span>
        </div>
      ) : (
        <div className="jb-list">
          {data?.items.map(({ contract: c, milestone: m }) => (
            <Link key={`${c.id}:${m.index}`} href={`/dashboard/contracts/${c.id}`} className="jb-card">
              <div className="jb-card-top">
                <h3 className="jb-card-title">
                  {c.title}: milestone {m.index + 1}, {m.title}
                </h3>
                <Money display={m.display} currency={c.currency} />
              </div>
              <div className="jb-meta">
                <SandboxTag currency={c.currency} />
                <span>{c.client.name} (client) ↔ {c.freelancer.name} (freelancer)</span>
                <span>
                  {m.dispute && Date.now() / 1000 < m.dispute.rulingDeadline
                    ? `Rule within ${countdown(m.dispute.rulingDeadline)}`
                    : "Ruling deadline passed"}
                </span>
              </div>
              {m.dispute?.reason && <p className="jb-card-desc">“{m.dispute.reason}”</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
