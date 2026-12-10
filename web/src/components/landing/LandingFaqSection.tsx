"use client";

import React, { useState } from "react";

interface FaqEntry {
  q: string;
  a: string[];
}

const FAQS: FaqEntry[] = [
  {
    q: "Why shouldn’t a $200 disagreement block an entire $1,000 payment?",
    a: [
      "Traditional escrow locks 100% of an invoice until every line item is unanimously signed off. One disputed deliverable holds hostage work that both parties already agree is finished.",
      "Accord replaces all-or-nothing escrow with Split-on-Approval settlement: as soon as the client approves $800 of deliverables, the contract transfers $800.00 tUSD8 immediately to the freelancer and ring-fences only the disputed $200.00.",
    ],
  },
  {
    q: "How do I get started—can I both sell a service and hire talent on Accord?",
    a: [
      "Yes. Click any Get Started button on this page to create a dual-purpose Accord profile for either selling a service (Freelancer, Studio, or Supplier) or looking for a service (Client or Business).",
      "Your selected role, service vertical, target tUSD8 rate, and QDay Aevum wallet pre-populate agreement creation so both sides can lock terms in seconds.",
    ],
  },
  {
    q: "Can a client reclaim or claw back the 800 tUSD8 after approving it?",
    a: [
      "Never. In AccordEscrow.sol, approval triggers a finality state transition using Checks-Effects-Interactions and transfer() directly to the locked payee wallet.",
      "Already released funds leave the contract immediately and are permanently deducted from the escrowed balance—there is zero refund or chargeback path for approved milestones.",
    ],
  },
  {
    q: "What happens if an attacker or unauthorized wallet tries to withdraw locked funds?",
    a: [
      "Every state-mutating entrypoint verifies msg.sender against the immutable buyer, seller, or pre-agreed mediator recorded at agreement creation. Spoofed calls revert deterministically with UnauthorizedCaller().",
      "Payee addresses are locked at creation and protected by reentrancy guards, preventing unauthorized withdrawals or mid-dispute fund redirection.",
    ],
  },
  {
    q: "How does Confirmation of Payee (CoP) protect against address-poisoning scams?",
    a: [
      "Before funding, the freelancer registers their verified business or legal display name on AccordPayeeRegistry, anchoring keccak256(bytes(displayName)) to their wallet.",
      "Both standard ERC-20 and gasless EIP-3009 funding enforce verifyPayee() on-chain and warn if a payee display name was changed within the last 24 hours.",
    ],
  },
  {
    q: "How is the disputed 200 tUSD8 settled, and can I export receipts to Xero or QuickBooks?",
    a: [
      "Once the disputed balance is isolated, either party can propose a zero-fee bilateral split (guarded by monotonic proposal nonces). If negotiation stalls, either party can escalate to the pre-agreed mediator wallet locked at creation.",
      "Every finalized agreement generates an on-chain verifiable receipt plus one-click Xero, QuickBooks Online, Stripe Invoicing CSV ledgers and EIP-191 signed JSON receipt archives.",
    ],
  },
  {
    q: "What prevents funds from staying locked forever if one party disappears?",
    a: [
      "Every agreement defines deterministic review and dispute response deadlines on creation along with an immutable mediator fee cap (maximum 10% bps).",
      "If a client abandons review past the timeout window or a dispute remains uncontested beyond its deadline, the smart contract permits deterministic settlement exit so funds cannot be held hostage indefinitely.",
    ],
  },
  {
    q: "Why build on QDay Aevum Testnet (Chain ID 44005) with tUSD8, and how are receipts verified?",
    a: [
      "QDay Aevum (Chain ID 44005) pairs EVM programmability with fast finality and sub-cent transaction costs, making milestone-by-milestone invoice splitting economical even on smaller freelance contracts.",
      "Settling in tUSD8 (6 decimals) keeps invoices predictable in USD terms without volatile token swings, while every finalized agreement emits a keccak256 receipt digest verifiable independently on-chain at /receipts/1.",
    ],
  },
];

export function LandingFaqSection() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section id="faq" className="accord-faq-section">
      <div className="ctrl-wrap-1330">
        <div className="accord-faq-head">
          <div className="accord-surtitle accord-surtitle--faq">
            <span className="accord-surtitle__dot" style={{ background: "#FFCADC" }} />
            <span>Any questions ?</span>
          </div>
          <h2 className="accord-faq-title">FAQ</h2>
        </div>

        <div className="accord-faq-list">
          {FAQS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <article
                key={item.q}
                className={`accord-faq-item ${isOpen ? "is-open" : ""}`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="accord-faq-item__trigger"
                >
                  <span className="accord-faq-item__q">{item.q}</span>
                  <span className="accord-faq-item__icon" aria-hidden="true">
                    <svg viewBox="0 0 18 18" fill="none">
                      <line x1="2" y1="9" x2="16" y2="9" stroke="#0F0F0F" strokeWidth="2" strokeLinecap="round" />
                      <line x1="9" y1="2" x2="9" y2="16" stroke="#0F0F0F" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </span>
                </button>

                <div className="accord-faq-item__collapse">
                  <div className="accord-faq-item__body">
                    {item.a.map((para, pIdx) => (
                      <p key={pIdx}>{para}</p>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
