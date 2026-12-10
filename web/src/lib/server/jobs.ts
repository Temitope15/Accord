// Server-only: jobs and proposals. Proposals are visible only to the freelancer who sent them and to the
// job's client. "Job is open" and "you own it" are part of each write's SQL, so they can't race.
import { z } from "zod";
import { CATEGORIES } from "@/lib/categories";
import { CURRENCIES, type Currency, isSandboxEnabled } from "@/lib/currency";
import { USD8_SCALE, formatTUSD8, parseTUSD8 } from "@/lib/decimals";
import { CursorSchema, splitCursor } from "@/lib/server/cursor";
import { sql } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { getRecords } from "@/lib/server/track-record";
import { getUser } from "@/lib/server/users";
import type {
  Job,
  JobDetails,
  JobMilestone,
  JobPage,
  MyJob,
  MyProposal,
  Proposal,
  ReceivedProposal,
  User,
} from "@/lib/types";

// ---------------- Validation ----------------

const MAX_MILESTONE = 1_000_000n * USD8_SCALE;
const MAX_PRICE = 10_000_000n * USD8_SCALE;

/** A tUSD8 amount as a decimal string ("333.5", up to 6 decimals) → raw units, within (0, max]. */
const amount = (max: bigint, label: string) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => /^\d{1,12}(\.\d{1,6})?$/.test(v), `${label} must be a number with up to 6 decimals.`)
    .transform((v) => parseTUSD8(v))
    .refine((v) => v > 0n, `${label} must be more than 0.`)
    .refine((v) => v <= max, `${label} can be at most ${formatTUSD8(max, 0)}.`);

/** A positive tUSD8 amount up to 1,000,000 (one milestone), as raw units. */
export const amountSchema = (label: string) => amount(MAX_MILESTONE, label);

const days = (label: string) =>
  z.coerce.number({ error: `${label} must be a number of days.` }).int(`${label} must be whole days.`).min(1, `${label} must be at least 1 day.`).max(365, `${label} can be at most 365 days.`);

const MilestoneSchema = z.object({
  title: z.string().trim().min(1, "Each milestone needs a title.").max(80, "Milestone titles can be at most 80 characters."),
  criteria: z.string().trim().min(1, 'Say what "done" means for each milestone.').max(500, '"Done" can be at most 500 characters.'),
  amount: amount(MAX_MILESTONE, "Each milestone amount"),
  dueInDays: days("Due date"),
});

export const JobSchema = z.object({
  title: z.string().trim().min(5, "The title needs at least 5 characters.").max(120, "The title can be at most 120 characters."),
  description: z.string().trim().min(20, "The description needs at least 20 characters.").max(5000, "The description can be at most 5000 characters."),
  category: z.enum(CATEGORIES, { error: "Pick a category." }),
  skills: z.array(z.string().trim().min(1).max(30, "Skills can be at most 30 characters.")).max(15, "Pick at most 15 skills.").default([]),
  milestones: z.array(MilestoneSchema).min(1, "Add at least one milestone.").max(10, "A job can have at most 10 milestones."),
  currency: z.enum(CURRENCIES, { error: "Pick a currency." }).default("tusd8"),
});

export const ProposalSchema = z.object({
  price: amount(MAX_PRICE, "Your price"),
  deliveryDays: days("Delivery time"),
  coverLetter: z.string().trim().min(20, "Your cover letter needs at least 20 characters.").max(5000, "Your cover letter can be at most 5000 characters."),
});

const parse = <T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> => {
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, r.error.issues[0]?.message ?? "Please check your answers.");
  return r.data;
};

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** 404 for anything that isn't a uuid, so bad ids never reach SQL as a cast error. */
export function jobId(id: string): string {
  if (!isUuid(id)) throw new HttpError(404, "Job not found.");
  return id.toLowerCase();
}

// ---------------- Row → API shapes ----------------

