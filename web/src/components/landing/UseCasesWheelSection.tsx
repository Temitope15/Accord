"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { AccordRole } from "./types";

interface VerticalItem {
  id: string;
  label: string;
  color: string;
  sample: string;
  glyph: "code" | "pen" | "shield" | "layers" | "cpu" | "grid" | "box" | "star" | "scale" | "globe";
}

const VERTICALS: VerticalItem[] = [
  {
    id: "freelance-dev",
    label: "Freelance Dev",
    color: "#FBE74E",
    sample: "$1,000 sprint -> $800 paid instantly + $200 settled",
    glyph: "code",
  },
  {
    id: "ui-ux",
    label: "UI/UX Design",
    color: "#E2F2E5",
    sample: "$2,500 Figma system -> 4 approved frames released",
    glyph: "pen",
  },
  {
    id: "audits",
    label: "Smart Audits",
    color: "#9DC4F5",
    sample: "$8,000 audit -> report accepted, retest dispute ring-fenced",
    glyph: "shield",
  },
  {
    id: "agencies",
    label: "Agencies",
    color: "#FFCADC",
    sample: "$12,000 retainer -> zero invoice blockage across milestones",
    glyph: "layers",
  },
  {
    id: "ai-ops",
    label: "AI & Data Ops",
    color: "#FBE74E",
    sample: "$4,200 model pipeline -> verified evaluation gate payouts",
    glyph: "cpu",
  },
  {
    id: "construction",
    label: "Construction",
    color: "#ECEFEC",
    sample: "$24,000 site work -> materials paid while punchlist resolves",
    glyph: "grid",
  },
  {
    id: "supply-chain",
    label: "Supply Chain",
    color: "#9DC4F5",
    sample: "$15,000 shipment -> 90% undamaged units paid on arrival",
    glyph: "box",
  },
  {
    id: "creators",
    label: "Creator Studios",
    color: "#FFCADC",
    sample: "$3,000 campaign -> cut approvals unlock partial payouts",
    glyph: "star",
  },
  {
    id: "advisory",
    label: "Legal & Advisory",
    color: "#E2F2E5",
    sample: "$5,000 filing -> undisputed deliverables clear immediately",
    glyph: "scale",
  },
  {
    id: "global-b2b",
    label: "Global B2B",
    color: "#9DC4F5",
    sample: "$18,500 invoice -> cross-border settlement in seconds on Aevum",
    glyph: "globe",
  },
];

function VerticalGlyph({ glyph }: { glyph: VerticalItem["glyph"] }) {
  switch (glyph) {
    case "code":
      return (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
          <path d="M9 18L3 12L9 6M15 6L21 12L15 18" stroke="#0F0F0F" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "pen":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 19L19 12L22 15L15 22L12 19ZM18 13L16.5 5.5L2 2L5.5 16.5L13 18" stroke="#0F0F0F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "shield":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 3L4 6.5V12C4 16.8 7.4 20.6 12 22C16.6 20.6 20 16.8 20 12V6.5L12 3Z" stroke="#0F0F0F" strokeWidth="2.1" strokeLinejoin="round" />
        </svg>
      );
    case "layers":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 3L21 8L12 13L3 8L12 3ZM3 12.5L12 17.5L21 12.5M3 16.5L12 21.5L21 16.5" stroke="#0F0F0F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "cpu":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <rect x="6" y="6" width="12" height="12" rx="2" stroke="#0F0F0F" strokeWidth="2.1" />
          <path d="M9 2V6M15 2V6M9 18V22M15 18V22M2 9H6M2 15H6M18 9H22M18 15H22" stroke="#0F0F0F" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "grid":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" stroke="#0F0F0F" strokeWidth="2" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" stroke="#0F0F0F" strokeWidth="2" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" stroke="#0F0F0F" strokeWidth="2" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" stroke="#0F0F0F" strokeWidth="2" />
        </svg>
      );
    case "box":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 2L20 6.5V17.5L12 22L4 17.5V6.5L12 2Z" stroke="#0F0F0F" strokeWidth="2" strokeLinejoin="round" />
          <path d="M4 6.5L12 11L20 6.5M12 11V22" stroke="#0F0F0F" strokeWidth="2" />
        </svg>
      );
    case "star":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 3L14.7 8.8L21 9.6L16.3 14L17.5 20.3L12 17.2L6.5 20.3L7.7 14L3 9.6L9.3 8.8L12 3Z" stroke="#0F0F0F" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
    case "scale":
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M12 4V20M7 20H17M5 8H19M5 8L3 14H7L5 8ZM19 8L17 14H21L19 8Z" stroke="#0F0F0F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="#0F0F0F" strokeWidth="2" />
          <path d="M3.5 12H20.5M12 3C14.8 6 14.8 18 12 21M12 3C9.2 6 9.2 18 12 21" stroke="#0F0F0F" strokeWidth="1.9" />
        </svg>
      );
  }
}

