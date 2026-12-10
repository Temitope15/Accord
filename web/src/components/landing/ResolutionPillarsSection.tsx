"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CascadingTogglesArt,
  InlineHeadlineSticker,
  OrbitingCoinsCanvas,
  RevolvingTilesCanvas,
} from "./AnimatedPopArtAssets";

function RevealCard({
  children,
}: {
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <article
      ref={ref}
      className={`accord-vcard ${visible ? "is-revealed" : ""}`}
    >
      {children}
    </article>
  );
}

export function ResolutionPillarsSection() {
  return (
    <section id="pillars" className="accord-pillars-section">
      <div className="ctrl-wrap-1330">
        {/* Monumental Head (Image 8) */}
        <div className="accord-pillars-head">
          <div className="accord-surtitle accord-surtitle--pillars">
            <span className="accord-surtitle__dot" style={{ background: "#05C92F" }} />
            <span>Milestone escrow, AI arbitration</span>
          </div>

          <h2 className="accord-monumental-h2">
            Unlock every undisputed
            <br />
            <span>
              dollar <InlineHeadlineSticker variant="coins" /> on
            </span>
            <br />
            every agreement.
          </h2>
        </div>

        {/* 3 Stacked Wide Cards */}
        <div className="accord-vcard-stack">
          {/* Card 1 */}
          <RevealCard>
            <div className="accord-vcard__content">
              <h3 className="accord-vcard__title">
                Approved work is paid instantly
              </h3>
              <p className="accord-vcard__desc">
                The full price is locked in escrow before work starts. The moment the client approves a milestone, the escrow pays the freelancer in the same transaction. If a milestone is disputed, only that one is held.
              </p>

              <Link href="/onboarding" className="accord-vcard__link">
                -&gt; <strong>Create an Agreement</strong>
              </Link>
            </div>

            <div className="accord-vcard__visual">
              <OrbitingCoinsCanvas />
            </div>
          </RevealCard>

          {/* Card 2 */}
          <RevealCard>
            <div className="accord-vcard__content">
              <h3 className="accord-vcard__title">
                Disputes settled by Accord AI
              </h3>
              <p className="accord-vcard__desc">
                Accord AI checks the delivered work against the milestone’s agreed criteria and rules on the split, and its own wallet signs the payout on-chain. A client can’t refuse work that meets the brief, and a freelancer isn’t paid for work that doesn’t. If nobody rules in time, it splits 50/50.
              </p>

              <Link href="/security" className="accord-vcard__link">
                -&gt; <strong>See how disputes are settled</strong>
              </Link>
            </div>

            <div className="accord-vcard__visual">
              <CascadingTogglesArt />
            </div>
          </RevealCard>

          {/* Card 3 */}
          <RevealCard>
            <div className="accord-vcard__content">
              <h3 className="accord-vcard__title">
                Every payment is on-chain
              </h3>
              <p className="accord-vcard__desc">
                Every release, agreed split and arbitrator ruling is a transaction on QDay Aevum (Chain ID 44005) that anyone can check on the explorer, linked from the contract's activity.
              </p>

              <Link href="/onboarding" className="accord-vcard__link">
                -&gt; <strong>Get Started</strong>
              </Link>
            </div>

            <div className="accord-vcard__visual">
              <RevolvingTilesCanvas />
            </div>
          </RevealCard>
        </div>
      </div>
    </section>
  );
}