/** Upwork-style count: the client sees exact numbers, everyone else a range. */
export function proposalBucket(n: number): string {
  if (n < 5) return "Less than 5";
  if (n < 10) return "5 to 10";
  if (n < 20) return "10 to 20";
  if (n < 50) return "20 to 50";
  return "50+";
}

const iso = (v: unknown) => new Date(v as string).toISOString();

type StoredMilestone = { title: string; criteria: string; amount: string; dueInDays: number };

function toJob(r: Record<string, unknown>, records: Map<string, unknown>): Job {
  const milestones = (r.milestones as StoredMilestone[]).map(
    (m): JobMilestone => ({ ...m, display: formatTUSD8(BigInt(m.amount)) })
  );
  return {
    id: r.id as string,
    title: r.title as string,
    description: r.description as string,
    category: r.category as string,
    skills: r.skills as string[],
    milestones,
    budget: String(r.budget),
    budgetDisplay: formatTUSD8(BigInt(String(r.budget))),
    currency: (r.currency as Currency) ?? "tusd8",
    status: r.status as Job["status"],
    createdAt: iso(r.created_at),
    proposalBucket: proposalBucket(Number(r.proposal_count ?? 0)),
    client: {
      address: r.client as string,
      name: r.client_name as string,
      company: (r.client_company as string) ?? "",
      record: (records.get(r.client as string) as Job["client"]["record"]) ?? null,
    },
  };
}

function toProposal(r: Record<string, unknown>): Proposal {
  return {
    id: r.id as string,
    jobId: r.job_id as string,
    price: String(r.price),
    priceDisplay: formatTUSD8(BigInt(String(r.price))),
    deliveryDays: Number(r.delivery_days),
    coverLetter: r.cover_letter as string,
    status: r.status as Proposal["status"],
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

async function withRecords(rows: Record<string, unknown>[]): Promise<Job[]> {
  const records = await getRecords(rows.map((r) => r.client as string));
  return rows.map((r) => toJob(r, records));
}

// ---------------- Jobs ----------------

/** The signed-in wallet's profile, or 409 if they haven't onboarded. */
export async function requireUser(address: string): Promise<User> {
  const user = await getUser(address);
  if (!user) throw new HttpError(409, "Finish onboarding first.");
  return user;
}

export async function createJob(address: string, raw: unknown): Promise<{ id: string }> {
  const user = await requireUser(address);
  if (user.role !== "client") throw new HttpError(403, "Only clients can post jobs.");
  const j = parse(JobSchema, raw);

  const milestones: StoredMilestone[] = j.milestones.map((m) => ({
    title: m.title,
    criteria: m.criteria,
    amount: m.amount.toString(),
    dueInDays: m.dueInDays,
  }));
  const budget = j.milestones.reduce((sum, m) => sum + m.amount, 0n);
  const skills = [...new Set(j.skills)];
  if (j.currency === "sandbox" && !isSandboxEnabled()) throw new HttpError(400, "Sandbox dollars aren't available right now.");

  const [row] = await sql`
    INSERT INTO jobs (client, title, description, category, skills, milestones, budget, currency)
    VALUES (${address}, ${j.title}, ${j.description}, ${j.category}, ${skills},
            ${JSON.stringify(milestones)}::jsonb, ${budget.toString()}::numeric, ${j.currency})
    RETURNING id`;
  return { id: row.id as string };
}

const FeedQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  minBudget: amount(MAX_MILESTONE * 10n, "Minimum budget").optional(),
  maxBudget: amount(MAX_MILESTONE * 10n, "Maximum budget").optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: CursorSchema.optional(),
});

