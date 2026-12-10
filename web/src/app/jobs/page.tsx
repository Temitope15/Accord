"use client";

// Find work: open jobs, newest first, with search and filters. Public.
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/dashboard/icons";
import { JobCard, api } from "@/components/jobs/parts";
import { CATEGORIES } from "@/lib/categories";
import type { Job, JobPage } from "@/lib/types";

type Filters = { q: string; category: string; minBudget: string; maxBudget: string };
const EMPTY: Filters = { q: "", category: "", minBudget: "", maxBudget: "" };

const query = (f: Filters, before?: string) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v.trim()) p.set(k, v.trim());
  if (before) p.set("before", before);
  return p.toString();
};

export default function FindWork() {
  const [form, setForm] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (f: Filters, before?: string) => {
    setBusy(true);
    setError(null);
    try {
      const page = await api<JobPage>(`/api/jobs?${query(f, before)}`);
      setJobs((prev) => (before && prev ? [...prev, ...page.items] : page.items));
      setNext(page.nextBefore);
    } catch (err) {
      setError((err as Error).message);
      if (!before) setJobs([]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => void load(applied), [applied, load]);

  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const filtered = Object.values(applied).some((v) => v.trim());

  return (
    <div className="jb-page">
      <section className="db-panel">
        <div>
          <h1 className="jb-title">Find work</h1>
          <p className="jb-sub">Every job is paid through milestone escrow: the money is locked before you start.</p>
        </div>
        <form
          className="jb-search"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(form);
          }}
        >
          <label className="jb-field">
            <span className="jb-label">Search</span>
            <input className="jb-input" value={form.q} onChange={set("q")} placeholder="Title, skill or keyword" maxLength={100} />
          </label>
          <label className="jb-field">
            <span className="jb-label">Category</span>
            <select className="jb-select" value={form.category} onChange={set("category")}>
              <option value="">All categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="jb-field">
            <span className="jb-label">Min budget</span>
            <input className="jb-input" inputMode="decimal" value={form.minBudget} onChange={set("minBudget")} placeholder="tUSD8" />
          </label>
          <label className="jb-field">
            <span className="jb-label">Max budget</span>
            <input className="jb-input" inputMode="decimal" value={form.maxBudget} onChange={set("maxBudget")} placeholder="tUSD8" />
          </label>
          <button type="submit" className="db-btn db-btn-primary">
            <Icon name="search" size={16} /> Search
          </button>
        </form>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}

      {jobs === null ? (
        <div className="jb-list">{[0, 1, 2].map((i) => <div key={i} className="db-skeleton" style={{ minHeight: 150 }} />)}</div>
      ) : jobs.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="briefcase" size={28} />
          <span>{filtered ? "No open jobs match those filters." : "No open jobs yet. Check back soon."}</span>
          {filtered && (
            <button type="button" className="db-link-btn" onClick={() => { setForm(EMPTY); setApplied(EMPTY); }}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="jb-list">
          {jobs.map((j) => <JobCard key={j.id} job={j} href={`/jobs/${j.id}`} />)}
          {next && (
            <div className="jb-more">
              <button type="button" className="db-btn db-btn-outline" disabled={busy} onClick={() => void load(applied, next)}>
                {busy ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
