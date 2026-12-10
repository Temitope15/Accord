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
      "Every action checks who is calling: only the client can approve or reject, only the freelancer can submit work, and only an Accord arbitrator who isn't a party can rule. Anyone else's call is rejected by the contract.",
      "The freelancer's wallet is fixed when the client hires, and every payout is protected by reentrancy guards, so money can't be redirected mid-contract or mid-dispute.",
    ],
  },
  {
    q: "How does Confirmation of Payee (CoP) protect against address-poisoning scams?",
    a: [
      "Before funding, the freelancer registers their verified business or legal display name on AccordPayeeRegistry, anchoring keccak256(bytes(displayName)) to their wallet.",
      "The hire transaction itself calls verifyPayee() on-chain: if the wallet and the verified name don't match, the escrow refuses the money. Payments can only ever go to that verified wallet.",
    ],
  },
  {
    q: "How is the disputed 200 tUSD8 settled? Where does AI come in?",
    a: [
      "Only the disputed milestone is held: everything already approved has been paid. Either side can propose a split, and if the other accepts, the escrow pays it out immediately with no fee.",
      "While they negotiate, either side can ask Accord AI for a fair split. It reads the milestone's agreed criteria, the submitted work and both sides' notes, and explains what was met and what was missed.",
      "If they still can't agree, either side sends it to arbitration. Accord's AI arbitrator rules on the split, and its own wallet signs the payout on the escrow; it can never be one of the parties, and it can only move the disputed milestone. There is no arbitration fee, and every step is a transaction you can check on the QDay explorer.",
    ],
  },
  {
    q: "What prevents funds from staying locked forever if one party disappears?",
    a: [
      "Every contract fixes its review, negotiation and arbitration deadlines when it is created.",
      "If a client doesn't review submitted work in time, it is approved automatically and the freelancer can claim the payment. If an arbitrator doesn't rule in time, the disputed milestone splits 50/50, so money is never stuck forever.",
    ],
  },
  {
    q: "Why QDay Aevum and tUSD8, and what are sandbox dollars?",
    a: [
      "QDay Aevum (Chain ID 44005) pairs EVM programmability with fast finality and sub-cent transaction costs, making milestone-by-milestone invoice splitting economical even on smaller freelance contracts.",
      "Settling in tUSD8 (6 decimals) keeps prices in USD terms without volatile token swings. To try real-size budgets on testnet, a job can instead pay in Accord sandbox dollars: free test money you can mint in any amount, held by its own escrow. Every payment either way is a real on-chain transaction.",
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
