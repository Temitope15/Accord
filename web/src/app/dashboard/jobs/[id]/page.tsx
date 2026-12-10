"use client";

// One of my jobs (owner only): summary, Close job, and the proposals, which only this client can see.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { HirePanel } from "@/components/contracts/HirePanel";
import { recoverPendingHires } from "@/components/contracts/tx";
import { Icon } from "@/components/dashboard/icons";
import { initials } from "@/components/dashboard/nav";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import {
  ConfirmButton,
  FreelancerRecord,
  JobStatusPill,
  MilestoneList,
  Money,
  ProposalStatusPill,
  api,
} from "@/components/jobs/parts";
import type { ContractSummary, Currency, Job, JobDetails, ProposalStatus, ReceivedProposal } from "@/lib/types";
import "@/components/jobs/jobs.css";
import "@/components/contracts/contracts.css";

type Tab = "active" | "declined" | "withdrawn";
const TAB_OF: Record<ProposalStatus, Tab> = { submitted: "active", hired: "active", declined: "declined", withdrawn: "withdrawn" };
const TABS: { key: Tab; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "declined", label: "Declined" },
  { key: "withdrawn", label: "Withdrawn" },
];

export default function MyJob() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [proposals, setProposals] = useState<ReceivedProposal[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("active");
  const [showJob, setShowJob] = useState(false);
  const [hiring, setHiring] = useState<ReceivedProposal | null>(null);
  const [contract, setContract] = useState<ContractSummary | null>(null);
  const router = useRouter();
  const closeHire = useCallback(() => setHiring(null), []);

  // A hired job links to its contract.
  useEffect(() => {
    if (job?.status !== "hired") return;
    api<{ items: ContractSummary[] }>("/api/my/contracts")
      .then((r) => setContract(r.items.find((c) => c.jobId === job.id) ?? null))
      .catch(() => {});
  }, [job?.status, job?.id]);

  useEffect(() => {
    // A hire paid in this browser but never recorded (tab closed mid-way) is finished first.
    recoverPendingHires().catch(() => 0).then(() => Promise.all([api<JobDetails>(`/api/jobs/${id}`), api<{ items: ReceivedProposal[] }>(`/api/jobs/${id}/proposals`)])
      .then(([d, p]) => {
        setJob(d.job);
        setProposals(p.items);
        setState("ready");
      })
      .catch(() => setState("missing")));
  }, [id]);

  if (state === "missing") {
    return (
      <div className="db-empty db-empty--center">
        <Icon name="briefcase" size={28} />
        <span>We couldn&apos;t find that job among yours.</span>
        <Link href="/dashboard/jobs" className="db-btn db-btn-primary db-btn-sm">My jobs</Link>
      </div>
    );
  }
  if (!job || !proposals) return <div className="db-skeleton" style={{ minHeight: 320 }} />;

  const close = async () => {
    setError(null);
    try {
      await api(`/api/jobs/${job.id}/close`, { method: "POST" });
      setJob({ ...job, status: "closed" });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const decline = async (pid: string) => {
    setError(null);
    try {
      await api(`/api/proposals/${pid}/decline`, { method: "POST" });
      setProposals((list) => list?.map((p) => (p.id === pid ? { ...p, status: "declined" } : p)) ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const shown = proposals.filter((p) => TAB_OF[p.status] === tab);
  const count = (t: Tab) => proposals.filter((p) => TAB_OF[p.status] === t).length;

  return (
    <div className="jb-page">
      <section className="db-panel">
        <div className="jb-head">
          <div style={{ minWidth: 0 }}>
            <h1 className="jb-title">{job.title}</h1>
            <div className="jb-meta" style={{ marginTop: 8 }}>
              <JobStatusPill status={job.status} />
              <span>{job.category}</span>
              <span>Posted {timeAgo(job.createdAt)}</span>
              <Money display={job.budgetDisplay} currency={job.currency} />
            </div>
          </div>
          <div className="jb-actions">
            <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => setShowJob((s) => !s)}>
              {showJob ? "Hide details" : "Job details"}
            </button>
            {job.status === "open" && (
              <ConfirmButton label="Close job" confirm="Yes, stop taking proposals" onConfirm={close} />
            )}
          </div>
        </div>
        {showJob && (
          <>
            <p className="jb-desc">{job.description}</p>
            {job.skills.length > 0 && <div className="jb-chips">{job.skills.map((s) => <span key={s} className="jb-chip">{s}</span>)}</div>}
            <MilestoneList job={job} />
          </>
        )}
        {error && <p className="jb-error" role="alert">{error}</p>}
      </section>

      {job.status === "hired" && (
        <div className="ct-banner">
          <h2>{contract ? `You hired ${contract.freelancer.name}` : "You hired someone for this job"}</h2>
          <p>The money is held in escrow. Review and pay each milestone from the contract room.</p>
          {contract && (
            <div className="jb-actions">
              <Link href={`/dashboard/contracts/${contract.id}`} className="db-btn db-btn-primary">Open the contract</Link>
            </div>
          )}
        </div>
      )}

      <section className="db-panel">
        <div className="jb-head">
          <div>
            <h2 className="db-panel-title">Proposals</h2>
            <p className="db-panel-sub">Only you can see these. Freelancers only see how many there are.</p>
          </div>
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
              {t.label} <b>{count(t.key)}</b>
            </button>
          ))}
        </div>
      </section>

      {shown.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="inbox" size={28} />
          <span>
            {tab === "active"
              ? job.status === "open"
                ? "No proposals yet. We'll notify you when one arrives."
                : "No active proposals."
              : `No ${tab} proposals.`}
          </span>
        </div>
      ) : (
        <div className="jb-list">
          {shown.map((p) => (
            <ProposalCard key={p.id} p={p} currency={job.currency} canHire={job.status === "open"} onHire={() => setHiring(p)} onDecline={() => decline(p.id)} />
          ))}
        </div>
      )}

      {hiring && (
        <HirePanel
          job={job}
          proposal={hiring}
          open={!!hiring}
          onClose={closeHire}
          onHired={(cid) => router.push(`/dashboard/contracts/${cid}`)}
        />
      )}
    </div>
  );
}

