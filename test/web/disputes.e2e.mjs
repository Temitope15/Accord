// Disputes, live on QDay Aevum through the sandbox-dollar escrow: reject → agreed split, reject → arbitrator's
// ruling, reject → no ruling in time → 50/50. Needs the dev server started with ESCROW_WINDOWS=fast (1-minute
// windows); skipped otherwise. Client = DEPLOYER_PRIVATE_KEY (escrow owner, so it can add a throwaway
// arbitrator), freelancer = SMOKE_FREELANCER_PRIVATE_KEY (verified "Smoke Test Studio").
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { neon } from "@neondatabase/serverless";
import { createPublicClient, createWalletClient, defineChain, erc20Abi, http, parseEther } from "viem";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ACCORD_ESCROW_ABI, SANDBOX_USD_ABI } from "../../web/src/lib/contracts/abis.ts";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const RPC = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const TOKEN = process.env.NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS;
const ESCROW = process.env.NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS;
const live = Boolean(process.env.DEPLOYER_PRIVATE_KEY && process.env.SMOKE_FREELANCER_PRIVATE_KEY && ESCROW);
const M = 1_000_000n;

const sql = neon(process.env.DATABASE_URL);
const chain = defineChain({ id: 44005, name: "Aevum", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
// Aevum's public RPC is sometimes slow: wait longer and retry before calling it a failure.
const transport = () => http(RPC, { timeout: 60_000, retryCount: 4 });
const pub = createPublicClient({ chain, transport: transport() });
const wallet = createWalletClient({ chain, transport: transport() });

const client = live ? privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY) : null;
const freelancer = live ? privateKeyToAccount(process.env.SMOKE_FREELANCER_PRIVATE_KEY) : null;
const arbitrator = privateKeyToAccount(generatePrivateKey());
const stranger = privateKeyToAccount(generatePrivateKey());
const addr = (a) => a.address.toLowerCase();
const TAG = "zd" + randomBytes(4).toString("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function send(account, address, abi, functionName, args) {
  const { request } = await pub.simulateContract({ account, address, abi, functionName, args });
  const hash = await wallet.writeContract(request);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success", `${functionName} failed`);
  return hash;
}
const escrow = (account, fn, args) => send(account, ESCROW, ACCORD_ESCROW_ABI, fn, args);
const sb = (who) => pub.readContract({ address: TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [who] });

const c = {};
const s = {};

async function cleanup() {
  const all = [client, freelancer, arbitrator, stranger].map(addr);
  const ids = (await sql`SELECT chain_id FROM contracts WHERE client = ANY(${all}) OR freelancer = ANY(${all})`).map((r) => r.chain_id);
  await sql`DELETE FROM contract_events WHERE contract_id = ANY(${ids})`;
  await sql`DELETE FROM notes WHERE contract_id = ANY(${ids})`;
  await sql`DELETE FROM contracts WHERE chain_id = ANY(${ids})`;
  await sql`DELETE FROM notifications WHERE recipient = ANY(${all})`;
  await sql`DELETE FROM proposals WHERE freelancer = ANY(${all}) OR job_id IN (SELECT id FROM jobs WHERE client = ANY(${all}))`;
  await sql`DELETE FROM jobs WHERE client = ANY(${all})`;
  await sql`DELETE FROM users WHERE address = ANY(${all})`;
}

describe("Disputes (live on Aevum)", { skip: !live && "needs DEPLOYER_PRIVATE_KEY, SMOKE_FREELANCER_PRIVATE_KEY, NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS" }, () => {
  const sync = async (cookie, txHash) => {
    const r = await call(`/api/contracts/${s.key}/sync`, { method: "POST", cookie, body: { txHash } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  };
  const note = async (cookie, body) => {
    const r = await call(`/api/contracts/${s.key}/notes`, { method: "POST", cookie, body });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.hash;
  };
  const room = async (cookie = c.client) => (await call(`/api/contracts/${s.key}`, { cookie })).body;
  /** Freelancer submits milestone i, client rejects it with a reason. */
  const submitAndReject = async (i, reason) => {
    const h = await note(c.freelancer, { kind: "submission", milestone: i, links: ["https://example.com/w" + i], description: "Done." });
    await sync(c.freelancer, await escrow(freelancer, "submitWork", [s.chainId, i, h]));
    const r = await note(c.client, { kind: "reason", milestone: i, text: reason });
    await sync(c.client, await escrow(client, "reject", [s.chainId, i, r]));
  };

  before(async () => {
    await cleanup();
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(client)}, 'client', 'Dana Client')`;
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(freelancer)}, 'freelancer', 'Smoke Test Studio')`;
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(arbitrator)}, 'client', 'Ari Arbitrator')`;
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(stranger)}, 'client', 'Stranger Test')`;
    [c.client, c.freelancer, c.arbitrator, c.stranger] = await Promise.all([client, freelancer, arbitrator, stranger].map(signIn));

    // A throwaway arbitrator: allowed on the sandbox escrow, with a little tQDAY for fees.
    await send(client, ESCROW, ACCORD_ESCROW_ABI, "setArbitrator", [arbitrator.address, true]);
    const gas = await wallet.sendTransaction({ account: client, to: arbitrator.address, value: parseEther("0.01") });
    await pub.waitForTransactionReceipt({ hash: gas });

    await send(client, TOKEN, SANDBOX_USD_ABI, "mint", [client.address, 3000n * M]);
    const job = await call("/api/jobs", {
      method: "POST",
      cookie: c.client,
      body: {
        title: `Dispute test ${TAG}`,
        description: "Three milestones, each one ends in a different kind of dispute.",
        category: "Freelance Dev",
        currency: "sandbox",
        milestones: [1, 2, 3].map((n) => ({ title: `Part ${n}`, criteria: `Part ${n} delivered`, amount: "1000", dueInDays: 7 })),
      },
    });
    const letter = { price: "3000", deliveryDays: 7, coverLetter: "I'll deliver all three parts on time." };
    const proposal = (await call(`/api/jobs/${job.body.id}/proposal`, { method: "PUT", cookie: c.freelancer, body: letter })).body.proposal.id;
    const plan = (await call("/api/contracts/prepare", { method: "POST", cookie: c.client, body: { proposalId: proposal } })).body;
    s.fast = plan.terms.windows.negotiation === 60;
    if (!s.fast) return;

    await send(client, TOKEN, erc20Abi, "approve", [ESCROW, BigInt(plan.total)]);
    const hire = await escrow(client, "hire", [
      plan.terms.freelancer, plan.nameHash, plan.jobIdHash, plan.termsHash,
      plan.terms.milestones.map((m) => BigInt(m.amount)),
      plan.terms.milestones.map((m) => BigInt(m.dueDate)),
      plan.terms.windows,
    ]);
    s.key = (await call("/api/contracts", { method: "POST", cookie: c.client, body: { txHash: hire, terms: plan.terms } })).body.id;
    s.chainId = BigInt(s.key - 1_000_000_000);
    await sync(c.freelancer, await escrow(freelancer, "acceptContract", [s.chainId]));
  });

  after(cleanup);

  it("D1 reject → freelancer offers 700 → client accepts: paid out at once, both told", async (t) => {
    if (!s.fast) return t.skip("start the dev server with ESCROW_WINDOWS=fast");
    await submitAndReject(0, "The design doesn't match the brief.");
    let r = await room(c.freelancer);
    assert.equal(r.milestones[0].status, "disputed");
    assert.equal(r.milestones[0].dispute.openedBy, "client");
    assert.equal(r.milestones[0].dispute.reason, "The design doesn't match the brief.");
    assert.equal((await sql`SELECT count(*)::int AS n FROM notifications WHERE recipient = ${addr(freelancer)} AND kind = 'milestone_rejected'`)[0].n, 1);

    await sync(c.freelancer, await escrow(freelancer, "proposeSplit", [s.chainId, 0, 700n * M]));
    r = await room(c.client);
    assert.equal(r.milestones[0].dispute.offer.by, "freelancer");
    assert.equal(r.milestones[0].dispute.offer.toClientDisplay, "300.00");
    assert.equal((await sql`SELECT count(*)::int AS n FROM notifications WHERE recipient = ${addr(client)} AND kind = 'offer_received'`)[0].n, 1);

    const [f0, c0] = await Promise.all([sb(freelancer.address), sb(client.address)]);
    await sync(c.client, await escrow(client, "acceptSplit", [s.chainId, 0, r.milestones[0].dispute.offer.nonce]));
    assert.equal((await sb(freelancer.address)) - f0, 700n * M);
    assert.equal((await sb(client.address)) - c0, 300n * M);
    r = await room(c.client);
    assert.equal(r.milestones[0].status, "resolved");
    assert.equal(r.milestones[0].resolution.how, "settled");
    assert.match(r.activity.find((x) => x.kind === "resolved").text, /settled by agreement: 700\.00 sbUSD to the freelancer, 300\.00 sbUSD back/);
  });

  it("D2 who may do what: arbitrators read, only they rule; strangers see nothing", async (t) => {
    if (!s.fast) return t.skip("start the dev server with ESCROW_WINDOWS=fast");
    assert.equal((await call(`/api/contracts/${s.key}`, { cookie: c.stranger })).status, 403);
    assert.equal((await room(c.arbitrator)).role, "arbitrator");
    const ruling = { kind: "ruling", milestone: 1, text: "Split it." };
    assert.equal((await call(`/api/contracts/${s.key}/notes`, { method: "POST", cookie: c.freelancer, body: ruling })).status, 403);
    assert.equal((await call(`/api/contracts/${s.key}/notes`, { method: "POST", cookie: c.arbitrator, body: { kind: "reason", milestone: 1, text: "x" } })).status, 403);
    assert.equal((await call("/api/arbitration", { cookie: c.client })).body.isArbitrator, true); // the deployer owns the escrow and is an arbitrator
    assert.equal((await call("/api/arbitration", { cookie: c.freelancer })).body.isArbitrator, false);
    assert.equal((await call("/api/arbitration")).status, 401);
  });

  it("D3 reject → arbitration → the arbitrator rules 250: paid out, ruling shown to both", async (t) => {
    if (!s.fast) return t.skip("start the dev server with ESCROW_WINDOWS=fast");
    await submitAndReject(1, "Missing the mobile version.");
    await sleep(65_000); // negotiation window
    await sync(c.freelancer, await escrow(freelancer, "startArbitration", [s.chainId, 1]));
    assert.equal((await sql`SELECT count(*)::int AS n FROM notifications WHERE recipient = ${addr(client)} AND kind = 'sent_to_arbitration'`)[0].n, 1);

    const queue = (await call("/api/arbitration", { cookie: c.arbitrator })).body;
    assert.equal(queue.isArbitrator, true);
    const mine = queue.items.find((x) => x.contract.id === s.key);
    assert.ok(mine, "the case is in the arbitrator's queue");
    assert.equal(mine.milestone.index, 1);
    // The client is an arbitrator too, but never sees its own contracts in the queue.
    assert.ok(!(await call("/api/arbitration", { cookie: c.client })).body.items.some((x) => x.contract.id === s.key));

    const h = await note(c.arbitrator, { kind: "ruling", milestone: 1, text: "Desktop delivered, mobile missing: a quarter of the price." });
    const f0 = await sb(freelancer.address);
    await sync(c.arbitrator, await escrow(arbitrator, "rule", [s.chainId, 1, 250n * M, h]));
    assert.equal((await sb(freelancer.address)) - f0, 250n * M);
    const r = await room(c.freelancer);
    assert.equal(r.milestones[1].resolution.how, "ruled");
    assert.equal(r.milestones[1].resolution.ruling, "Desktop delivered, mobile missing: a quarter of the price.");
    assert.equal(r.milestones[1].resolution.toClientDisplay, "750.00");
    const rulings = await sql`SELECT recipient FROM notifications WHERE kind = 'ruling_made' AND recipient = ANY(${[addr(client), addr(freelancer)]})`;
    assert.equal(rulings.length, 2);
  });

  it("D4 no ruling in time → anyone splits it 50/50", async (t) => {
    if (!s.fast) return t.skip("start the dev server with ESCROW_WINDOWS=fast");
    await submitAndReject(2, "Not what we agreed.");
    await sleep(65_000);
    await sync(c.client, await escrow(client, "startArbitration", [s.chainId, 2]));
    await sleep(65_000); // arbitration window, no ruling
    const f0 = await sb(freelancer.address);
    await sync(c.freelancer, await escrow(freelancer, "claimArbitrationTimeout", [s.chainId, 2]));
    assert.equal((await sb(freelancer.address)) - f0, 500n * M);
    const r = await room(c.client);
    assert.equal(r.milestones[2].resolution.how, "timed_out");
    assert.match(r.activity.find((x) => x.kind === "resolved" && x.milestone === 2).text, /50\/50 \(no ruling in time\)/);
    // Every milestone is now settled, so the contract closes itself.
    assert.equal(r.status, "completed");
  });
});
