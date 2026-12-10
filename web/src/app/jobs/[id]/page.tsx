"use client";

// Job details (public). Freelancers send, edit or withdraw their own proposal here. Other people's
// proposals are never shown, only the count range. The job's owner is sent to the dashboard view.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo } from "@/components/dashboard/NotificationsProvider";
import {
  ClientCard,
  ConfirmButton,
  JobStatusPill,
  MilestoneList,
  Money,
  ProposalPanel,
  ProposalStatusPill,
  api,
} from "@/components/jobs/parts";
import type { JobDetails, Proposal } from "@/lib/types";

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const auth = useAuth();
  const [data, setData] = useState<JobDetails | null>(null);
  const [missing, setMissing] = useState(false);
  const [panel, setPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<JobDetails>(`/api/jobs/${id}`);
      if (d.viewer.isOwner) return router.replace(`/dashboard/jobs/${id}`);
      setData(d);
    } catch {
      setMissing(true);
    }
  }, [id, router]);

  // Reload when the signed-in wallet changes, so "my proposal" always belongs to whoever is signed in.
  useEffect(() => void load(), [load, auth.address]);

  const closePanel = useCallback(() => setPanel(false), []);

  if (missing) {
    return (
      <div className="db-empty db-empty--center">
        <Icon name="briefcase" size={28} />
        <span>This job doesn&apos;t exist or was removed.</span>
        <Link href="/jobs" className="db-btn db-btn-primary db-btn-sm">Find work</Link>
      </div>
    );
  }
  if (!data) return <div className="db-skeleton" style={{ minHeight: 320 }} />;

  const { job, viewer } = data;
  const mine = viewer.myProposal;
  const setMine = (p: Proposal) => setData((d) => (d ? { ...d, viewer: { ...d.viewer, myProposal: p } } : d));

  const withdraw = async () => {
    setError(null);
    try {
      const { proposal } = await api<{ proposal: Proposal }>(`/api/jobs/${job.id}/proposal`, { method: "DELETE" });
      setMine(proposal);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="jb-detail">
      <div className="jb-page">
        <section className="db-panel">
          <div className="jb-head">
            <h1 className="jb-title">{job.title}</h1>
            <JobStatusPill status={job.status} />
          </div>
          <div className="jb-meta">
            <span>{job.category}</span>
            <span>Posted {timeAgo(job.createdAt)}</span>
            <span><Icon name="send" size={14} /> Proposals: {job.proposalBucket}</span>
          </div>
          <p className="jb-desc">{job.description}</p>
          {job.skills.length > 0 && (
            <div className="jb-chips">{job.skills.map((s) => <span key={s} className="jb-chip">{s}</span>)}</div>
          )}
        </section>

        <section className="db-panel" aria-labelledby="ms-h">
          <div>
            <h2 id="ms-h" className="jb-section-title">Milestones</h2>
            <p className="db-panel-sub">Each milestone is paid out of escrow as soon as the client approves it.</p>
          </div>
          <MilestoneList job={job} />
        </section>
      </div>

      <aside className="jb-side">
        <section className="db-panel" aria-label="Your proposal">
          <div className="jb-sent-row">
            <span>Budget</span>
            <Money display={job.budgetDisplay} currency={job.currency} />
          </div>
          <Action
            data={data}
            signedIn={!!auth.address}
            onboarded={!!auth.user}
            onOpen={() => setPanel(true)}
            onWithdraw={withdraw}
          />
          {error && <p className="jb-error" role="alert">{error}</p>}
        </section>
        <ClientCard client={job.client} />
      </aside>

      <ProposalPanel
        job={job}
        existing={mine}
        open={panel}
        onClose={closePanel}
        onSaved={(p) => {
          setMine(p);
          setPanel(false);
        }}
      />
    </div>
  );
}

function Action({
  data,
  signedIn,
  onboarded,
  onOpen,
  onWithdraw,
}: {
  data: JobDetails;
  signedIn: boolean;
  onboarded: boolean;
  onOpen: () => void;
  onWithdraw: () => Promise<void>;
}) {
  const { user } = useAuth();
  const { job, viewer } = data;
  const mine = viewer.myProposal;
  const open = job.status === "open";

  if (mine && mine.status !== "withdrawn") {
    return (
      <div className="jb-sent">
        <div className="jb-head">
          <strong>{mine.status === "submitted" ? "Proposal sent" : "Your proposal"}</strong>
          <ProposalStatusPill status={mine.status} />
        </div>
        <div className="jb-sent-row"><span>Your price</span><Money display={mine.priceDisplay} currency={job.currency} /></div>
        <div className="jb-sent-row"><span>Delivery</span><strong>{mine.deliveryDays} days</strong></div>
        <div className="jb-sent-row"><span>Sent</span><strong>{timeAgo(mine.createdAt)}</strong></div>
        {mine.status === "submitted" && open && (
          <div className="jb-actions">
            <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={onOpen}>Edit</button>
            <ConfirmButton label="Withdraw" confirm="Yes, withdraw" onConfirm={onWithdraw} />
          </div>
        )}
        {mine.status === "declined" && <p className="jb-muted" style={{ margin: 0 }}>The client went with someone else this time.</p>}
        {mine.status === "hired" && (
          <>
            <p className="jb-note">You were hired! The money is already held in escrow.</p>
            <Link href="/dashboard/contracts" className="db-btn db-btn-primary db-btn-block">Go to your contract</Link>
          </>
        )}
      </div>
    );
  }

  if (!open) return <p className="jb-muted" style={{ margin: 0 }}>This job is no longer accepting proposals.</p>;
  if (!signedIn) {
    return (
      <>
        <p className="jb-muted" style={{ margin: 0 }}>Sign in with your wallet to send a proposal.</p>
        <Link href="/onboarding" className="db-btn db-btn-primary db-btn-block">Sign in to send a proposal</Link>
      </>
    );
  }
  if (!onboarded) return <Link href="/onboarding" className="db-btn db-btn-primary db-btn-block">Finish setting up your profile</Link>;
  if (user?.role !== "freelancer") return <p className="jb-muted" style={{ margin: 0 }}>Only freelancers can send proposals.</p>;

  return (
    <>
      {mine?.status === "withdrawn" && <p className="jb-muted" style={{ margin: 0 }}>You withdrew your proposal. You can send it again.</p>}
      <button type="button" className="db-btn db-btn-primary db-btn-block" onClick={onOpen}>
        {mine ? "Send proposal again" : "Submit a proposal"}
      </button>
    </>
  );
}
