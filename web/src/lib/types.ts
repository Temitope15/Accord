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
  "proposal_declined",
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

// ---- Jobs & proposals ----
// Amounts are raw tUSD8 units as decimal strings ("333500000"); *Display is the human form ("333.50").

export type JobStatus = "open" | "hired" | "closed";
export type ProposalStatus = "submitted" | "hired" | "declined" | "withdrawn";

export interface JobMilestone {
  title: string;
  /** What "done" means */
  criteria: string;
  amount: string;
  display: string;
  dueInDays: number;
}

/** A wallet's public on-chain track record (AccordEscrow.getRecord). null = couldn't be read. */
export interface TrackRecord {
  jobsAsFreelancer: number;
  jobsAsClient: number;
  earned: string;
  spent: string;
  rating: number | null;
  ratingCount: number;
  disputes: number;
  contractsEnded: number;
}

export interface ClientCard {
  address: string;
  name: string;
  company: string;
  record: TrackRecord | null;
}

export interface Job {
  id: string;
  title: string;
  description: string;
  category: string;
  skills: string[];
  milestones: JobMilestone[];
  budget: string;
  budgetDisplay: string;
  status: JobStatus;
  createdAt: string;
  /** "Less than 5", "5 to 10"… Withdrawn proposals don't count. */
  proposalBucket: string;
  client: ClientCard;
}

export interface JobPage {
  items: Job[];
  nextBefore: string | null;
}

export interface Proposal {
  id: string;
  jobId: string;
  price: string;
  priceDisplay: string;
  deliveryDays: number;
  coverLetter: string;
  status: ProposalStatus;
  createdAt: string;
  updatedAt: string;
}

export interface JobDetails {
  job: Job;
  viewer: { address: string | null; isOwner: boolean; myProposal: Proposal | null };
}

export interface FreelancerCard {
  address: string;
  name: string;
  headline: string;
  skills: string[];
  portfolio: PortfolioItem[];
  record: TrackRecord | null;
}

/** What the job's owner sees. */
export interface ReceivedProposal extends Proposal {
  freelancer: FreelancerCard;
}

/** Job owner's list: their jobs with proposal counts. */
export interface MyJob extends Job {
  counts: { submitted: number; declined: number; withdrawn: number; total: number };
}

/** Freelancer's list: their proposals with the job they're for. */
export interface MyProposal extends Proposal {
  job: { id: string; title: string; status: JobStatus; budgetDisplay: string; clientName: string };
}
