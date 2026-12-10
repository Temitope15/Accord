"use client";

// Onboarding: one question per screen. Answers are kept in a local draft until the final step,
// where freelancers register their verified name on-chain and the profile is saved.
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount, useBalance, useSwitchChain, useWriteContract } from "wagmi";
import { useAuth } from "@/components/AuthProvider";
import { AccordMark } from "@/components/landing/AccordMark";
import { FAUCET_URL, explorerTxUrl, publicClient } from "@/lib/aevum";
import { ACCORD_PAYEE_REGISTRY_ABI } from "@/lib/contracts/abis";
import { AEVUM_CHAIN_ID, PAYEE_REGISTRY_ADDRESS } from "@/lib/contracts/config";
import { formatContractError } from "@/lib/errors";
import type { PortfolioItem, Role, User } from "@/lib/types";
import "./onboarding.css";

type Draft = {
  role: Role | null;
  display_name: string;
  headline: string;
  skills: string[];
  bio: string;
  portfolio: PortfolioItem[];
  links: { website: string; github: string; linkedin: string; x: string };
  company: string;
};

const EMPTY: Draft = {
  role: null,
  display_name: "",
  headline: "",
  skills: [],
  bio: "",
  portfolio: [],
  links: { website: "", github: "", linkedin: "", x: "" },
  company: "",
};

type StepId = "role" | "name" | "headline" | "skills" | "bio" | "portfolio" | "links" | "company" | "finish";
const FREELANCER_STEPS: StepId[] = ["role", "name", "headline", "skills", "bio", "portfolio", "links", "finish"];
const CLIENT_STEPS: StepId[] = ["role", "name", "company", "finish"];

const SKILL_SUGGESTIONS = [
  "Logo design", "Web design", "React", "Next.js", "Solidity", "Copywriting",
  "UI/UX", "Illustration", "Video editing", "SEO", "Mobile apps", "Data analysis",
];

const DRAFT_KEY = "accord.onboarding.draft";
const isUrl = (v: string) => /^https?:\/\/\S+\.\S+/.test(v.trim());

