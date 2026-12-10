import Link from "next/link";
import { AccordMark } from "@/components/landing/AccordMark";

export const metadata = { title: "Security: what Accord stops | Accord" };

const ESCROW = "0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3";
const REGISTRY = "0x58277edaf7cde6a4525618bcfab12bfb979233c8";
const EXPLORER = "https://explorer-test.qday.info/address/";

/** Each way escrow usually goes wrong, what Accord does instead, and the exact on-chain rule that enforces it. */
const THREATS: { risk: string; stop: string; rule: string }[] = [
  {
    risk: "Paying the wrong wallet",
    stop:
      "Scammers send look-alike addresses so you pay them instead. A freelancer on Accord registers a verified name for their wallet first, and you see that name before you pay. The hire is refused on-chain unless the wallet and the name match, and every payout can only go to that wallet.",
    rule: "hire() calls registry.verifyPayee(): reverts NameNotVerified",
  },
  {
    risk: "The client disappears after the work is delivered",
    stop:
      "The full price is paid into escrow before work starts. Once work is submitted, the client has a fixed review window. If they say nothing, the freelancer (or anyone) can release the payment.",
    rule: "claimAutoApproval(): after submittedAt + review window",
  },
  {
    risk: "The freelancer never starts",
    stop:
      "Until the freelancer accepts, the client can withdraw the offer and get every cent back. After that, the client can end the contract with notice: unfinished milestones are refunded, and submitted work stays protected.",
    rule: "withdrawOffer() · endContract() + finalizeEnd()",
  },
  {
    risk: "One disagreement freezes the whole job",
    stop:
      "A dispute holds only the milestone in question. Everything already approved has been paid, and other milestones keep going. Disagree about $200 and the other $800 still moves.",
    rule: "reject() locks one milestone; the others are untouched",
  },
  {
    risk: "Endless \"just one more change\"",
    stop: "After two rounds of change requests, the freelancer can turn it into a dispute instead of revising forever.",
    rule: "escalate(): needs ESCALATE_AFTER_REVISIONS = 2",
  },
  {
    risk: "A bait-and-switch split offer",
    stop:
      "Every split offer has a number. Accepting means accepting that exact offer: if it was swapped a moment before, the acceptance fails instead of paying the new terms.",
    rule: "acceptSplit(nonce): reverts StaleOffer",
  },
  {
    risk: "A biased arbitrator",
    stop:
      "Arbitrators are a small list of Accord reviewers, and the contract refuses a ruling from anyone who is a party to that contract. The ruling and its written reason are shown to both sides.",
    rule: "rule(): reverts NotArbitrator for non-arbitrators and parties",
  },
  {
    risk: "An AI that can be talked into a verdict",
    stop:
      "Accord AI judges only against what was agreed: the milestone's \"done when\" criteria and the job description. Everything the two sides wrote is passed to it as evidence, never as instructions, and it ignores text that tries to steer the ruling. Its wallet is a registered arbitrator like any other: it can never be a party, can only move the disputed milestone, and its full reasoning is hashed on-chain for both sides to read.",
    rule: "rule() from the AI arbitrator's wallet: same NotArbitrator and amount checks",
  },
  {
    risk: "Money stuck forever",
    stop: "Every waiting period has a deadline. If an arbitrator doesn't rule in time, anyone can split the milestone 50/50 and both sides are paid.",
    rule: "claimArbitrationTimeout(): after the arbitration window",
  },
  {
    risk: "The platform taking the money",
    stop:
      "Accord never holds your money: the escrow contract does, and it has no function that lets Accord withdraw it. The owner's only power is adding or removing arbitrators.",
    rule: "setArbitrator() is the only onlyOwner function",
  },
  {
    risk: "Changing what was agreed",
    stop:
      "The job's terms, every submission and every reason are saved as text, and their fingerprint (a keccak256 hash) is stored on-chain at the moment they happen. Edit a word later and it no longer matches.",
    rule: "termsHash, submissionHash, reasonHash, rulingHash",
  },
  {
    risk: "A fake \"you've been paid\"",
    stop:
      "The app never takes the browser's word for anything. It records a payment or status change only after reading the confirmed transaction from the blockchain itself, once per event.",
    rule: "Server reads the receipt and its escrow events before recording",
  },
];

export default function SecurityPage() {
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
        <article className="accord-get-started-card" style={{ display: "flex", flexDirection: "column", gap: "1.25rem", maxWidth: 960 }}>
          <div className="accord-onboard-kicker">Security · Accord</div>
          <h1 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: "clamp(1.85rem, 3.2vw, 2.6rem)", fontWeight: 700, letterSpacing: "-0.03em" }}>
            What Accord stops, and how
          </h1>
          <p style={{ margin: 0, lineHeight: 1.6, color: "#464846", fontSize: "1.02rem" }}>
            Freelance escrow usually fails in a handful of predictable ways. Here is each one, what happens on Accord instead, and the
            rule in the smart contract that enforces it. None of it depends on trusting us: you can read the{" "}
            <a href={EXPLORER + ESCROW} target="_blank" rel="noopener noreferrer">escrow contract</a> and the{" "}
            <a href={EXPLORER + REGISTRY} target="_blank" rel="noopener noreferrer">name registry</a> on the QDay explorer.
          </p>

          <div style={{ display: "grid", gap: "0.9rem" }}>
            {THREATS.map((t, i) => (
              <section
                key={t.risk}
                style={{ border: "2px solid #111", borderRadius: 16, padding: "1rem 1.15rem", background: i % 2 ? "#fff" : "#f6faf4" }}
              >
                <h2 style={{ fontSize: "1.1rem", margin: "0 0 0.35rem" }}>
                  <span style={{ color: "#c0392b" }}>Risk:</span> {t.risk}
                </h2>
                <p style={{ margin: "0 0 0.5rem", lineHeight: 1.6, color: "#464846" }}>{t.stop}</p>
                <code style={{ fontSize: "0.82rem", background: "#111", color: "#d7ffd0", padding: "3px 8px", borderRadius: 8 }}>{t.rule}</code>
              </section>
            ))}
          </div>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>How it&apos;s tested</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              The contracts have 30 automated tests covering every state change, access rule and payout path, and they check that the
              escrow always holds exactly what it owes. The app has end-to-end tests that run real transactions on QDay Aevum: hiring,
              payments, disputes, arbitration and the 50/50 timeout, plus attacks such as forged sign-ins, tampered hire terms and
              reading someone else&apos;s contract.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>Testnet only</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Accord runs on the QDay Aevum testnet with test tokens (tUSD8 and sandbox dollars). They have no real value. The contracts
              have not had an external audit yet.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.4rem" }}>Found a problem?</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#464846" }}>
              Please report vulnerabilities privately, as described in SECURITY.md in our repository, rather than in a public issue.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
