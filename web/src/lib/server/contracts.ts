// Server-only: hiring and the contract room. Rules:
// - A contract is recorded only from a verified ContractHired event whose terms hash matches the terms we
//   built (job, parties, every amount and due date).
// - Activity and notifications come only from escrow events in verified receipts, once per (tx, log).
// - Only the two parties can read a contract or attach notes to it.
import { randomBytes } from "node:crypto";
import { keccak256, toBytes } from "viem";
import { z } from "zod";
import { CURRENCIES, CURRENCY, type Currency, contractKey, fromContractKey, isSandboxEnabled, symbolOf } from "@/lib/currency";
import { formatTUSD8 } from "@/lib/decimals";
import { computePayeeIdentityHash, hashCanonicalJson } from "@/lib/hashing";
import {
  type ChainContract,
  escrowEvents,
  escrowReceipt,
  hireWindows,
  isArbitratorOn,
  readEscrowContract,
  touched,
  verifiedName,
} from "@/lib/server/chain";
import { type DisputeCase, aiArbiterAddress, aiVerdict, isAiConfigured, rulingText, signRuling } from "@/lib/server/ai-arbiter";
import { sql } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { amountSchema, requireUser } from "@/lib/server/jobs";
import { notify } from "@/lib/server/notifications";
import type {
  ActivityItem,
  ArbitrationCase,
  DisputeResolution,
  MilestoneDispute,
  ContractMilestone,
  ContractRoom,
  ContractStatus,
  ContractSummary,
  HirePlan,
  HireTerms,
  NotificationKind,
  PaymentItem,
  PaymentTotals,
  Todo,
  User,
} from "@/lib/types";

const DAY = 86_400;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const address = z.string().regex(/^0x[0-9a-f]{40}$/);
const parse = <T extends z.ZodType>(schema: T, raw: unknown, msg = "Invalid request."): z.infer<T> => {
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, r.error.issues[0]?.message ?? msg);
  return r.data;
};
const short = (title: string, max = 80) => (title.length > max ? title.slice(0, max - 1) + "…" : title);
/** 1234567.5 → "1,234,567.50" */
const tusd = (v: bigint) => formatTUSD8(v);
/** For sentences: 1234567.5 → "1,234,567.50". (Display fields stay plain for the app to format.) */
const money = (v: bigint) => tusd(v).replace(/^\d+/, (n) => n.replace(/\B(?=(\d{3})+(?!\d))/g, ","));

// ---------------- Hire: prepare ----------------

const PrepareBody = z.object({
  proposalId: z.string().regex(uuid, "Invalid proposal."),
  amounts: z.array(amountSchema("Each milestone amount")).min(1).max(10).optional(),
  /** The client may pay in either currency, whatever the job was posted in. */
  currency: z.enum(CURRENCIES).optional(),
});

type StoredMilestone = { title: string; criteria: string; amount: string; dueInDays: number };

/** Builds the exact terms the client will sign into the hire transaction. Nothing is stored yet. */
export async function prepareHire(client: string, raw: unknown): Promise<HirePlan> {
  const user = await requireUser(client);
  if (user.role !== "client") throw new HttpError(403, "Only clients can hire.");
  const body = parse(PrepareBody, raw);

  const [row] = await sql`
    SELECT p.id, p.freelancer, p.status, j.id AS job_id, j.client, j.title, j.status AS job_status, j.milestones, j.currency
    FROM proposals p JOIN jobs j ON j.id = p.job_id
    WHERE p.id = ${body.proposalId}`;
  if (!row) throw new HttpError(404, "Proposal not found.");
  if (row.client !== client) throw new HttpError(403, "Only the client who posted this job can hire for it.");
  if (row.job_status !== "open") throw new HttpError(409, "This job is no longer open.");
  if (row.status !== "submitted") throw new HttpError(409, "This proposal isn't active any more.");

  const name = await verifiedName(row.freelancer as string);
  if (!name) throw new HttpError(409, "This freelancer hasn't verified their name on-chain yet, so they can't be hired.");

  const jobMilestones = row.milestones as StoredMilestone[];
  if (body.amounts && body.amounts.length !== jobMilestones.length) {
    throw new HttpError(400, `This job has ${jobMilestones.length} milestones: give an amount for each.`);
  }
  const now = Math.floor(Date.now() / 1000);
  const terms: HireTerms = {
    v: 1,
    jobId: row.job_id as string,
    proposalId: row.id as string,
    title: row.title as string,
    client,
    freelancer: row.freelancer as string,
    freelancerName: name,
    milestones: jobMilestones.map((m, i) => ({
      title: m.title,
      criteria: m.criteria,
      amount: (body.amounts?.[i] ?? BigInt(m.amount)).toString(),
      dueDate: now + m.dueInDays * DAY,
    })),
    windows: hireWindows(),
    createdAt: now,
    currency: body.currency ?? (row.currency as Currency),
  };
  if (terms.currency === "sandbox" && !isSandboxEnabled()) throw new HttpError(400, "Sandbox dollars aren't available right now.");
  const total = terms.milestones.reduce((s, m) => s + BigInt(m.amount), 0n);
  return {
    terms,
    termsHash: hashCanonicalJson(terms),
    jobIdHash: keccak256(toBytes(terms.jobId)),
    nameHash: computePayeeIdentityHash(name),
    total: total.toString(),
    totalDisplay: tusd(total),
    currency: terms.currency!,
  };
}

// ---------------- Hire: record ----------------

