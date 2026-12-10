import React from "react";
import { AccordMark } from "./AccordMark";

export function WhyAevumGridSection() {
  return (
    <section className="accord-bento-section">
      <div className="ctrl-wrap-1330">
        <div className="accord-bento-head">
          <div className="accord-surtitle accord-surtitle--bento">
            <span className="accord-surtitle__dot" style={{ background: "#FF5A4D" }} />
            <span>Built for real commerce</span>
          </div>
          <h2 className="accord-bento-title">
            Why builders &amp; freelancers
            <br />
            trust Accord.
          </h2>
        </div>

        <div className="accord-bento-grid">
          {/* Card 1: Sky Blue (with animated cursor clicking AccordMark) */}
          <article className="accord-bento-card accord-bento-card--sky">
            <p className="accord-bento-card__text">
              Settled natively on QDay Aevum Testnet (Chain ID 44005), with fees low enough to pay out every milestone as its own transaction.
            </p>
            <div className="accord-bento-art accord-bento-art--cursor" aria-hidden="true">
              <div className="accord-bento-mark-wrap">
                <AccordMark size={104} />
                <span className="accord-bento-ripple" />
                <svg
                  className="accord-bento-pointer"
                  width="54"
                  height="54"
                  viewBox="0 0 54 54"
                  fill="none"
                >
                  <path
                    d="M11 8L43 22L27 28L21 44L11 8Z"
                    fill="#FBE74E"
                    stroke="#0F0F0F"
                    strokeWidth="3.2"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
          </article>

          {/* Card 2: Baby Pink (Elevated -28px on desktop, 3 star pills matching Image 11) */}
          <article className="accord-bento-card accord-bento-card--pink">
            <p className="accord-bento-card__text">
              Exact 6-decimal tUSD8 stablecoin accounting with zero clawbacks—released amounts stay permanently in your wallet.
            </p>
            <div className="accord-bento-art accord-bento-art--stars" aria-hidden="true">
              {[
                { dot: "#FF5A4D", delay: "0s" },
                { dot: "#9DC4F5", delay: "0.25s" },
                { dot: "#05C92F", delay: "0.5s" },
              ].map((row, idx) => (
                <div
                  key={idx}
                  className="accord-star-pill"
                  style={{ animationDelay: row.delay }}
                >
                  <span
                    className="accord-star-pill__dot"
                    style={{ backgroundColor: row.dot }}
                  />
                  <div className="accord-star-pill__stars">
                    {[0, 1, 2, 3, 4].map((sIdx) => (
                      <svg
                        key={sIdx}
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        className="accord-star-svg"
                        style={{ animationDelay: `${idx * 0.18 + sIdx * 0.08}s` }}
                      >
                        <path
                          d="M12 2.5L14.8 8.3L21.2 9.2L16.5 13.7L17.6 20.1L12 17L6.4 20.1L7.5 13.7L2.8 9.2L9.2 8.3L12 2.5Z"
                          fill="#FBE74E"
                          stroke="#0F0F0F"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </article>

          {/* Card 3: Lemonade Yellow (Chat Bubbles matching Image 11) */}
          <article className="accord-bento-card accord-bento-card--yellow">
            <p className="accord-bento-card__text">
              Co-signed dispute splits &amp; bounded mediation resolved in minutes—never weeks of frozen retainers.
            </p>
            <div className="accord-bento-art accord-bento-art--chat" aria-hidden="true">
              <div className="accord-chat-row accord-chat-row--left">
                <span className="accord-chat-avatar">
                  <AccordMark size={38} />
                </span>
                <div className="accord-chat-bubble">800 tUSD8 paid ;)</div>
              </div>
              <div className="accord-chat-row accord-chat-row--right">
                <div className="accord-chat-bubble">120 / 80 split agreed!</div>
                <span className="accord-chat-swirl">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M12 3C7 3 3 7 3 12C3 17 7 21 12 21C17 21 21 17 21 12"
                      stroke="#0F0F0F"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M12 7C9.2 7 7 9.2 7 12C7 14.8 9.2 17 12 17C14.8 17 17 14.8 17 12"
                      stroke="#0F0F0F"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
