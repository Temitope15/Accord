"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AccordMark } from "./AccordMark";
import {
  HeroFrameFloatingStickers,
  RightBoxAnimatedSticker,
} from "./AnimatedPopArtAssets";
import type { AccordRole } from "./types";

interface StageConfig {
  id: number;
  tag: string;
  tagBg: string;
  cardBg: string;
  title: string;
  rightText: string;
  scrollTarget: number;
}

const STAGES: StageConfig[] = [
  {
    id: 0,
    tag: "Simple",
    tagBg: "rgba(255, 255, 255, 0.72)",
    cardBg: "#9DC4F5",
    title: "Create your profile in seconds.",
    rightText: "Sell a service or hire talent—then lock tUSD8 terms in seconds.",
    scrollTarget: 0.33,
  },
  {
    id: 1,
    tag: "Convenient",
    tagBg: "rgba(255, 255, 255, 0.55)",
    cardBg: "#FBE74E",
    title: "Get paid for what’s agreed, instantly.",
    rightText: "Pay out 800 tUSD8 on approval while keeping only 200 tUSD8 locked.",
    scrollTarget: 0.60,
  },
  {
    id: 2,
    tag: "AI Arbitration",
    tagBg: "rgba(255, 255, 255, 0.55)",
    cardBg: "#FFCADC",
    title: "Disputes settled by Accord AI.",
    rightText:
      "Settle the remaining 200 tUSD8 with a split you both accept, or let Accord AI rule against the agreed criteria: every step on-chain.",
    scrollTarget: 0.88,
  },
];

const DELIVERABLE_ROWS = [
  {
    badge: "D1",
    color: "#9DC4F5",
    title: "Architecture",
    sub: "20% Milestone · Approved",
    amount: "$200.00",
    status: "+Released",
  },
  {
    badge: "D2",
    color: "#E2F2E5",
    title: "Solidity Escrow",
    sub: "20% Milestone · Approved",
    amount: "$200.00",
    status: "+Released",
  },
  {
    badge: "D3",
    color: "#FBE74E",
    title: "Frontend UI",
    sub: "20% Milestone · Approved",
    amount: "$200.00",
    status: "+Released",
  },
  {
    badge: "D4",
    color: "#FFCADC",
    title: "QDay Deploy",
    sub: "20% Milestone · Approved",
    amount: "$200.00",
    status: "+Released",
  },
  {
    badge: "D5",
    color: "#05C92F",
    title: "Dispute Split",
    sub: "$120 Seller / $80 Client",
    amount: "$200.00",
    status: "+Co-signed",
  },
  {
    badge: "RX",
    color: "#0F0F0F",
    title: "Receipt Hash",
    sub: "0x9f8c...e241 · Aevum",
    amount: "tUSD8",
    status: "+Verified",
    darkBadge: true,
  },
];

function StageIcon({ stage }: { stage: number }) {
  if (stage === 0) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M13 2L4 14H11L10 22L20 10H13L13 2Z"
          stroke="#0F0F0F"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (stage === 1) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" stroke="#0F0F0F" strokeWidth="1.9" />
        <circle cx="9.2" cy="10" r="1.1" fill="#0F0F0F" />
        <circle cx="14.8" cy="10" r="1.1" fill="#0F0F0F" />
        <path
          d="M8.5 14C9.4 15.4 10.6 16.1 12 16.1C13.4 16.1 14.6 15.4 15.5 14"
          stroke="#0F0F0F"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="5" stroke="#0F0F0F" strokeWidth="1.8" />
      <circle cx="12" cy="4.2" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="12" cy="19.8" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="4.2" cy="12" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="19.8" cy="12" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="6.5" cy="6.5" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="17.5" cy="17.5" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="17.5" cy="6.5" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
      <circle cx="6.5" cy="17.5" r="1.5" stroke="#0F0F0F" strokeWidth="1.6" />
    </svg>
  );
}