const TermsSchema = z
  .object({
    v: z.literal(1),
    jobId: z.string().regex(uuid),
    proposalId: z.string().regex(uuid),
    title: z.string().max(200),
    client: address,
    freelancer: address,
    freelancerName: z.string().max(200),
    milestones: z
      .array(
        z.object({
          title: z.string().max(200),
          criteria: z.string().max(1000),
          amount: z.string().regex(/^\d{1,30}$/),
          dueDate: z.number().int().positive(),
        }).strict()
      )
      .min(1)
      .max(10),
    windows: z.object({
      review: z.number().int(),
      negotiation: z.number().int(),
      arbitration: z.number().int(),
      endNotice: z.number().int(),
    }).strict(),
    createdAt: z.number().int(),
    currency: z.enum(CURRENCIES).optional(),
  })
  .strict();

const RecordBody = z.object({ txHash: z.string(), terms: TermsSchema });

/** Records a hire after checking the on-chain event matches the terms exactly. Safe to call again. */
export async function recordHire(client: string, raw: unknown): Promise<{ id: number }> {
  const body = parse(RecordBody, raw, "Invalid hire details.");
  const receipt = await escrowReceipt(body.txHash);
  const hires = escrowEvents(receipt).filter((e) => e.eventName === "ContractHired");
  if (hires.length !== 1) throw new HttpError(422, "That transaction isn't a hire.");
  const ev = hires[0].args as { id: bigint; client: string; freelancer: string; jobId: string; termsHash: string };
  const terms = body.terms as HireTerms;
  const currency = receipt.currency;
  const id = contractKey(currency, Number(ev.id));

  if (ev.client.toLowerCase() !== client) throw new HttpError(403, "This hire was made by a different wallet.");
  const mismatch = () => new HttpError(422, "The hire details don't match the transaction.");
  if (hashCanonicalJson(terms) !== ev.termsHash.toLowerCase()) throw mismatch();
  if (keccak256(toBytes(terms.jobId)) !== ev.jobId.toLowerCase()) throw mismatch();
  if (terms.client !== client || terms.freelancer !== ev.freelancer.toLowerCase()) throw mismatch();
  if ((terms.currency ?? "tusd8") !== currency) throw mismatch();

  const [p] = await sql`
    SELECT p.freelancer, j.client, j.title, j.milestones
    FROM proposals p JOIN jobs j ON j.id = p.job_id
    WHERE p.id = ${terms.proposalId} AND j.id = ${terms.jobId}`;
  if (!p || p.client !== client || p.freelancer !== terms.freelancer || p.title !== terms.title) throw mismatch();
  const jobMs = p.milestones as StoredMilestone[];
  if (
    jobMs.length !== terms.milestones.length ||
    jobMs.some((m, i) => m.title !== terms.milestones[i].title || m.criteria !== terms.milestones[i].criteria)
  ) {
    throw mismatch();
  }

  // Amounts, due dates and windows as the escrow actually stored them.
  touched(id, receipt.blockNumber);
  const chain = await readEscrowContract(id, { fresh: true });
  if (
    chain.milestones.length !== terms.milestones.length ||
    chain.milestones.some((m, i) => m.amount !== BigInt(terms.milestones[i].amount) || m.dueDate !== terms.milestones[i].dueDate) ||
    JSON.stringify(chain.windows) !== JSON.stringify(terms.windows)
  ) {
    throw mismatch();
  }

  await sql`
    INSERT INTO contracts (chain_id, job_id, proposal_id, client, freelancer, terms, terms_hash, hire_tx)
    VALUES (${id}, ${terms.jobId}, ${terms.proposalId}, ${client}, ${terms.freelancer},
            ${JSON.stringify(terms)}::jsonb, ${ev.termsHash.toLowerCase()}, ${body.txHash.toLowerCase()})
    ON CONFLICT (chain_id) DO NOTHING`;
  await sql`
    INSERT INTO contract_events (tx_hash, log_index, contract_id, kind, data)
    VALUES (${body.txHash.toLowerCase()}, ${hires[0].logIndex}, ${id}, 'hired', ${JSON.stringify({ total: chain.total.toString() })}::jsonb)
    ON CONFLICT DO NOTHING`;

  // Each step below is idempotent, so a retry after a partial failure finishes the job.
  await sql`UPDATE proposals SET status = 'hired', updated_at = now() WHERE id = ${terms.proposalId}`;
  // The job now shows the currency it was actually paid in.
  await sql`UPDATE jobs SET status = 'hired', currency = ${currency} WHERE id = ${terms.jobId} AND status = 'open'`;
  const declined = await sql`
    UPDATE proposals SET status = 'declined', updated_at = now()
    WHERE job_id = ${terms.jobId} AND id <> ${terms.proposalId} AND status = 'submitted'
    RETURNING id, freelancer`;

  const [names] = await sql`SELECT display_name FROM users WHERE address = ${client}`;
  const clientName = (names?.display_name as string) ?? "The client";
  await notify({
    recipient: terms.freelancer,
    kind: "hired",
    title: `You've been hired by ${clientName} for ${short(terms.title)}! Accept the contract to start.`,
    link: `/dashboard/contracts/${id}`,
    dedupeKey: `hired:${id}`,
  });
  for (const d of declined) {
    await notify({
      recipient: d.freelancer as string,
      kind: "proposal_declined",
      title: `Your proposal for ${short(terms.title)} was declined`,
      link: `/jobs/${terms.jobId}`,
      dedupeKey: `declined:${d.id}`,
    });
  }
  return { id };
}

// ---------------- Reading contracts ----------------

type Row = Record<string, unknown>;

async function contractRow(id: number): Promise<Row> {
  const [row] = await sql`
    SELECT c.*, cu.display_name AS client_name, fu.display_name AS freelancer_name
    FROM contracts c
    LEFT JOIN users cu ON cu.address = c.client
    LEFT JOIN users fu ON fu.address = c.freelancer
    WHERE c.chain_id = ${id}`;
  if (!row) throw new HttpError(404, "Contract not found.");
  return row;
}

