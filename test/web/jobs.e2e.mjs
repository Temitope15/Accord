// Jobs & proposals API against a running app. Users are seeded straight into the database (a freelancer
// can't onboard without an on-chain verified name); everything else goes through the real API.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { neon } from "@neondatabase/serverless";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const sql = neon(process.env.DATABASE_URL);
const acct = () => privateKeyToAccount(generatePrivateKey());
const alice = acct(); // client
const dave = acct(); // another client
const bob = acct(); // freelancer
const fay = acct(); // freelancer
const extra = Array.from({ length: 4 }, acct); // freelancers for the bucket check
const everyone = [alice, dave, bob, fay, ...extra];
const addr = (a) => a.address.toLowerCase();
// A token only this run's jobs contain, so feed checks ignore whatever else is in the database.
const TAG = "zq" + randomBytes(4).toString("hex");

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

const job = (over = {}) => ({
  title: `Landing page ${TAG}`,
  description: "Design and build a three-section landing page in Next.js.",
  category: "Freelance Dev",
  skills: ["Next.js", "Design"],
  milestones: [
    { title: "Design", criteria: "Figma file approved", amount: "300", dueInDays: 7 },
    { title: "Build", criteria: "Deployed to Vercel", amount: "700.5", dueInDays: 14 },
  ],
  ...over,
});
const proposal = (over = {}) => ({ price: "950", deliveryDays: 10, coverLetter: "I have built twenty landing pages like this one.", ...over });

const c = {}; // cookies
const ids = {};

