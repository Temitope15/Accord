// Shapes shared by the API and the UI. Addresses are lowercase.
import type { Currency } from "@/lib/currency";
export type { Currency };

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
  currency: Currency;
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
  job: { id: string; title: string; status: JobStatus; budgetDisplay: string; clientName: string; currency: Currency };
}

// ---- Contracts (escrow) ----
// Status and money always come from the chain; text comes from the database by hash.

export type ContractStatus = "offered" | "active" | "completed" | "declined" | "withdrawn" | "ended";
export type MilestoneStatus =
  | "in_progress"
  | "submitted"
  | "changes_requested"
  | "paid"
  | "disputed"
  | "in_arbitration"
  | "resolved"
  | "refunded";

export interface EscrowWindows {
  review: number;
  negotiation: number;
  arbitration: number;
  endNotice: number;
}

/** The canonical hire terms; keccak256 of their canonical JSON is the on-chain termsHash. */
export interface HireTerms {
  v: 1;
  jobId: string;
  proposalId: string;
  title: string;
  client: string;
  freelancer: string;
  freelancerName: string;
  milestones: { title: string; criteria: string; amount: string; dueDate: number }[];
  windows: EscrowWindows;
  createdAt: number;
  /** Missing on hires made before sandbox dollars existed: those are tUSD8. */
  currency?: Currency;
}

/** Everything the browser needs to send the hire transaction. */
export interface HirePlan {
  terms: HireTerms;
  termsHash: `0x${string}`;
  jobIdHash: `0x${string}`;
  nameHash: `0x${string}`;
  total: string;
  totalDisplay: string;
  currency: Currency;
}

export interface Party {
  address: string;
  name: string;
}

export interface SubmissionNote {
  links: string[];
  description: string;
}

export interface ContractMilestone {
  index: number;
  title: string;
  criteria: string;
  amount: string;
  display: string;
  dueDate: number;
  status: MilestoneStatus;
  submittedAt: number;
  /** Unix seconds; 0 unless submitted */
  reviewDeadline: number;
  revisions: number;
  submission: SubmissionNote | null;
  /** The client's latest change request, if changes were requested */
  changeRequest: string | null;
  /** Set while a milestone is disputed or in arbitration (and kept once resolved). */
  dispute: MilestoneDispute | null;
  /** How a disputed milestone ended. */
  resolution: DisputeResolution | null;
}

export interface MilestoneDispute {
  /** Who opened it: the client by rejecting, or the freelancer by escalating. */
  openedBy: "client" | "freelancer";
  reason: string | null;
  openedAt: number;
  /** Unix seconds after which either side may send it to an arbitrator. */
  arbitrationOpensAt: number;
  /** 0 until arbitration starts. */
  arbitrationAt: number;
  /** Unix seconds after which anyone may split it 50/50 if no ruling came. 0 until arbitration starts. */
  rulingDeadline: number;
  offer: {
    by: "client" | "freelancer";
    toFreelancer: string;
    toFreelancerDisplay: string;
    toClientDisplay: string;
    nonce: number;
  } | null;
}

export interface DisputeResolution {
  how: "settled" | "ruled" | "timed_out";
  toFreelancerDisplay: string;
  toClientDisplay: string;
  ruling: string | null;
  txHash: string;
  /** Ruled by Accord's AI arbitrator (its wallet signed rule()). */
  byAi?: boolean;
  ai?: AiVerdict | null;
}

/** What Accord's AI arbitrator decided about one milestone, and why. */
export interface AiVerdict {
  freelancerPercent: number;
  summary: string;
  requirementsMet: string[];
  requirementsMissing: string[];
  reasoning: string;
  linksChecked: string[];
  model: string;
}

export interface ActivityItem {
  kind: string;
  milestone: number | null;
  at: string;
  txHash: string;
  actor: "client" | "freelancer" | "arbitrator" | "anyone";
  text: string;
  detail: string | null;
}

export interface ContractMoney {
  total: string;
  paid: string;
  refunded: string;
  held: string;
}

export interface ContractSummary {
  id: number;
  currency: Currency;
  symbol: string;
  jobId: string;
  title: string;
  /** An arbitrator is an Accord reviewer who can read any contract and rule on disputes. */
  role: "client" | "freelancer" | "arbitrator";
  client: Party;
  freelancer: Party;
  status: ContractStatus;
  paidCount: number;
  milestoneCount: number;
  money: ContractMoney;
  /** Display strings for money */
  moneyDisplay: ContractMoney;
  hiredAt: string;
}

/** One disputed milestone waiting for an arbitrator's ruling. */
export interface ArbitrationCase {
  contract: ContractSummary;
  milestone: ContractMilestone;
}

export interface ContractRoom extends ContractSummary {
  /** Whether Accord's AI arbitrator can rule on this contract's escrow. */
  aiArbiter: boolean;
  windows: EscrowWindows;
  acceptedAt: number;
  hireTx: string;
  milestones: ContractMilestone[];
  activity: ActivityItem[];
}

// ---- Payments ----

export interface PaymentItem {
  at: string;
  contractId: number;
  title: string;
  /** null for whole-contract movements (hire, refunds of an offer) */
  milestone: number | null;
  /** escrow_in: client paid into escrow · released: paid to the freelancer · refund: back to the client */
  kind: "escrow_in" | "released" | "refund";
  /** From the viewer's side: money that left their wallet, arrived in it, or moved between others. */
  direction: "in" | "out";
  label: string;
  amount: string;
  display: string;
  currency: Currency;
  symbol: string;
  counterparty: string;
  txHash: string;
}

export interface PaymentTotals {
  currency: Currency;
  symbol: string;
  /** Freelancer: received. Client: paid into escrow, released to freelancers, refunded. */
  received: string;
  paidIn: string;
  released: string;
  refunded: string;
}
