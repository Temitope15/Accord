// Hire & contract room, live on QDay Aevum: real transactions against the deployed escrow.
// Client = DEPLOYER_PRIVATE_KEY (holds tUSD8), freelancer = SMOKE_FREELANCER_PRIVATE_KEY (verified name
// "Smoke Test Studio"). Both are seeded as users for the run and removed afterwards; amounts are cents.
// Skipped when those keys aren't set.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { neon } from "@neondatabase/serverless";
import { createPublicClient, createWalletClient, defineChain, erc20Abi, http } from "viem";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ACCORD_ESCROW_ABI, SANDBOX_USD_ABI } from "../../web/src/lib/contracts/abis.ts";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const RPC = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const ESCROW = process.env.ACCORD_ESCROW_ADDRESS;
const TUSD8 = process.env.NEXT_PUBLIC_TUSD8_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";
const SB_TOKEN = process.env.NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS;
const SB_ESCROW = process.env.NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS;
const SB_OFFSET = 1_000_000_000;
const live = Boolean(process.env.DEPLOYER_PRIVATE_KEY && process.env.SMOKE_FREELANCER_PRIVATE_KEY && ESCROW);

const sql = neon(process.env.DATABASE_URL);
const chain = defineChain({ id: 44005, name: "Aevum", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ chain, transport: http(RPC) });

const client = live ? privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY) : null;
const freelancer = live ? privateKeyToAccount(process.env.SMOKE_FREELANCER_PRIVATE_KEY) : null;
const rival = privateKeyToAccount(generatePrivateKey()); // second freelancer, never on-chain
const stranger = privateKeyToAccount(generatePrivateKey());
const addr = (a) => a.address.toLowerCase();
const TAG = "zc" + randomBytes(4).toString("hex");

async function call(path, { method = "GET", body, cookie } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})), setCookie: res.headers.get("set-cookie") };
}

async function signIn(account) {
  const { body } = await call("/api/auth/nonce");
  const now = new Date();
  const message = createSiweMessage({
    domain: new URL(BASE).host, address: account.address, uri: BASE, version: "1", chainId: 44005,
    nonce: body.nonce, issuedAt: now, expirationTime: new Date(now.getTime() + 600_000),
  });
  const r = await call("/api/auth/verify", { method: "POST", body: { message, signature: await account.signMessage({ message }) } });
  assert.equal(r.status, 200);
  return r.setCookie.split(";")[0];
}

/** Sends a contract call, waits for success, returns the tx hash. */
async function send(account, address, abi, functionName, args) {
  const { request } = await pub.simulateContract({ account, address, abi, functionName, args });
  const hash = await wallet.writeContract(request);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success", `${functionName} failed`);
  return hash;
}
const escrow = (account, fn, args) => send(account, ESCROW, ACCORD_ESCROW_ABI, fn, args);
const balance = (who) => pub.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [who] });
const notes = (who, kind) => sql`SELECT title, link, dedupe_key FROM notifications WHERE recipient = ${who} AND kind = ${kind}`;

const c = {};
const s = {};

/** Removes everything this suite's wallets created in the database (on-chain contracts stay). */
async function cleanup() {
  const all = [client, freelancer, rival, stranger].map(addr);
  const ids = (await sql`SELECT chain_id FROM contracts WHERE client = ANY(${all}) OR freelancer = ANY(${all})`).map((r) => r.chain_id);
  await sql`DELETE FROM contract_events WHERE contract_id = ANY(${ids})`;
  await sql`DELETE FROM notes WHERE contract_id = ANY(${ids})`;
  await sql`DELETE FROM contracts WHERE chain_id = ANY(${ids})`;
  await sql`DELETE FROM notifications WHERE recipient = ANY(${all})`;
  await sql`DELETE FROM proposals WHERE freelancer = ANY(${all}) OR job_id IN (SELECT id FROM jobs WHERE client = ANY(${all}))`;
  await sql`DELETE FROM jobs WHERE client = ANY(${all})`;
  await sql`DELETE FROM users WHERE address = ANY(${all})`;
}

