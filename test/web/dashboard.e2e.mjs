// Notifications API + dashboard summary against a running app.
// There is no public route that creates notifications, so this test seeds users and notifications
// straight into the database (DATABASE_URL) and cleans them up afterwards.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { neon } from "@neondatabase/serverless";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const sql = neon(process.env.DATABASE_URL);
const alice = privateKeyToAccount(generatePrivateKey()); // client
const bob = privateKeyToAccount(generatePrivateKey()); // freelancer, no portfolio
const carol = privateKeyToAccount(generatePrivateKey()); // signed in, never onboarded
const addr = (a) => a.address.toLowerCase();

async function call(path, { method = "GET", body, cookie, raw } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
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

async function seed(recipient, title, { at, read = false } = {}) {
  const [row] = await sql`
    INSERT INTO notifications (recipient, kind, title, link, created_at, read_at)
    VALUES (${recipient}, 'milestone_paid', ${title}, '/dashboard', ${at ?? new Date().toISOString()}, ${read ? new Date().toISOString() : null})
    RETURNING id`;
  return row.id;
}

const cookies = {};
const ids = {};
before(async () => {
  await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(alice)}, 'client', 'Ada Test')`;
  await sql`INSERT INTO users (address, role, display_name) VALUES (${addr(bob)}, 'freelancer', 'Bob Test')`;
  [cookies.alice, cookies.bob, cookies.carol] = await Promise.all([signIn(alice), signIn(bob), signIn(carol)]);

  // Alice: 7 notifications. Three share the exact same timestamp, to prove paging handles ties.
  const tie = "2026-01-01T12:00:00.123456Z";
  ids.a1 = await seed(addr(alice), "A1 oldest", { at: "2026-01-01T10:00:00Z" });
  ids.a2 = await seed(addr(alice), "A2 tie", { at: tie });
  ids.a3 = await seed(addr(alice), "A3 tie", { at: tie });
  ids.a4 = await seed(addr(alice), "A4 tie", { at: tie });
  ids.a5 = await seed(addr(alice), "A5 same ms, earlier µs", { at: "2026-01-01T12:00:00.123001Z" });
  ids.a6 = await seed(addr(alice), "A6 already read", { at: "2026-01-02T09:00:00Z", read: true });
  ids.a7 = await seed(addr(alice), "A7 newest", { at: "2026-01-03T09:00:00Z" });
  // Bob: 2 notifications Alice must never see or touch.
  ids.b1 = await seed(addr(bob), "B1 for Bob only");
  ids.b2 = await seed(addr(bob), "B2 for Bob only");
});

after(async () => {
  const mine = [alice, bob, carol].map(addr);
  await sql`DELETE FROM notifications WHERE recipient = ANY(${mine}) OR dedupe_key LIKE 'm6-test:%'`;
  await sql`DELETE FROM users WHERE address = ANY(${mine})`;
});

describe("Notifications & dashboard", () => {
  it("N1 signed out: every route returns 401", async () => {
    assert.equal((await call("/api/notifications")).status, 401);
    assert.equal((await call("/api/notifications/read", { method: "POST", body: { all: true } })).status, 401);
    assert.equal((await call("/api/dashboard")).status, 401);
  });

  it("N2 Alice sees only her own, newest first, with the right unread count", async () => {
    const r = await call("/api/notifications?limit=50", { cookie: cookies.alice });
    assert.equal(r.status, 200);
    const titles = r.body.items.map((n) => n.title);
    assert.equal(titles.length, 7);
    assert.equal(titles[0], "A7 newest");
    assert.equal(titles.at(-1), "A1 oldest");
    assert.ok(!titles.some((t) => t.startsWith("B")), "Bob's notifications leaked to Alice");
    assert.equal(r.body.unread, 6);
    assert.equal(r.body.items.find((n) => n.id === ids.a6).read, true);
    assert.equal(r.body.nextBefore, null);
    const times = r.body.items.map((n) => Date.parse(n.createdAt));
    assert.deepEqual(times, [...times].sort((x, y) => y - x));
  });

  it("N3 marking Bob's notification as Alice changes nothing for Bob", async () => {
    const r = await call("/api/notifications/read", { method: "POST", cookie: cookies.alice, body: { ids: [ids.b1] } });
    assert.equal(r.status, 200);
    assert.equal(r.body.unread, 6, "Alice's count is unchanged");
    const b = await call("/api/notifications", { cookie: cookies.bob });
    assert.equal(b.body.unread, 2);
    assert.equal(b.body.items.find((n) => n.id === ids.b1).read, false);
  });

  it("N4 mark one read → unread drops by 1; { all: true } → 0", async () => {
    const one = await call("/api/notifications/read", { method: "POST", cookie: cookies.alice, body: { ids: [ids.a7] } });
    assert.equal(one.body.unread, 5);
    const again = await call("/api/notifications/read", { method: "POST", cookie: cookies.alice, body: { ids: [ids.a7] } });
    assert.equal(again.body.unread, 5, "marking twice is harmless");
    const all = await call("/api/notifications/read", { method: "POST", cookie: cookies.alice, body: { all: true } });
    assert.equal(all.body.unread, 0);
    assert.equal((await call("/api/notifications", { cookie: cookies.bob })).body.unread, 2, "Bob untouched by Alice's all-read");
  });

  it("N5 paging with limit=2 returns every row exactly once, ties included", async () => {
    const seen = [];
    let before = null;
    for (let page = 0; page < 10; page++) {
      const q = new URLSearchParams({ limit: "2", ...(before ? { before } : {}) });
      const r = await call(`/api/notifications?${q}`, { cookie: cookies.alice });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.ok(r.body.items.length <= 2);
      seen.push(...r.body.items.map((n) => n.id));
      before = r.body.nextBefore;
      if (!before) break;
    }
    assert.equal(seen.length, 7, "no gaps");
    assert.equal(new Set(seen).size, 7, "no duplicates");
    assert.deepEqual(new Set(seen), new Set([ids.a1, ids.a2, ids.a3, ids.a4, ids.a5, ids.a6, ids.a7]));
  });

  it("N6 bad input gets a clean 400", async () => {
    const get = (q) => call(`/api/notifications?${q}`, { cookie: cookies.alice });
    for (const q of ["limit=abc", "limit=500", "limit=0", "before=yesterday", "before=2026-01-01T00:00:00Z", "before=x'%3B--"]) {
      assert.equal((await get(q)).status, 400, q);
    }
    const post = (body, raw) => call("/api/notifications/read", { method: "POST", cookie: cookies.alice, body, raw });
    assert.equal((await post({ ids: ["not-a-uuid"] })).status, 400);
    assert.equal((await post({ ids: [] })).status, 400);
    assert.equal((await post({ ids: Array.from({ length: 51 }, () => crypto.randomUUID()) })).status, 400);
    assert.equal((await post({ all: false })).status, 400);
    assert.equal((await post({})).status, 400);
    assert.equal((await post(undefined, "{not json")).status, 400);
  });

  it("N7 the database refuses off-site links and unknown kinds; a dedupe key stores one row", async () => {
    const insert = (kind, link) =>
      sql`INSERT INTO notifications (recipient, kind, title, link) VALUES (${addr(alice)}, ${kind}, 'x', ${link})`;
    for (const link of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) {
      await assert.rejects(insert("hired", link), /notifications_link_chk/, link);
    }
    await assert.rejects(insert("free_money", "/dashboard"), /notifications_kind_chk/);

    const dedupe = () => sql`
      INSERT INTO notifications (recipient, kind, title, link, dedupe_key)
      VALUES (${addr(alice)}, 'milestone_paid', 'Paid once', '/dashboard', 'm6-test:paid:1:0')
      ON CONFLICT (dedupe_key) DO NOTHING`;
    await dedupe();
    await dedupe();
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM notifications WHERE dedupe_key = 'm6-test:paid:1:0'`;
    assert.equal(n, 1);
  });

  it("D1 /api/dashboard: role-specific to-dos and stats; 409 before onboarding", async () => {
    const f = await call("/api/dashboard", { cookie: cookies.bob });
    assert.equal(f.status, 200);
    assert.ok(f.body.todos.some((t) => t.kind === "add_portfolio"), "freelancer without portfolio gets the to-do");
    assert.deepEqual(f.body.stats.map((s) => s.key), ["proposals_sent", "contracts", "times_hired"]);

    const c = await call("/api/dashboard", { cookie: cookies.alice });
    assert.equal(c.status, 200);
    assert.ok(c.body.todos.some((t) => t.kind === "post_first_job"));
    assert.ok(!c.body.todos.some((t) => t.kind === "add_portfolio"));
    assert.deepEqual(c.body.stats.map((s) => s.key), ["open_jobs", "contracts", "proposals_waiting"]);
    assert.ok(c.body.stats.every((s) => s.value === 0));

    const none = await call("/api/dashboard", { cookie: cookies.carol });
    assert.equal(none.status, 409);
    assert.match(none.body.error, /onboarding/);
  });
});
