"use client";

// Frame for every /dashboard page: sidebar (by role), header with the notification bell, mobile drawer.
// Signed out, or signed in without a profile → /onboarding. Nothing renders until /api/me has answered.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { NotificationBell } from "@/components/dashboard/NotificationBell";
import { NotificationsProvider } from "@/components/dashboard/NotificationsProvider";
import { Icon } from "@/components/dashboard/icons";
import { activeHref, initials, navFor, shortAddress, titleFor } from "@/components/dashboard/nav";
import { AccordMark } from "@/components/landing/AccordMark";
import type { User } from "@/lib/types";
import "./dashboard.css";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { loading, user, signOut } = useAuth();
  // Signing out clears the session; without this flag the guard below would race to /onboarding.
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!loading && !user && !leaving) router.replace("/onboarding");
  }, [loading, user, leaving, router]);

  const onSignOut = () => {
    setLeaving(true);
    void signOut().then(() => router.replace("/"));
  };

  if (loading || !user) return <div className="db-loading" aria-busy="true" />;

  return (
    <NotificationsProvider>
      <Shell user={user} onSignOut={onSignOut}>
        {children}
      </Shell>
    </NotificationsProvider>
  );
}

function Shell({ user, onSignOut, children }: { user: User; onSignOut: () => void; children: React.ReactNode }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [drawer, setDrawer] = useState(false);

  // Close the drawer on navigation and on Escape.
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer]);

  const page = pathname === "/dashboard" ? "Overview" : titleFor(pathname);

  return (
    <div className="db-shell">
      <aside className="db-sidebar db-sidebar--desktop">
        <Sidebar user={user} pathname={pathname} onSignOut={onSignOut} />
      </aside>

      <AnimatePresence>
        {drawer && (
          <>
            <motion.div
              className="db-scrim"
              onClick={() => setDrawer(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.aside
              className="db-sidebar db-sidebar--drawer"
              role="dialog"
              aria-label="Menu"
              initial={reduce ? { opacity: 0 } : { x: "-110%" }}
              animate={reduce ? { opacity: 1 } : { x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: "-110%" }}
              transition={{ type: "tween", duration: 0.22 }}
            >
              <Sidebar user={user} pathname={pathname} onSignOut={onSignOut} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="db-main">
        <header className="db-topbar">
          <button type="button" className="db-icon-btn db-menu-btn" aria-label="Open menu" onClick={() => setDrawer(true)}>
            <Icon name="menu" size={20} />
          </button>
          <nav className="db-crumbs" aria-label="Breadcrumb">
            <Link href="/dashboard" className="db-crumb">Dashboard</Link>
            <Icon name="chevron" size={14} className="db-crumb-sep" />
            <span className="db-crumb is-current" aria-current="page">{page}</span>
          </nav>
          <div className="db-topbar-right">
            <NotificationBell />
            <div className="db-avatar-chip" title={user.address}>
              <span className="db-avatar">{initials(user.display_name)}</span>
              <span className="db-avatar-text">
                <strong>{user.display_name}</strong>
                <small>{user.role === "freelancer" ? "Freelancer" : "Client"}</small>
              </span>
            </div>
          </div>
        </header>
        <main className="db-content">{children}</main>
      </div>
    </div>
  );
}

function Sidebar({ user, pathname, onSignOut }: { user: User; pathname: string; onSignOut: () => void }) {
  const active = activeHref(pathname);
  const [arbitrator, setArbitrator] = useState(false);
  useEffect(() => {
    fetch("/api/arbitration", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => setArbitrator(Boolean(b?.isArbitrator)))
      .catch(() => {});
  }, [user.address]);
  return (
    <div className="db-sidebar-inner">
      <Link href="/" className="db-brand">
        <AccordMark size={34} /> <span>Accord</span>
      </Link>

      <nav className="db-nav" aria-label="Dashboard">
        {navFor(user.role, arbitrator).map((section) => (
          <div key={section.title} className="db-nav-section">
            <p className="db-nav-heading">{section.title}</p>
            {section.items.map((item) =>
              item.live ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`db-nav-item${active === item.href ? " is-active" : ""}`}
                  aria-current={active === item.href ? "page" : undefined}
                >
                  <Icon name={item.icon} size={18} />
                  <span className="db-nav-label">{item.label}</span>
                </Link>
              ) : (
                <span key={item.href} className="db-nav-item is-soon" aria-disabled="true" title="Coming soon">
                  <Icon name={item.icon} size={18} />
                  <span className="db-nav-label">{item.label}</span>
                  <span className="db-soon">Soon</span>
                </span>
              )
            )}
          </div>
        ))}
      </nav>

      <div className="db-help">
        <span className="db-help-icon"><Icon name="shield" size={20} /></span>
        {user.role === "client" ? (
          <>
            <strong>Pay only for approved work</strong>
            <p>Your money waits in escrow and is released one milestone at a time, only when you approve it.</p>
          </>
        ) : (
          <>
            <strong>Your pay is protected</strong>
            <p>The client&apos;s money is locked in escrow before you start, and every approved milestone pays you instantly.</p>
          </>
        )}
        <Link href="/#how-it-works" className="db-btn db-btn-dark db-btn-block">How it works</Link>
      </div>

      <div className="db-me">
        <span className="db-avatar">{initials(user.display_name)}</span>
        <div className="db-me-text">
          <div className="db-me-name">
            <span>{user.display_name}</span>
            {user.role === "freelancer" && (
              <span className="db-verified" title="Name verified on-chain" aria-label="Verified on-chain">✔</span>
            )}
          </div>
          <div className="db-me-addr">{shortAddress(user.address)}</div>
        </div>
        <button type="button" className="db-icon-btn db-icon-btn--plain" aria-label="Sign out" title="Sign out" onClick={onSignOut}>
          <Icon name="logout" size={18} />
        </button>
      </div>
    </div>
  );
}
