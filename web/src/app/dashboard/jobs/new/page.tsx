"use client";

// Post a job: one step at a time, like onboarding. The draft is kept in localStorage until it's posted.
// No money moves here: the price is paid into escrow only when the client hires.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { Money, api, withCommas } from "@/components/jobs/parts";
import { CATEGORIES } from "@/lib/categories";
import { type Currency, isSandboxEnabled, symbolOf } from "@/lib/currency";
import { formatTUSD8, parseTUSD8 } from "@/lib/decimals";
import "@/components/jobs/jobs.css";

type Row = { title: string; criteria: string; amount: string; dueInDays: string };
type Draft = { title: string; category: string; skills: string[]; description: string; milestones: Row[]; currency: Currency };

const EMPTY_ROW: Row = { title: "", criteria: "", amount: "", dueInDays: "7" };
const EMPTY: Draft = { title: "", category: "", skills: [], description: "", milestones: [{ ...EMPTY_ROW }], currency: "tusd8" };
const DRAFT_KEY = "accord.job.draft";
const STEPS = ["title", "category", "description", "milestones", "review"] as const;
type Step = (typeof STEPS)[number];

const SKILL_SUGGESTIONS: Record<string, string[]> = {
  "Freelance Dev": ["React", "Next.js", "Node.js", "TypeScript", "Python", "APIs"],
  "UI/UX Design": ["Figma", "Web design", "Logo design", "Branding", "Prototyping"],
  "Smart Audits": ["Solidity", "Security review", "Foundry", "Hardhat", "EVM"],
  "AI & Data Ops": ["Data analysis", "Machine learning", "Python", "SQL", "LLMs"],
  "Creator Studios": ["Video editing", "Illustration", "Copywriting", "Animation"],
};

/** Raw units for a typed amount, or null when it isn't a valid positive amount. */
function rawAmount(v: string): bigint | null {
  try {
    const n = parseTUSD8(v.trim());
    return n > 0n && n <= 1_000_000n * 1_000_000n ? n : null;
  } catch {
    return null;
  }
}
const validDays = (v: string) => /^\d+$/.test(v.trim()) && +v >= 1 && +v <= 365;
const rowOk = (r: Row) => r.title.trim() && r.criteria.trim() && rawAmount(r.amount) !== null && validDays(r.dueInDays);