export function ScrollableSplitShowcase({
  onGetStarted,
}: {
  onGetStarted: (role?: AccordRole) => void;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [mobileStage, setMobileStage] = useState(0);
  const [mobileScrolled, setMobileScrolled] = useState(false);
  const [instantReleaseOn, setInstantReleaseOn] = useState(true);
  const [screen3Tab, setScreen3Tab] = useState<"deliverables" | "receipt">("deliverables");

  useEffect(() => {
    const updateProgress = () => {
      const el = sectionRef.current;
      if (!el) return;
      setMobileScrolled(window.scrollY > 110);
      const rect = el.getBoundingClientRect();
      const totalScrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw = -rect.top / totalScrollable;
      const clamped = Math.min(1, Math.max(0, raw));
      setProgress(clamped);
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  const isPhase0A = progress < 0.08;
  const isPhase0B = progress >= 0.08 && progress < 0.2;
  const isInStages = progress >= 0.2;

  const activeStage =
    progress < 0.47 ? 0 : progress < 0.74 ? 1 : 2;

  const scrollToStage = (stageIdx: number) => {
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const docTop = rect.top + window.scrollY;
    const totalScrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    const targetY = docTop + totalScrollable * STAGES[stageIdx].scrollTarget;
    window.scrollTo({ top: targetY, behavior: "smooth" });
    setMobileStage(stageIdx);
  };

  const bgIsTinted = progress >= 0.14;

  return (
    <section
      ref={sectionRef}
      id="how-it-works"
      className={`accord-showcase ${bgIsTinted ? "is-tinted" : ""}`}
    >
      <div className="accord-showcase__sticky">
        <div className="accord-showcase__grid">
          {/* LEFT COLUMN: Collapsing 3-Stage Stack (Images 4, 5, 6) */}
          <div
            className={`accord-showcase__left ${isInStages ? "is-visible" : ""}`}
          >
            {STAGES.map((stage, idx) => {
              const isPast = activeStage > idx;
              const isActive = activeStage === idx;
              const isUpcoming = activeStage < idx;

              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => scrollToStage(idx)}
                  className={`accord-stage-card ${
                    isPast ? "is-collapsed" : ""
                  } ${isActive ? "is-expanded" : ""} ${
                    isUpcoming ? "is-upcoming" : ""
                  }`}
                  style={{ backgroundColor: stage.cardBg }}
                >
                  {isPast ? (
                    <div className="accord-stage-card__collapsed-row">
                      <span
                        className="accord-stage-card__pill"
                        style={{ backgroundColor: stage.tagBg }}
                      >
                        {stage.tag}
                      </span>
                      <StageIcon stage={idx} />
                    </div>
                  ) : (
                    <div className="accord-stage-card__expanded-inner">
                      <div className="accord-stage-card__top-row">
                        <h3 className="accord-stage-card__title">{stage.title}</h3>
                        <span className="accord-stage-card__icon">
                          <StageIcon stage={idx} />
                        </span>
                      </div>
                      <span
                        className="accord-stage-card__pill"
                        style={{ backgroundColor: stage.tagBg }}
                      >
                        {stage.tag}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* CENTER COLUMN: Bordered App Screen Viewport */}
          <div className="accord-showcase__center">
            <div
              className={`accord-app-frame ${
                isInStages ? "is-app-bg" : "is-white-bg"
              }`}
              data-mobile-scrolled={mobileScrolled ? "true" : "false"}
            >
              {/* Phase 0A: Floating Hero Stickers (Image 2) */}
              <div
                className={`accord-frame-layer accord-frame-layer--stickers ${
                  isPhase0A ? "is-active" : "is-exit"
                }`}
              >
                <HeroFrameFloatingStickers />
              </div>

              {/* Phase 0B: Centered Accord Brand Logo (Image 3) */}
              <div
                className={`accord-frame-layer accord-frame-layer--logo ${
                  isPhase0B ? "is-active" : isInStages ? "is-blurred" : "is-hidden"
                }`}
              >
                <div className="accord-splash-logo">
                  <AccordMark size={104} />
                </div>
              </div>

              {/* Screen 1: Create Your Profile (Image 4) */}
              <div
                className={`accord-frame-screen ${
                  isInStages && activeStage === 0
                    ? "is-current"
                    : activeStage > 0
                    ? "is-passed"
                    : "is-waiting"
                }`}
                data-mobile-active={mobileStage === 0 ? "true" : "false"}
              >
                <div className="accord-screen1">
                  <div className="accord-screen1__heading">Create your profile</div>

                  <div className="accord-screen1__art-box">
                    <div className="accord-art-grid">
                      <span className="accord-art-shape accord-art-shape--coin" />
                      <span className="accord-art-shape accord-art-shape--pink" />
                      <span className="accord-art-shape accord-art-shape--green" />
                      <span className="accord-art-shape accord-art-shape--cone" />
                      <span className="accord-art-shape accord-art-shape--coral" />
                      <span className="accord-art-shape accord-art-shape--blue" />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onGetStarted("seller")}
                    className="accord-screen1__primary-btn"
                  >
                    Sell a Service (Freelancer)
                  </button>

                  <div className="accord-screen1__divider">
                    <span />
                    <em>Or hire &amp; lock escrow</em>
                    <span />
                  </div>

                  <div className="accord-screen1__sub-btns">
                    <button
                      type="button"
                      onClick={() => onGetStarted("buyer")}
                      className="accord-screen1__mini-btn"
                    >
                      Hire
                    </button>
                    <button
                      type="button"
                      onClick={() => onGetStarted("seller")}
                      className="accord-screen1__mini-btn"
                    >
                      Agency
                    </button>
                    <Link href="/agreements/1" className="accord-screen1__mini-btn">
                      #44005
                    </Link>
                  </div>
                </div>
              </div>

              {/* Screen 2: Instant 80% Release / 20% Ring-Fence Modal (Image 5) */}
              <div
                className={`accord-frame-screen ${
                  isInStages && activeStage === 1
                    ? "is-current"
                    : activeStage > 1
                    ? "is-passed"
                    : "is-waiting"
                }`}
                data-mobile-active={mobileStage === 1 ? "true" : "false"}
              >
                <div className="accord-screen2">
                  {/* Dimmed top background context matching Image 5 */}
                  <div className="accord-screen2__backdrop-top">
                    <div>
                      <div className="accord-screen2__sublabel">Escrow Total</div>
                      <div className="accord-screen2__bigbalance">
                        $1,000.00{" "}
                        <span className="accord-screen2__pill-badge">+80% Approved</span>
                      </div>
                    </div>
                    <span className="accord-screen2__vault-chip">$200 Locked</span>
                  </div>

                  {/* Elevated modal card */}
                  <div className="accord-screen2__modal">
                    <div className="accord-screen2__modal-head">
                      <span className="accord-screen2__info-dot">i</span>
                      <strong>Approval Split</strong>
                      <span className="accord-screen2__close-x">x</span>
                    </div>

                    <div className="accord-screen2__balance-card">
                      <div>
                        <div className="accord-screen2__card-caption">Approved Payout</div>
                        <div className="accord-screen2__payout-num">$800.00</div>
                      </div>
                      <div className="accord-screen2__canister" aria-hidden="true">
                        <svg width="34" height="38" viewBox="0 0 34 38" fill="none">
                          <rect
                            x="6"
                            y="9"
                            width="22"
                            height="25"
                            rx="5"
                            fill="#05C92F"
                            stroke="#0F0F0F"
                            strokeWidth="2.2"
                          />
                          <path
                            d="M12 9V6.5C12 5.4 12.9 4.5 14 4.5H20C21.1 4.5 22 5.4 22 6.5V9"
                            stroke="#0F0F0F"
                            strokeWidth="2.2"
                          />
                          <rect x="11" y="16" width="12" height="4" rx="2" fill="#FFFFFF" />
                        </svg>
                      </div>
                    </div>

                    <div className="accord-screen2__toggle-row">
                      <div>
                        <div className="accord-screen2__toggle-title">
                          Instant undisputed release
                        </div>
                        <div className="accord-screen2__toggle-desc">
                          800 tUSD8 transfers immediately; 200 tUSD8 stays ring-fenced.
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-pressed={instantReleaseOn}
                        onClick={() => setInstantReleaseOn((v) => !v)}
                        className={`accord-screen2__switch ${
                          instantReleaseOn ? "is-on" : ""
                        }`}
                      >
                        <span />
                      </button>
                    </div>

                    <div className="accord-screen2__actions">
                      <Link href="/onboarding" className="accord-screen2__btn-light">
                        Lock $200
                      </Link>
                      <Link href="/onboarding" className="accord-screen2__btn-dark">
                        Release $800
                      </Link>
                    </div>
                  </div>

                  {/* Mini bottom bar */}
                  <div className="accord-screen2__bottom-bar">
                    <span>Home</span>
                    <span>Escrow</span>
                    <span className="accord-screen2__center-hex">A</span>
                    <span>Disputes</span>
                    <span>Receipts</span>
                  </div>
                </div>
              </div>

              {/* Screen 3: Agreement Ledger & Receipt Proof (Image 6) */}
              <div
                className={`accord-frame-screen ${
                  isInStages && activeStage === 2 ? "is-current" : "is-waiting"
                }`}
                data-mobile-active={mobileStage === 2 ? "true" : "false"}
              >
                <div className="accord-screen3">
                  <div className="accord-screen3__top">
                    <div>
                      <div className="accord-screen3__kicker">Agreement #1</div>
                      <div className="accord-screen3__total">
                        $1,000.00{" "}
                        <span className="accord-screen3__settled">+100% Settled</span>
                      </div>
                    </div>
                    <Link href="/dashboard" className="accord-screen3__receipt-chip">
                      Ledger
                    </Link>
                  </div>

                  <div className="accord-screen3__tabs">
                    <button
                      type="button"
                      className={screen3Tab === "deliverables" ? "is-active" : ""}
                      onClick={() => setScreen3Tab("deliverables")}
                    >
                      Deliverables
                    </button>
                    <button
                      type="button"
                      className={screen3Tab === "receipt" ? "is-active" : ""}
                      onClick={() => setScreen3Tab("receipt")}
                    >
                      Receipt
                    </button>
                  </div>

                  {screen3Tab === "deliverables" ? (
                    <div className="accord-screen3__list">
                      {DELIVERABLE_ROWS.map((row) => (
                        <div key={row.badge} className="accord-screen3__row">
                          <div className="accord-screen3__row-left">
                            <span
                              className="accord-screen3__row-icon"
                              style={{
                                backgroundColor: row.color,
                                color: row.darkBadge ? "#FFFFFF" : "#0F0F0F",
                              }}
                            >
                              {row.badge}
                            </span>
                            <div>
                              <div className="accord-screen3__row-title">{row.title}</div>
                              <div className="accord-screen3__row-sub">{row.sub}</div>
                            </div>
                          </div>
                          <div className="accord-screen3__row-right">
                            <div className="accord-screen3__row-amt">{row.amount}</div>
                            <div className="accord-screen3__row-status">{row.status}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="accord-screen3__receipt-card">
                      <div className="accord-screen3__receipt-title">
                        Immutable Final Settlement Digest
                      </div>
                      <div className="accord-screen3__receipt-hash ctrl-mono">
                        0x9f8c2a17b4e10d5e64f78c112a9e044d60c3e241
                      </div>
                      <div className="accord-screen3__receipt-grid">
                        <div>
                          <span>Seller Received</span>
                          <strong>920.00 tUSD8</strong>
                        </div>
                        <div>
                          <span>Client Refund</span>
                          <strong>80.00 tUSD8</strong>
                        </div>
                        <div>
                          <span>Clawback Guard</span>
                          <strong>Immutable</strong>
                        </div>
                        <div>
                          <span>Network</span>
                          <strong>Aevum (44005)</strong>
                        </div>
                      </div>
                      <Link href="/dashboard" className="accord-screen3__verify-cta">
                        Open Agreements Ledger -&gt;
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Context Card + Live Sticker (Images 4, 5, 6) */}
          <div
            className={`accord-showcase__right ${isInStages ? "is-visible" : ""}`}
          >
            <div className="accord-context-card">
              <p className="accord-context-card__text">
                {STAGES[activeStage]?.rightText}
              </p>
              <RightBoxAnimatedSticker stage={activeStage as 0 | 1 | 2} />
            </div>
          </div>

          {/* Mobile Stage Selector Tabs (placed below frame so mobile hero matches ctrl.xyz) */}
          <div className="accord-showcase__mobile-tabs">
            {STAGES.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setMobileStage(idx);
                  setMobileScrolled(true);
                }}
                className={`accord-showcase__mobile-tab ${
                  mobileStage === idx ? "is-active" : ""
                }`}
                style={{ backgroundColor: mobileStage === idx ? st.cardBg : "#ECEFEC" }}
              >
                {st.tag}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