before(async () => {
  await sql`INSERT INTO users (address, role, display_name, company) VALUES (${addr(alice)}, 'client', 'Alice Test', 'Acme')`;
  await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(dave)}, 'client', 'Dave Test')`;
  await sql`INSERT INTO users (address, role, display_name, headline) VALUES (${addr(bob)}, 'freelancer', 'Bob Test', 'Next.js dev')`;
  await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(fay)}, 'freelancer', 'Fay Test')`;
  for (const [i, e] of extra.entries()) {
    await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(e)}, 'freelancer', ${"Extra " + i})`;
  }
  const signed = await Promise.all(everyone.map(signIn));
  everyone.forEach((a, i) => (c[addr(a)] = signed[i]));
  [c.alice, c.dave, c.bob, c.fay] = [alice, dave, bob, fay].map((a) => c[addr(a)]);
});

after(async () => {
  const all = everyone.map(addr);
  await sql`DELETE FROM notifications WHERE recipient = ANY(${all})`;
  await sql`DELETE FROM proposals WHERE freelancer = ANY(${all})`;
  await sql`DELETE FROM jobs WHERE client = ANY(${all})`;
  await sql`DELETE FROM users WHERE address = ANY(${all})`;
});

describe("Jobs & proposals", () => {
  it("J1 signed out: can browse, can't write", async () => {
    assert.equal((await call("/api/jobs")).status, 200);
    assert.equal((await call("/api/jobs", { method: "POST", body: job() })).status, 401);
    const fake = "00000000-0000-4000-8000-000000000000";
    assert.equal((await call(`/api/jobs/${fake}`)).status, 404);
    assert.equal((await call(`/api/jobs/not-a-uuid`)).status, 404);
    assert.equal((await call(`/api/jobs/${fake}/proposal`, { method: "PUT", body: proposal() })).status, 401);
    assert.equal((await call(`/api/jobs/${fake}/proposal`, { method: "DELETE" })).status, 401);
    assert.equal((await call(`/api/jobs/${fake}/proposals`)).status, 401);
    assert.equal((await call(`/api/jobs/${fake}/close`, { method: "POST" })).status, 401);
    assert.equal((await call(`/api/proposals/${fake}/decline`, { method: "POST" })).status, 401);
    assert.equal((await call("/api/my/jobs")).status, 401);
    assert.equal((await call("/api/my/proposals")).status, 401);
  });

  it("J2 client posts a job; freelancers can't; bad input is a clean 400", async () => {
    const r = await call("/api/jobs", { method: "POST", body: job(), cookie: c.alice });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    ids.job = r.body.id;
    const d = await call(`/api/jobs/${ids.job}`);
    assert.equal(d.body.job.budget, "1000500000"); // 300 + 700.5 tUSD8, raw 6-decimal units
    assert.equal(d.body.job.budgetDisplay, "1000.50");
    assert.equal(d.body.job.milestones[1].amount, "700500000");
    assert.equal(d.body.job.client.name, "Alice Test");
    assert.equal(d.body.viewer.isOwner, false);

    assert.equal((await call("/api/jobs", { method: "POST", body: job(), cookie: c.bob })).status, 403);

    const m = job().milestones[0];
    const bad = [
      { milestones: [] },
      { milestones: Array(11).fill(m) },
      { milestones: [{ ...m, amount: "1.1234567" }] },
      { milestones: [{ ...m, amount: "-5" }] },
      { milestones: [{ ...m, amount: "0" }] },
      { milestones: [{ ...m, amount: "1000001" }] },
      { milestones: [{ ...m, dueInDays: 0 }] },
      { title: "Hey" },
      { category: "Gardening" },
      { description: "short" },
    ];
    for (const over of bad) {
      const res = await call("/api/jobs", { method: "POST", body: job(over), cookie: c.alice });
      assert.equal(res.status, 400, `${JSON.stringify(over).slice(0, 60)} → ${res.status}`);
      assert.ok(res.body.error);
    }
  });

  it("J3 feed: only open jobs; search, category, budget filters and paging", async () => {
    // Four more of Alice's jobs: one design job, one small, one large, and one we close.
    const post = async (over) => (await call("/api/jobs", { method: "POST", body: job(over), cookie: c.alice })).body.id;
    ids.design = await post({ title: `Logo refresh ${TAG}`, category: "UI/UX Design" });
    ids.small = await post({ title: `Tiny fix ${TAG}`, milestones: [{ title: "Fix", criteria: "Merged", amount: "50", dueInDays: 2 }] });
    ids.big = await post({ title: `Big build ${TAG}`, milestones: [{ title: "All", criteria: "Shipped", amount: "9000", dueInDays: 60 }] });
    ids.closed = await post({ title: `Closed one ${TAG}` });
    assert.equal((await call(`/api/jobs/${ids.closed}/close`, { method: "POST", cookie: c.alice })).status, 200);

    const feed = async (qs) => (await call(`/api/jobs?q=${TAG}&${qs}`)).body;
    const titles = (b) => b.items.map((j) => j.title.replace(` ${TAG}`, ""));

    assert.deepEqual(titles(await feed("")).sort(), ["Big build", "Landing page", "Logo refresh", "Tiny fix"]);
    assert.deepEqual(titles(await feed("category=UI%2FUX%20Design")), ["Logo refresh"]);
    assert.deepEqual(titles(await feed("maxBudget=100")), ["Tiny fix"]);
    assert.deepEqual(titles(await feed("minBudget=5000")), ["Big build"]);
    assert.deepEqual(titles(await feed("minBudget=100&maxBudget=2000")).sort(), ["Landing page", "Logo refresh"]);
    // Search matches skills too, and LIKE wildcards are literal.
    assert.equal((await call(`/api/jobs?q=${encodeURIComponent("%")}${TAG}`)).body.items.length, 0);

    const seen = [];
    let before = null;
    do {
      const page = await feed(`limit=1${before ? `&before=${encodeURIComponent(before)}` : ""}`);
      seen.push(...page.items.map((j) => j.id));
      before = page.nextBefore;
    } while (before);
    assert.equal(seen.length, 4);
    assert.equal(new Set(seen).size, 4);

    for (const qs of ["limit=abc", "limit=500", "category=Nope", "minBudget=-1", "before=yesterday"]) {
      assert.equal((await call(`/api/jobs?${qs}`)).status, 400, qs);
    }
  });

  it("J4 freelancer B can never see freelancer A's proposal", async () => {
    const a = await call(`/api/jobs/${ids.job}/proposal`, { method: "PUT", body: proposal(), cookie: c.bob });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    ids.bobProposal = a.body.proposal.id;
    assert.equal(a.body.proposal.price, "950000000");
    const f = await call(`/api/jobs/${ids.job}/proposal`, { method: "PUT", body: proposal({ price: "800" }), cookie: c.fay });
    ids.fayProposal = f.body.proposal.id;

    // Not through the client's list…
    assert.equal((await call(`/api/jobs/${ids.job}/proposals`, { cookie: c.fay })).status, 403);
    // …not through the job page (only her own)…
    const asFay = (await call(`/api/jobs/${ids.job}`, { cookie: c.fay })).body;
    assert.equal(asFay.viewer.myProposal.id, ids.fayProposal);
    assert.ok(!JSON.stringify(asFay).includes(ids.bobProposal));
    // …not signed out…
    const anon = (await call(`/api/jobs/${ids.job}`)).body;
    assert.equal(anon.viewer.myProposal, null);
    assert.ok(!JSON.stringify(anon).includes(ids.bobProposal) && !JSON.stringify(anon).includes(ids.fayProposal));
    // …and not through her own list.
    const mine = (await call("/api/my/proposals", { cookie: c.fay })).body.items;
    assert.deepEqual(mine.map((p) => p.id), [ids.fayProposal]);

    // The client sees both, with freelancer profiles.
    const list = await call(`/api/jobs/${ids.job}/proposals`, { cookie: c.alice });
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.items.map((p) => p.id).sort(), [ids.bobProposal, ids.fayProposal].sort());
    const bobs = list.body.items.find((p) => p.id === ids.bobProposal);
    assert.equal(bobs.freelancer.name, "Bob Test");
    assert.equal(bobs.freelancer.headline, "Next.js dev");
    assert.equal(bobs.priceDisplay, "950.00");
  });

  it("J5 another client can't list, decline or close someone else's job", async () => {
    assert.equal((await call(`/api/jobs/${ids.job}/proposals`, { cookie: c.dave })).status, 403);
    assert.equal((await call(`/api/proposals/${ids.bobProposal}/decline`, { method: "POST", cookie: c.dave })).status, 403);
    assert.equal((await call(`/api/jobs/${ids.job}/close`, { method: "POST", cookie: c.dave })).status, 403);
    assert.equal((await call(`/api/jobs/${ids.job}/close`, { method: "POST", cookie: c.bob })).status, 403);
    assert.equal((await call("/api/my/jobs", { cookie: c.dave })).body.items.length, 0);
    assert.equal((await call("/api/my/jobs", { cookie: c.bob })).status, 403);
    // Nothing changed.
    const [p] = await sql`SELECT status FROM proposals WHERE id = ${ids.bobProposal}`;
    assert.equal(p.status, "submitted");
    assert.equal((await call(`/api/jobs/${ids.job}`)).body.job.status, "open");
  });

  it("J6 edit, withdraw and re-send; the client is notified once per freelancer", async () => {
    const e = await call(`/api/jobs/${ids.job}/proposal`, { method: "PUT", body: proposal({ price: "900", deliveryDays: 8 }), cookie: c.bob });
    assert.equal(e.status, 200);
    assert.equal(e.body.proposal.id, ids.bobProposal);
    assert.equal(e.body.proposal.priceDisplay, "900.00");

    const w = await call(`/api/jobs/${ids.job}/proposal`, { method: "DELETE", cookie: c.bob });
    assert.equal(w.body.proposal.status, "withdrawn");
    assert.equal((await call(`/api/jobs/${ids.job}/proposal`, { method: "DELETE", cookie: c.bob })).status, 409);

    const again = await call(`/api/jobs/${ids.job}/proposal`, { method: "PUT", body: proposal(), cookie: c.bob });
    assert.equal(again.body.proposal.status, "submitted");
    assert.equal(again.body.proposal.id, ids.bobProposal);

    const notes = await sql`
      SELECT title, link FROM notifications WHERE recipient = ${addr(alice)} AND kind = 'proposal_received' ORDER BY created_at`;
    assert.equal(notes.length, 2); // Bob once, Fay once
    assert.equal(notes[0].title, `New proposal from Bob Test on Landing page ${TAG}`);
    assert.equal(notes[0].link, `/dashboard/jobs/${ids.job}`);

    // Bad proposal input → 400.
    for (const over of [{ price: "0" }, { price: "1.0000001" }, { deliveryDays: 0 }, { deliveryDays: 400 }, { coverLetter: "hi" }]) {
      const r = await call(`/api/jobs/${ids.job}/proposal`, { method: "PUT", body: proposal(over), cookie: c.bob });
      assert.equal(r.status, 400, JSON.stringify(over));
    }
  });

  it("J7 closed job and clients: no proposals", async () => {
    const send = (cookie, id = ids.closed) => call(`/api/jobs/${id}/proposal`, { method: "PUT", body: proposal(), cookie });
    assert.equal((await send(c.bob)).status, 409);
    assert.equal((await send(c.alice, ids.job)).status, 403);
    assert.equal((await send(c.dave, ids.job)).status, 403);

    // Bob proposes on a job that then closes: he can't edit or withdraw any more.
    assert.equal((await send(c.bob, ids.small)).status, 200);
    await call(`/api/jobs/${ids.small}/close`, { method: "POST", cookie: c.alice });
    assert.equal((await send(c.bob, ids.small)).status, 409);
    assert.equal((await call(`/api/jobs/${ids.small}/proposal`, { method: "DELETE", cookie: c.bob })).status, 409);
    assert.equal((await call(`/api/jobs/${ids.small}/close`, { method: "POST", cookie: c.alice })).status, 409);
  });

  it("J8 decline: the freelancer is told and can't edit it", async () => {
    const d = await call(`/api/proposals/${ids.fayProposal}/decline`, { method: "POST", cookie: c.alice });
    assert.equal(d.status, 200);
    assert.equal(d.body.proposal.status, "declined");
    assert.equal((await call(`/api/proposals/${ids.fayProposal}/decline`, { method: "POST", cookie: c.alice })).status, 409);

    const mine = (await call("/api/my/proposals", { cookie: c.fay })).body.items;
    assert.equal(mine[0].status, "declined");
    assert.equal(mine[0].job.title, `Landing page ${TAG}`);
    const edit = await call(`/api/jobs/${ids.job}/proposal`, { method: "PUT", body: proposal(), cookie: c.fay });
    assert.equal(edit.status, 409);
    assert.equal((await call(`/api/jobs/${ids.job}/proposal`, { method: "DELETE", cookie: c.fay })).status, 409);

    const notes = await sql`SELECT kind, title, link FROM notifications WHERE recipient = ${addr(fay)}`;
    assert.equal(notes.length, 1);
    assert.equal(notes[0].kind, "proposal_declined");
    assert.equal(notes[0].title, `Your proposal for Landing page ${TAG} was declined`);
    assert.equal(notes[0].link, `/jobs/${ids.job}`);

    assert.equal((await call("/api/proposals/not-a-uuid/decline", { method: "POST", cookie: c.alice })).status, 404);
  });

  it("J9 proposal bucket at 0, 4 and 5; withdrawn ones don't count", async () => {
    const bucket = async () => (await call(`/api/jobs/${ids.design}`)).body.job.proposalBucket;
    assert.equal(await bucket(), "Less than 5");
    // Bob, Fay and two extras = 4.
    for (const who of [c.bob, c.fay, c[addr(extra[0])], c[addr(extra[1])]]) {
      assert.equal((await call(`/api/jobs/${ids.design}/proposal`, { method: "PUT", body: proposal(), cookie: who })).status, 200);
    }
    assert.equal(await bucket(), "Less than 5");
    await call(`/api/jobs/${ids.design}/proposal`, { method: "PUT", body: proposal(), cookie: c[addr(extra[2])] });
    assert.equal(await bucket(), "5 to 10");
    await call(`/api/jobs/${ids.design}/proposal`, { method: "DELETE", cookie: c[addr(extra[2])] });
    assert.equal(await bucket(), "Less than 5");

    const my = (await call("/api/my/jobs", { cookie: c.alice })).body.items.find((j) => j.id === ids.design);
    assert.deepEqual(my.counts, { submitted: 4, declined: 0, withdrawn: 1, total: 4 });
  });

  it("J10 Home: proposals-waiting to-do and stats", async () => {
    const d = (await call("/api/dashboard", { cookie: c.alice })).body;
    const waiting = d.todos.filter((t) => t.kind === "proposals_waiting");
    assert.deepEqual(
      waiting.map((t) => [t.title, t.link]).sort(),
      [
        [`1 proposal waiting on Landing page ${TAG}`, `/dashboard/jobs/${ids.job}`],
        [`4 proposals waiting on Logo refresh ${TAG}`, `/dashboard/jobs/${ids.design}`],
      ].sort()
    );
    assert.ok(!d.todos.some((t) => t.kind === "post_first_job"));
    const stat = (k) => d.stats.find((s) => s.key === k).value;
    assert.equal(stat("open_jobs"), 3); // Landing page, Logo refresh, Big build
    assert.equal(stat("proposals_waiting"), 5);

    const fresh = (await call("/api/dashboard", { cookie: c.dave })).body;
    assert.equal(fresh.todos.find((t) => t.kind === "post_first_job").link, "/dashboard/jobs/new");
    const b = (await call("/api/dashboard", { cookie: c.bob })).body;
    assert.equal(b.stats.find((s) => s.key === "proposals_sent").value, 3); // Landing page, Logo refresh, Tiny fix
  });
});