export default function PostJob() {
  const router = useRouter();
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [skill, setSkill] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) setDraft({ ...EMPTY, ...JSON.parse(saved) });
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft, loaded]);

  const step: Step = STEPS[i];
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setRow = (k: number, patch: Partial<Row>) =>
    update({ milestones: draft.milestones.map((r, j) => (j === k ? { ...r, ...patch } : r)) });

  const total = useMemo(
    () => draft.milestones.reduce((sum, r) => sum + (rawAmount(r.amount) ?? 0n), 0n),
    [draft.milestones]
  );

  const ok: Record<Step, boolean> = {
    title: draft.title.trim().length >= 5 && draft.title.trim().length <= 120,
    category: (CATEGORIES as readonly string[]).includes(draft.category),
    description: draft.description.trim().length >= 20,
    milestones: draft.milestones.length >= 1 && draft.milestones.every(rowOk),
    review: true,
  };

  const go = (d: number) => {
    setDir(d);
    setError(null);
    setI((x) => Math.max(0, Math.min(STEPS.length - 1, x + d)));
  };

  const addSkill = (s: string) => {
    const v = s.trim().slice(0, 30);
    if (v && !draft.skills.includes(v) && draft.skills.length < 15) update({ skills: [...draft.skills, v] });
    setSkill("");
  };

  const post = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/jobs", {
        method: "POST",
        body: JSON.stringify({
          title: draft.title,
          category: draft.category,
          skills: draft.skills,
          description: draft.description,
          milestones: draft.milestones.map((r) => ({ ...r, amount: r.amount.trim(), dueInDays: r.dueInDays.trim() })),
          currency: draft.currency,
        }),
      });
      localStorage.removeItem(DRAFT_KEY);
      router.push(`/dashboard/jobs/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (user && user.role !== "client") {
    return (
      <div className="db-empty db-empty--center">
        <span>Posting jobs is for clients. Looking for work instead?</span>
        <Link href="/jobs" className="db-btn db-btn-primary db-btn-sm">Find work</Link>
      </div>
    );
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement) && ok[step] && step !== "review") {
      e.preventDefault();
      go(1);
    }
  };

  return (
    <section className="db-panel" onKeyDown={onEnter}>
      <div className="jb-stepper">
        <div className="jb-progress" aria-hidden="true">
          <motion.div animate={{ width: `${((i + 1) / STEPS.length) * 100}%` }} transition={{ duration: reduce ? 0 : 0.3 }} />
        </div>
        <span className="jb-step-count">Step {i + 1} of {STEPS.length}</span>

        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={step}
            className="jb-step-body"
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: 40 * dir }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: -40 * dir }}
            transition={{ duration: 0.22 }}
          >
            {step === "title" && (
              <>
                <h1 className="jb-question">What do you need done?</h1>
                <p className="jb-help">A short, clear title gets better proposals. For example, &quot;Landing page for a fintech startup&quot;.</p>
                <input
                  className="jb-input"
                  autoFocus
                  value={draft.title}
                  maxLength={120}
                  onChange={(e) => update({ title: e.target.value })}
                  placeholder="Job title"
                />
                <span className="jb-count">{draft.title.trim().length} / 120 (at least 5)</span>
              </>
            )}

            {step === "category" && (
              <>
                <h1 className="jb-question">Which category fits best?</h1>
                <div className="jb-cats" role="radiogroup">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={draft.category === c}
                      className={`jb-cat${draft.category === c ? " is-selected" : ""}`}
                      onClick={() => update({ category: c })}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <p className="jb-help">Skills you need (optional, up to 15):</p>
                <div className="jb-chips">
                  {draft.skills.map((s) => (
                    <button key={s} type="button" className="jb-chip-btn is-on" onClick={() => update({ skills: draft.skills.filter((x) => x !== s) })} aria-label={`Remove ${s}`}>
                      {s} ✕
                    </button>
                  ))}
                  {(SKILL_SUGGESTIONS[draft.category] ?? []).filter((s) => !draft.skills.includes(s)).map((s) => (
                    <button key={s} type="button" className="jb-chip-btn" onClick={() => addSkill(s)}>+ {s}</button>
                  ))}
                </div>
                <input
                  className="jb-input"
                  value={skill}
                  maxLength={30}
                  onChange={(e) => setSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && skill.trim()) {
                      e.preventDefault();
                      e.stopPropagation();
                      addSkill(skill);
                    }
                  }}
                  placeholder="Type a skill and press Enter"
                />
              </>
            )}

            {step === "description" && (
              <>
                <h1 className="jb-question">Describe the job</h1>
                <p className="jb-help">What you need, what you already have, and anything the freelancer should know.</p>
                <textarea
                  className="jb-textarea"
                  autoFocus
                  style={{ minHeight: 220 }}
                  value={draft.description}
                  maxLength={5000}
                  onChange={(e) => update({ description: e.target.value })}
                />
                <span className="jb-count">{draft.description.trim().length} / 5000 (at least 20)</span>
              </>
            )}

            {step === "milestones" && (
              <>
                <h1 className="jb-question">Split it into milestones</h1>
                <p className="jb-help">
                  Each milestone is paid as soon as you approve it. Say what &quot;done&quot; means so there&apos;s no doubt later.
                </p>
                {isSandboxEnabled() && (
                  <div className="jb-currency" role="radiogroup" aria-label="Pay in">
                    {(
                      [
                        ["tusd8", "tUSD8", "QDay's test stablecoin. Get it free from the QDay faucet."],
                        ["sandbox", "Sandbox dollars", "Play money for trying real-size budgets. Mint any amount from your Home page."],
                      ] as const
                    ).map(([c, name, help]) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={draft.currency === c}
                        className={`jb-cat jb-currency-opt${draft.currency === c ? " is-selected" : ""}`}
                        onClick={() => update({ currency: c })}
                      >
                        <strong>{name}</strong>
                        <small>{help}</small>
                      </button>
                    ))}
                  </div>
                )}
                <AnimatePresence initial={false}>
                  {draft.milestones.map((r, k) => (
                    <motion.div
                      key={k}
                      className="jb-ms-row"
                      initial={reduce ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    >
                      <input className="jb-input" aria-label={`Milestone ${k + 1} title`} placeholder={`Milestone ${k + 1}`} maxLength={80} value={r.title} onChange={(e) => setRow(k, { title: e.target.value })} />
                      <span className="jb-suffix">
                        <input className="jb-input" aria-label={`Milestone ${k + 1} amount`} inputMode="decimal" placeholder="Amount" value={r.amount} onChange={(e) => setRow(k, { amount: e.target.value })} />
                        <span>{symbolOf(draft.currency)}</span>
                      </span>
                      <span className="jb-suffix">
                        <input className="jb-input" aria-label={`Milestone ${k + 1} due in days`} inputMode="numeric" value={r.dueInDays} onChange={(e) => setRow(k, { dueInDays: e.target.value })} />
                        <span>days</span>
                      </span>
                      <button
                        type="button"
                        className="db-icon-btn"
                        aria-label={`Remove milestone ${k + 1}`}
                        disabled={draft.milestones.length === 1}
                        onClick={() => update({ milestones: draft.milestones.filter((_, j) => j !== k) })}
                      >
                        ✕
                      </button>
                      <input className="jb-input jb-criteria" aria-label={`Milestone ${k + 1}: what done means`} placeholder='What "done" means (e.g. "Deployed and reviewed on staging")' maxLength={500} value={r.criteria} onChange={(e) => setRow(k, { criteria: e.target.value })} />
                    </motion.div>
                  ))}
                </AnimatePresence>
                <div className="jb-head">
                  <button
                    type="button"
                    className="db-btn db-btn-outline db-btn-sm"
                    disabled={draft.milestones.length >= 10}
                    onClick={() => update({ milestones: [...draft.milestones, { ...EMPTY_ROW }] })}
                  >
                    <Icon name="plus" size={14} /> Add milestone
                  </button>
                  <span className="jb-total" style={{ gap: 16 }}>
                    <span>Total</span>
                    <Money display={formatTUSD8(total)} currency={draft.currency} />
                  </span>
                </div>
                <p className="jb-help" style={{ fontSize: "0.85rem" }}>
                  Amounts up to 6 decimals. Due dates count from when the freelancer accepts the contract (1 to 365 days).
                </p>
              </>
            )}

            {step === "review" && (
              <>
                <h1 className="jb-question">Review and post</h1>
                <div className="jb-review">
                  <ReviewRow label="Title" onEdit={() => { setDir(-1); setI(0); }}>{draft.title}</ReviewRow>
                  <ReviewRow label="Category" onEdit={() => { setDir(-1); setI(1); }}>
                    {draft.category}
                    {draft.skills.length > 0 && <span className="jb-muted"> · {draft.skills.join(", ")}</span>}
                  </ReviewRow>
                  <ReviewRow label="Description" onEdit={() => { setDir(-1); setI(2); }}>
                    <span className="jb-card-desc">{draft.description}</span>
                  </ReviewRow>
                  <ReviewRow label="Pay in" onEdit={() => { setDir(-1); setI(3); }}>
                    {draft.currency === "sandbox" ? "Sandbox dollars (sbUSD)" : "tUSD8"}
                  </ReviewRow>
                  <ReviewRow label="Milestones" onEdit={() => { setDir(-1); setI(3); }}>
                    {draft.milestones.map((r, k) => (
                      <div key={k}>
                        {k + 1}. {r.title}: <strong>{withCommas(formatTUSD8(rawAmount(r.amount) ?? 0n))} {symbolOf(draft.currency)}</strong>, due in {r.dueInDays} days
                      </div>
                    ))}
                  </ReviewRow>
                </div>
                <div className="jb-total">
                  <span>Total budget</span>
                  <Money display={formatTUSD8(total)} currency={draft.currency} />
                </div>
                <p className="jb-note">
                  Posting is free and nothing is paid yet. When you hire someone, the total is held safely in escrow and each
                  milestone is paid only when you approve it.
                </p>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        {error && <p className="jb-error" role="alert">{error}</p>}

        <div className="jb-step-nav">
          <button type="button" className="db-btn db-btn-outline" onClick={() => go(-1)} disabled={i === 0 || busy}>
            Back
          </button>
          {step === "review" ? (
            <button type="button" className="db-btn db-btn-primary" onClick={() => void post()} disabled={busy}>
              {busy ? "Posting…" : "Post job"}
            </button>
          ) : (
            <button type="button" className="db-btn db-btn-primary" onClick={() => go(1)} disabled={!ok[step]}>
              Continue <Icon name="arrow" size={14} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function ReviewRow({ label, children, onEdit }: { label: string; children: React.ReactNode; onEdit: () => void }) {
  return (
    <div className="jb-review-row">
      <span>{label}</span>
      <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>{children}</div>
      <button type="button" className="db-link-btn" onClick={onEdit}>Edit</button>
    </div>
  );
}
