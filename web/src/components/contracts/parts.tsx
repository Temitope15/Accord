"use client";

import { motion, useReducedMotion } from "motion/react";
import { withCommas } from "@/components/jobs/parts";
import type { ContractStatus, ContractSummary, MilestoneStatus } from "@/lib/types";

/** Contract status in words, from the viewer's side. */
export function contractStatusText(c: Pick<ContractSummary, "status" | "role" | "client" | "freelancer">): string {
  switch (c.status) {
    case "offered":
      return c.role === "freelancer" ? "Waiting for you to accept" : `Waiting for ${c.freelancer.name} to accept`;
    case "active":
      return "Active";
    case "completed":
      return "Completed";
    case "declined":
      return "Offer declined";
    case "withdrawn":
      return "Offer withdrawn";
    case "ended":
      return "Ended";
  }
}

export const MILESTONE_TEXT: Record<MilestoneStatus, string> = {
  in_progress: "In progress",
  submitted: "Submitted",
  changes_requested: "Changes requested",
  paid: "Paid",
  disputed: "In dispute",
  in_arbitration: "In arbitration",
  resolved: "Resolved",
  refunded: "Refunded",
};

export const ContractPill = ({ c }: { c: Pick<ContractSummary, "status" | "role" | "client" | "freelancer"> }) => (
  <span className={`ct-pill is-${c.status as ContractStatus}`}>{contractStatusText(c)}</span>
);
export const MilestonePill = ({ status }: { status: MilestoneStatus }) => (
  <span className={`ct-pill is-${status}`}>{status === "paid" ? "Paid ✔" : MILESTONE_TEXT[status]}</span>
);

/** Paid · In escrow · Refunded, as a bar that animates when money moves. */
export function MoneyBar({ c }: { c: Pick<ContractSummary, "money" | "moneyDisplay" | "symbol"> }) {
  const reduce = useReducedMotion();
  const total = Number(c.money.total) || 1;
  const pct = (v: string) => `${(Number(v) / total) * 100}%`;
  const seg = (cls: string, v: string) => (
    <motion.span
      className={cls}
      initial={false}
      animate={{ width: pct(v) }}
      transition={{ duration: reduce ? 0 : 0.6, ease: "easeOut" }}
    />
  );
  return (
    <div className="ct-money">
      <div className="ct-bar" aria-hidden="true">
        {seg("is-paid", c.money.paid)}
        {seg("is-held", c.money.held)}
        {seg("is-refunded", c.money.refunded)}
      </div>
      <div className="ct-legend">
        <span><i style={{ background: "var(--ctrl-green)" }} /> Paid <b>{withCommas(c.moneyDisplay.paid)}</b></span>
        <span><i style={{ background: "var(--ctrl-sky)" }} /> In escrow <b>{withCommas(c.moneyDisplay.held)}</b></span>
        {c.money.refunded !== "0" && (
          <span><i style={{ background: "var(--ctrl-grey4)" }} /> Refunded <b>{withCommas(c.moneyDisplay.refunded)}</b></span>
        )}
        <span>of <b>{withCommas(c.moneyDisplay.total)} {c.symbol}</b></span>
      </div>
    </div>
  );
}

/** "6d 4h", "12m", "now" */
export function countdown(untilSeconds: number, now = Date.now() / 1000): string {
  const s = Math.max(0, Math.floor(untilSeconds - now));
  if (s === 0) return "now";
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return m > 0 ? `${m}m` : `${s}s`;
}
