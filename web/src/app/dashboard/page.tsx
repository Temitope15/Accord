"use client";

// Home: greeting + stats, then to-dos beside "how it works", then recent notifications.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { TestMoney } from "@/components/contracts/TestMoney";
import { Icon, type IconName } from "@/components/dashboard/icons";
import { timeAgo, useNotifications } from "@/components/dashboard/NotificationsProvider";
import type { DashboardStat, DashboardSummary, Notification, NotificationKind, Role, User } from "@/lib/types";

const TONES = ["green", "sky", "lemonade", "baby"] as const;

const STAT_META: Record<string, { icon: IconName; hint: string }> = {
  open_jobs: { icon: "briefcase", hint: "Accepting proposals" },
  contracts: { icon: "handshake", hint: "Paid through escrow" },
  proposals_waiting: { icon: "inbox", hint: "Waiting for your review" },
  proposals_sent: { icon: "send", hint: "Sent to clients" },
  times_hired: { icon: "check", hint: "Proposals that won" },
  unread: { icon: "bell", hint: "New since your last visit" },
};

const KIND_LABEL: Record<NotificationKind, string> = {
  proposal_received: "Proposal",
  hired: "Hired",
  contract_accepted: "Contract",
  work_submitted: "Work submitted",
  changes_requested: "Changes",
  milestone_paid: "Payment",
  milestone_rejected: "Dispute",
  offer_received: "Offer",
  sent_to_arbitration: "Arbitration",
  ruling_made: "Ruling",
  contract_ended: "Contract",
  feedback_received: "Feedback",
  proposal_declined: "Proposal",
};

const STEPS: Record<Role, { title: string; body: string }[]> = {
  client: [
    { title: "Post a job", body: "Describe the work and split it into milestones." },
    { title: "Hire & fund escrow", body: "Pick a proposal. The full price waits safely in escrow." },
    { title: "Approve milestones", body: "Each approval pays the freelancer instantly." },
    { title: "Disputes? Accord AI settles them", body: "Reject a milestone and only it is held. Accord AI checks the work against the brief and rules on the split." },
  ],
  freelancer: [
    { title: "Show your work", body: "Add portfolio pieces so clients trust you." },
    { title: "Send proposals", body: "Pitch for jobs that match your skills." },
    { title: "Accept a contract", body: "The client's money is already in escrow." },
    { title: "Get paid per milestone", body: "Approved work pays out instantly. If fair work is refused, Accord AI checks it against the brief." },
  ],
};

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Index of the step this user is on, from the stats they already have. */
function currentStep(user: User, stats: DashboardStat[]): number {
  const v = (k: string) => stats.find((s) => s.key === k)?.value ?? 0;
  if (user.role === "client") return v("contracts") > 0 ? 2 : v("open_jobs") > 0 ? 1 : 0;
  if (v("contracts") > 0) return 3;
  if (v("proposals_sent") > 0) return 2;
  return user.portfolio.length > 0 ? 1 : 0;
}