export function contractId(raw: string): number {
  if (!/^\d{1,12}$/.test(raw) || Number(raw) < 1) throw new HttpError(404, "Contract not found.");
  return Number(raw);
}

type Role = ContractSummary["role"];

function roleOf(row: Row, who: string): "client" | "freelancer" {
  if (row.client === who) return "client";
  if (row.freelancer === who) return "freelancer";
  throw new HttpError(403, "Only the client and freelancer on this contract can see it.");
}

/** The two parties, or an Accord arbitrator on this contract's escrow (who can read it and rule). */
async function accessOf(row: Row, who: string): Promise<Role> {
  if (row.client === who) return "client";
  if (row.freelancer === who) return "freelancer";
  if (await isArbitratorOn(fromContractKey(Number(row.chain_id)).currency, who)) return "arbitrator";
  throw new HttpError(403, "Only the client and freelancer on this contract can see it.");
}

function summary(row: Row, chain: ChainContract, who: string, role: Role = roleOf(row, who)): ContractSummary {
  const currency = chain.currency;
  const terms = row.terms as HireTerms;
  const held = chain.total - chain.paid - chain.refunded;
  const money = { total: chain.total, paid: chain.paid, refunded: chain.refunded, held };
  const asStrings = (f: (v: bigint) => string) =>
    ({ total: f(money.total), paid: f(money.paid), refunded: f(money.refunded), held: f(money.held) });
  return {
    id: Number(row.chain_id),
    currency,
    symbol: symbolOf(currency),
    jobId: row.job_id as string,
    title: terms.title,
    role,
    client: { address: row.client as string, name: (row.client_name as string) ?? "Client" },
    freelancer: { address: row.freelancer as string, name: (row.freelancer_name as string) ?? terms.freelancerName },
    status: (chain.status === "none" ? "offered" : chain.status) as ContractStatus,
    paidCount: chain.milestones.filter((m) => m.status === "paid").length,
    milestoneCount: chain.milestones.length,
    money: asStrings((v) => v.toString()),
    moneyDisplay: asStrings(tusd),
    hiredAt: new Date(chain.hiredAt * 1000).toISOString(),
  };
}

export async function listMyContracts(who: string): Promise<ContractSummary[]> {
  const rows = await sql`
    SELECT c.*, cu.display_name AS client_name, fu.display_name AS freelancer_name
    FROM contracts c
    LEFT JOIN users cu ON cu.address = c.client
    LEFT JOIN users fu ON fu.address = c.freelancer
    WHERE c.client = ${who} OR c.freelancer = ${who}
    ORDER BY c.created_at DESC`;
  const chains = await Promise.all(rows.map((r) => readEscrowContract(Number(r.chain_id))));
  return rows.map((r, i) => summary(r, chains[i], who));
}

const ACTIVITY_TEXT: Record<string, (n: number | null) => string> = {
  hired: () => "Hired: the full price was paid into escrow",
  accepted: () => "Contract accepted: work can start",
  offer_declined: () => "Offer declined: the client was refunded",
  offer_withdrawn: () => "Offer withdrawn: the client was refunded",
  submitted: (n) => `Work submitted for milestone ${n}`,
  changes_requested: (n) => `Changes requested on milestone ${n}`,
  paid: (n) => `Milestone ${n} approved and paid`,
  auto_paid: (n) => `Milestone ${n} auto-approved and paid`,
  completed: () => "Contract completed",
  rejected: (n) => `Milestone ${n} rejected: it is now disputed`,
  escalated: (n) => `Milestone ${n} escalated to a dispute`,
  split_offered: (n) => `Split offered on milestone ${n}`,
  arbitration_started: (n) => `Milestone ${n} sent to an Accord arbitrator`,
  resolved: (n) => `Dispute on milestone ${n} settled`,
};
const ACTOR: Record<string, ActivityItem["actor"]> = {
  hired: "client",
  accepted: "freelancer",
  offer_declined: "freelancer",
  offer_withdrawn: "client",
  submitted: "freelancer",
  changes_requested: "client",
  paid: "client",
  auto_paid: "anyone",
  completed: "anyone",
  rejected: "client",
  escalated: "freelancer",
  split_offered: "anyone",
  arbitration_started: "anyone",
  resolved: "anyone",
};

