// Profile API rules against a running app + the live registry on Aevum.
// Needs: the app running (BASE_URL), DATABASE_URL (cleanup) and SMOKE_FREELANCER_PRIVATE_KEY, whose wallet
// registered "Smoke Test Studio" on-chain during `npm run contracts:smoke`.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { neon } from "@neondatabase/serverless";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const client = privateKeyToAccount(generatePrivateKey());
const stranger = privateKeyToAccount(generatePrivateKey()); // never registered on-chain
const registered = privateKeyToAccount(process.env.SMOKE_FREELANCER_PRIVATE_KEY);
const ON_CHAIN_NAME = "Smoke Test Studio";
const sql = neon(process.env.DATABASE_URL);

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

const freelancer = (name, extra = {}) => ({
  role: "freelancer",
  display_name: name,
  headline: "Brand designer",
  skills: ["Logo design", "Figma"],
  portfolio: [{ title: "Northwind rebrand", url: "https://example.com/northwind", description: "Full identity" }],
  links: { github: "https://github.com/example" },
  ...extra,
});

const cookies = {};
before(async () => {
  cookies.client = await signIn(client);
  cookies.stranger = await signIn(stranger);
  cookies.registered = await signIn(registered);
});
after(async () => {
  const mine = [client, stranger, registered].map((a) => a.address.toLowerCase());
  await sql`DELETE FROM users WHERE address = ANY(${mine})`;
});

describe("Profiles", () => {
  it("P1 saving a profile needs a signed-in wallet", async () => {
    assert.equal((await call("/api/profile", { method: "PUT", body: freelancer(ON_CHAIN_NAME) })).status, 401);
  });

  it("P2 a client onboards; /api/me now returns the profile", async () => {
    const r = await call("/api/profile", {
      method: "PUT", cookie: cookies.client, body: { role: "client", display_name: "Ada Okafor", company: "Northwind Labs" },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const me = await call("/api/me", { cookie: cookies.client });
    assert.equal(me.body.user.display_name, "Ada Okafor");
    assert.equal(me.body.user.company, "Northwind Labs");
    assert.equal(me.body.user.role, "client");
  });

  it("P3 a freelancer without an on-chain verified name is refused", async () => {
    const r = await call("/api/profile", { method: "PUT", cookie: cookies.stranger, body: freelancer("Anyone") });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /Register your verified name/);
  });

  it("P4 a freelancer's profile name must match the on-chain name exactly", async () => {
    const wrong = await call("/api/profile", { method: "PUT", cookie: cookies.registered, body: freelancer("Smoke Test Studi0") });
    assert.equal(wrong.status, 409);
    assert.match(wrong.body.error, /Smoke Test Studio/);

    const ok = await call("/api/profile", { method: "PUT", cookie: cookies.registered, body: freelancer(ON_CHAIN_NAME) });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.user.portfolio[0].url, "https://example.com/northwind");
    assert.deepEqual(ok.body.user.links, { github: "https://github.com/example" });
  });

  it("P5 bad input is rejected with a clear message", async () => {
    const put = (body) => call("/api/profile", { method: "PUT", cookie: cookies.client, body });
    const base = { role: "client", display_name: "Ada" };
    assert.equal((await put({ ...base, role: "admin" })).status, 400);
    assert.equal((await put({ ...base, display_name: "" })).status, 400);
    assert.equal((await put({ ...base, display_name: "x".repeat(81) })).status, 400);
    const js = await put({ ...base, portfolio: [{ title: "x", url: "javascript:alert(1)" }] });
    assert.equal(js.status, 400);
    assert.match(js.body.error, /https/);
    assert.equal((await put({ ...base, skills: Array.from({ length: 16 }, (_, k) => `s${k}`) })).status, 400);
  });

  it("P6 text is stored literally (no SQL injection)", async () => {
    const name = "Robert'); DROP TABLE users;--";
    const r = await call("/api/profile", { method: "PUT", cookie: cookies.client, body: { role: "client", display_name: name } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.display_name, name);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM users`;
    assert.ok(n >= 1, "users table still exists");
  });
});
