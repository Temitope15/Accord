import React from "react";
import Link from "next/link";
import { AccordMark } from "@/components/landing/AccordMark";

export default function PrivacyPolicyPage() {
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
            Privacy Policy
          </h1>
          <p style={{ margin: 0, color: "#5a585a", fontSize: "0.95rem" }}>
            Effective Date: December 2026
          </p>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>1. Non-Custodial Architecture</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Accord is non-custodial settlement software running on QDay Aevum (Chain ID 44005). We do not store private keys, seed phrases, or custodial balances. Escrowed funds (tUSD8 or sandbox dollars) are held by the escrow smart contract, never by Accord, and move only under its rules.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>2. What We Store</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Your wallet address is your account. When you sign up we store your profile (name, role, headline, bio, skills, portfolio and links) and the jobs, proposals, contract notes and notifications you create, in our database, so the other side of a contract can see them. The text of notes is stored together with its fingerprint (hash), which is also recorded on-chain. We never see your private keys. Unfinished drafts (such as a job you haven&apos;t posted yet) stay in your browser only.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>3. Public Blockchain Records</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Transactions, escrow deposits, milestone approvals, dispute outcomes and the hashes of contract terms and notes published to QDay Aevum are public, permanent on-chain records visible on network explorers. Public profile pages show your profile and your on-chain track record.
            </p>
          </section>

          <section id="cookies">
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>4. Cookie Policy</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Accord uses one essential cookie: a signed, HttpOnly session cookie set when you sign in with your wallet, so you stay signed in. We do not use advertising trackers or behavioral profiling cookies. Your browser&apos;s local storage keeps drafts and in-progress transactions so nothing is lost if you close the tab.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
