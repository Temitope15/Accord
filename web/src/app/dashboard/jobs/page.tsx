"use client";

// My jobs (client): every job I've posted, with its status and proposal counts.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/dashboard/icons";
import { JobCard, api } from "@/components/jobs/parts";
import type { MyJob } from "@/lib/types";
import "@/components/jobs/jobs.css";

export default function MyJobs() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<MyJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role !== "client") return;
    api<{ items: MyJob[] }>("/api/my/jobs")
      .then((r) => setJobs(r.items))
      .catch((e: Error) => setError(e.message));
  }, [user?.role]);

  if (user?.role !== "client") {
    return (
      <div className="db-empty db-empty--center">
        <span>Posting jobs is for clients. Looking for work instead?</span>
        <Link href="/jobs" className="db-btn db-btn-primary db-btn-sm">Find work</Link>
      </div>
    );
  }

  return (
    <div className="jb-page">
      <section className="db-panel">
        <div className="jb-head">
          <div>
            <h1 className="jb-title">My jobs</h1>
            <p className="jb-sub">Jobs you&apos;ve posted and the proposals they&apos;ve received.</p>
          </div>
          <Link href="/dashboard/jobs/new" className="db-btn db-btn-primary">
            <Icon name="plus" size={16} /> Post a job
          </Link>
        </div>
      </section>

      {error && <p className="jb-error" role="alert">{error}</p>}
      {!jobs && !error ? (
        <div className="jb-list">{[0, 1].map((i) => <div key={i} className="db-skeleton" style={{ minHeight: 150 }} />)}</div>
      ) : jobs && jobs.length === 0 ? (
        <div className="db-empty db-empty--center">
          <Icon name="briefcase" size={28} />
          <span>You haven&apos;t posted a job yet.</span>
          <Link href="/dashboard/jobs/new" className="db-btn db-btn-primary db-btn-sm">Post your first job</Link>
        </div>
      ) : (
        <div className="jb-list">
          {jobs?.map((j) => (
            <JobCard
              key={j.id}
              job={j}
              href={`/dashboard/jobs/${j.id}`}
              extra={
                <span className="jb-client-line">
                  <strong>{j.counts.submitted} waiting</strong>
                  {j.counts.declined > 0 && <span>· {j.counts.declined} declined</span>}
                  {j.counts.withdrawn > 0 && <span>· {j.counts.withdrawn} withdrawn</span>}
                </span>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
