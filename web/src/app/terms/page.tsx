import React from "react";
import Link from "next/link";
import { AccordMark } from "@/components/landing/AccordMark";

export default function TermsOfServicePage() {
  return (
    <div className="accord-get-started-page">
      <header className="accord-get-started-topbar">
        <div className="ctrl-wrap-1600 accord-get-started-topbar__inner">
          <Link href="/" className="accord-header__brand">
            <AccordMark size={38} />
            <span>Accord</span>
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <Link href="/" className="accord-get-started-back">
              &lt;- Back to Home
            </Link>
            <Link href="/onboarding" className="accord-header__cta">
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="accord-get-started-main">
        <article className="accord-get-started-card" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <div className="accord-onboard-kicker">Legal · Accord Protocol</div>
          <h1 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: "clamp(1.85rem, 3.2vw, 2.5rem)", fontWeight: 700, letterSpacing: "-0.03em" }}>
            Terms of Service
          </h1>
          <p style={{ margin: 0, color: "#5a585a", fontSize: "0.95rem" }}>
            Effective Date: December 2026
          </p>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>1. Protocol Scope</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Accord provides split-on-approval escrow and ring-fenced dispute settlement interfaces for agreements deployed on QDay Aevum (Chain ID 44005) using tUSD8. Accord is a non-custodial software interface and does not act as a bank, broker, or fiduciary.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>2. Irreversible Milestone Releases</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              When a buyer approves delivered milestones, the corresponding tUSD8 funds are released immediately to the designated seller wallet. Approved releases are final and cannot be reversed or clawed back through the protocol.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>3. Advisory AI Dispute Assistant</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              AI-generated settlement summaries and split proposals are strictly advisory. The AI assistant holds no signing authority and cannot execute transfers or resolve disputes without valid co-signatures or pre-agreed mediator action on-chain.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>4. User Responsibility</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              You are solely responsible for verifying counterparty wallet addresses, milestone terms, review windows, and mediator fee caps before signing and funding an agreement on QDay Aevum.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
