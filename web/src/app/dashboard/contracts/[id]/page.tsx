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
import type { ContractMilestone, ContractRoom } from "@/lib/types";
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
  const other = isClient ? room.freelancer : room.client;

  return (
    <div className="ct-room">
      <div className="jb-page">
        <section className="db-panel">
          <div className="jb-head">
            <div style={{ minWidth: 0 }}>
              <h1 className="jb-title">{room.title}</h1>
              <div className="ct-parties" style={{ marginTop: 8 }}>
                <span>{room.client.name} <small>client</small></span>
                <span aria-hidden="true">↔</span>
                <span>
                  {room.freelancer.name} <span className="db-verified" title="Name verified on-chain">✔</span> <small>freelancer</small>
                </span>
              </div>
            </div>
            <ContractPill c={room} />
          </div>
          <MoneyBar c={room} />
        </section>

        {room.status === "offered" && <OfferBanner room={room} onDone={after} />}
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
              {isClient
                ? `Approve each milestone to pay ${other.name} instantly from escrow.`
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
  if (room.role === "client") return m.status === "submitted";
  return m.status === "in_progress" || m.status === "changes_requested" || (m.status === "submitted" && Date.now() / 1000 > m.reviewDeadline);
}

function MilestoneCard({ room, m, onDone }: { room: ContractRoom; m: ContractMilestone; onDone: () => Promise<void> }) {
  const reduce = useReducedMotion();
  const mine = needsMe(room, m);
  const firstOpen = room.milestones.find((x) => needsMe(room, x))?.index === m.index;
  const [open, setOpen] = useState(firstOpen || m.status === "submitted");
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

  const stages = (
    <>
      <TxStages stage={tx.stage} txHash={tx.txHash} />
      {tx.error && <p className="jb-error" role="alert">{tx.error}</p>}
    </>
  );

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
          changing ? (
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
  return (
    <>
      {request}
      <SubmitForm room={room} m={m} tx={tx} onSubmitted={finish} />
      {stages}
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