export async function getContractRoom(id: number, who: string): Promise<ContractRoom> {
  const row = await contractRow(id);
  const role = await accessOf(row, who);
  const [chain, notes, events] = await Promise.all([
    readEscrowContract(id),
    sql`SELECT hash, body FROM notes WHERE contract_id = ${id}`,
    sql`SELECT * FROM contract_events WHERE contract_id = ${id} ORDER BY created_at, log_index`,
  ]);
  const noteBy = new Map(notes.map((n) => [n.hash as string, n.body as Record<string, unknown>]));
  const terms = row.terms as HireTerms;
  const sym = symbolOf(chain.currency);

  const lastChangeRequest = (i: number) => {
    const ev = [...events].reverse().find((e) => e.kind === "changes_requested" && e.milestone === i);
    const note = ev ? noteBy.get((ev.data as { hash?: string }).hash ?? "") : undefined;
    return (note?.text as string) ?? null;
  };

  const party = (addr: string | null) => (addr === row.client ? "client" : "freelancer") as "client" | "freelancer";
  const disputeOf = (i: number): MilestoneDispute | null => {
    const d = chain.milestones[i].dispute;
    if (!d || d.openedAt === 0) return null;
    const amount = chain.milestones[i].amount;
    const opened = [...events].reverse().find((e) => (e.kind === "rejected" || e.kind === "escalated") && e.milestone === i);
    const reason = noteBy.get(d.reasonHash);
    return {
      openedBy: opened?.kind === "escalated" ? "freelancer" : "client",
      reason: (reason?.text as string) ?? null,
      openedAt: d.openedAt,
      arbitrationOpensAt: d.openedAt + chain.windows.negotiation,
      arbitrationAt: d.arbitrationAt,
      rulingDeadline: d.arbitrationAt ? d.arbitrationAt + chain.windows.arbitration : 0,
      offer: d.offerBy
        ? {
            by: party(d.offerBy),
            toFreelancer: d.offerToFreelancer.toString(),
            toFreelancerDisplay: tusd(d.offerToFreelancer),
            toClientDisplay: tusd(amount - d.offerToFreelancer),
            nonce: d.offerNonce,
          }
        : null,
    };
  };
  const resolutionOf = (i: number): DisputeResolution | null => {
    const e = [...events].reverse().find((x) => x.kind === "resolved" && x.milestone === i);
    if (!e) return null;
    const data = e.data as { toFreelancer: string; toClient: string; how: DisputeResolution["how"]; hash?: string; ai?: boolean };
    const note = data.hash ? noteBy.get(data.hash) : undefined;
    const ai = note?.ai as DisputeResolution["ai"] | undefined;
    return {
      how: data.how,
      toFreelancerDisplay: tusd(BigInt(data.toFreelancer)),
      toClientDisplay: tusd(BigInt(data.toClient)),
      ruling: (ai?.summary ?? (note?.text as string)) ?? null,
      txHash: e.tx_hash as string,
      byAi: Boolean(data.ai),
      ai: ai ?? null,
    };
  };

  const milestones: ContractMilestone[] = chain.milestones.map((m, i) => {
    const sub = m.submissionHash !== "0x" + "0".repeat(64) ? noteBy.get(m.submissionHash) : undefined;
    return {
      index: i,
      title: terms.milestones[i]?.title ?? `Milestone ${i + 1}`,
      criteria: terms.milestones[i]?.criteria ?? "",
      amount: m.amount.toString(),
      display: tusd(m.amount),
      dueDate: m.dueDate,
      status: m.status,
      submittedAt: m.submittedAt,
      reviewDeadline: m.status === "submitted" ? m.submittedAt + chain.windows.review : 0,
      revisions: m.revisions,
      submission: sub ? { links: (sub.links as string[]) ?? [], description: (sub.description as string) ?? "" } : null,
      changeRequest: m.status === "changes_requested" ? lastChangeRequest(i) : null,
      dispute: disputeOf(i),
      resolution: resolutionOf(i),
    };
  });

  const activity: ActivityItem[] = events.map((e) => {
    const n = e.milestone === null ? null : Number(e.milestone) + 1;
    const data = e.data as { hash?: string; amount?: string };
    const note = data.hash ? noteBy.get(data.hash) : undefined;
    const kind = e.kind as string;
    let text = (ACTIVITY_TEXT[kind] ?? (() => kind.replace(/_/g, " ")))(n);
    if ((kind === "paid" || kind === "auto_paid") && data.amount) text += ` (${money(BigInt(data.amount))} ${sym})`;
    const d = e.data as { toFreelancer?: string; toClient?: string; how?: string };
    if (kind === "split_offered" && d.toFreelancer) text += `: ${money(BigInt(d.toFreelancer))} ${sym} to the freelancer`;
    if (kind === "resolved" && d.toFreelancer !== undefined) {
      const by = (e.data as { ai?: boolean }).ai ? "by Accord's AI arbitrator" : d.how === "ruled" ? "by the arbitrator" :d.how === "timed_out" ? "50/50 (no ruling in time)" : "by agreement";
      text = `Dispute on milestone ${n} settled ${by}: ${money(BigInt(d.toFreelancer))} ${sym} to the freelancer, ${money(BigInt(d.toClient!))} ${sym} back to the client`;
    }
    return {
      kind,
      milestone: e.milestone === null ? null : Number(e.milestone),
      at: new Date(e.created_at as string).toISOString(),
      txHash: e.tx_hash as string,
      actor: ACTOR[kind] ?? "anyone",
      text,
      detail: (note?.text as string) ?? (note?.description as string) ?? null,
    };
  });

  const aiAddr = aiArbiterAddress();
  const aiArbiter = Boolean(aiAddr && isAiConfigured() && (await isArbitratorOn(chain.currency, aiAddr)));

  return {
    ...summary(row, chain, who, role),
    aiArbiter,
    windows: chain.windows,
    acceptedAt: chain.acceptedAt,
    hireTx: row.hire_tx as string,
    milestones,
    activity,
  };
}

// ---------------- Notes (text behind on-chain hashes) ----------------

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Links must start with https://");

const NoteBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("submission"),
    milestone: z.number().int().min(0).max(9),
    links: z.array(httpUrl).min(1, "Add at least one link to your work.").max(5, "Add at most 5 links."),
    description: z.string().trim().min(1, "Describe what you delivered.").max(2000, "Keep the description under 2000 characters."),
  }),
  z.object({
    kind: z.literal("comment"),
    milestone: z.number().int().min(0).max(9),
    text: z.string().trim().min(1, "Say what needs to change.").max(2000, "Keep the comment under 2000 characters."),
  }),
  z.object({
    kind: z.literal("reason"),
    milestone: z.number().int().min(0).max(9),
    text: z.string().trim().min(1, "Say why you're disputing this milestone.").max(2000, "Keep it under 2000 characters."),
  }),
  z.object({
    kind: z.literal("ruling"),
    milestone: z.number().int().min(0).max(9),
    text: z.string().trim().min(1, "Explain your ruling.").max(2000, "Keep the ruling under 2000 characters."),
  }),
]);

