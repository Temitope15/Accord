"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AccordMark } from "./AccordMark";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Use Cases", href: "#scenarios" },
  { label: "Security", href: "/security" },
  { label: "FAQ", href: "#faq" },
];

export function LandingHeader({
  onGetStarted,
}: {
  onGetStarted: () => void;
}) {
  const [navHidden, setNavHidden] = useState(false);
  const [mouseInTopZone, setMouseInTopZone] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pillStyle, setPillStyle] = useState<{
    left: number;
    width: number;
    opacity: number;
  }>({ left: 0, width: 0, opacity: 0 });

  const lastScrollY = useRef(0);
  const navListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const threshold = window.innerHeight * 0.35;
      const scrollingDown = y > lastScrollY.current + 2;
      const scrollingUp = y < lastScrollY.current - 2;

      if (y < threshold) {
        setNavHidden(false);
      } else if (scrollingDown && !mouseInTopZone) {
        setNavHidden(true);
      } else if (scrollingUp) {
        setNavHidden(false);
      }

      lastScrollY.current = y;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, [mouseInTopZone]);

  const handleLinkEnter = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const navEl = navListRef.current;
    if (!navEl) return;
    const target = e.currentTarget;
    setPillStyle({
      left: target.offsetLeft,
      width: target.offsetWidth,
      opacity: 1,
    });
  };

  const handleNavLeave = () => {
    setPillStyle((prev) => ({ ...prev, opacity: 0 }));
  };

  return (
    <>
      {/* Top 84px hover hitzone reveals nav smoothly like ctrl.xyz Header-hitzone */}
      <div
        className="accord-header-hitzone"
        onMouseEnter={() => {
          setMouseInTopZone(true);
          setNavHidden(false);
        }}
        onMouseLeave={() => setMouseInTopZone(false)}
      />

      <header className="accord-header">
        <div className="accord-header__inner">
          <Link href="/" className="accord-header__brand">
            <AccordMark size={38} />
            <span>Accord</span>
          </Link>

          <nav
            className={`accord-header__nav ${
              navHidden && !mouseInTopZone ? "is-nav-hidden" : ""
            }`}
            aria-label="Primary Navigation"
            onMouseEnter={() => {
              setMouseInTopZone(true);
              setNavHidden(false);
            }}
            onMouseLeave={() => {
              setMouseInTopZone(false);
              handleNavLeave();
            }}
          >
            <div ref={navListRef} className="accord-header__nav-track">
              <span
                className="accord-header__hover-pill"
                style={{
                  transform: `translate3d(${pillStyle.left}px, 0, 0)`,
                  width: `${pillStyle.width}px`,
                  opacity: pillStyle.opacity,
                }}
                aria-hidden="true"
              />
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="accord-header__nav-link"
                  onMouseEnter={handleLinkEnter}
                >
                  {item.label}
                </a>
              ))}
            </div>
          </nav>

          <div className="accord-header__right">
            <button
              type="button"
              onClick={onGetStarted}
              className="accord-header__cta"
            >
              <span>Get Started</span>
            </button>

            <button
              type="button"
              className="accord-header__burger"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>

        {mobileOpen ? (
          <div className="accord-mobile-drawer">
            <div className="accord-mobile-drawer__panel">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="accord-mobile-drawer__link"
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </a>
              ))}
              <button
                type="button"
                className="accord-mobile-drawer__cta"
                onClick={() => {
                  setMobileOpen(false);
                  onGetStarted();
                }}
              >
                Get Started
              </button>
            </div>
          </div>
        ) : null}
      </header>
    </>
  );
}