export function UseCasesWheelSection({
  onGetStarted,
}: {
  onGetStarted: (role?: AccordRole, initialQuery?: string) => void;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const offsetRef = useRef<number>(4.0);
  const velocityRef = useRef<number>(0);
  const targetOffsetRef = useRef<number | null>(null);
  const lastScrollYRef = useRef<number>(0);
  const pausedHoverRef = useRef<boolean>(false);

  const [query, setQuery] = useState("");
  const [centeredIdx, setCenteredIdx] = useState(4);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    lastScrollYRef.current = window.scrollY;
    let isVisible = true;
    let rafId = 0;

    const n = VERTICALS.length;
    const wrapRel = (v: number) => {
      let r = ((v % n) + n) % n;
      if (r >= n / 2) r -= n;
      return r;
    };

    const applyLayout = () => {
      const base = offsetRef.current;
      let closestIdx = 0;
      let closestDist = Infinity;

      for (let i = 0; i < n; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;

        const relPos = wrapRel(i - base);
        const absRel = Math.abs(relPos);
        if (absRel < closestDist) {
          closestDist = absRel;
          closestIdx = i;
        }

        const yPx = relPos * 74;
        // Faithful ctrl.xyz zig-zag S-arc combined with parabolic curve
        const xPx =
          Math.pow(absRel, 1.55) * 16 + Math.sin(relPos * 1.45) * 28;
        const opacity = Math.max(0.08, 1 - Math.pow(absRel / 4.2, 1.3));
        const scale = Math.max(0.86, 1 - absRel * 0.025);
        const z = Math.round(50 - absRel * 5);

        el.style.transform = `translate3d(${xPx.toFixed(1)}px, calc(-50% + ${yPx.toFixed(
          1
        )}px), 0) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(z);
      }

      setCenteredIdx((prev) => (prev === closestIdx ? prev : closestIdx));
    };

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastScrollYRef.current;
      lastScrollYRef.current = y;
      if (!isVisible) return;
      targetOffsetRef.current = null;
      velocityRef.current += dy * 0.0046;
    };

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const tick = () => {
      if (targetOffsetRef.current !== null) {
        const diff = wrapRel(targetOffsetRef.current - offsetRef.current);
        offsetRef.current += diff * 0.14;
        if (Math.abs(diff) < 0.003) {
          offsetRef.current = targetOffsetRef.current;
          targetOffsetRef.current = null;
        }
      } else if (!reducedMotion) {
        if (!pausedHoverRef.current) {
          offsetRef.current += 0.0028;
        }
        offsetRef.current += velocityRef.current;
        velocityRef.current *= 0.88;
        if (Math.abs(velocityRef.current) < 0.0001) {
          velocityRef.current = 0;
        }
      }

      applyLayout();

      if (isVisible) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = Boolean(entries[0]?.isIntersecting);
        window.cancelAnimationFrame(rafId);
        if (isVisible) {
          lastScrollYRef.current = window.scrollY;
          rafId = window.requestAnimationFrame(tick);
        }
      },
      { threshold: 0.02 }
    );

    observer.observe(sectionEl);
    window.addEventListener("scroll", onScroll, { passive: true });
    applyLayout();
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  const handleSearchChange = (val: string) => {
    setQuery(val);
    const q = val.trim().toLowerCase();
    if (!q) {
      targetOffsetRef.current = null;
      return;
    }
    const idx = VERTICALS.findIndex((v) =>
      v.label.toLowerCase().includes(q)
    );
    if (idx !== -1) {
      targetOffsetRef.current = idx;
    }
  };

  const activeVertical = VERTICALS[centeredIdx] ?? VERTICALS[0];

  return (
    <section id="scenarios" ref={sectionRef} className="accord-wheel-section">
      <div className="accord-wheel-grid">
        {/* Left Column */}
        <div className="accord-wheel-left">
          <h2 className="accord-wheel-title">
            Every service.
            <br />
            One settlement.
          </h2>
          <p className="accord-wheel-subtitle">
            Accord protects milestone payouts and ring-fences partial disputes across 10+ service verticals on QDay Aevum.
          </p>

          <div className="accord-wheel-search">
            <label htmlFor="vertical-search" className="u-sr-only">
              Search service verticals
            </label>
            <input
              id="vertical-search"
              type="text"
              value={query}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search"
              className="accord-wheel-search__input"
            />
            <span className="accord-wheel-search__icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <circle cx="11" cy="11" r="7" stroke="#5A585A" strokeWidth="2" />
                <path d="M20 20L16.2 16.2" stroke="#5A585A" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
          </div>

          <div className="accord-wheel-preview">
            <div className="accord-wheel-preview__row">
              <span
                className="accord-wheel-preview__dot"
                style={{ backgroundColor: activeVertical.color }}
              />
              <strong>{activeVertical.label}</strong>
            </div>
            <p className="accord-wheel-preview__sample">{activeVertical.sample}</p>
            <div className="accord-wheel-preview__actions">
              <button
                type="button"
                className="accord-wheel-preview__link"
                onClick={() => onGetStarted("seller", activeVertical.label)}
              >
                Start with {activeVertical.label} -&gt;
              </button>
              <Link href="/onboarding" className="accord-wheel-preview__demo">
                Create Agreement
              </Link>
            </div>
          </div>
        </div>

        {/* Right Column: Curved Zig-Zag Wheel */}
        <div
          className="accord-wheel-right"
          onMouseEnter={() => {
            pausedHoverRef.current = true;
          }}
          onMouseLeave={() => {
            pausedHoverRef.current = false;
          }}
        >
          {VERTICALS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              onClick={() => {
                targetOffsetRef.current = idx;
              }}
              className={`accord-wheel-item ${
                centeredIdx === idx ? "is-centered" : ""
              }`}
            >
              <span
                className="accord-wheel-item__circle"
                style={{ backgroundColor: item.color }}
              >
                <VerticalGlyph glyph={item.glyph} />
              </span>
              <span className="accord-wheel-item__label">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
