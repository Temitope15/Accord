"use client";

// Public profile: what the person wrote about themselves, their on-chain verified name, and their on-chain
// track record (jobs, rating, disputes). Linked from proposals, contracts and job posts.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { initials, shortAddress } from "@/components/dashboard/nav";
import { api, withCommas } from "@/components/jobs/parts";
import { explorerAddressUrl } from "@/lib/aevum";
import { formatTUSD8 } from "@/lib/decimals";
import type { TrackRecord, User } from "@/lib/types";

type Profile = { user: User; record: TrackRecord | null; verifiedName: string | null };

const LINK_LABEL: Record<string, string> = { website: "Website", github: "GitHub", linkedin: "LinkedIn", x: "X" };

export default function PublicProfile() {
  const { address } = useParams<{ address: string }>();
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Profile>(`/api/users/${address}`).then(setP).catch((e: Error) => setError(e.message));
  }, [address]);

  if (error) return <div className="db-empty db-empty--center"><span>{error}</span><Link href="/jobs" className="db-btn db-btn-primary db-btn-sm">Find work</Link></div>;
  if (!p) return <div className="db-skeleton" style={{ minHeight: 320 }} />;

  const { user: u, record: r } = p;
  const isFreelancer = u.role === "freelancer";
  const links = Object.entries(u.links ?? {}).filter(([, v]) => v);

  return (
    <div className="jb-detail">
      <div className="jb-page">
        <section className="db-panel">
          <div className="jb-person">
            <span className="db-avatar" style={{ width: 56, height: 56, fontSize: "1.2rem" }}>{initials(u.display_name)}</span>
            <div>
              <h1 className="jb-title" style={{ margin: 0 }}>
                {u.display_name}{" "}
                {p.verifiedName === u.display_name && <span className="db-verified" title="Name verified on-chain">✔</span>}
              </h1>
              <small className="jb-muted">
                {isFreelancer ? "Freelancer" : "Client"}
                {u.company ? ` · ${u.company}` : ""} ·{" "}
                <a href={explorerAddressUrl(u.address)} target="_blank" rel="noopener noreferrer" className="db-link-btn">{shortAddress(u.address)} ↗</a>
              </small>
            </div>
          </div>
          {u.headline && <p className="jb-sub" style={{ marginTop: 12 }}>{u.headline}</p>}
          {u.bio && <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{u.bio}</p>}
          {u.skills.length > 0 && (
            <div className="jb-chips">{u.skills.map((s) => <span key={s} className="jb-chip">{s}</span>)}</div>
          )}
        </section>

        {isFreelancer && (
          <section className="db-panel">
            <h2 className="jb-section-title">Portfolio</h2>
            {u.portfolio.length === 0 ? (
              <p className="jb-muted" style={{ margin: 0 }}>No portfolio pieces yet.</p>
            ) : (
              <div className="jb-list">
                {u.portfolio.map((item) => (
                  <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="jb-card">
                    <h3 className="jb-card-title">{item.title} ↗</h3>
                    {item.description && <p className="jb-card-desc">{item.description}</p>}
                    <small className="jb-muted">{item.url.replace(/^https?:\/\//, "")}</small>
                  </a>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <aside className="jb-side">
        <section className="db-panel">
          <h2 className="jb-section-title">On-chain track record</h2>
          <p className="jb-muted" style={{ marginTop: 0, fontSize: "0.86rem" }}>Read live from the Accord escrow. Nobody can edit it.</p>
          {!r ? (
            <p className="jb-muted" style={{ margin: 0 }}>Not available right now.</p>
          ) : (
            <div className="jb-record">
              <div><strong>{isFreelancer ? r.jobsAsFreelancer : r.jobsAsClient}</strong><span>{isFreelancer ? "Jobs done" : "Jobs paid"}</span></div>
              <div>
                <strong>{withCommas(formatTUSD8(BigInt(isFreelancer ? r.earned : r.spent), 0))}</strong>
                <span>tUSD8 {isFreelancer ? "earned" : "spent"}</span>
              </div>
              <div><strong>{r.rating !== null ? `★${r.rating}` : "–"}</strong><span>{r.ratingCount} ratings</span></div>
              <div><strong>{r.disputes}</strong><span>Disputes</span></div>
            </div>
          )}
          {isFreelancer && (
            <p className="jb-muted" style={{ marginBottom: 0, fontSize: "0.86rem" }}>
              {p.verifiedName
                ? `Verified name on-chain: "${p.verifiedName}". Payments to this freelancer can only go to this wallet.`
                : "This freelancer hasn't verified a name on-chain yet."}
            </p>
          )}
        </section>
        {links.length > 0 && (
          <section className="db-panel">
            <h2 className="jb-section-title">Links</h2>
            {links.map(([k, v]) => (
              <a key={k} href={v} target="_blank" rel="noopener noreferrer nofollow" className="db-link-btn" style={{ display: "block" }}>
                {LINK_LABEL[k] ?? k} ↗
              </a>
            ))}
          </section>
        )}
      </aside>
    </div>
  );
}
