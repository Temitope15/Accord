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
              Accord is non-custodial settlement software running on QDay Aevum (Chain ID 44005). We do not store private keys, seed phrases, or custodial balances. All escrowed tUSD8 funds remain under smart contract rules verified by your connected wallet signatures.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>2. Profile &amp; Local Storage Data</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Profile preferences created via Get Started (role selection, display name, service vertical, milestone rates, and wallet address) are stored locally in your browser’s localStorage so your preferences persist across sessions without centralized account tracking.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>3. Public Blockchain Records</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Transactions, escrow deposits, partial milestone approvals, and settlement receipt hashes published to QDay Aevum are public, immutable on-chain records visible on network explorers.
            </p>
          </section>

          <section id="cookies">
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>4. Cookie Policy</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Accord does not deploy third-party advertising trackers or behavioral profiling cookies. Essential client-side storage is used solely to remember your local onboarding profile and UI preferences.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