describe("Hire & contract room (live on Aevum)", { skip: !live && "needs DEPLOYER_PRIVATE_KEY, SMOKE_FREELANCER_PRIVATE_KEY, ACCORD_ESCROW_ADDRESS" }, () => {
  before(async () => {
    await cleanup(); // a run that was cut short may have left rows behind
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(client)}, 'client', 'Cleo Client')`;
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(freelancer)}, 'freelancer', 'Smoke Test Studio')`;
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(rival)}, 'freelancer', 'Rival Test')`;
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(stranger)}, 'client', 'Stranger Test')`;
    [c.client, c.freelancer, c.rival, c.stranger] = await Promise.all([client, freelancer, rival, stranger].map(signIn));

    const job = await call("/api/jobs", {
      method: "POST",
      cookie: c.client,
      body: {
        title: `Escrow test ${TAG}`,
        description: "Two tiny milestones to prove the escrow end to end.",
        category: "Freelance Dev",
        milestones: [
          { title: "Draft", criteria: "Draft link shared", amount: "0.01", dueInDays: 3 },
          { title: "Final", criteria: "Final link shared", amount: "0.02", dueInDays: 7 },
        ],
      },
    });
    s.job = job.body.id;
    const letter = { price: "0.03", deliveryDays: 7, coverLetter: "I'll deliver both milestones quickly and well." };
    s.proposal = (await call(`/api/jobs/${s.job}/proposal`, { method: "PUT", cookie: c.freelancer, body: letter })).body.proposal.id;
    s.rivalProposal = (await call(`/api/jobs/${s.job}/proposal`, { method: "PUT", cookie: c.rival, body: letter })).body.proposal.id;
  });

  after(cleanup);

  it("C1 prepare: only the job's client, only an active proposal, valid amounts", async () => {
    const prep = (cookie, body) => call("/api/contracts/prepare", { method: "POST", cookie, body });
    assert.equal((await prep(undefined, { proposalId: s.proposal })).status, 401);
    assert.equal((await prep(c.stranger, { proposalId: s.proposal })).status, 403);
    assert.equal((await prep(c.freelancer, { proposalId: s.proposal })).status, 403);
    assert.equal((await prep(c.client, { proposalId: s.proposal, amounts: ["0.01"] })).status, 400); // 1 of 2
    assert.equal((await prep(c.client, { proposalId: s.proposal, amounts: ["0", "1"] })).status, 400);
    assert.equal((await prep(c.client, { proposalId: "nope" })).status, 400);
    // The rival has no verified name on-chain: can't be hired.
    assert.equal((await prep(c.client, { proposalId: s.rivalProposal })).status, 409);

    const r = await prep(c.client, { proposalId: s.proposal, amounts: ["0.01", "0.025"] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.terms.freelancerName, "Smoke Test Studio");
    assert.deepEqual(r.body.terms.milestones.map((m) => m.amount), ["10000", "25000"]);
    assert.equal(r.body.total, "35000");
    assert.equal(r.body.currency, "tusd8"); // the job's currency by default
    // The client can choose to pay a tUSD8 job in sandbox dollars instead.
    const sb = await prep(c.client, { proposalId: s.proposal, currency: "sandbox" });
    assert.equal(sb.body.currency, "sandbox");
    assert.equal(sb.body.terms.currency, "sandbox");
    assert.equal((await prep(c.client, { proposalId: s.proposal, currency: "doge" })).status, 400);
    s.plan = r.body;
  });

  it("C2 a real hire is recorded once: job hired, rival declined, freelancer told", async () => {
    const p = s.plan;
    s.approveTx = await send(client, TUSD8, erc20Abi, "approve", [ESCROW, BigInt(p.total)]);
    s.hireTx = await escrow(client, "hire", [
      p.terms.freelancer, p.nameHash, p.jobIdHash, p.termsHash,
      p.terms.milestones.map((m) => BigInt(m.amount)),
      p.terms.milestones.map((m) => BigInt(m.dueDate)),
      p.terms.windows,
    ]);

    const r = await call("/api/contracts", { method: "POST", cookie: c.client, body: { txHash: s.hireTx, terms: p.terms } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    s.id = r.body.id;
    const again = await call("/api/contracts", { method: "POST", cookie: c.client, body: { txHash: s.hireTx, terms: p.terms } });
    assert.equal(again.body.id, s.id);
    assert.equal((await sql`SELECT count(*)::int AS n FROM contracts WHERE chain_id = ${s.id}`)[0].n, 1);

    assert.equal((await call(`/api/jobs/${s.job}`)).body.job.status, "hired");
    const mine = (await call("/api/my/proposals", { cookie: c.freelancer })).body.items[0];
    assert.equal(mine.status, "hired");
    const theirs = (await call("/api/my/proposals", { cookie: c.rival })).body.items[0];
    assert.equal(theirs.status, "declined");

    const hired = await notes(addr(freelancer), "hired");
    assert.equal(hired.length, 1);
    assert.equal(hired[0].link, `/dashboard/contracts/${s.id}`);
    assert.equal((await notes(addr(rival), "proposal_declined")).length, 1);

    const room = (await call(`/api/contracts/${s.id}`, { cookie: c.freelancer })).body;
    assert.equal(room.status, "offered");
    assert.equal(room.role, "freelancer");
    assert.equal(room.moneyDisplay.held, "0.035");
    assert.deepEqual(room.milestones.map((m) => m.title), ["Draft", "Final"]);
  });

  it("C3 record refuses tampered terms, non-hire txs and someone else's hire", async () => {
    const t = s.plan.terms;
    const rec = (cookie, body) => call("/api/contracts", { method: "POST", cookie, body });
    assert.equal((await rec(c.client, { txHash: s.hireTx, terms: { ...t, title: "Something else" } })).status, 422);
    assert.equal((await rec(c.client, { txHash: s.hireTx, terms: { ...t, milestones: t.milestones.map((m) => ({ ...m, amount: "1" })) } })).status, 422);
    assert.equal((await rec(c.client, { txHash: s.approveTx, terms: t })).status, 422); // sent to the token
    assert.equal((await rec(c.freelancer, { txHash: s.hireTx, terms: t })).status, 403);
    assert.equal((await rec(c.client, { txHash: "0x1234", terms: t })).status, 400);
  });

  it("C4 strangers can't read the room, post notes or sync", async () => {
    assert.equal((await call(`/api/contracts/${s.id}`)).status, 401);
    assert.equal((await call(`/api/contracts/${s.id}`, { cookie: c.stranger })).status, 403);
    assert.equal((await call(`/api/contracts/${s.id}`, { cookie: c.rival })).status, 403);
    const note = { kind: "submission", milestone: 0, links: ["https://example.com"], description: "x" };
    assert.equal((await call(`/api/contracts/${s.id}/notes`, { method: "POST", cookie: c.stranger, body: note })).status, 403);
    assert.equal((await call(`/api/contracts/${s.id}/sync`, { method: "POST", cookie: c.stranger, body: { txHash: s.hireTx } })).status, 403);
    assert.equal((await call("/api/contracts/999999999", { cookie: c.client })).status, 404);
    assert.equal((await call("/api/contracts/abc", { cookie: c.client })).status, 404);
    // Roles: the client can't submit work and the freelancer can't request changes.
    assert.equal((await call(`/api/contracts/${s.id}/notes`, { method: "POST", cookie: c.client, body: note })).status, 403);
    assert.equal((await call(`/api/contracts/${s.id}/notes`, { method: "POST", cookie: c.freelancer, body: { kind: "comment", milestone: 0, text: "hi" } })).status, 403);
    assert.equal((await call(`/api/contracts/${s.id}/notes`, { method: "POST", cookie: c.freelancer, body: { ...note, links: ["javascript:alert(1)"] } })).status, 400);
  });

  it("C5 accept → submit → request changes → resubmit → approve: money lands, each side told once", async () => {
    const sync = async (cookie, txHash) => {
      const r = await call(`/api/contracts/${s.id}/sync`, { method: "POST", cookie, body: { txHash } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return r.body.recorded;
    };
    const note = async (cookie, body) => {
      const r = await call(`/api/contracts/${s.id}/notes`, { method: "POST", cookie, body });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.hash;
    };
    const id = BigInt(s.id);

    const accept = await escrow(freelancer, "acceptContract", [id]);
    assert.equal(await sync(c.freelancer, accept), 1);
    assert.equal(await sync(c.client, accept), 0); // re-sync by either side adds nothing
    assert.equal((await notes(addr(client), "contract_accepted")).length, 1);

    const h1 = await note(c.freelancer, { kind: "submission", milestone: 0, links: ["https://example.com/draft"], description: "Draft is ready." });
    await sync(c.freelancer, await escrow(freelancer, "submitWork", [id, 0, h1]));
    let room = (await call(`/api/contracts/${s.id}`, { cookie: c.client })).body;
    assert.equal(room.milestones[0].status, "submitted");
    assert.deepEqual(room.milestones[0].submission.links, ["https://example.com/draft"]);
    assert.ok(room.milestones[0].reviewDeadline > Date.now() / 1000);
    const todos = (await call("/api/dashboard", { cookie: c.client })).body.todos;
    assert.ok(todos.some((t) => t.kind === "review_milestone" && t.link === `/dashboard/contracts/${s.id}`));

    const h2 = await note(c.client, { kind: "comment", milestone: 0, text: "Please add the mobile layout." });
    await sync(c.client, await escrow(client, "requestChanges", [id, 0, h2]));
    room = (await call(`/api/contracts/${s.id}`, { cookie: c.freelancer })).body;
    assert.equal(room.milestones[0].status, "changes_requested");
    assert.equal(room.milestones[0].changeRequest, "Please add the mobile layout.");
    assert.equal((await notes(addr(freelancer), "changes_requested")).length, 1);

    const h3 = await note(c.freelancer, { kind: "submission", milestone: 0, links: ["https://example.com/v2"], description: "Mobile layout added." });
    await sync(c.freelancer, await escrow(freelancer, "submitWork", [id, 0, h3]));
    assert.equal((await notes(addr(client), "work_submitted")).length, 2);

    const before = await balance(freelancer.address);
    const pay = await escrow(client, "approve", [id, 0]);
    await sync(c.client, pay);
    assert.equal((await balance(freelancer.address)) - before, 10_000n); // 0.01 tUSD8 landed
    const paid = await notes(addr(freelancer), "milestone_paid");
    assert.equal(paid.length, 1);
    assert.match(paid[0].title, /You were paid 0\.01 tUSD8 for milestone 1/);

    room = (await call(`/api/contracts/${s.id}`, { cookie: c.client })).body;
    assert.equal(room.status, "active");
    assert.equal(room.paidCount, 1);
    assert.equal(room.moneyDisplay.paid, "0.01");
    assert.equal(room.moneyDisplay.held, "0.025");
    assert.deepEqual(room.activity.map((a) => a.kind), ["hired", "accepted", "submitted", "changes_requested", "submitted", "paid"]);
    assert.equal(room.activity[3].detail, "Please add the mobile layout.");

    const list = (await call("/api/my/contracts", { cookie: c.freelancer })).body.items;
    assert.equal(list.length, 1);
    assert.equal(list[0].client.name, "Cleo Client");
    assert.equal(list[0].paidCount, 1);
  });

  it("C6 sync ignores fake hashes and txs that aren't for this contract", async () => {
    const sync = (txHash) => call(`/api/contracts/${s.id}/sync`, { method: "POST", cookie: c.client, body: { txHash } });
    assert.equal((await sync("0x" + "ab".repeat(32))).status, 404);
    assert.equal((await sync(s.approveTx)).status, 422);
    assert.equal((await sync("not-a-hash")).status, 400);
    const events = await sql`SELECT count(*)::int AS n FROM contract_events WHERE contract_id = ${s.id}`;
    assert.equal(events[0].n, 6);
  });

  it("C7 sandbox dollars: mint 1,000,000, hire through the sandbox escrow, get paid in sbUSD", { skip: !SB_ESCROW && "needs NEXT_PUBLIC_SANDBOX_*" }, async () => {
    const sbBalance = (who) => pub.readContract({ address: SB_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [who] });
    const M = 1_000_000n; // 6 decimals

    // Anyone can fund their wallet; the token refuses more than 10M at once.
    const start = await sbBalance(client.address);
    await send(client, SB_TOKEN, SANDBOX_USD_ABI, "mint", [client.address, 1_000_000n * M]);
    assert.equal((await sbBalance(client.address)) - start, 1_000_000n * M);
    await assert.rejects(pub.simulateContract({ account: client, address: SB_TOKEN, abi: SANDBOX_USD_ABI, functionName: "mint", args: [client.address, 10_000_001n * M] }));

    const job = await call("/api/jobs", {
      method: "POST",
      cookie: c.client,
      body: {
        title: `Sandbox test ${TAG}`,
        description: "A big-budget job paid in sandbox dollars.",
        category: "Freelance Dev",
        currency: "sandbox",
        milestones: [
          { title: "Build", criteria: "App built", amount: "400000", dueInDays: 5 },
          { title: "Launch", criteria: "App launched", amount: "600000", dueInDays: 10 },
        ],
      },
    });
    assert.equal(job.status, 201, JSON.stringify(job.body));
    const posted = (await call(`/api/jobs/${job.body.id}`)).body.job;
    assert.equal(posted.currency, "sandbox");
    assert.equal(posted.budgetDisplay, "1000000.00");
    assert.equal((await call("/api/jobs", { method: "POST", cookie: c.client, body: { ...job.body, currency: "doge" } })).status, 400);

    const letter = { price: "1000000", deliveryDays: 10, coverLetter: "Happy to build and launch it for the full budget." };
    const proposal = (await call(`/api/jobs/${job.body.id}/proposal`, { method: "PUT", cookie: c.freelancer, body: letter })).body.proposal.id;
    const plan = (await call("/api/contracts/prepare", { method: "POST", cookie: c.client, body: { proposalId: proposal } })).body;
    assert.equal(plan.currency, "sandbox");
    assert.equal(plan.terms.currency, "sandbox");

    await send(client, SB_TOKEN, erc20Abi, "approve", [SB_ESCROW, BigInt(plan.total)]);
    const sb = (account, fn, args) => send(account, SB_ESCROW, ACCORD_ESCROW_ABI, fn, args);
    const hireTx = await sb(client, "hire", [
      plan.terms.freelancer, plan.nameHash, plan.jobIdHash, plan.termsHash,
      plan.terms.milestones.map((m) => BigInt(m.amount)),
      plan.terms.milestones.map((m) => BigInt(m.dueDate)),
      plan.terms.windows,
    ]);
    // The same terms claimed as tUSD8 don't match what was signed.
    assert.equal((await call("/api/contracts", { method: "POST", cookie: c.client, body: { txHash: hireTx, terms: { ...plan.terms, currency: "tusd8" } } })).status, 422);
    const rec = await call("/api/contracts", { method: "POST", cookie: c.client, body: { txHash: hireTx, terms: plan.terms } });
    assert.equal(rec.status, 201, JSON.stringify(rec.body));
    const key = rec.body.id;
    assert.ok(key > SB_OFFSET, "sandbox contracts get their own id range");
    const chainId = BigInt(key - SB_OFFSET);

    const sync = async (cookie, txHash, id = key) => call(`/api/contracts/${id}/sync`, { method: "POST", cookie, body: { txHash } });
    const accept = await sb(freelancer, "acceptContract", [chainId]);
    assert.equal((await sync(c.freelancer, accept)).body.recorded, 1);
    // A sandbox tx can't be filed against the tUSD8 contract with a different id, and vice versa.
    assert.equal((await sync(c.freelancer, accept, s.id)).status, 422);

    const h = (await call(`/api/contracts/${key}/notes`, { method: "POST", cookie: c.freelancer, body: { kind: "submission", milestone: 0, links: ["https://example.com/app"], description: "Built." } })).body.hash;
    await sync(c.freelancer, await sb(freelancer, "submitWork", [chainId, 0, h]));
    const before = await sbBalance(freelancer.address);
    await sync(c.client, await sb(client, "approve", [chainId, 0]));
    assert.equal((await sbBalance(freelancer.address)) - before, 400_000n * M);

    const room = (await call(`/api/contracts/${key}`, { cookie: c.freelancer })).body;
    assert.equal(room.currency, "sandbox");
    assert.equal(room.symbol, "sbUSD");
    assert.equal(room.moneyDisplay.paid, "400000.00");
    assert.equal(room.moneyDisplay.held, "600000.00");
    assert.match(room.activity.at(-1).text, /400000\.00 sbUSD/);
    const paid = await sql`SELECT title FROM notifications WHERE recipient = ${addr(freelancer)} AND kind = 'milestone_paid' AND link = ${`/dashboard/contracts/${key}`}`;
    assert.match(paid[0].title, /You were paid 400000\.00 sbUSD/);

    // The tUSD8 contract is untouched and both show in the list with their own currency.
    const list = (await call("/api/my/contracts", { cookie: c.client })).body.items;
    assert.deepEqual(list.map((x) => x.currency).sort(), ["sandbox", "tusd8"]);
    assert.equal(list.find((x) => x.currency === "tusd8").moneyDisplay.paid, "0.01");
  });
});
