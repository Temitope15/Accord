"use client";

// Shared pieces for the jobs and proposals pages.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/dashboard/icons";
import { initials } from "@/components/dashboard/nav";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import { type Currency, symbolOf } from "@/lib/currency";
import { formatTUSD8 } from "@/lib/decimals";
import type { ClientCard as Client, Job, JobStatus, Proposal, ProposalStatus, TrackRecord } from "@/lib/types";

/** fetch → JSON, or throws an Error carrying the API's own message. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ?? "Something went wrong. Please try again."), { status: res.status });
  return body as T;
}

/** "1000.50" → "1,000.50" */
export const withCommas = (display: string) => {
  const [whole, frac] = display.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "");
};

export function Money({ display, raw, currency }: { display?: string; raw?: string; currency?: Currency }) {
  const text = display ?? (raw ? formatTUSD8(BigInt(raw)) : "0");
  return (
    <span className={`jb-money${currency === "sandbox" ? " is-sandbox" : ""}`}>
      {withCommas(text)}
      <small>{symbolOf(currency)}</small>
    </span>
  );
}

/** Small tag that marks a job or contract paid in sandbox dollars (play money, not tUSD8). */
export const SandboxTag = ({ currency }: { currency?: Currency }) =>
  currency === "sandbox" ? <span className="jb-sandbox-tag" title="Paid in Accord sandbox dollars (test money you can mint freely)">Sandbox $</span> : null;