/** % and _ are wildcards in LIKE; escape them (and the escape char) so a search is always literal. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

/** Public feed: open jobs, newest first. */
export async function listOpenJobs(params: URLSearchParams): Promise<JobPage> {
  const get = (k: string) => params.get(k) || undefined;
  const r = FeedQuery.safeParse({
    q: get("q"),
    category: get("category"),
    minBudget: get("minBudget"),
    maxBudget: get("maxBudget"),
    limit: get("limit"),
    before: get("before"),
  });
  if (!r.success) throw new HttpError(400, r.error.issues[0]?.message ?? "Invalid filters.");
  const { q, category, minBudget, maxBudget, limit, before } = r.data;
  const pattern = q ? likePattern(q) : null;
  const [cursorTime, cursorId] = splitCursor(before);

  const rows = await sql`
    SELECT j.id, j.client, j.title, j.description, j.category, j.skills, j.milestones, j.budget, j.currency, j.status,
           j.created_at, u.display_name AS client_name, u.company AS client_company,
           (SELECT count(*)::int FROM proposals p WHERE p.job_id = j.id AND p.status <> 'withdrawn') AS proposal_count,
           to_char(j.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '_' || j.id AS cursor
    FROM jobs j JOIN users u ON u.address = j.client
    WHERE j.status = 'open'
      AND (${pattern}::text IS NULL
           OR j.title ILIKE ${pattern} OR j.description ILIKE ${pattern}
           OR array_to_string(j.skills, ' ') ILIKE ${pattern})
      AND (${category ?? null}::text IS NULL OR j.category = ${category ?? null})
      AND (${minBudget?.toString() ?? null}::numeric IS NULL OR j.budget >= ${minBudget?.toString() ?? null}::numeric)
      AND (${maxBudget?.toString() ?? null}::numeric IS NULL OR j.budget <= ${maxBudget?.toString() ?? null}::numeric)
      AND (${cursorTime}::timestamptz IS NULL OR (j.created_at, j.id) < (${cursorTime}::timestamptz, ${cursorId}::uuid))
    ORDER BY j.created_at DESC, j.id DESC
    LIMIT ${limit + 1}`;

  const more = rows.length > limit;
  return {
    items: await withRecords(rows.slice(0, limit)),
    nextBefore: more ? (rows[limit - 1].cursor as string) : null,
  };
}

async function jobRow(id: string) {
  const [row] = await sql`
    SELECT j.id, j.client, j.title, j.description, j.category, j.skills, j.milestones, j.budget, j.currency, j.status,
           j.created_at, u.display_name AS client_name, u.company AS client_company,
           (SELECT count(*)::int FROM proposals p WHERE p.job_id = j.id AND p.status <> 'withdrawn') AS proposal_count
    FROM jobs j JOIN users u ON u.address = j.client
    WHERE j.id = ${id}`;
  if (!row) throw new HttpError(404, "Job not found.");
  return row;
}

/** Public job page. The viewer sees their own proposal and nobody else's. */
export async function getJobDetails(id: string, viewer: string | null): Promise<JobDetails> {
  const row = await jobRow(jobId(id));
  const [job] = await withRecords([row]);
  let myProposal: Proposal | null = null;
  if (viewer) {
    const [p] = await sql`SELECT * FROM proposals WHERE job_id = ${job.id} AND freelancer = ${viewer}`;
    if (p) myProposal = toProposal(p);
  }
  return { job, viewer: { address: viewer, isOwner: viewer === job.client.address, myProposal } };
}

/** 404 if the job doesn't exist, 403 if it isn't the caller's. */
async function assertOwner(id: string, address: string) {
  const [row] = await sql`SELECT client, status, title FROM jobs WHERE id = ${id}`;
  if (!row) throw new HttpError(404, "Job not found.");
  if (row.client !== address) throw new HttpError(403, "Only the client who posted this job can do that.");
  return row as { client: string; status: string; title: string };
}

export async function closeJob(id: string, address: string): Promise<void> {
  const jid = jobId(id);
  const rows = await sql`
    UPDATE jobs SET status = 'closed' WHERE id = ${jid} AND client = ${address} AND status = 'open' RETURNING id`;
  if (rows.length) return;
  await assertOwner(jid, address);
  throw new HttpError(409, "This job is no longer open.");
}

