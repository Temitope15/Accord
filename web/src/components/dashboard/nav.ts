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
      { label: "My jobs", href: "/dashboard/jobs", icon: "briefcase", roles: ["client"], live: false },
      { label: "Post a job", href: "/dashboard/jobs/new", icon: "plus", roles: ["client"], live: false },
      { label: "Find work", href: "/jobs", icon: "search", roles: ["freelancer"], live: false },
      { label: "My proposals", href: "/dashboard/proposals", icon: "send", roles: ["freelancer"], live: false },
      { label: "Contracts", href: "/dashboard/contracts", icon: "handshake", roles: BOTH, live: false },
    ],
  },
  {
    title: "Money",
    items: [{ label: "Payments", href: "/dashboard/payments", icon: "wallet", roles: BOTH, live: false }],
  },
  {
    title: "Account",
    items: [{ label: "Profile", href: "/dashboard/profile", icon: "user", roles: BOTH, live: false }],
  },
];

/** The sidebar for one role: sections with that role's items, empty sections dropped. */
export function navFor(role: Role) {
  return NAV.map((s) => ({
    title: s.titleFor?.[role] ?? s.title,
    items: s.items.filter((i) => i.roles.includes(role)),
  })).filter((s) => s.items.length > 0);
}

const ALL_ITEMS = NAV.flatMap((s) => s.items);

/** Breadcrumb label for the current path: the longest matching nav item. */
export function titleFor(pathname: string): string {
  const match = ALL_ITEMS.filter((i) => pathname === i.href || pathname.startsWith(i.href + "/")).sort(
    (a, b) => b.href.length - a.href.length
  )[0];
  return match?.label ?? "Dashboard";
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** "AO" for "Ada Okafor"; first two letters for a single word. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