const JOB_STATUS: Record<JobStatus, string> = { open: "Open", hired: "Hired", closed: "Closed" };
const PROPOSAL_STATUS: Record<ProposalStatus, string> = {
  submitted: "Active",
  hired: "Hired",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

export const JobStatusPill = ({ status }: { status: JobStatus }) => (
  <span className={`jb-status is-${status}`}>{JOB_STATUS[status]}</span>
);
export const ProposalStatusPill = ({ status }: { status: ProposalStatus }) => (
  <span className={`jb-status is-${status}`}>{PROPOSAL_STATUS[status]}</span>
);

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const isNew = (r: TrackRecord | null, as: "client" | "freelancer") =>
  !r || (as === "client" ? r.jobsAsClient === 0 && r.spent === "0" : r.jobsAsFreelancer === 0 && r.earned === "0");

/** One line for feed cards: "✔ 3 jobs paid · ★4.9 · 0 disputes" or "New client". */
export function clientRecordLine(r: TrackRecord | null): string {
  if (isNew(r, "client")) return "New client";
  const parts = [`✔ ${plural(r!.jobsAsClient, "job")} paid`];
  if (r!.rating !== null) parts.push(`★${r!.rating}`);
  parts.push(plural(r!.disputes, "dispute"));
  return parts.join(" · ");
}

export function ClientCard({ client }: { client: Client }) {
  const r = client.record;
  return (
    <section className="db-panel" aria-label="About the client">
      <h2 className="jb-section-title">About the client</h2>
      <div className="jb-person">
        <span className="db-avatar">{initials(client.name)}</span>
        <div>
          <div className="jb-person-name">
            <Link href={`/people/${client.address}`} style={{ color: "inherit" }}>{client.name}</Link>
          </div>
          {client.company && <small>{client.company}</small>}
        </div>
      </div>
      {isNew(r, "client") ? (
        <span className="jb-new">New client</span>
      ) : (
        <div className="jb-record">
          <div><strong>{r!.jobsAsClient}</strong><span>Jobs paid</span></div>
          <div><strong>{withCommas(formatTUSD8(BigInt(r!.spent), 0))}</strong><span>tUSD8 spent</span></div>
          <div><strong>{r!.rating !== null ? `★${r!.rating}` : "–"}</strong><span>Rating</span></div>
          <div><strong>{r!.disputes}</strong><span>Disputes</span></div>
        </div>
      )}
    </section>
  );
}

export function FreelancerRecord({ record }: { record: TrackRecord | null }) {
  if (isNew(record, "freelancer")) return <span className="jb-new">New on Accord</span>;
  const r = record!;
  return (
    <span className="jb-meta">
      <span>✔ {plural(r.jobsAsFreelancer, "job")} done</span>
      <span>{withCommas(formatTUSD8(BigInt(r.earned), 0))} tUSD8 earned</span>
      {r.rating !== null && <span>★{r.rating}</span>}
      <span>{plural(r.disputes, "dispute")}</span>
    </span>
  );
}

export function MilestoneList({ job }: { job: Job }) {
  return (
    <>
      <ol className="jb-milestones">
        {job.milestones.map((m, i) => (
          <li key={i} className="jb-milestone">
            <span className="jb-milestone-num">{i + 1}</span>
            <div>
              <strong>{m.title}</strong>
              <p>Done when: {m.criteria}</p>
            </div>
            <div className="jb-milestone-right">
              <Money display={m.display} currency={job.currency} />
              <span>Due {m.dueInDays === 1 ? "1 day" : `${m.dueInDays} days`} after start</span>
            </div>
          </li>
        ))}
      </ol>
      <div className="jb-total">
        <span>Total ({plural(job.milestones.length, "milestone")})</span>
        <Money display={job.budgetDisplay} currency={job.currency} />
      </div>
    </>
  );
}

/** Feed / list card. `extra` replaces the client line (used by "My jobs"). */
export function JobCard({ job, href, extra }: { job: Job; href: string; extra?: React.ReactNode }) {
  return (
    <Link href={href} className="jb-card">
      <div className="jb-card-top">
        <h3 className="jb-card-title">{job.title}</h3>
        <Money display={job.budgetDisplay} currency={job.currency} />
      </div>
      <div className="jb-meta">
        <SandboxTag currency={job.currency} />
        <span>{job.category}</span>
        <span>{plural(job.milestones.length, "milestone")}</span>
        <span>Posted {timeAgo(job.createdAt)}</span>
        {job.status !== "open" && <JobStatusPill status={job.status} />}
      </div>
      <p className="jb-card-desc">{job.description}</p>
      {job.skills.length > 0 && (
        <div className="jb-chips">
          {job.skills.slice(0, 6).map((s) => <span key={s} className="jb-chip">{s}</span>)}
        </div>
      )}
      <div className="jb-card-foot">
        {extra ?? (
          <span className="jb-client-line">
            <strong>{job.client.name}</strong>
            {clientRecordLine(job.client.record)}
          </span>
        )}
        <span className="jb-client-line">
          <Icon name="send" size={14} /> Proposals: {job.proposalBucket}
        </span>
      </div>
    </Link>
  );
}

/** "Submit a proposal" slide-over. Price defaults to the job's budget. */
export function ProposalPanel({
  job,
  existing,
  open,
  onClose,
  onSaved,
}: {
  job: Job;
  existing: Proposal | null;
  open: boolean;
  onClose: () => void;
  onSaved: (p: Proposal) => void;
}) {
  const reduce = useReducedMotion();
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("");
  const [letter, setLetter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fill the form each time the panel opens (only then, so typing is never reset by a parent re-render).
  useEffect(() => {
    if (!open) return;
    setPrice(existing?.priceDisplay ?? job.budgetDisplay);
    setDays(String(existing?.deliveryDays ?? Math.max(...job.milestones.map((m) => m.dueInDays))));
    setLetter(existing?.coverLetter ?? "");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const editing = existing?.status === "submitted";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { proposal } = await api<{ proposal: Proposal }>(`/api/jobs/${job.id}/proposal`, {
        method: "PUT",
        body: JSON.stringify({ price: price.trim(), deliveryDays: days.trim(), coverLetter: letter }),
      });
      onSaved(proposal);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="jb-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.form
            className="jb-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="proposal-h"
            onSubmit={submit}
            initial={reduce ? { opacity: 0 } : { x: "105%" }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: "105%" }}
            transition={{ type: "tween", duration: 0.24 }}
          >
            <div className="jb-panel-head">
              <div>
                <h2 id="proposal-h" className="jb-section-title">{editing ? "Edit your proposal" : "Submit a proposal"}</h2>
                <p className="jb-sub">{job.title}</p>
              </div>
              <button type="button" className="db-icon-btn db-icon-btn--sm" aria-label="Close" onClick={onClose}>✕</button>
            </div>
            <div className="jb-panel-body">
              <p className="jb-note">
                The client&apos;s budget is <strong>{withCommas(job.budgetDisplay)} {symbolOf(job.currency)}</strong> across{" "}
                {plural(job.milestones.length, "milestone")}. If you&apos;re hired, the full price is held in escrow
                before you start, and each approved milestone pays you instantly.
              </p>
              <div className="jb-two">
                <label className="jb-field">
                  <span className="jb-label">Your price</span>
                  <span className="jb-suffix">
                    <input className="jb-input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
                    <span>{symbolOf(job.currency)}</span>
                  </span>
                </label>
                <label className="jb-field">
                  <span className="jb-label">Delivery time</span>
                  <span className="jb-suffix">
                    <input className="jb-input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} required />
                    <span>days</span>
                  </span>
                </label>
              </div>
              <label className="jb-field">
                <span className="jb-label">Cover letter</span>
                <textarea
                  className="jb-textarea"
                  value={letter}
                  maxLength={5000}
                  onChange={(e) => setLetter(e.target.value)}
                  placeholder="Why you're a good fit, similar work you've done, and how you'd approach the milestones."
                  required
                />
                <span className="jb-count">{letter.trim().length < 20 ? `${20 - letter.trim().length} more characters needed` : `${letter.length} / 5000`}</span>
              </label>
              {error && <p className="jb-error" role="alert">{error}</p>}
            </div>
            <div className="jb-panel-foot">
              <button type="button" className="db-btn db-btn-outline" onClick={onClose}>Cancel</button>
              <button type="submit" className="db-btn db-btn-primary" disabled={busy || letter.trim().length < 20}>
                {busy ? "Sending…" : editing ? "Save changes" : "Send proposal"}
              </button>
            </div>
          </motion.form>
        </>
      )}
    </AnimatePresence>
  );
}

/** A button that asks "Are you sure?" in place before running. */
export function ConfirmButton({
  label,
  confirm,
  onConfirm,
  className = "db-btn db-btn-outline db-btn-sm",
}: {
  label: string;
  confirm: string;
  onConfirm: () => Promise<void>;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) return <button type="button" className={className} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="jb-actions">
      <button
        type="button"
        className="db-btn db-btn-danger db-btn-sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onConfirm().finally(() => {
            setBusy(false);
            setAsking(false);
          });
        }}
      >
        {busy ? "Working…" : confirm}
      </button>
      <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={busy} onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
