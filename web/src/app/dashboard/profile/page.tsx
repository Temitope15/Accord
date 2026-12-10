"use client";

// Edit my profile: everything onboarding asked, plus portfolio pieces and links. A freelancer's name is the
// name verified on-chain (payments can only go to it), so it isn't editable here.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { api } from "@/components/jobs/parts";
import type { PortfolioItem, User } from "@/lib/types";
import "@/components/jobs/jobs.css";

type Links = User["links"];
const LINKS: { key: keyof Links; label: string }[] = [
  { key: "website", label: "Website" },
  { key: "github", label: "GitHub" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "x", label: "X" },
];

export default function EditProfile() {
  const { user, refresh } = useAuth();
  const [form, setForm] = useState<User | null>(null);
  const [skill, setSkill] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user && !form) setForm({ ...user, portfolio: user.portfolio ?? [], links: user.links ?? {}, skills: user.skills ?? [] });
  }, [user, form]);
  if (!form) return <div className="db-skeleton" style={{ minHeight: 320 }} />;

  const isFreelancer = form.role === "freelancer";
  const set = (patch: Partial<User>) => {
    setSaved(false);
    setForm((f) => (f ? { ...f, ...patch } : f));
  };
  const setItem = (k: number, patch: Partial<PortfolioItem>) => set({ portfolio: form.portfolio.map((p, j) => (j === k ? { ...p, ...patch } : p)) });
  const addSkill = () => {
    const v = skill.trim().slice(0, 30);
    if (v && !form.skills.includes(v) && form.skills.length < 15) set({ skills: [...form.skills, v] });
    setSkill("");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          role: form.role,
          display_name: form.display_name,
          headline: form.headline,
          bio: form.bio,
          skills: form.skills,
          portfolio: form.portfolio.filter((p) => p.title.trim() || p.url.trim()),
          links: form.links,
          company: form.company,
        }),
      });
      await refresh();
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="jb-page" onSubmit={save}>
      <section className="db-panel">
        <div className="jb-head">
          <div>
            <h1 className="jb-title">Your profile</h1>
            <p className="jb-sub">
              {isFreelancer ? "Clients see this when you send a proposal." : "Freelancers see this on your job posts."}
            </p>
          </div>
          <Link href={`/people/${form.address}`} className="db-btn db-btn-outline db-btn-sm">
            View public profile <Icon name="arrow" size={14} />
          </Link>
        </div>

        <label className="jb-field">
          <span className="jb-label">Name</span>
          <input
            className="jb-input"
            value={form.display_name}
            maxLength={80}
            readOnly={isFreelancer}
            onChange={(e) => set({ display_name: e.target.value })}
          />
          {isFreelancer && (
            <small className="jb-muted">This is your name verified on-chain. Clients check it before paying, so it can&apos;t be changed here.</small>
          )}
        </label>
        <label className="jb-field">
          <span className="jb-label">Headline</span>
          <input
            className="jb-input"
            value={form.headline}
            maxLength={120}
            placeholder={isFreelancer ? "e.g. Product designer for fintech apps" : "e.g. Founder hiring for our launch"}
            onChange={(e) => set({ headline: e.target.value })}
          />
        </label>
        {!isFreelancer && (
          <label className="jb-field">
            <span className="jb-label">Company (optional)</span>
            <input className="jb-input" value={form.company} maxLength={80} onChange={(e) => set({ company: e.target.value })} />
          </label>
        )}
        <label className="jb-field">
          <span className="jb-label">About</span>
          <textarea className="jb-textarea" maxLength={2000} value={form.bio} onChange={(e) => set({ bio: e.target.value })} />
        </label>
        <div className="jb-field">
          <span className="jb-label">Skills (up to 15)</span>
          <div className="jb-chips">
            {form.skills.map((s) => (
              <button key={s} type="button" className="jb-chip-btn is-on" aria-label={`Remove ${s}`} onClick={() => set({ skills: form.skills.filter((x) => x !== s) })}>
                {s} ✕
              </button>
            ))}
          </div>
          <input
            className="jb-input"
            value={skill}
            maxLength={30}
            placeholder="Type a skill and press Enter"
            onChange={(e) => setSkill(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addSkill();
              }
            }}
          />
        </div>
      </section>

      {isFreelancer && (
        <section className="db-panel">
          <h2 className="jb-section-title">Portfolio</h2>
          <p className="jb-sub" style={{ marginTop: 0 }}>Up to 6 pieces of work, each with a link.</p>
          {form.portfolio.map((p, k) => (
            <div key={k} className="ct-box" style={{ marginBottom: 10 }}>
              <div className="jb-two">
                <input className="jb-input" aria-label={`Piece ${k + 1} title`} placeholder="Title" maxLength={80} value={p.title} onChange={(e) => setItem(k, { title: e.target.value })} />
                <input className="jb-input" aria-label={`Piece ${k + 1} link`} placeholder="https://…" maxLength={300} value={p.url} onChange={(e) => setItem(k, { url: e.target.value })} />
              </div>
              <input
                className="jb-input"
                aria-label={`Piece ${k + 1} description`}
                placeholder="What you did (optional)"
                maxLength={300}
                value={p.description ?? ""}
                onChange={(e) => setItem(k, { description: e.target.value })}
              />
              <button type="button" className="db-link-btn" style={{ justifySelf: "start" }} onClick={() => set({ portfolio: form.portfolio.filter((_, j) => j !== k) })}>
                Remove
              </button>
            </div>
          ))}
          {form.portfolio.length < 6 && (
            <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => set({ portfolio: [...form.portfolio, { title: "", url: "", description: "" }] })}>
              <Icon name="plus" size={14} /> Add a piece
            </button>
          )}
        </section>
      )}

      <section className="db-panel">
        <h2 className="jb-section-title">Links</h2>
        <div className="jb-two">
          {LINKS.map(({ key, label }) => (
            <label key={key} className="jb-field">
              <span className="jb-label">{label}</span>
              <input
                className="jb-input"
                placeholder="https://…"
                maxLength={300}
                value={form.links[key] ?? ""}
                onChange={(e) => set({ links: { ...form.links, [key]: e.target.value } })}
              />
            </label>
          ))}
        </div>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      <div className="jb-actions">
        <button type="submit" className="db-btn db-btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </button>
        {saved && <span className="jb-muted" role="status">Saved ✔</span>}
      </div>
    </form>
  );
}
