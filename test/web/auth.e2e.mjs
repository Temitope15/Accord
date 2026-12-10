// Wallet sign-in (EIP-4361) against a running app.
// Usage: start the app (npm run dev -- -p 3100), then: BASE_URL=http://localhost:3100 node --test test/web/auth.e2e.mjs
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const DOMAIN = new URL(BASE).host;
const alice = privateKeyToAccount(generatePrivateKey());
const mallory = privateKeyToAccount(generatePrivateKey());

async function call(path, { method = "GET", body, cookie } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})), setCookie: res.headers.get("set-cookie") };
}

async function signedMessage(account, overrides = {}) {
  const { body } = await call("/api/auth/nonce");
  const now = new Date();
  const message = createSiweMessage({
    domain: DOMAIN,
    address: account.address,
    uri: BASE,
    version: "1",
    chainId: 44005,
    nonce: body.nonce,
    issuedAt: now,
    expirationTime: new Date(now.getTime() + 10 * 60 * 1000),
    ...overrides,
  });
  return { message, signature: await account.signMessage({ message }) };
}

const cookieFrom = (setCookie) => setCookie?.split(";")[0];

before(async () => {
  for (let k = 0; k < 120; k++) {
    try {
      if ((await fetch(`${BASE}/api/me`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`App not reachable at ${BASE}`);
});

describe("Wallet sign-in", () => {
  let aliceCookie;

  it("A1 sign in → session cookie → /api/me knows the wallet (no profile yet)", async () => {
    const r = await call("/api/auth/verify", { method: "POST", body: await signedMessage(alice) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.address, alice.address.toLowerCase());
    assert.equal(r.body.user, null);
    assert.match(r.setCookie, /accord_session=.+; .*HttpOnly/i);
    aliceCookie = cookieFrom(r.setCookie);

    const me = await call("/api/me", { cookie: aliceCookie });
    assert.equal(me.body.address, alice.address.toLowerCase());
  });

  it("A2 a signed message can't be replayed (nonce is single-use)", async () => {
    const signed = await signedMessage(alice);
    assert.equal((await call("/api/auth/verify", { method: "POST", body: signed })).status, 200);
    const again = await call("/api/auth/verify", { method: "POST", body: signed });
    assert.equal(again.status, 401);
    assert.match(again.body.error, /already used/);
  });

  it("A3 a signature collected by another site is refused", async () => {
    const r = await call("/api/auth/verify", { method: "POST", body: await signedMessage(alice, { domain: "accord-phish.example" }) });
    assert.equal(r.status, 401);
  });

  it("A4 nobody can sign in as someone else's wallet", async () => {
    const { message } = await signedMessage(alice);
    const forged = await mallory.signMessage({ message }); // Mallory signs a message naming Alice
    const r = await call("/api/auth/verify", { method: "POST", body: { message, signature: forged } });
    assert.equal(r.status, 401);
    assert.match(r.body.error, /doesn't match/);
  });

  it("A5 wrong chain, expired message and made-up nonce are refused", async () => {
    const wrongChain = await call("/api/auth/verify", { method: "POST", body: await signedMessage(alice, { chainId: 1 }) });
    assert.equal(wrongChain.status, 401);

    const old = new Date(Date.now() - 11 * 60 * 1000);
    const stale = await call("/api/auth/verify", {
      method: "POST",
      body: await signedMessage(alice, { issuedAt: old, expirationTime: new Date(Date.now() + 60_000) }),
    });
    assert.equal(stale.status, 401);

    const madeUp = await signedMessage(alice, { nonce: "neverIssued12345" });
    assert.equal((await call("/api/auth/verify", { method: "POST", body: madeUp })).status, 401);
  });

  it("A6 a tampered or forged session cookie is ignored", async () => {
    const [data, mac] = aliceCookie.split("=")[1].split(".");
    const payload = JSON.parse(Buffer.from(data, "base64url").toString());
    payload.a = mallory.address.toLowerCase();
    const evil = `accord_session=${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${mac}`;
    assert.equal((await call("/api/me", { cookie: evil })).body.address, null);
    assert.equal((await call("/api/me", { cookie: "accord_session=garbage" })).body.address, null);
  });

  it("A7 sign out clears the session", async () => {
    const r = await call("/api/auth/logout", { method: "POST", cookie: aliceCookie });
    assert.equal(r.status, 200);
    assert.match(r.setCookie, /accord_session=;.*Max-Age=0/i);
  });

  it("A8 bad input gets a clean 400, not a crash", async () => {
    assert.equal((await call("/api/auth/verify", { method: "POST", body: { message: 5, signature: "x" } })).status, 400);
    const raw = await fetch(`${BASE}/api/auth/verify`, { method: "POST", body: "not json" });
    assert.equal(raw.status, 400);
  });
});