export default function DashboardHome() {
  const { user } = useAuth();
  const { unread } = useNotifications();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/dashboard", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s: DashboardSummary) => live && setSummary(s))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  if (!user) return null;

  const stats: DashboardStat[] = summary
    ? [...summary.stats, { key: "unread", label: "Unread notifications", value: unread }]
    : [];

  return (
    <div className="db-home">
      <section className="db-panel db-hero" aria-labelledby="hello-h">
        <div className="db-hero-head">
          <span className="db-hero-icon"><Icon name="home" size={20} /></span>
          <div>
            <h2 id="hello-h" className="db-hero-title">
              {greeting()}, {user.display_name.split(" ")[0]}
            </h2>
            <p className="db-hero-sub">
              {user.role === "client"
                ? "Here's what's happening with your jobs, contracts and payments."
                : "Here's what's happening with your proposals, contracts and earnings."}
            </p>
          </div>
        </div>

        <div className="db-stats">
          {stats.map((s, i) => {
            const meta = STAT_META[s.key] ?? { icon: "check" as IconName, hint: "" };
            return (
              <div key={s.key} className="db-stat">
                <div className="db-stat-top">
                  <span className={`db-stat-icon is-${TONES[i % TONES.length]}`}>
                    <Icon name={meta.icon} size={22} />
                  </span>
                  <div className="db-stat-numbers">
                    <span className="db-stat-value">{s.value}</span>
                    <span className="db-stat-label">{s.label}</span>
                  </div>
                </div>
                <div className="db-stat-foot">{meta.hint}</div>
              </div>
            );
          })}
          {!summary && !error && [0, 1, 2, 3].map((i) => <div key={i} className="db-stat db-skeleton" />)}
          {error && <p className="db-empty db-stats-error">We couldn't load your numbers. Refresh to try again.</p>}
        </div>
      </section>

      <TestMoney />

      <div className="db-row">
        <section className="db-panel" aria-labelledby="todos-h">
          <div className="db-panel-head">
            <div>
              <h2 id="todos-h" className="db-panel-title">What needs you</h2>
              <p className="db-panel-sub">Things waiting on you, most urgent first.</p>
            </div>
            {summary && summary.todos.length > 0 && <span className="db-count">{summary.todos.length}</span>}
          </div>
          {error ? (
            <p className="db-empty">We couldn't load your to-dos. Refresh to try again.</p>
          ) : !summary ? (
            <div className="db-skeleton" />
          ) : summary.todos.length === 0 ? (
            <div className="db-empty db-empty--center">
              <Icon name="check" size={28} />
              <span>You're all caught up.</span>
            </div>
          ) : (
            <ul className="db-todos">
              {summary.todos.map((t) => (
                <li key={t.kind + t.title} className="db-todo">
                  <span className="db-todo-icon"><Icon name="clock" size={18} /></span>
                  <span className="db-todo-text">
                    <span className="db-todo-title">{t.title}</span>
                    {t.dueAt && <span className="db-todo-due">Due {new Date(t.dueAt).toLocaleDateString()}</span>}
                  </span>
                  {t.link ? (
                    <Link href={t.link} className="db-btn db-btn-primary db-btn-sm">
                      Open <Icon name="arrow" size={14} />
                    </Link>
                  ) : (
                    <span className="db-soon">Soon</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="db-panel db-panel--deep" aria-labelledby="steps-h">
          <h2 id="steps-h" className="db-panel-title">How Accord works</h2>
          <p className="db-panel-sub">
            {user.role === "client" ? "Pay only for work you approve." : "Get paid for every milestone you deliver."}
          </p>
          <ol className="db-steps">
            {STEPS[user.role].map((step, i) => {
              const at = summary ? currentStep(user, summary.stats) : -1;
              const state = i < at ? "is-done" : i === at ? "is-current" : "";
              return (
                <li key={step.title} className={`db-step ${state}`}>
                  <span className="db-step-num">{i < at ? "✔" : i + 1}</span>
                  <span>
                    <strong>{step.title}</strong>
                    <small>{step.body}</small>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>

      <RecentNotifications />
    </div>
  );
}

function RecentNotifications() {
  const router = useRouter();
  const { items, loaded, hasMore, loadMore, markRead, markAllRead, unread } = useNotifications();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const shown = all ? items : items.slice(0, 5);

  const open = (n: Notification) => {
    void markRead([n.id]);
    if (n.link) router.push(n.link);
  };

  const more = async () => {
    if (!all) return setAll(true);
    setBusy(true);
    await loadMore().finally(() => setBusy(false));
  };

  return (
    <section className="db-panel db-panel--flush" aria-labelledby="notifs-h">
      <div className="db-panel-head db-panel-head--pad">
        <div>
          <h2 id="notifs-h" className="db-panel-title">Recent notifications</h2>
          <p className="db-panel-sub">{!loaded ? "Loading…" : unread > 0 ? `${unread} unread` : "You've read everything."}</p>
        </div>
        {unread > 0 && (
          <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => void markAllRead()}>
            Mark all read
          </button>
        )}
      </div>

      {!loaded ? (
        <div className="db-skeleton db-skeleton--inset" />
      ) : items.length === 0 ? (
        <div className="db-empty db-empty--center db-empty--inset">
          <Icon name="inbox" size={28} />
          <span>Nothing yet. New proposals, payments and contract updates will show up here.</span>
        </div>
      ) : (
        <>
          <table className="db-table">
            <thead>
              <tr>
                <th scope="col">Notification</th>
                <th scope="col">Type</th>
                <th scope="col">When</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="db-sr">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((n) => (
                <tr key={n.id} className={n.read ? "" : "is-unread"}>
                  <td>
                    <span className="db-table-title">
                      <span className="db-notif-dot" aria-hidden="true" />
                      {n.title}
                    </span>
                  </td>
                  <td><span className="db-tag">{KIND_LABEL[n.kind] ?? n.kind}</span></td>
                  <td className="db-table-muted">{timeAgo(n.createdAt)}</td>
                  <td>
                    <span className={`db-status ${n.read ? "is-read" : "is-new"}`}>{n.read ? "Read" : "New"}</span>
                  </td>
                  <td className="db-table-action">
                    <button type="button" className="db-icon-btn db-icon-btn--sm" aria-label={`Open: ${n.title}`} onClick={() => open(n)}>
                      <Icon name="arrow" size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!all ? items.length > 5 || hasMore : hasMore) && (
            <div className="db-table-foot">
              <button type="button" className="db-link-btn" disabled={busy} onClick={() => void more()}>
                {busy ? "Loading…" : all ? "Load more" : "See all"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
