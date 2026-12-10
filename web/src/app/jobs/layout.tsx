"use client";

// Public frame for /jobs and /jobs/[id]: logo, Find work, and Dashboard or Sign in.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { AccordMark } from "@/components/landing/AccordMark";
import "../dashboard/dashboard.css";
import "@/components/jobs/jobs.css";

export default function JobsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  return (
    <div className="jb-public">
      <header className="jb-topbar">
        <Link href="/" className="db-brand" style={{ padding: 0 }}>
          <AccordMark size={30} /> <span>Accord</span>
        </Link>
        <nav className="jb-topbar-nav" aria-label="Main">
          <Link href="/jobs" className={`jb-topbar-link${pathname === "/jobs" ? " is-active" : ""}`}>Find work</Link>
          <Link href="/#how-it-works" className="jb-topbar-link">How it works</Link>
        </nav>
        {loading ? null : user ? (
          <Link href="/dashboard" className="db-btn db-btn-dark db-btn-sm">Dashboard</Link>
        ) : (
          <Link href="/onboarding" className="db-btn db-btn-primary db-btn-sm">Sign in</Link>
        )}
      </header>
      <main className="jb-wrap">{children}</main>
    </div>
  );
}