/** Stores the text for a submission or change request and returns the hash to put on-chain. */
export async function createNote(id: number, who: string, raw: unknown): Promise<{ hash: string }> {
  const row = await contractRow(id);
  const role = await accessOf(row, who);
  const note = parse(NoteBody, raw);
  const count = (row.terms as HireTerms).milestones.length;
  if (note.milestone >= count) throw new HttpError(400, "That milestone doesn't exist.");
  if (note.kind === "submission" && role !== "freelancer") throw new HttpError(403, "Only the freelancer submits work.");
  if (note.kind === "comment" && role !== "client") throw new HttpError(403, "Only the client requests changes.");
  if (note.kind === "reason" && role === "arbitrator") throw new HttpError(403, "Only the client or freelancer opens a dispute.");
  if (note.kind === "ruling" && role !== "arbitrator") throw new HttpError(403, "Only an Accord arbitrator writes a ruling.");

  // A random nonce keeps two identical texts from sharing a hash.
  const body = { ...note, contractId: id, author: who, nonce: randomBytes(8).toString("hex") };
  const hash = hashCanonicalJson(body);
  await sql`
    INSERT INTO notes (hash, contract_id, author, kind, body)
    VALUES (${hash}, ${id}, ${who}, ${note.kind}, ${JSON.stringify(body)}::jsonb)
    ON CONFLICT (hash) DO NOTHING`;
  return { hash };
}

// ---------------- AI arbitration ----------------

const MilestoneBody = z.object({ milestone: z.number().int().min(0).max(9) });

/** Everything the AI arbitrator needs to judge one disputed milestone, from the agreed terms and the notes. */
async function disputeCase(row: Row, chain: ChainContract, i: number): Promise<DisputeCase> {
  const id = Number(row.chain_id);
  const terms = row.terms as HireTerms;
  const [[job], notes, events] = await Promise.all([
    sql`SELECT title, description, category FROM jobs WHERE id = ${row.job_id as string}`,
    sql`SELECT hash, kind, body FROM notes WHERE contract_id = ${id} ORDER BY created_at`,
    sql`SELECT kind, data FROM contract_events WHERE contract_id = ${id} AND milestone = ${i} ORDER BY created_at, log_index`,
  ]);
  const noteBy = new Map(notes.map((n) => [n.hash as string, n.body as Record<string, unknown>]));
  const m = chain.milestones[i];
  const sym = symbolOf(chain.currency);
  const sub = noteBy.get(m.submissionHash);
  const reason = m.dispute ? noteBy.get(m.dispute.reasonHash) : undefined;
  const changeRequests = events
    .filter((e) => e.kind === "changes_requested")
    .map((e) => noteBy.get((e.data as { hash?: string }).hash ?? "")?.text as string | undefined)
    .filter((t): t is string => !!t);
  const offers = events
    .filter((e) => e.kind === "split_offered")
    .map((e) => {
      const to = BigInt((e.data as { toFreelancer: string }).toFreelancer);
      return `${money(to)} ${sym} to the freelancer, ${money(m.amount - to)} ${sym} back to the client`;
    });
  const opened = [...events].reverse().find((e) => e.kind === "rejected" || e.kind === "escalated");
  return {
    job: { title: terms.title, description: (job?.description as string) ?? "", category: (job?.category as string) ?? "" },
    milestone: {
      number: i + 1,
      of: chain.milestones.length,
      title: terms.milestones[i]?.title ?? `Milestone ${i + 1}`,
      criteria: terms.milestones[i]?.criteria ?? "",
      amount: tusd(m.amount),
      symbol: sym,
      dueDate: new Date(m.dueDate * 1000).toISOString().slice(0, 10),
    },
    submission: sub ? { links: (sub.links as string[]) ?? [], description: (sub.description as string) ?? "" } : null,
    dispute: { openedBy: opened?.kind === "escalated" ? "freelancer" : "client", reason: (reason?.text as string) ?? null },
    changeRequests,
    offers,
  };
}

const shareOf = (amount: bigint, percent: number) => (amount * BigInt(Math.round(percent))) / 100n;

/** A non-binding AI opinion while the two sides negotiate: what a fair split looks like, and why. */
export async function aiAdvice(id: number, who: string, raw: unknown) {
  const { milestone: i } = parse(MilestoneBody, raw);
  const row = await contractRow(id);
  await accessOf(row, who);
  const chain = await readEscrowContract(id, { fresh: true });
  const m = chain.milestones[i];
  if (!m || (m.status !== "disputed" && m.status !== "in_arbitration")) throw new HttpError(409, "This milestone isn't disputed.");
  const verdict = await aiVerdict(await disputeCase(row, chain, i));
  const toFreelancer = shareOf(m.amount, verdict.freelancerPercent);
  return { verdict, toFreelancer: toFreelancer.toString(), toFreelancerDisplay: tusd(toFreelancer), toClientDisplay: tusd(m.amount - toFreelancer) };
}

/**
 * The AI arbitrator rules on a milestone in arbitration: Gemini decides the split, the ruling text is stored
 * under its hash, and the AI arbitrator's wallet signs rule(). Returns the tx hash; the browser then syncs it.
 */