export async function listMyJobs(address: string): Promise<MyJob[]> {
  const user = await requireUser(address);
  if (user.role !== "client") throw new HttpError(403, "Only clients post jobs.");
  const rows = await sql`
    SELECT j.id, j.client, j.title, j.description, j.category, j.skills, j.milestones, j.budget, j.currency, j.status,
           j.created_at, u.display_name AS client_name, u.company AS client_company,
           count(p.id) FILTER (WHERE p.status <> 'withdrawn')::int AS proposal_count,
           count(p.id) FILTER (WHERE p.status = 'submitted')::int AS submitted,
           count(p.id) FILTER (WHERE p.status = 'declined')::int AS declined,
           count(p.id) FILTER (WHERE p.status = 'withdrawn')::int AS withdrawn
    FROM jobs j JOIN users u ON u.address = j.client
    LEFT JOIN proposals p ON p.job_id = j.id
    WHERE j.client = ${address}
    GROUP BY j.id, u.address
    ORDER BY j.created_at DESC, j.id DESC`;
  const jobs = await withRecords(rows);
  return jobs.map((job, i) => {
    const r = rows[i];
    return {
      ...job,
      counts: {
        submitted: Number(r.submitted),
        declined: Number(r.declined),
        withdrawn: Number(r.withdrawn),
        total: Number(r.proposal_count),
      },
    };
  });
}

// ---------------- Proposals ----------------

/** All proposals on a job. Only the job's client gets here. */
export async function listJobProposals(id: string, address: string): Promise<ReceivedProposal[]> {
  const jid = jobId(id);
  await assertOwner(jid, address);
  const rows = await sql`
    SELECT p.*, u.display_name, u.headline, u.skills, u.portfolio
    FROM proposals p JOIN users u ON u.address = p.freelancer
    WHERE p.job_id = ${jid}
    ORDER BY p.created_at DESC, p.id DESC`;
  const records = await getRecords(rows.map((r) => r.freelancer as string));
  return rows.map((r) => ({
    ...toProposal(r),
    freelancer: {
      address: r.freelancer as string,
      name: r.display_name as string,
      headline: r.headline as string,
      skills: r.skills as string[],
      portfolio: r.portfolio as ReceivedProposal["freelancer"]["portfolio"],
      record: records.get(r.freelancer as string) ?? null,
    },
  }));
}

/** Why a proposal write matched no row: missing job → 404, closed job → 409, finished proposal → 409. */
async function explainProposalMiss(jid: string, address: string): Promise<never> {
  const [job] = await sql`SELECT client, status FROM jobs WHERE id = ${jid}`;
  if (!job) throw new HttpError(404, "Job not found.");
  if (job.client === address) throw new HttpError(403, "You can't send a proposal to your own job.");
  if (job.status !== "open") throw new HttpError(409, "This job is no longer accepting proposals.");
  const [p] = await sql`SELECT status FROM proposals WHERE job_id = ${jid} AND freelancer = ${address}`;
  if (!p) throw new HttpError(404, "You haven't sent a proposal for this job.");
  if (p.status === "declined") throw new HttpError(409, "This proposal was declined, so it can't be changed.");
  if (p.status === "hired") throw new HttpError(409, "You were hired for this job, so the proposal can't be changed.");
  throw new HttpError(409, "This proposal can't be changed right now.");
}

