"use client";

// My contracts (client or freelancer): live status and money from the chain.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import { ContractPill, MoneyBar } from "@/components/contracts/parts";
import { recoverPendingHires } from "@/components/contracts/tx";
import { api, SandboxTag } from "@/components/jobs/parts";
import type { ContractSummary } from "@/lib/types";
import "@/components/jobs/jobs.css";
import "@/components/contracts/contracts.css";

export default function Contracts() {
  const [items, setItems] = useState<ContractSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Finish recording any hire this browser paid for but couldn't save, then load the list.
    recoverPendingHires()
      .catch(() => 0)
      .then(() => api<{ items: ContractSummary[] }>("/api/my/contracts"))
      .then((r) => setItems(r.items))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="jb-page">
      <section className="db-panel">
        <h1 className="jb-title">Contracts</h1>
        <p className="jb-sub">Every contract is paid through escrow. Status and money come straight from the blockchain.</p>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      {!items && !error ? (
        <div className="jb-list">{[0, 1].map((i) => <div key={i} className="db-skeleton" style={{ minHeight: 140 }} />)}</div>
      ) : items && items.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="handshake" size={28} />
          <span>No contracts yet. They appear here once a client hires.</span>
        </div>
      ) : (
        <div className="jb-list">
          {items?.map((c) => {
            const other = c.role === "client" ? c.freelancer : c.client;
            return (
              <Link key={c.id} href={`/dashboard/contracts/${c.id}`} className="jb-card">
                <div className="jb-card-top">
                  <h3 className="jb-card-title">{c.title}</h3>
                  <ContractPill c={c} />
                </div>
                <div className="jb-meta">
                  <SandboxTag currency={c.currency} />
                  <span>{c.role === "client" ? "Freelancer" : "Client"}: <strong style={{ color: "var(--ctrl-black)" }}>{other.name}</strong></span>
                  <span>You&apos;re the {c.role}</span>
                  <span>Hired {timeAgo(c.hiredAt)}</span>
                  <span>{c.paidCount} of {c.milestoneCount} milestones paid</span>
                </div>
                <MoneyBar c={c} />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
