"use client";

// Contract room: money bar, accept / decline / withdraw the offer, one card per milestone (submit work,
// approve & pay, request changes, auto-approval), and the activity feed. Every action is a wallet
// transaction; after it confirms we tell the server, which re-reads the chain and notifies the other side.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { duration } from "@/components/contracts/HirePanel";
import { ContractPill, MilestonePill, MoneyBar, countdown } from "@/components/contracts/parts";
import { TxStages, syncTx, useWalletTx } from "@/components/contracts/tx";
import { Icon } from "@/components/dashboard/icons";
import { timeAgo, useNotifications } from "@/components/dashboard/NotificationsProvider";
import { ConfirmButton, Money, api, withCommas } from "@/components/jobs/parts";
import { explorerTxUrl } from "@/lib/aevum";
import { ACCORD_ESCROW_ABI } from "@/lib/contracts/abis";
import { CURRENCY, fromContractKey } from "@/lib/currency";
import { formatTUSD8, parseTUSD8 } from "@/lib/decimals";
import type { AiVerdict, ContractMilestone, ContractRoom } from "@/lib/types";
import "@/components/jobs/jobs.css";
import "@/components/contracts/contracts.css";

/** The escrow this contract lives in, and its id there (the app's contract key differs for sandbox dollars). */
const escrowOf = (key: number) => {
  const { currency, chainId } = fromContractKey(key);
  return { escrow: { address: CURRENCY[currency].escrow, abi: ACCORD_ESCROW_ABI }, chainId: BigInt(chainId) };
};
const fmtDate = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Re-renders every `ms` so countdowns stay current. */
function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export default function ContractRoomPage() {
  const { id } = useParams<{ id: string }>();
  const [room, setRoom] = useState<ContractRoom | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const { refresh: refreshBell } = useNotifications();

  const load = useCallback(async () => {
    try {
      setRoom(await api<ContractRoom>(`/api/contracts/${id}`));
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 404 || status === 403) setMissing((e as Error).message);
    }
  }, [id]);

  // Load, then keep in step with the other side's actions while the tab is visible.
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 15_000);
    return () => clearInterval(t);
  }, [load]);

  const after = useCallback(async () => {
    await load();
    void refreshBell();
  }, [load, refreshBell]);

  if (missing) {
    return (
      <div className="db-empty db-empty--center">
        <Icon name="handshake" size={28} />
        <span>{missing}</span>
        <Link href="/dashboard/contracts" className="db-btn db-btn-primary db-btn-sm">My contracts</Link>
      </div>
    );
  }
  if (!room) return <div className="db-skeleton" style={{ minHeight: 360 }} />;

  const isClient = room.role === "client";
  const isArbitrator = room.role === "arbitrator";
  const other = isClient ? room.freelancer : room.client;

  return (
    <div className="ct-room">
      <div className="jb-page">
        <section className="db-panel">
          <div className="jb-head">
            <div style={{ minWidth: 0 }}>
              <h1 className="jb-title">{room.title}</h1>
              <div className="ct-parties" style={{ marginTop: 8 }}>
                <span><Link href={`/people/${room.client.address}`} style={{ color: "inherit" }}>{room.client.name}</Link> <small>client</small></span>
                <span aria-hidden="true">↔</span>
                <span>
                  <Link href={`/people/${room.freelancer.address}`} style={{ color: "inherit" }}>{room.freelancer.name}</Link> <span className="db-verified" title="Name verified on-chain">✔</span> <small>freelancer</small>
                </span>
              </div>
            </div>
            <ContractPill c={room} />
          </div>
          <MoneyBar c={room} />
        </section>

        {isArbitrator && (
          <p className="jb-note">
            You&apos;re viewing this contract as an Accord arbitrator. You can rule on milestones that were sent to arbitration.
          </p>
        )}
        {room.status === "offered" && !isArbitrator && <OfferBanner room={room} onDone={after} />}
        {(room.status === "declined" || room.status === "withdrawn") && (
          <p className="jb-note">
            {room.status === "declined" ? `${room.freelancer.name} declined this offer.` : "The client withdrew this offer."} The full{" "}
            {withCommas(room.moneyDisplay.total)} {room.symbol} went back to {isClient ? "you" : room.client.name}.
          </p>
        )}
        {room.status === "completed" && (
          <p className="jb-note">
            Every milestone is paid. {isClient ? `${room.freelancer.name} received` : "You received"} {withCommas(room.moneyDisplay.paid)} {room.symbol} through escrow.
          </p>
        )}

        <section className="db-panel" aria-labelledby="ms-h">
          <div>
            <h2 id="ms-h" className="db-panel-title">Milestones</h2>
            <p className="db-panel-sub">
              {isArbitrator
                ? "Each milestone, with the work submitted and any dispute."
                : isClient
                  ? `Approve each milestone to pay ${other.name} instantly from escrow. If you reject one, only that milestone is held.`
                  : "Submit each milestone when it's done. Approval pays you instantly."}
            </p>
          </div>
          {room.milestones.map((m) => (
            <MilestoneCard key={m.index} room={room} m={m} onDone={after} />
          ))}
        </section>
      </div>

      <aside className="jb-side">
        <section className="db-panel" aria-labelledby="act-h">
          <h2 id="act-h" className="jb-section-title">Activity</h2>
          {room.activity.length === 0 ? (
            <p className="jb-muted" style={{ margin: 0 }}>Nothing yet.</p>
          ) : (
            <ol className="ct-activity">
              {[...room.activity].reverse().map((a) => (
                <li key={a.txHash + a.kind + a.milestone} className={a.kind.includes("paid") || a.kind === "hired" ? "is-money" : ""}>
                  <strong>{a.text}</strong>
                  {a.detail && <q>{a.detail.length > 160 ? a.detail.slice(0, 159) + "…" : a.detail}</q>}
                  <small>
                    {timeAgo(a.at)} ·{" "}
                    <a href={explorerTxUrl(a.txHash)} target="_blank" rel="noopener noreferrer">view on blockchain ↗</a>
                  </small>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="db-panel">
          <h2 className="jb-section-title">Contract details</h2>
          <div className="jb-sent-row"><span>Contract</span><strong>#{fromContractKey(room.id).chainId}{room.currency === "sandbox" ? " (sandbox)" : ""}</strong></div>
          <div className="jb-sent-row"><span>Review time</span><strong>{duration(room.windows.review)}</strong></div>
          <div className="jb-sent-row"><span>Hired</span><strong>{timeAgo(room.hiredAt)}</strong></div>
          <Link href={`/jobs/${room.jobId}`} className="db-link-btn">View the job post</Link>
          <a href={explorerTxUrl(room.hireTx)} target="_blank" rel="noopener noreferrer" className="db-link-btn">Hire transaction ↗</a>
        </section>
      </aside>
    </div>
  );
}

function OfferBanner({ room, onDone }: { room: ContractRoom; onDone: () => Promise<void> }) {
  const tx = useWalletTx();
  const act = (fn: "acceptContract" | "declineOffer" | "withdrawOffer") =>
    tx.run(async () => {
      const { escrow, chainId } = escrowOf(room.id);
      const hash = await tx.send({ ...escrow, functionName: fn, args: [chainId] });
      tx.setStage("saving");
      await syncTx(room.id, hash);
      await onDone();
    });

  if (room.role === "client") {
    return (
      <div className="ct-banner">
        <h2>Waiting for {room.freelancer.name} to accept</h2>
        <p>
          {withCommas(room.moneyDisplay.total)} {room.symbol} is held safely in escrow. Until {room.freelancer.name} accepts, you can withdraw the
          offer and get all of it back.
        </p>
        <div className="jb-actions">
          <ConfirmButton label="Withdraw offer" confirm="Yes, withdraw and refund me" onConfirm={async () => void (await act("withdrawOffer"))} />
        </div>
        <TxStages stage={tx.stage} txHash={tx.txHash} />
        {tx.error && <p className="jb-error" role="alert">{tx.error}</p>}
      </div>
    );
  }
  return (
    <div className="ct-banner">
      <h2>You&apos;ve been hired by {room.client.name}!</h2>
      <p>
        The full {withCommas(room.moneyDisplay.total)} {room.symbol} is already held in escrow. Accept to start: each milestone is paid to your wallet as
        soon as it&apos;s approved, or automatically if the client doesn&apos;t review it within {duration(room.windows.review)}.
      </p>
      <div className="jb-actions">
        <button type="button" className="db-btn db-btn-primary" disabled={tx.busy} onClick={() => void act("acceptContract")}>
          {tx.busy ? "Working…" : "Accept contract"}
        </button>
        <ConfirmButton label="Decline" confirm="Yes, decline the offer" onConfirm={async () => void (await act("declineOffer"))} />
      </div>
      <TxStages stage={tx.stage} txHash={tx.txHash} />
      {tx.error && <p className="jb-error" role="alert">{tx.error}</p>}
    </div>
  );
}

/** Which milestone needs the viewer now (opens by default and gets a highlight). */
function needsMe(room: ContractRoom, m: ContractMilestone): boolean {
  if (room.status !== "active") return false;
  if (room.role === "arbitrator") return m.status === "in_arbitration";
  if (m.status === "disputed") return !m.dispute?.offer || m.dispute.offer.by !== room.role;
  if (m.status === "in_arbitration") return !!m.dispute && Date.now() / 1000 > m.dispute.rulingDeadline;
  if (room.role === "client") return m.status === "submitted";
  return m.status === "in_progress" || m.status === "changes_requested" || (m.status === "submitted" && Date.now() / 1000 > m.reviewDeadline);
}

function MilestoneCard({ room, m, onDone }: { room: ContractRoom; m: ContractMilestone; onDone: () => Promise<void> }) {
  const reduce = useReducedMotion();
  const mine = needsMe(room, m);
  const firstOpen = room.milestones.find((x) => needsMe(room, x))?.index === m.index;
  const [open, setOpen] = useState(firstOpen || m.status === "submitted" || m.status === "disputed" || m.status === "in_arbitration");
  useTick(30_000);

  return (
    <article className={`ct-ms${open ? " is-open" : ""}${mine ? " is-mine" : ""}`}>
      <button type="button" className="ct-ms-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="jb-milestone-num">{m.index + 1}</span>
        <span>
          <strong>{m.title}</strong>
          <small>Due {fmtDate(m.dueDate)}</small>
        </span>
        <Money display={m.display} currency={room.currency} />
        <MilestonePill status={m.status} />
        <Icon name="chevron" size={16} className="ct-ms-chev" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ overflow: "hidden" }}
          >
            <div className="ct-ms-body">
              <p className="ct-done"><strong>Done when:</strong> {m.criteria}</p>
              <MilestoneBody room={room} m={m} onDone={onDone} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}

function Submission({ m }: { m: ContractMilestone }) {
  if (!m.submission) return null;
  return (
    <div className="ct-box">
      <span className="ct-box-label">Submitted work{m.revisions > 0 ? ` (round ${m.revisions + 1})` : ""}</span>
      <div className="jb-links">
        {m.submission.links.map((l) => (
          <a key={l} href={l} target="_blank" rel="noopener noreferrer nofollow" className="jb-link">{l.replace(/^https?:\/\//, "")} ↗</a>
        ))}
      </div>
      {m.submission.description && <p>{m.submission.description}</p>}
    </div>
  );
}

function MilestoneBody({ room, m, onDone }: { room: ContractRoom; m: ContractMilestone; onDone: () => Promise<void> }) {
  const tx = useWalletTx();
  const reduce = useReducedMotion();
  const isClient = room.role === "client";
  const active = room.status === "active";
  const now = Date.now() / 1000;
  const { escrow: ESCROW, chainId: id } = escrowOf(room.id);
  const i = m.index;
  const [changing, setChanging] = useState(false);
  const [comment, setComment] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const finish = async (hash: string) => {
    tx.setStage("saving");
    await syncTx(room.id, hash);
    await onDone();
  };
  const approve = () => tx.run(async () => finish(await tx.send({ ...ESCROW, functionName: "approve", args: [id, i] })));
  const claim = () => tx.run(async () => finish(await tx.send({ ...ESCROW, functionName: "claimAutoApproval", args: [id, i] })));
  const requestChanges = () =>
    tx.run(async () => {
      const { hash } = await api<{ hash: `0x${string}` }>(`/api/contracts/${room.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ kind: "comment", milestone: i, text: comment }),
      });
      await finish(await tx.send({ ...ESCROW, functionName: "requestChanges", args: [id, i, hash] }));
      setChanging(false);
      setComment("");
    });

  /** Client rejects (submitted) or freelancer escalates (after repeated change requests): opens a dispute. */
  const openDispute = (fn: "reject" | "escalate") =>
    tx.run(async () => {
      const { hash } = await api<{ hash: `0x${string}` }>(`/api/contracts/${room.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ kind: "reason", milestone: i, text: reason }),
      });
      await finish(await tx.send({ ...ESCROW, functionName: fn, args: [id, i, hash] }));
      setRejecting(false);
      setReason("");
    });

  const stages = (
    <>
      <TxStages stage={tx.stage} txHash={tx.txHash} />
      {tx.error && <p className="jb-error" role="alert">{tx.error}</p>}
    </>
  );

  const reasonForm = (fn: "reject" | "escalate") => (
    <div className="ct-form">
      <label className="jb-field">
        <span className="jb-label">{fn === "reject" ? "Why are you rejecting this work?" : "What's the disagreement?"}</span>
        <textarea className="jb-textarea" style={{ minHeight: 110 }} maxLength={2000} value={reason} disabled={tx.busy} onChange={(e) => setReason(e.target.value)} />
      </label>
      <p className="jb-muted" style={{ margin: 0, fontSize: "0.85rem" }}>
        Only this milestone ({withCommas(m.display)} {room.symbol}) is held. Everything already paid stays paid. You can then agree a split
        with {fn === "reject" ? room.freelancer.name : room.client.name}, or send it to an Accord arbitrator after{" "}
        {duration(room.windows.negotiation)}.
      </p>
      <div className="jb-actions">
        <button type="button" className="db-btn db-btn-danger db-btn-sm" disabled={tx.busy || !reason.trim()} onClick={() => void openDispute(fn)}>
          {tx.busy ? "Working…" : fn === "reject" ? "Reject milestone" : "Open a dispute"}
        </button>
        <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={tx.busy} onClick={() => setRejecting(false)}>Cancel</button>
      </div>
    </div>
  );

  if (m.dispute || m.resolution || m.status === "disputed" || m.status === "in_arbitration" || m.status === "resolved") {
    return (
      <>
        <Submission m={m} />
        <DisputePanel room={room} m={m} tx={tx} finish={finish} />
        {stages}
      </>
    );
  }
  if (room.role === "arbitrator") {
    return (
      <>
        <Submission m={m} />
        <p className="jb-muted" style={{ margin: 0 }}>No dispute on this milestone.</p>
      </>
    );
  }

  if (m.status === "paid") {
    const paidTx = [...room.activity].reverse().find((a) => (a.kind === "paid" || a.kind === "auto_paid") && a.milestone === i);
    return (
      <>
        <Submission m={m} />
        <span className="ct-paid">
          <motion.span
            className="ct-paid-badge"
            initial={reduce || tx.stage !== "done" ? false : { scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 12 }}
          >
            ✔
          </motion.span>
          Paid {withCommas(m.display)} {room.symbol}{paidTx?.kind === "auto_paid" ? " (auto-approved)" : ""}
          {paidTx && (
            <a href={explorerTxUrl(paidTx.txHash)} target="_blank" rel="noopener noreferrer" className="db-link-btn" style={{ fontWeight: 600 }}>
              view transaction ↗
            </a>
          )}
        </span>
      </>
    );
  }
  if (!active) {
    if (["disputed", "in_arbitration", "resolved", "refunded"].includes(m.status)) {
      return <p className="jb-muted" style={{ margin: 0 }}>This milestone is {m.status.replace(/_/g, " ")}.</p>;
    }
    return <p className="jb-muted" style={{ margin: 0 }}>{room.status === "offered" ? "Work starts once the contract is accepted." : "This contract is closed."}</p>;
  }

  // ---- Submitted: client reviews, freelancer waits (or claims after the review time) ----
  if (m.status === "submitted") {
    const overdue = now > m.reviewDeadline;
    return (
      <>
        <Submission m={m} />
        <span className="ct-clock">
          <Icon name="clock" size={16} />
          {overdue ? "The review time is over: this milestone can be paid out now." : `Auto-approves in ${countdown(m.reviewDeadline)}`}
        </span>
        {isClient ? (
          rejecting ? (
            reasonForm("reject")
          ) : changing ? (
            <div className="ct-form">
              <label className="jb-field">
                <span className="jb-label">What needs to change?</span>
                <textarea className="jb-textarea" style={{ minHeight: 110 }} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
              </label>
              <div className="jb-actions">
                <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={tx.busy || !comment.trim()} onClick={() => void requestChanges()}>
                  Send change request
                </button>
                <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={tx.busy} onClick={() => setChanging(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="jb-actions">
              <button type="button" className="db-btn db-btn-primary" disabled={tx.busy} onClick={() => void approve()}>
                {tx.busy ? "Paying…" : `Approve & pay ${withCommas(m.display)} ${room.symbol}`}
              </button>
              <button type="button" className="db-btn db-btn-outline" disabled={tx.busy} onClick={() => setChanging(true)}>Request changes</button>
              <button type="button" className="db-link-btn" disabled={tx.busy} onClick={() => setRejecting(true)}>Reject</button>
            </div>
          )
        ) : overdue ? (
          <div className="jb-actions">
            <button type="button" className="db-btn db-btn-primary" disabled={tx.busy} onClick={() => void claim()}>
              {tx.busy ? "Claiming…" : `Claim ${withCommas(m.display)} ${room.symbol}`}
            </button>
          </div>
        ) : (
          <p className="jb-muted" style={{ margin: 0 }}>Waiting for {room.client.name} to review.</p>
        )}
        {stages}
      </>
    );
  }

  // ---- In progress or changes requested ----
  const request = m.status === "changes_requested" && m.changeRequest && (
    <div className="ct-box" style={{ background: "var(--ctrl-lemonade-card)", borderColor: "var(--ctrl-black)" }}>
      <span className="ct-box-label">{room.client.name} asked for changes</span>
      <p>{m.changeRequest}</p>
    </div>
  );
  if (isClient) {
    return (
      <>
        {request}
        <Submission m={m} />
        <p className="jb-muted" style={{ margin: 0 }}>
          {m.status === "changes_requested" ? `Waiting for ${room.freelancer.name} to resubmit.` : `Waiting for ${room.freelancer.name} to submit work.`}
        </p>
        {m.status === "changes_requested" && (
          <div className="jb-actions">
            <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={tx.busy} onClick={() => void approve()}>
              Approve & pay anyway
            </button>
          </div>
        )}
        {stages}
      </>
    );
  }
  const canEscalate = m.status === "changes_requested" && m.revisions >= 2;
  return (
    <>
      {request}
      {rejecting ? reasonForm("escalate") : <SubmitForm room={room} m={m} tx={tx} onSubmitted={finish} />}
      {canEscalate && !rejecting && (
        <p className="jb-muted" style={{ margin: 0, fontSize: "0.88rem" }}>
          Changes have been requested {m.revisions} times.{" "}
          <button type="button" className="db-link-btn" disabled={tx.busy} onClick={() => setRejecting(true)}>
            Open a dispute instead
          </button>
        </p>
      )}
      {stages}
    </>
  );
}

type AiAdvice = { verdict: AiVerdict; toFreelancer: string; toFreelancerDisplay: string; toClientDisplay: string };

/** What Accord AI found: requirements met and missed, and its reasoning. */
function AiFindings({ v }: { v: AiVerdict }) {
  return (
    <div className="ct-ai-findings">
      <p className="ct-ai-summary">{v.summary}</p>
      {v.requirementsMet.length > 0 && (
        <ul className="ct-ai-list is-met">{v.requirementsMet.map((x) => <li key={x}>{x}</li>)}</ul>
      )}
      {v.requirementsMissing.length > 0 && (
        <ul className="ct-ai-list is-missing">{v.requirementsMissing.map((x) => <li key={x}>{x}</li>)}</ul>
      )}
      {v.reasoning && (
        <details>
          <summary>How Accord AI decided</summary>
          <p>{v.reasoning}</p>
          {v.linksChecked.length > 0 && <p className="jb-muted">Links checked: {v.linksChecked.join(", ")}</p>}
        </details>
      )}
      <small className="jb-muted">Decided by {v.freelancerPercent}% to the freelancer · {v.model}</small>
    </div>
  );
}

const toRaw = (v: string): bigint | null => {
  try {
    return parseTUSD8(v.replace(/,/g, "").trim());
  } catch {
    return null;
  }
};

/** A disputed milestone: the reason, the open offer, split offers, arbitration, and how it ended. */
function DisputePanel({
  room,
  m,
  tx,
  finish,
}: {
  room: ContractRoom;
  m: ContractMilestone;
  tx: ReturnType<typeof useWalletTx>;
  finish: (hash: string) => Promise<void>;
}) {
  const { escrow: ESCROW, chainId: id } = escrowOf(room.id);
  const i = m.index;
  const d = m.dispute;
  const now = Date.now() / 1000;
  const role = room.role;
  const amount = BigInt(m.amount);
  const half = formatTUSD8(amount / 2n);
  const [split, setSplit] = useState(half);
  const [ruling, setRuling] = useState("");
  const raw = toRaw(split);
  const splitOk = raw !== null && raw >= 0n && raw <= amount;
  const rest = splitOk ? formatTUSD8(amount - raw!) : "…";
  const nameOf = (r: "client" | "freelancer") => (r === "client" ? room.client.name : room.freelancer.name);
  const sym = room.symbol;

  const send = (functionName: string, args: readonly unknown[]) =>
    tx.run(async () => finish(await tx.send({ ...ESCROW, functionName, args })));

  // ---- Accord AI: a non-binding opinion while negotiating, or a binding ruling in arbitration ----
  const [advice, setAdvice] = useState<AiAdvice | null>(null);
  const [thinking, setThinking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const askAi = async () => {
    setThinking(true);
    setAiError(null);
    try {
      setAdvice(await api<AiAdvice>(`/api/contracts/${room.id}/ai`, { method: "POST", body: JSON.stringify({ mode: "advice", milestone: i }) }));
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setThinking(false);
    }
  };
  const aiRule = () =>
    tx.run(async () => {
      setThinking(true);
      try {
        const { txHash } = await api<{ txHash: string }>(`/api/contracts/${room.id}/ai`, {
          method: "POST",
          body: JSON.stringify({ mode: "rule", milestone: i }),
        });
        tx.setStage("chain");
        await finish(txHash);
      } finally {
        setThinking(false);
      }
    });
  const rule = () =>
    tx.run(async () => {
      const { hash } = await api<{ hash: `0x${string}` }>(`/api/contracts/${room.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ kind: "ruling", milestone: i, text: ruling }),
      });
      await finish(await tx.send({ ...ESCROW, functionName: "rule", args: [id, i, raw!, hash] }));
    });

  if (m.resolution) {
    const r = m.resolution;
    const how = r.byAi
      ? "Accord's AI arbitrator ruled"
      : r.how === "ruled"
        ? "The Accord arbitrator ruled"
        : r.how === "timed_out"
          ? "No ruling came in time, so it was split 50/50"
          : "Both sides agreed a split";
    return (
      <div className="ct-box ct-dispute is-resolved">
        <span className="ct-box-label">{r.byAi ? "✦ Settled by Accord AI" : "Dispute settled"}</span>
        <p>
          {how}: <strong>{withCommas(r.toFreelancerDisplay)} {sym}</strong> to {room.freelancer.name},{" "}
          <strong>{withCommas(r.toClientDisplay)} {sym}</strong> back to {room.client.name}.
        </p>
        {r.ai ? <AiFindings v={r.ai} /> : r.ruling && <q>{r.ruling}</q>}
        <a href={explorerTxUrl(r.txHash)} target="_blank" rel="noopener noreferrer" className="db-link-btn">view transaction ↗</a>
      </div>
    );
  }
  if (!d) return <p className="jb-muted" style={{ margin: 0 }}>This milestone is {m.status.replace(/_/g, " ")}.</p>;

  const header = (
    <div className="ct-box ct-dispute">
      <span className="ct-box-label">
        {d.openedBy === "client" ? `${room.client.name} rejected this milestone` : `${room.freelancer.name} opened a dispute`}
      </span>
      {d.reason && <p>{d.reason}</p>}
      <p className="jb-muted" style={{ margin: 0, fontSize: "0.86rem" }}>
        Only this milestone ({withCommas(m.display)} {sym}) is held in escrow. Everything already approved has been paid.
      </p>
    </div>
  );

  // ---- In arbitration ----
  if (m.status === "in_arbitration") {
    const late = now > d.rulingDeadline;
    return (
      <>
        {header}
        {role === "arbitrator" ? (
          <div className="ct-form">
            <span className="jb-label">Your ruling</span>
            <div className="ct-split">
              <label className="jb-field">
                <span className="jb-muted">To {room.freelancer.name}</span>
                <span className="jb-suffix">
                  <input className="jb-input" inputMode="decimal" value={split} disabled={tx.busy} onChange={(e) => setSplit(e.target.value)} />
                  <span>{sym}</span>
                </span>
              </label>
              <span className="jb-muted">Back to {room.client.name}: <strong>{withCommas(rest)} {sym}</strong></span>
            </div>
            <label className="jb-field">
              <span className="jb-muted">Why (both sides will see this)</span>
              <textarea className="jb-textarea" style={{ minHeight: 100 }} maxLength={2000} value={ruling} disabled={tx.busy} onChange={(e) => setRuling(e.target.value)} />
            </label>
            <div className="jb-actions">
              <button type="button" className="db-btn db-btn-primary" disabled={tx.busy || !splitOk || !ruling.trim()} onClick={() => void rule()}>
                {tx.busy ? "Ruling…" : "Rule and pay out"}
              </button>
            </div>
            {late && <p className="jb-error" style={{ margin: 0 }}>The ruling deadline has passed: either side can now split it 50/50.</p>}
          </div>
        ) : (
          <>
            {room.aiArbiter && (
              <div className="ct-box ct-ai">
                <span className="ct-box-label">✦ Accord AI arbitrator</span>
                <p>
                  Accord AI checks the work against what you both agreed: the milestone&apos;s &quot;done when&quot; criteria, the job
                  description, the submitted links and both sides&apos; notes. It decides the split, and its wallet signs the ruling on
                  the escrow. It can&apos;t be either of you, and it can only move this milestone&apos;s {withCommas(m.display)} {sym}.
                </p>
                <div className="jb-actions">
                  <ConfirmButton
                    label={thinking ? "Accord AI is reviewing the work…" : "Have Accord AI rule now"}
                    confirm="Yes, accept the AI's ruling"
                    onConfirm={async () => void (await aiRule())}
                  />
                </div>
              </div>
            )}
            <span className="ct-clock">
              <Icon name="clock" size={16} />
              {late ? "The arbitrator didn't rule in time." : `An Accord arbitrator will rule within ${countdown(d.rulingDeadline)}.`}
            </span>
            {late && (
              <div className="jb-actions">
                <button type="button" className="db-btn db-btn-primary" disabled={tx.busy} onClick={() => void send("claimArbitrationTimeout", [id, i])}>
                  {tx.busy ? "Working…" : `Split it 50/50 now (${withCommas(formatTUSD8(amount - amount / 2n))} / ${withCommas(half)} ${sym})`}
                </button>
              </div>
            )}
          </>
        )}
      </>
    );
  }

  // ---- Disputed: negotiate ----
  const theirOffer = d.offer && d.offer.by !== role ? d.offer : null;
  const myOffer = d.offer && d.offer.by === role ? d.offer : null;
  const canArbitrate = now > d.arbitrationOpensAt;
  return (
    <>
      {header}
      {d.offer && (
        <div className="ct-box ct-offer">
          <span className="ct-box-label">{myOffer ? "Your offer" : `Offer from ${nameOf(d.offer.by)}`}</span>
          <p>
            <strong>{withCommas(d.offer.toFreelancerDisplay)} {sym}</strong> to {room.freelancer.name},{" "}
            <strong>{withCommas(d.offer.toClientDisplay)} {sym}</strong> back to {room.client.name}.
          </p>
          {theirOffer && role !== "arbitrator" && (
            <div className="jb-actions">
              <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={tx.busy} onClick={() => void send("acceptSplit", [id, i, theirOffer.nonce])}>
                {tx.busy ? "Working…" : "Accept this split"}
              </button>
            </div>
          )}
          {myOffer && <small className="jb-muted">Waiting for {nameOf(myOffer.by === "client" ? "freelancer" : "client")} to accept.</small>}
        </div>
      )}
      {room.aiArbiter && (
        <div className="ct-box ct-ai">
          <span className="ct-box-label">✦ Ask Accord AI</span>
          {advice ? (
            <>
              <p>
                A fair split by the agreed criteria: <strong>{withCommas(advice.toFreelancerDisplay)} {sym}</strong> to {room.freelancer.name},{" "}
                <strong>{withCommas(advice.toClientDisplay)} {sym}</strong> back to {room.client.name}. This is advice: nothing moves unless
                you both agree.
              </p>
              <AiFindings v={advice.verdict} />
              {role !== "arbitrator" && (
                <div className="jb-actions">
                  <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={tx.busy} onClick={() => setSplit(advice.toFreelancerDisplay.replace(/,/g, ""))}>
                    Use this split in my offer
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <p>
                Not sure what&apos;s fair? Accord AI reads the milestone&apos;s criteria, the submitted work and both sides&apos; notes, and
                suggests a split. It&apos;s free, private to this contract, and nothing is paid until you both agree.
              </p>
              <div className="jb-actions">
                <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={thinking} onClick={() => void askAi()}>
                  {thinking ? "Accord AI is reviewing the work…" : "Ask Accord AI for a fair split"}
                </button>
              </div>
            </>
          )}
          {aiError && <p className="jb-error" role="alert" style={{ margin: 0 }}>{aiError}</p>}
        </div>
      )}
      {role !== "arbitrator" && (
        <div className="ct-form">
          <span className="jb-label">{d.offer ? "Make a different offer" : "Offer a split"}</span>
          <div className="ct-split">
            <label className="jb-field">
              <span className="jb-muted">To {room.freelancer.name}</span>
              <span className="jb-suffix">
                <input className="jb-input" inputMode="decimal" value={split} disabled={tx.busy} onChange={(e) => setSplit(e.target.value)} />
                <span>{sym}</span>
              </span>
            </label>
            <span className="jb-muted">Back to {room.client.name}: <strong>{withCommas(rest)} {sym}</strong></span>
          </div>
          <div className="jb-actions">
            <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={tx.busy || !splitOk} onClick={() => void send("proposeSplit", [id, i, raw!])}>
              {tx.busy ? "Working…" : "Send offer"}
            </button>
          </div>
          <p className="jb-muted" style={{ margin: 0, fontSize: "0.86rem" }}>
            When the other side accepts, the escrow pays it out immediately. No fees.
          </p>
        </div>
      )}
      {role !== "arbitrator" &&
        (canArbitrate ? (
          <div className="jb-actions">
            <ConfirmButton
              label="Send to an Accord arbitrator"
              confirm="Yes, let an arbitrator decide"
              onConfirm={async () => void (await send("startArbitration", [id, i]))}
            />
          </div>
        ) : (
          <span className="ct-clock">
            <Icon name="clock" size={16} />
            If you can&apos;t agree, either of you can send this to an Accord arbitrator in {countdown(d.arbitrationOpensAt)}.
          </span>
        ))}
    </>
  );
}

function SubmitForm({
  room,
  m,
  tx,
  onSubmitted,
}: {
  room: ContractRoom;
  m: ContractMilestone;
  tx: ReturnType<typeof useWalletTx>;
  onSubmitted: (hash: string) => Promise<void>;
}) {
  const [links, setLinks] = useState<string[]>([""]);
  const [description, setDescription] = useState("");
  const okLinks = links.map((l) => l.trim()).filter(Boolean);
  const valid = okLinks.length > 0 && okLinks.every((l) => /^https?:\/\/\S+\.\S+/.test(l)) && description.trim().length > 0;

  const submit = () =>
    tx.run(async () => {
      const { hash } = await api<{ hash: `0x${string}` }>(`/api/contracts/${room.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ kind: "submission", milestone: m.index, links: okLinks, description }),
      });
      const { escrow, chainId } = escrowOf(room.id);
      await onSubmitted(await tx.send({ ...escrow, functionName: "submitWork", args: [chainId, m.index, hash] }));
    });

  return (
    <div className="ct-form">
      <span className="jb-label">{m.status === "changes_requested" ? "Resubmit your work" : "Submit your work"}</span>
      {links.map((l, k) => (
        <div key={k} className="jb-actions" style={{ flexWrap: "nowrap" }}>
          <input
            className="jb-input"
            placeholder="https://link-to-your-work"
            value={l}
            disabled={tx.busy}
            aria-label={`Link ${k + 1}`}
            onChange={(e) => setLinks((all) => all.map((x, j) => (j === k ? e.target.value : x)))}
          />
          {links.length > 1 && (
            <button type="button" className="db-icon-btn db-icon-btn--sm" aria-label={`Remove link ${k + 1}`} onClick={() => setLinks((all) => all.filter((_, j) => j !== k))}>
              ✕
            </button>
          )}
        </div>
      ))}
      {links.length < 5 && (
        <button type="button" className="db-link-btn" style={{ justifySelf: "start" }} onClick={() => setLinks((all) => [...all, ""])}>
          + Add another link
        </button>
      )}
      <label className="jb-field">
        <span className="jb-label">What&apos;s done</span>
        <textarea
          className="jb-textarea"
          style={{ minHeight: 110 }}
          maxLength={2000}
          disabled={tx.busy}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What you delivered and anything the client should check."
        />
      </label>
      <p className="jb-muted" style={{ margin: 0, fontSize: "0.85rem" }}>
        Your links and description are saved, and their fingerprint goes on-chain, so the record can&apos;t be changed later.
      </p>
      <div className="jb-actions">
        <button type="button" className="db-btn db-btn-primary" disabled={tx.busy || !valid} onClick={() => void submit()}>
          {tx.busy ? "Submitting…" : "Submit work"}
        </button>
      </div>
    </div>
  );
}