/** Send or edit my proposal. Re-sending a withdrawn one reopens it. The client is notified once. */
export async function upsertProposal(id: string, address: string, raw: unknown): Promise<Proposal> {
  const jid = jobId(id);
  const user = await requireUser(address);
  if (user.role !== "freelancer") throw new HttpError(403, "Only freelancers can send proposals.");
  const p = parse(ProposalSchema, raw);

  const [row] = await sql`
    INSERT INTO proposals (job_id, freelancer, cover_letter, price, delivery_days)
    SELECT j.id, ${address}, ${p.coverLetter}, ${p.price.toString()}::numeric, ${p.deliveryDays}
    FROM jobs j WHERE j.id = ${jid} AND j.status = 'open' AND j.client <> ${address}
    ON CONFLICT (job_id, freelancer) DO UPDATE SET
      cover_letter = EXCLUDED.cover_letter, price = EXCLUDED.price, delivery_days = EXCLUDED.delivery_days,
      status = 'submitted', updated_at = now()
    WHERE proposals.status IN ('submitted', 'withdrawn')
    RETURNING *`;
  if (!row) return explainProposalMiss(jid, address);

  const [job] = await sql`SELECT client, title FROM jobs WHERE id = ${jid}`;
  await notify({
    recipient: job.client as string,
    kind: "proposal_received",
    title: `New proposal from ${user.display_name} on ${job.title}`.slice(0, 200),
    link: `/dashboard/jobs/${jid}`,
    dedupeKey: `proposal:${row.id}`,
  });
  return toProposal(row);
}

export async function withdrawProposal(id: string, address: string): Promise<Proposal> {
  const jid = jobId(id);
  const [row] = await sql`
    UPDATE proposals p SET status = 'withdrawn', updated_at = now()
    FROM jobs j
    WHERE p.job_id = j.id AND j.id = ${jid} AND j.status = 'open'
      AND p.freelancer = ${address} AND p.status = 'submitted'
    RETURNING p.*`;
  if (!row) {
    const [p] = await sql`SELECT status FROM proposals WHERE job_id = ${jid} AND freelancer = ${address}`;
    if (p?.status === "withdrawn") throw new HttpError(409, "This proposal is already withdrawn.");
    return explainProposalMiss(jid, address);
  }
  return toProposal(row);
}

/** The job's client declines a proposal; the freelancer is told. */
export async function declineProposal(proposalId: string, address: string): Promise<Proposal> {
  if (!isUuid(proposalId)) throw new HttpError(404, "Proposal not found.");
  const pid = proposalId.toLowerCase();
  const [row] = await sql`
    UPDATE proposals p SET status = 'declined', updated_at = now()
    FROM jobs j
    WHERE p.id = ${pid} AND p.job_id = j.id AND j.client = ${address} AND p.status = 'submitted'
    RETURNING p.*, j.title AS job_title`;
  if (!row) {
    const [p] = await sql`
      SELECT p.status, j.client FROM proposals p JOIN jobs j ON j.id = p.job_id WHERE p.id = ${pid}`;
    if (!p) throw new HttpError(404, "Proposal not found.");
    if (p.client !== address) throw new HttpError(403, "Only the client who posted this job can do that.");
    throw new HttpError(409, `This proposal is ${p.status === "submitted" ? "not active" : p.status}, so it can't be declined.`);
  }
  await notify({
    recipient: row.freelancer as string,
    kind: "proposal_declined",
    title: `Your proposal for ${row.job_title} was declined`.slice(0, 200),
    link: `/jobs/${row.job_id}`,
    dedupeKey: `declined:${row.id}`,
  });
  return toProposal(row);
}

export async function listMyProposals(address: string): Promise<MyProposal[]> {
  const rows = await sql`
    SELECT p.*, j.title AS job_title, j.status AS job_status, j.budget AS job_budget, j.currency AS job_currency, u.display_name AS client_name
    FROM proposals p JOIN jobs j ON j.id = p.job_id JOIN users u ON u.address = j.client
    WHERE p.freelancer = ${address}
    ORDER BY p.updated_at DESC, p.id DESC`;
  return rows.map((r) => ({
    ...toProposal(r),
    job: {
      id: r.job_id as string,
      title: r.job_title as string,
      status: r.job_status as MyProposal["job"]["status"],
      budgetDisplay: formatTUSD8(BigInt(String(r.job_budget))),
      currency: r.job_currency as Currency,
      clientName: r.client_name as string,
    },
  }));
}