function ProposalCard({
  p,
  currency,
  canHire,
  onHire,
  onDecline,
}: {
  p: ReceivedProposal;
  currency: Currency;
  canHire: boolean;
  onHire: () => void;
  onDecline: () => Promise<void>;
}) {
  const [more, setMore] = useState(false);
  const f = p.freelancer;
  return (
    <article className="jb-proposal">
      <div className="jb-proposal-top">
        <div className="jb-person">
          <span className="db-avatar">{initials(f.name)}</span>
          <div>
            <div className="jb-person-name">
              <Link href={`/people/${f.address}`} style={{ color: "inherit" }}>{f.name}</Link>
              <span className="db-verified" title="Name verified on-chain" aria-label="Verified on-chain">✔</span>
            </div>
            {f.headline && <small>{f.headline}</small>}
          </div>
        </div>
        <div className="jb-proposal-terms">
          <div><span>Price</span><Money display={p.priceDisplay} currency={currency} /></div>
          <div><span>Delivery</span><strong>{p.deliveryDays} days</strong></div>
        </div>
      </div>

      <FreelancerRecord record={f.record} />

      <div>
        <p className={`jb-cover${more ? "" : " is-clamped"}`}>{p.coverLetter}</p>
        {p.coverLetter.length > 280 && (
          <button type="button" className="db-link-btn" onClick={() => setMore((m) => !m)}>
            {more ? "Show less" : "Read more"}
          </button>
        )}
      </div>

      {f.skills.length > 0 && <div className="jb-chips">{f.skills.map((s) => <span key={s} className="jb-chip">{s}</span>)}</div>}

      {f.portfolio.length > 0 && (
        <div className="jb-links" aria-label="Portfolio">
          {f.portfolio.map((item) => (
            <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="jb-link" title={item.description || item.url}>
              {item.title} ↗
            </a>
          ))}
        </div>
      )}

      <div className="jb-proposal-foot">
        <span className="jb-meta">
          <ProposalStatusPill status={p.status} />
          <span>Sent {timeAgo(p.createdAt)}</span>
        </span>
        <div className="jb-actions">
          <span className="db-btn db-btn-sm db-btn-outline" aria-disabled="true" title="Public profiles are coming soon" style={{ opacity: 0.5, cursor: "default" }}>
            View profile <span className="db-soon">Soon</span>
          </span>
          {p.status === "submitted" && (
            <>
              <ConfirmButton label="Decline" confirm="Yes, decline" onConfirm={onDecline} />
              {canHire && (
                <button type="button" className="db-btn db-btn-primary db-btn-sm" onClick={onHire}>
                  Hire
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