export default function OnboardingPage() {
  const router = useRouter();
  const auth = useAuth();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  // Restore an unfinished draft (survives a page refresh).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) setDraft({ ...EMPTY, ...JSON.parse(saved) });
    } catch {}
  }, []);
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  // Already onboarded → straight to the dashboard.
  useEffect(() => {
    if (auth.user) router.replace("/dashboard");
  }, [auth.user, router]);

  const steps = draft.role === "client" ? CLIENT_STEPS : FREELANCER_STEPS;
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const progress = auth.address ? (stepIndex + 1) / steps.length : 0;
  const update = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);

  const canContinue = useMemo(() => {
    switch (step) {
      case "role": return draft.role !== null;
      case "name": return draft.display_name.trim().length > 0 && new TextEncoder().encode(draft.display_name.trim()).length <= 80;
      case "portfolio": return draft.portfolio.every((p) => p.title.trim() && isUrl(p.url));
      case "links": return Object.values(draft.links).every((v) => !v.trim() || isUrl(v));
      default: return true;
    }
  }, [step, draft]);

  const go = (delta: number) => {
    setDirection(delta);
    setStepIndex((i) => Math.max(0, Math.min(steps.length - 1, i + delta)));
  };
  const next = () => canContinue && go(1);

  if (auth.loading) return <Shell progress={0}><div className="ob-center ob-muted">Loading…</div></Shell>;

  if (!auth.address) {
    return (
      <Shell progress={0}>
        <Screen k="welcome" direction={1}>
          <p className="ob-eyebrow">Welcome to Accord</p>
          <h1 className="ob-question">Hire or get hired. Get paid safely in tUSD8.</h1>
          <p className="ob-help">
            Your wallet is your account. Signing in is free: it&apos;s a signature, not a transaction.
          </p>
          <button className="ob-btn ob-btn-primary" onClick={auth.signIn}>
            Connect wallet
          </button>
          <p className="ob-hint">Works with MetaMask, Rabby, Coinbase Wallet and other browser wallets.</p>
          {auth.error && <p className="ob-error">{auth.error}</p>}
        </Screen>
      </Shell>
    );
  }

  return (
    <Shell progress={progress} onBack={stepIndex > 0 && step !== "finish" ? () => go(-1) : undefined}>
      <Screen k={step} direction={direction}>
        {step === "role" && (
          <>
            <h1 className="ob-question">How do you want to use Accord?</h1>
            <div className="ob-choices">
              {([
                ["client", "I want to hire", "Post jobs, hire freelancers and pay per milestone."],
                ["freelancer", "I want to work", "Find jobs, send proposals and get paid when work is approved."],
              ] as const).map(([value, title, body]) => (
                <button
                  key={value}
                  className={`ob-choice ${draft.role === value ? "is-selected" : ""}`}
                  onClick={() => {
                    update({ role: value });
                    setDirection(1);
                    setStepIndex(1);
                  }}
                >
                  <span className="ob-choice-title">{title}</span>
                  <span className="ob-choice-body">{body}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === "name" && (
          <>
            <h1 className="ob-question">What&apos;s your name?</h1>
            <p className="ob-help">
              {draft.role === "freelancer"
                ? "This becomes your verified name on-chain. Clients check it before they pay you, so use your real or business name."
                : "Freelancers will see this on your jobs and contracts."}
            </p>
            <input
              className="ob-input ob-input-xl"
              autoFocus
              maxLength={80}
              placeholder={draft.role === "freelancer" ? "e.g. Studio North" : "e.g. Ada Okafor"}
              value={draft.display_name}
              onChange={(e) => update({ display_name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && next()}
            />
          </>
        )}

        {step === "headline" && (
          <>
            <h1 className="ob-question">What do you do, in one line?</h1>
            <p className="ob-help">It&apos;s the first thing clients read on your profile.</p>
            <input
              className="ob-input ob-input-xl"
              autoFocus
              maxLength={120}
              placeholder="e.g. Brand designer for early-stage startups"
              value={draft.headline}
              onChange={(e) => update({ headline: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && next()}
            />
          </>
        )}

        {step === "skills" && <SkillsStep skills={draft.skills} onChange={(skills) => update({ skills })} />}

        {step === "bio" && (
          <>
            <h1 className="ob-question">Tell clients about yourself</h1>
            <p className="ob-help">Experience, how you work, what you&apos;re best at. Optional.</p>
            <textarea
              className="ob-input ob-textarea"
              autoFocus
              maxLength={2000}
              rows={6}
              placeholder="I've designed brands for 40+ startups…"
              value={draft.bio}
              onChange={(e) => update({ bio: e.target.value })}
            />
          </>
        )}

        {step === "portfolio" && (
          <PortfolioStep items={draft.portfolio} onChange={(portfolio) => update({ portfolio })} />
        )}

        {step === "links" && (
          <>
            <h1 className="ob-question">Where else can clients find you?</h1>
            <p className="ob-help">Optional. Full links, starting with https://</p>
            <div className="ob-stack">
              {([
                ["website", "Website"],
                ["github", "GitHub"],
                ["linkedin", "LinkedIn"],
                ["x", "X (Twitter)"],
              ] as const).map(([key, label]) => (
                <label key={key} className="ob-field">
                  <span>{label}</span>
                  <input
                    className={`ob-input ${draft.links[key] && !isUrl(draft.links[key]) ? "is-invalid" : ""}`}
                    placeholder="https://"
                    value={draft.links[key]}
                    onChange={(e) => update({ links: { ...draft.links, [key]: e.target.value } })}
                  />
                </label>
              ))}
            </div>
          </>
        )}

        {step === "company" && (
          <>
            <h1 className="ob-question">Are you hiring for a company?</h1>
            <p className="ob-help">Optional. Leave it empty if you&apos;re hiring for yourself.</p>
            <input
              className="ob-input ob-input-xl"
              autoFocus
              maxLength={80}
              placeholder="e.g. Northwind Labs"
              value={draft.company}
              onChange={(e) => update({ company: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && next()}
            />
          </>
        )}

        {step === "finish" && (
          <FinishStep
            draft={draft}
            onDone={(user) => {
              localStorage.removeItem(DRAFT_KEY);
              void auth.refresh();
              router.replace(user ? "/dashboard" : "/onboarding");
            }}
            onEdit={() => {
              setDirection(-1);
              setStepIndex(1);
            }}
          />
        )}

        {step !== "role" && step !== "finish" && (
          <div className="ob-actions">
            <button className="ob-btn ob-btn-primary" onClick={next} disabled={!canContinue}>
              Continue
            </button>
            {["headline", "skills", "bio", "portfolio", "links", "company"].includes(step) && (
              <button className="ob-btn ob-btn-ghost" onClick={() => go(1)}>
                Skip
              </button>
            )}
            <span className="ob-hint">or press Enter ↵</span>
          </div>
        )}
      </Screen>
    </Shell>
  );
}

function Shell({ children, progress, onBack }: { children: React.ReactNode; progress: number; onBack?: () => void }) {
  const auth = useAuth();
  return (
    <div className="ob-page">
      <div className="ob-progress" aria-hidden>
        <motion.div className="ob-progress-fill" animate={{ width: `${progress * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
      </div>
      <header className="ob-header">
        <Link href="/" className="ob-brand">
          <AccordMark size={30} /> <span>Accord</span>
        </Link>
        <div className="ob-header-right">
          {onBack && (
            <button className="ob-btn ob-btn-ghost ob-btn-sm" onClick={onBack}>
              ← Back
            </button>
          )}
          {auth.address && (
            <button className="ob-btn ob-btn-ghost ob-btn-sm" onClick={() => void auth.signOut()}>
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className="ob-main">{children}</main>
    </div>
  );
}

function Screen({ children, k, direction }: { children: React.ReactNode; k: string; direction: number }) {
  return (
    <AnimatePresence mode="wait" custom={direction}>
      <motion.section
        key={k}
        className="ob-screen"
        custom={direction}
        initial={{ opacity: 0, y: direction > 0 ? 28 : -28 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: direction > 0 ? -28 : 28 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.section>
    </AnimatePresence>
  );
}

function SkillsStep({ skills, onChange }: { skills: string[]; onChange: (s: string[]) => void }) {
  const [input, setInput] = useState("");
  const add = (raw: string) => {
    const s = raw.trim().slice(0, 30);
    if (s && !skills.some((x) => x.toLowerCase() === s.toLowerCase()) && skills.length < 15) onChange([...skills, s]);
    setInput("");
  };
  return (
    <>
      <h1 className="ob-question">What are your skills?</h1>
      <p className="ob-help">Pick a few or type your own and press Enter. Up to 15.</p>
      <input
        className="ob-input"
        autoFocus
        placeholder="Type a skill…"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === ",") && input.trim()) {
            e.preventDefault();
            e.stopPropagation();
            add(input);
          }
        }}
      />
      <div className="ob-chips">
        <AnimatePresence>
          {skills.map((s) => (
            <motion.button
              key={s}
              layout
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="ob-chip is-selected"
              onClick={() => onChange(skills.filter((x) => x !== s))}
            >
              {s} ✕
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <div className="ob-chips">
        {SKILL_SUGGESTIONS.filter((s) => !skills.includes(s)).map((s) => (
          <button key={s} className="ob-chip" onClick={() => add(s)}>
            + {s}
          </button>
        ))}
      </div>
    </>
  );
}

function PortfolioStep({ items, onChange }: { items: PortfolioItem[]; onChange: (p: PortfolioItem[]) => void }) {
  const set = (i: number, patch: Partial<PortfolioItem>) => onChange(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  return (
    <>
      <h1 className="ob-question">Show your best work</h1>
      <p className="ob-help">Add links to projects you&apos;re proud of. They&apos;re shown first on your profile.</p>
      <div className="ob-stack">
        <AnimatePresence initial={false}>
          {items.map((it, i) => (
            <motion.div
              key={i}
              className="ob-card"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
            >
              <div className="ob-card-row">
                <input className="ob-input" placeholder="Project title" maxLength={80} value={it.title} onChange={(e) => set(i, { title: e.target.value })} />
                <button className="ob-btn ob-btn-ghost ob-btn-sm" onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label="Remove">
                  ✕
                </button>
              </div>
              <input
                className={`ob-input ${it.url && !isUrl(it.url) ? "is-invalid" : ""}`}
                placeholder="https://link-to-the-work"
                value={it.url}
                onChange={(e) => set(i, { url: e.target.value })}
              />
              <input className="ob-input" placeholder="One line about it (optional)" maxLength={300} value={it.description} onChange={(e) => set(i, { description: e.target.value })} />
            </motion.div>
          ))}
        </AnimatePresence>
        {items.length < 6 && (
          <button className="ob-btn ob-btn-outline" onClick={() => onChange([...items, { title: "", url: "", description: "" }])}>
            + Add a project
          </button>
        )}
      </div>
    </>
  );
}

type FinishState = "review" | "registering" | "saving" | "done";

/** An error message from our own API, already written for the user. */
class ApiError extends Error {}

function FinishStep({ draft, onDone, onEdit }: { draft: Draft; onDone: (u: User | null) => void; onEdit: () => void }) {
  const auth = useAuth();
  const account = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const gas = useBalance({ address: auth.address as `0x${string}` | undefined, chainId: AEVUM_CHAIN_ID });
  const [state, setState] = useState<FinishState>("review");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [savedUser, setSavedUser] = useState<User | null>(null);
  const name = draft.display_name.trim();
  const isFreelancer = draft.role === "freelancer";
  const noGas = isFreelancer && gas.data?.value === 0n;

  const finish = async () => {
    setError(null);
    try {
      if (isFreelancer) {
        const address = auth.address as `0x${string}`;
        const record = await publicClient.readContract({
          address: PAYEE_REGISTRY_ADDRESS,
          abi: ACCORD_PAYEE_REGISTRY_ABI,
          functionName: "getPayee",
          args: [address],
        });
        if (!record.exists || record.displayName !== name) {
          setState("registering");
          if (account.chainId !== AEVUM_CHAIN_ID) await switchChainAsync({ chainId: AEVUM_CHAIN_ID });
          const hash = await writeContractAsync({
            address: PAYEE_REGISTRY_ADDRESS,
            abi: ACCORD_PAYEE_REGISTRY_ABI,
            functionName: "registerPayee",
            args: [name],
            chainId: AEVUM_CHAIN_ID,
          });
          setTxHash(hash);
          const receipt = await publicClient.waitForTransactionReceipt({ hash });
          if (receipt.status !== "success") throw new Error("The name registration failed on-chain.");
        }
      }
      setState("saving");
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, display_name: name }),
      });
      const body = await res.json();
      if (!res.ok) throw new ApiError(body.error ?? "Couldn't save your profile.");
      setSavedUser(body.user);
      setState("done");
    } catch (err) {
      setState("review");
      setError(err instanceof ApiError ? err.message : formatContractError(err));
    }
  };

  if (state === "done") {
    return (
      <div className="ob-done">
        <motion.div
          className="ob-done-badge"
          initial={{ scale: 0, rotate: -20 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 14 }}
        >
          ✓
        </motion.div>
        <h1 className="ob-question">You&apos;re all set, {name.split(" ")[0]}!</h1>
        <p className="ob-help">
          {isFreelancer ? "Your verified name is on-chain. Time to find your first job." : "Post your first job and start receiving proposals."}
        </p>
        {txHash && (
          <a className="ob-link" href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer">
            View your name registration on the explorer ↗
          </a>
        )}
        <button className="ob-btn ob-btn-primary" onClick={() => onDone(savedUser)}>
          Go to my dashboard →
        </button>
      </div>
    );
  }

  return (
    <>
      <h1 className="ob-question">Looks good?</h1>
      <div className="ob-summary">
        <Row label="You want to">{isFreelancer ? "Work as a freelancer" : "Hire freelancers"}</Row>
        <Row label="Name">{name}</Row>
        {isFreelancer && draft.headline && <Row label="Headline">{draft.headline}</Row>}
        {isFreelancer && draft.skills.length > 0 && <Row label="Skills">{draft.skills.join(", ")}</Row>}
        {isFreelancer && <Row label="Portfolio">{draft.portfolio.length ? `${draft.portfolio.length} project(s)` : "None yet"}</Row>}
        {!isFreelancer && draft.company && <Row label="Company">{draft.company}</Row>}
      </div>
      {isFreelancer && (
        <p className="ob-help">
          Finishing asks your wallet to register <strong>{name}</strong> as your verified name on QDay Aevum. It costs a
          tiny amount of tQDAY gas.
        </p>
      )}
      {noGas && (
        <p className="ob-error">
          Your wallet has no tQDAY for gas.{" "}
          <a href={FAUCET_URL} target="_blank" rel="noreferrer">
            Get free test tokens ↗
          </a>
        </p>
      )}
      {error && <p className="ob-error">{error}</p>}
      <div className="ob-actions">
        <button className="ob-btn ob-btn-primary" onClick={() => void finish()} disabled={state !== "review"}>
          {state === "registering" ? "Confirm in your wallet…" : state === "saving" ? "Saving…" : isFreelancer ? "Verify name & finish" : "Finish"}
        </button>
        <button className="ob-btn ob-btn-ghost" onClick={onEdit} disabled={state !== "review"}>
          Edit answers
        </button>
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ob-summary-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
