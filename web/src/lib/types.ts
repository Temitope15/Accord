// Shapes shared by the API and the UI. Addresses are lowercase.

export type Role = "client" | "freelancer";

export interface PortfolioItem {
  title: string;
  url: string;
  description: string;
}

export interface User {
  address: string;
  role: Role;
  display_name: string;
  headline: string;
  bio: string;
  skills: string[];
  portfolio: PortfolioItem[];
  links: Partial<Record<"website" | "github" | "linkedin" | "x", string>>;
  company: string;
  created_at: string;
}

export interface Session {
  address: string | null;
  /** null until onboarding is finished */
  user: User | null;
}

// ---- Notifications & dashboard ----

export const NOTIFICATION_KINDS = [
  "proposal_received",
  "hired",
  "contract_accepted",
  "work_submitted",
  "changes_requested",
  "milestone_paid",
  "milestone_rejected",
  "offer_received",
  "sent_to_arbitration",
  "ruling_made",
  "contract_ended",
  "feedback_received",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  /** Internal path ("/dashboard/…") or "" */
  link: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  items: Notification[];
  unread: number;
  /** Pass back as ?before= for the next page; null when there are no more. */
  nextBefore: string | null;
}

export interface Todo {
  kind: string;
  title: string;
  /** null = the page it points to isn't built yet */
  link: string | null;
  dueAt: string | null;
}

export interface DashboardStat {
  key: string;
  label: string;
  value: number;
}

export interface DashboardSummary {
  todos: Todo[];
  stats: DashboardStat[];
}
