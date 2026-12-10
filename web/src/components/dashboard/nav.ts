// Dashboard sidebar, grouped into sections. Items with `live: false` are shown greyed out with a "Soon"
// tag until their page exists.
import type { IconName } from "@/components/dashboard/icons";
import type { Role } from "@/lib/types";

export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  roles: Role[];
  live: boolean;
  /** Shown only to Accord arbitrators (any role). */
  arbitrator?: boolean;
}

export interface NavSection {
  /** Section heading; a role-specific heading wins over the default */
  title: string;
  titleFor?: Partial<Record<Role, string>>;
  items: NavItem[];
}

const BOTH: Role[] = ["client", "freelancer"];

export const NAV: NavSection[] = [
  {
    title: "Main menu",
    items: [{ label: "Home", href: "/dashboard", icon: "home", roles: BOTH, live: true }],
  },
  {
    title: "Work",
    titleFor: { client: "Hiring", freelancer: "Work" },
    items: [
      { label: "My jobs", href: "/dashboard/jobs", icon: "briefcase", roles: ["client"], live: true },
      { label: "Post a job", href: "/dashboard/jobs/new", icon: "plus", roles: ["client"], live: true },
      { label: "Find work", href: "/jobs", icon: "search", roles: ["freelancer"], live: true },
      { label: "My proposals", href: "/dashboard/proposals", icon: "send", roles: ["freelancer"], live: true },
      { label: "Contracts", href: "/dashboard/contracts", icon: "handshake", roles: BOTH, live: true },
    ],
  },
  {
    title: "Money",
    items: [{ label: "Payments", href: "/dashboard/payments", icon: "wallet", roles: BOTH, live: true }],
  },
  {
    title: "Accord team",
    items: [{ label: "Arbitration", href: "/dashboard/arbitration", icon: "shield", roles: [], live: true, arbitrator: true }],
  },
  {
    title: "Account",
    items: [{ label: "Profile", href: "/dashboard/profile", icon: "user", roles: BOTH, live: true }],
  },
];

/** The sidebar for one role: sections with that role's items, empty sections dropped. */
export function navFor(role: Role, arbitrator = false) {
  return NAV.map((s) => ({
    title: s.titleFor?.[role] ?? s.title,
    items: s.items.filter((i) => i.roles.includes(role) || (arbitrator && i.arbitrator)),
  })).filter((s) => s.items.length > 0);
}

const ALL_ITEMS = NAV.flatMap((s) => s.items);

/** The nav item a path belongs to: the longest matching href ("/dashboard/jobs/42" → My jobs). */
function itemFor(pathname: string): NavItem | undefined {
  return ALL_ITEMS.filter((i) => pathname === i.href || (i.href !== "/dashboard" && pathname.startsWith(i.href + "/"))).sort(
    (a, b) => b.href.length - a.href.length
  )[0];
}

/** Breadcrumb label for the current path. */
export function titleFor(pathname: string): string {
  return itemFor(pathname)?.label ?? "Dashboard";
}

/** href of the sidebar item to highlight for the current path. */
export const activeHref = (pathname: string) => itemFor(pathname)?.href ?? null;

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** "AO" for "Ada Okafor"; first two letters for a single word. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