export async function requestAiRuling(id: number, who: string, raw: unknown) {
  const { milestone: i } = parse(MilestoneBody, raw);
  const row = await contractRow(id);
  await accessOf(row, who);
  const ai = aiArbiterAddress();
  if (!ai || !isAiConfigured()) throw new HttpError(503, "The AI arbitrator isn't configured on this server.");
  const { currency, chainId } = fromContractKey(id);
  if (!(await isArbitratorOn(currency, ai))) throw new HttpError(503, "The AI arbitrator isn't registered on this escrow yet.");
  const chain = await readEscrowContract(id, { fresh: true });
  const m = chain.milestones[i];
  if (!m || m.status !== "in_arbitration") throw new HttpError(409, "This milestone isn't waiting for an arbitrator.");
  const [recent] = await sql`
    SELECT 1 FROM notes WHERE contract_id = ${id} AND author = ${ai} AND kind = 'ruling'
      AND (body->>'milestone')::int = ${i} AND created_at > now() - interval '3 minutes'`;
  if (recent) throw new HttpError(409, "The AI arbitrator is already ruling on this milestone. Refresh in a moment.");

  const verdict = await aiVerdict(await disputeCase(row, chain, i));
  const toFreelancer = shareOf(m.amount, verdict.freelancerPercent);
  const sym = symbolOf(currency);
  const body = {
    kind: "ruling",
    milestone: i,
    text: rulingText(verdict, sym, tusd(toFreelancer), tusd(m.amount - toFreelancer)),
    ai: verdict,
    contractId: id,
    author: ai,
    nonce: randomBytes(8).toString("hex"),
  };
  const hash = hashCanonicalJson(body);
  await sql`
    INSERT INTO notes (hash, contract_id, author, kind, body)
    VALUES (${hash}, ${id}, ${ai}, 'ruling', ${JSON.stringify(body)}::jsonb)
    ON CONFLICT (hash) DO NOTHING`;
  const txHash = await signRuling(CURRENCY[currency].escrow, BigInt(chainId), i, toFreelancer, hash as `0x${string}`);
  return { txHash, verdict };
}

// ---------------- Sync: verified events → activity + notifications ----------------

type Out = { recipient: string; kind: NotificationKind; title: string; key: string };

/** Records the escrow events a confirmed tx emitted for this contract and tells the other side. */
export async function syncTx(id: number, who: string, raw: unknown): Promise<{ recorded: number }> {
  const { txHash } = parse(z.object({ txHash: z.string() }), raw);
  const row = await contractRow(id);
  await accessOf(row, who);
  const receipt = await escrowReceipt(txHash);
  const tx = txHash.toLowerCase();
  const { currency, chainId } = fromContractKey(id);
  const sym = symbolOf(currency);
  const events =
    receipt.currency === currency ? escrowEvents(receipt).filter((e) => (e.args as { id?: bigint }).id === BigInt(chainId)) : [];
  if (events.length === 0) throw new HttpError(422, "That transaction has nothing to do with this contract.");

  const title = short((row.terms as HireTerms).title);
  const clientName = (row.client_name as string) ?? "The client";
  const freelancerName = (row.freelancer_name as string) ?? "The freelancer";
  const link = `/dashboard/contracts/${id}`;
  const client = row.client as string;
  const freelancer = row.freelancer as string;
  let recorded = 0;

  for (const e of events) {
    const a = e.args as Record<string, unknown>;
    const n = typeof a.milestone === "number" ? a.milestone : null;
    const key = `${tx}:${e.logIndex}`;
    let kind: string;
    let data: Record<string, unknown> = {};
    const out: Out[] = [];

    switch (e.eventName) {
      case "ContractHired":
        kind = "hired";
        break;
      case "ContractAccepted":
        kind = "accepted";
        out.push({ recipient: client, kind: "contract_accepted", title: `${freelancerName} accepted your contract for ${title}. Work can start.`, key });
        break;
      case "OfferDeclined":
        kind = "offer_declined";
        data = { amount: String(a.refunded) };
        out.push({ recipient: client, kind: "contract_ended", title: `${freelancerName} declined your offer for ${title}. ${money(a.refunded as bigint)} ${sym} was refunded to you.`, key });
        break;
      case "OfferWithdrawn":
        kind = "offer_withdrawn";
        data = { amount: String(a.refunded) };
        out.push({ recipient: freelancer, kind: "contract_ended", title: `${clientName} withdrew the offer for ${title}.`, key });
        break;
      case "WorkSubmitted":
        kind = "submitted";
        data = { hash: String(a.submissionHash).toLowerCase(), reviewDeadline: Number(a.reviewDeadline) };
        out.push({ recipient: client, kind: "work_submitted", title: `${freelancerName} submitted milestone ${n! + 1} of ${title}. Review it before it auto-approves.`, key });
        break;
      case "ChangesRequested":
        kind = "changes_requested";
        data = { hash: String(a.commentHash).toLowerCase(), revision: Number(a.revision) };
        out.push({ recipient: freelancer, kind: "changes_requested", title: `${clientName} requested changes on milestone ${n! + 1} of ${title}.`, key });
        break;
      case "MilestonePaid": {
        const auto = Boolean(a.autoApproved);
        kind = auto ? "auto_paid" : "paid";
        data = { amount: String(a.amount) };
        const amount = tusd(a.amount as bigint);
        out.push({ recipient: freelancer, kind: "milestone_paid", title: `You were paid ${amount} ${sym} for milestone ${n! + 1} of ${title}${auto ? " (auto-approved)" : ""}.`, key });
        if (auto) out.push({ recipient: client, kind: "milestone_paid", title: `Milestone ${n! + 1} of ${title} was auto-approved and paid.`, key: key + ":client" });
        break;
      }
      case "ContractCompleted":
        kind = "completed";
        out.push({ recipient: client, kind: "contract_ended", title: `${title} is complete. Every milestone is paid.`, key: key + ":client" });
        out.push({ recipient: freelancer, kind: "contract_ended", title: `${title} is complete. Every milestone is paid.`, key: key + ":freelancer" });
        break;
      case "MilestoneRejected":
        kind = "rejected";
        data = { hash: String(a.reasonHash).toLowerCase() };
        out.push({ recipient: freelancer, kind: "milestone_rejected", title: `${clientName} rejected milestone ${n! + 1} of ${title}. Only that milestone is held: you can agree a split.`, key });
        break;
      case "DisputeEscalated":
        kind = "escalated";
        data = { hash: String(a.reasonHash).toLowerCase() };
        out.push({ recipient: client, kind: "milestone_rejected", title: `${freelancerName} opened a dispute on milestone ${n! + 1} of ${title}. You can agree a split.`, key });
        break;
      case "SplitProposed": {
        kind = "split_offered";
        data = { toFreelancer: String(a.toFreelancer), nonce: Number(a.nonce) };
        const byClient = String(a.by).toLowerCase() === client;
        out.push({
          recipient: byClient ? freelancer : client,
          kind: "offer_received",
          title: `${byClient ? clientName : freelancerName} offered a split on milestone ${n! + 1} of ${title}: ${money(a.toFreelancer as bigint)} ${sym} to the freelancer.`,
          key,
        });
        break;
      }
      case "ArbitrationStarted": {
        kind = "arbitration_started";
        const byClient = String(a.by).toLowerCase() === client;
        out.push({ recipient: byClient ? freelancer : client, kind: "sent_to_arbitration", title: `Milestone ${n! + 1} of ${title} was sent to an Accord arbitrator.`, key });
        break;
      }
      case "DisputeResolved": {
        kind = "resolved";
        const how = (["settled", "ruled", "timed_out"] as const)[Number(a.how)] ?? "settled";
        const hash = String(a.rulingHash).toLowerCase();
        const byAi = how === "ruled" && String(a.arbitrator).toLowerCase() === aiArbiterAddress();
        data = {
          toFreelancer: String(a.toFreelancer),
          toClient: String(a.toClient),
          how,
          ...(/^0x0+$/.test(hash) ? {} : { hash }),
          ...(byAi ? { ai: true } : {}),
        };
        const what = `${money(a.toFreelancer as bigint)} ${sym} to the freelancer, ${money(a.toClient as bigint)} ${sym} back to the client`;
        const verb = byAi ? "Accord's AI arbitrator ruled" : how === "ruled" ? "The arbitrator ruled" :how === "timed_out" ? "No ruling came in time, so it was split 50/50" : "You agreed a split";
        // An agreed split is a payment; a ruling or a timeout is an outcome neither side chose.
        const note: NotificationKind = how === "settled" ? "milestone_paid" : "ruling_made";
        out.push({ recipient: client, kind: note, title: `Milestone ${n! + 1} of ${title} is settled. ${verb}: ${what}.`, key: key + ":client" });
        out.push({ recipient: freelancer, kind: note, title: `Milestone ${n! + 1} of ${title} is settled. ${verb}: ${what}.`, key: key + ":freelancer" });
        break;
      }
      default:
        // Endings and ratings are recorded here too.
        kind = e.eventName.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
    }

    const inserted = await sql`
      INSERT INTO contract_events (tx_hash, log_index, contract_id, kind, milestone, data)
      VALUES (${tx}, ${e.logIndex}, ${id}, ${kind}, ${n}, ${JSON.stringify(data)}::jsonb)
      ON CONFLICT DO NOTHING RETURNING tx_hash`;
    recorded += inserted.length;
    for (const o of out) {
      await notify({ recipient: o.recipient, kind: o.kind, title: o.title, link, dedupeKey: o.key });
    }
  }
  touched(id, receipt.blockNumber);
  return { recorded };
}

