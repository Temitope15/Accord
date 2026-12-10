"use client";

// My contracts (client or freelancer): live status and money from the chain.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import { ContractPill, MoneyBar } from "@/components/contracts/parts";
import { recoverPendingHires } from "@/components/contracts/tx";
import { api, SandboxTag } from "@/components/jobs/parts";
import type { ContractSummary } from "@/lib/types";
import "@/components/jobs/jobs.css";
import "@/components/contracts/contracts.css";

export default function Contracts() {
  const { user } = useAuth();
  const isClient = user?.role === "client";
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
        <p className="jb-sub">
          {isClient
            ? "Everyone you've hired. Your money waits in escrow and is released only when you approve each milestone."
            : "Every client who has hired you. Their money is already in escrow, and each milestone they approve pays you instantly."}
        </p>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      {!items && !error ? (
        <div className="jb-list">{[0, 1].map((i) => <div key={i} className="db-skeleton" style={{ minHeight: 140 }} />)}</div>
      ) : items && items.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="handshake" size={28} />
          {isClient ? (
            <>
              <span>No contracts yet. When you hire a freelancer from one of your jobs, the contract shows up here.</span>
              <Link href="/dashboard/jobs" className="db-btn db-btn-primary db-btn-sm">Review proposals on my jobs</Link>
            </>
          ) : (
            <>
              <span>No contracts yet. When a client hires you, the offer shows up here for you to accept.</span>
              <Link href="/jobs" className="db-btn db-btn-primary db-btn-sm">Find work</Link>
            </>
          )}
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