// ---------------- Home to-dos ----------------

function inWords(seconds: number): string {
  if (seconds <= 0) return "now";
  const d = Math.floor(seconds / DAY);
  const h = Math.floor((seconds % DAY) / 3600);
  const m = Math.ceil((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export async function contractTodos(user: User): Promise<Todo[]> {
  const rows = await sql`
    SELECT chain_id, client, freelancer, terms FROM contracts
    WHERE client = ${user.address} OR freelancer = ${user.address}
    ORDER BY created_at DESC LIMIT 20`;
  const chains = await Promise.all(rows.map((r) => readEscrowContract(Number(r.chain_id)).catch(() => null)));
  const now = Math.floor(Date.now() / 1000);
  const todos: Todo[] = [];
  rows.forEach((r, k) => {
    const c = chains[k];
    if (!c) return;
    const title = short((r.terms as HireTerms).title, 60);
    const link = `/dashboard/contracts/${r.chain_id}`;
    const isClient = r.client === user.address;
    if (c.status === "offered" && !isClient) {
      todos.push({ kind: "accept_contract", title: `Accept your contract for ${title}`, link, dueAt: null });
    }
    if (c.status !== "active") return;
    c.milestones.forEach((m, i) => {
      const deadline = m.submittedAt + c.windows.review;
      if (isClient && m.status === "submitted") {
        todos.push({
          kind: "review_milestone",
          title: `Review milestone ${i + 1} of ${title}: auto-approves in ${inWords(deadline - now)}`,
          link,
          dueAt: new Date(deadline * 1000).toISOString(),
        });
      }
      if (!isClient && m.status === "changes_requested") {
        todos.push({ kind: "changes_requested", title: `Changes requested on milestone ${i + 1} of ${title}`, link, dueAt: null });
      }
      if (!isClient && m.status === "submitted" && now > deadline) {
        todos.push({ kind: "claim_payment", title: `Claim payment for milestone ${i + 1} of ${title}: the review time is over`, link, dueAt: null });
      }
      const d = m.dispute;
      if (m.status === "disputed" && d) {
        const me = user.address;
        if (d.offerBy && d.offerBy !== me) {
          todos.push({ kind: "split_offer", title: `Answer the split offer on milestone ${i + 1} of ${title}`, link, dueAt: null });
        } else if (!d.offerBy) {
          todos.push({ kind: "dispute", title: `Milestone ${i + 1} of ${title} is disputed: offer a split`, link, dueAt: null });
        }
      }
      if (m.status === "in_arbitration" && d && now > d.arbitrationAt + c.windows.arbitration) {
        todos.push({ kind: "arbitration_timeout", title: `Milestone ${i + 1} of ${title}: no ruling in time, claim the 50/50 split`, link, dueAt: null });
      }
    });
  });
  return todos;
}

// ---------------- Arbitration queue ----------------

/** Whether this wallet is an Accord arbitrator on either escrow. */
export async function isArbitrator(who: string): Promise<boolean> {
  const [a, b] = await Promise.all([isArbitratorOn("tusd8", who), isArbitratorOn("sandbox", who)]);
  return a || b;
}

/** Disputed milestones waiting for a ruling, oldest first. Only for arbitrators, never on their own contracts. */
export async function listArbitrationCases(who: string): Promise<ArbitrationCase[]> {
  if (!(await isArbitrator(who))) throw new HttpError(403, "Only Accord arbitrators can see the arbitration queue.");
  const ids = await sql`
    SELECT DISTINCT e.contract_id FROM contract_events e JOIN contracts c ON c.chain_id = e.contract_id
    WHERE e.kind = 'arbitration_started' AND c.client <> ${who} AND c.freelancer <> ${who}`;
  const cases: ArbitrationCase[] = [];
  for (const { contract_id } of ids) {
    const id = Number(contract_id);
    if (!(await isArbitratorOn(fromContractKey(id).currency, who))) continue;
    const room = await getContractRoom(id, who).catch(() => null);
    if (!room) continue;
    for (const m of room.milestones) {
      if (m.status === "in_arbitration") {
        const { milestones, activity, ...contract } = room;
        void milestones;
        void activity;
        cases.push({ contract, milestone: m });
      }
    }
  }
  return cases.sort((x, y) => (x.milestone.dispute?.arbitrationAt ?? 0) - (y.milestone.dispute?.arbitrationAt ?? 0));
}

// ---------------- Payments ----------------

/** Every money movement on the viewer's contracts, from verified escrow events, newest first, with totals. */
export async function listMyPayments(who: string): Promise<{ items: PaymentItem[]; totals: PaymentTotals[] }> {
  const rows = await sql`
    SELECT e.tx_hash, e.kind, e.milestone, e.data, e.created_at, c.chain_id, c.client, c.freelancer, c.terms,
           cu.display_name AS client_name, fu.display_name AS freelancer_name
    FROM contract_events e
    JOIN contracts c ON c.chain_id = e.contract_id
    LEFT JOIN users cu ON cu.address = c.client
    LEFT JOIN users fu ON fu.address = c.freelancer
    WHERE (c.client = ${who} OR c.freelancer = ${who})
      AND e.kind IN ('hired', 'paid', 'auto_paid', 'offer_declined', 'offer_withdrawn', 'resolved')
    ORDER BY e.created_at DESC, e.log_index DESC
    LIMIT 500`;
  const items: PaymentItem[] = [];
  const sums = new Map<Currency, { received: bigint; paidIn: bigint; released: bigint; refunded: bigint }>();
  for (const r of rows) {
    const key = Number(r.chain_id);
    const currency = fromContractKey(key).currency;
    const sym = symbolOf(currency);
    const isClient = r.client === who;
    const counterparty = (isClient ? (r.freelancer_name as string) : (r.client_name as string)) ?? "";
    const data = r.data as Record<string, string>;
    const sum = sums.get(currency) ?? { received: 0n, paidIn: 0n, released: 0n, refunded: 0n };
    sums.set(currency, sum);
    const n = r.milestone === null ? null : Number(r.milestone);
    const push = (kind: PaymentItem["kind"], amount: bigint, label: string) => {
      if (amount <= 0n) return;
      const direction: PaymentItem["direction"] = kind === "escrow_in" ? "out" : kind === "refund" ? (isClient ? "in" : "out") : isClient ? "out" : "in";
      items.push({
        at: new Date(r.created_at as string).toISOString(),
        contractId: key,
        title: (r.terms as HireTerms).title,
        milestone: n,
        kind,
        direction,
        label,
        amount: amount.toString(),
        display: tusd(amount),
        currency,
        symbol: sym,
        counterparty,
        txHash: r.tx_hash as string,
      });
      if (kind === "escrow_in") sum.paidIn += amount;
      if (kind === "released") (isClient ? (sum.released += amount) : (sum.received += amount));
      if (kind === "refund") sum.refunded += amount;
    };
    const m = n === null ? "" : `Milestone ${n + 1}`;
    switch (r.kind) {
      case "hired":
        if (isClient) push("escrow_in", BigInt(data.total ?? "0"), "Paid into escrow");
        break;
      case "paid":
      case "auto_paid":
        push("released", BigInt(data.amount ?? "0"), `${m} ${isClient ? "released" : "paid to you"}${r.kind === "auto_paid" ? " (auto-approved)" : ""}`);
        break;
      case "offer_declined":
      case "offer_withdrawn":
        if (isClient) push("refund", BigInt(data.amount ?? "0"), r.kind === "offer_declined" ? "Refunded: offer declined" : "Refunded: offer withdrawn");
        break;
      case "resolved":
        push("released", BigInt(data.toFreelancer ?? "0"), `${m} dispute settled: ${isClient ? "to the freelancer" : "paid to you"}`);
        if (isClient) push("refund", BigInt(data.toClient ?? "0"), `${m} dispute settled: back to you`);
        break;
    }
  }
  const totals: PaymentTotals[] = [...sums.entries()].map(([currency, v]) => ({
    currency,
    symbol: symbolOf(currency),
    received: tusd(v.received),
    paidIn: tusd(v.paidIn),
    released: tusd(v.released),
    refunded: tusd(v.refunded),
  }));
  return { items, totals };
}
