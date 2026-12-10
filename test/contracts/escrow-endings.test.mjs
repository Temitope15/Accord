// Escrow endings, ratings and track record.
import assert from "node:assert/strict";
import { before, beforeEach, describe, it } from "node:test";
import { CS, DEFAULT_WINDOWS, MS, hash, setup, usd } from "./fixture.mjs";

let f;
let client, freelancer, stranger, client2, freelancer2, arbiter;

before(async () => {
  f = await setup();
  ({ client, freelancer, stranger, client2, freelancer2, arbiter } = f.accounts);
});
beforeEach(() => f.reset());

const job = (id) => f.read("escrow", "getJob", [id]);
const status = async (id, i) => (await f.read("escrow", "getMilestone", [id, i])).status;
const record = (who) => f.read("escrow", "getRecord", [who.address]);
const PARTY = { None: 0, Client: 1, Freelancer: 2 };

async function active(opts) {
  const id = await f.hire(opts);
  await f.send(opts?.to ?? freelancer, "escrow", "acceptContract", [id]);
  return id;
}

describe("Escrow endings, ratings, track record", () => {
  it("T21 client ends: unfinished work refunded after notice, submitted work still payable, then Ended", async () => {
    const id = await active(); // 333 / 333 / 334
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("a")]);
    await f.send(client, "escrow", "approve", [id, 0]);
    await f.send(freelancer, "escrow", "submitWork", [id, 1, hash("b")]);

    await f.send(client, "escrow", "endContract", [id, hash("budget cut")]);
    const e = await f.read("escrow", "getEnding", [id]);
    assert.equal(e.endedBy, PARTY.Client);
    assert.equal(e.finalized, false);

    await f.increaseTime(DEFAULT_WINDOWS.endNotice + 1);
    const cBefore = await f.balance(client);
    await f.send(stranger, "escrow", "finalizeEnd", [id]);
    assert.equal(await status(id, 2), MS.Refunded);
    assert.equal(await f.balance(client), cBefore + usd(334));
    assert.equal(await status(id, 1), MS.Submitted, "submitted work is protected");
    assert.equal((await job(id)).status, CS.Active, "still open until the submitted milestone closes");

    // client can no longer stall with "request changes" — approve or reject only
    await f.expectRevert(f.send(client, "escrow", "requestChanges", [id, 1, hash("c")]), "AlreadyEnding");
    await f.send(client, "escrow", "approve", [id, 1]);
    const j = await job(id);
    assert.equal(j.status, CS.Ended);
    assert.equal(j.paidOut, usd(666));
    assert.equal(j.refunded, usd(334));
    await f.assertConservation([id]);
  });

  it("T22 ending guards: too early, twice, wrong caller, not ending", async () => {
    const id = await active();
    await f.expectRevert(f.send(stranger, "escrow", "finalizeEnd", [id]), "NotEnding");
    await f.expectRevert(f.send(freelancer, "escrow", "endContract", [id, hash("x")]), "NotClient");
    await f.expectRevert(f.send(client, "escrow", "endContract", [id, `0x${"0".repeat(64)}`]), "InvalidHash");
    await f.send(client, "escrow", "endContract", [id, hash("x")]);
    await f.expectRevert(f.send(client, "escrow", "endContract", [id, hash("x")]), "AlreadyEnding");
    const e = await f.read("escrow", "getEnding", [id]);
    const endsAt = e.requestedAt + BigInt(DEFAULT_WINDOWS.endNotice);
    await f.expectRevert(f.send(stranger, "escrow", "finalizeEnd", [id]), "TooEarly", [endsAt + 1n]);
    await f.increaseTime(DEFAULT_WINDOWS.endNotice + 1);
    await f.send(stranger, "escrow", "finalizeEnd", [id]);
    await f.expectRevert(f.send(stranger, "escrow", "finalizeEnd", [id]), "WrongContractStatus", [CS.Ended]);
    // an offer that was never accepted can't be "ended" — it's withdrawn instead
    const offer = await f.hire({ jobId: hash("job-2") });
    await f.expectRevert(f.send(client, "escrow", "endContract", [offer, hash("x")]), "WrongContractStatus", [CS.Offered]);
  });

  it("T23 work submitted during the notice is protected from the refund", async () => {
    const id = await active();
    await f.send(client, "escrow", "endContract", [id, hash("x")]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("rush job")]);
    await f.increaseTime(DEFAULT_WINDOWS.endNotice + 1);
    await f.send(stranger, "escrow", "finalizeEnd", [id]);
    assert.equal(await status(id, 0), MS.Submitted);
    assert.equal(await status(id, 1), MS.Refunded);
    // the client still can't ignore it: auto-approval applies
    await f.increaseTime(DEFAULT_WINDOWS.review + 1);
    await f.send(stranger, "escrow", "claimAutoApproval", [id, 0]);
    assert.equal((await job(id)).status, CS.Ended);
    await f.assertConservation([id]);
  });

  it("T24 freelancer quits: unfinished work refunded at once, disputed milestone untouched", async () => {
    const id = await active();
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("a")]);
    await f.send(client, "escrow", "reject", [id, 0, hash("no")]);
    await f.send(freelancer, "escrow", "submitWork", [id, 1, hash("b")]);
    await f.send(client, "escrow", "requestChanges", [id, 1, hash("c")]);

    await f.expectRevert(f.send(client, "escrow", "quit", [id, hash("x")]), "NotFreelancer");
    const cBefore = await f.balance(client);
    await f.send(freelancer, "escrow", "quit", [id, hash("moving on")]);
    assert.equal(await f.balance(client), cBefore + usd(333) + usd(334));
    assert.equal(await status(id, 1), MS.Refunded);
    assert.equal(await status(id, 2), MS.Refunded);
    assert.equal(await status(id, 0), MS.Disputed);
    assert.equal((await f.read("escrow", "getEnding", [id])).endedBy, PARTY.Freelancer);
    await f.expectRevert(f.send(freelancer, "escrow", "quit", [id, hash("x")]), "AlreadyEnding");

    await f.send(freelancer, "escrow", "proposeSplit", [id, 0, usd(100)]);
    await f.send(client, "escrow", "acceptSplit", [id, 0, 1]);
    assert.equal((await job(id)).status, CS.Ended);
    await f.assertConservation([id]);
  });

  it("T25 ratings: once per side, only after finishing, only parties, 1–5 stars", async () => {
    const id = await active({ amounts: [usd(100)] });
    await f.expectRevert(f.send(client, "escrow", "rate", [id, 5, hash("x")]), "WrongContractStatus", [CS.Active]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("a")]);
    await f.send(client, "escrow", "approve", [id, 0]);

    await f.expectRevert(f.send(stranger, "escrow", "rate", [id, 5, hash("x")]), "NotParty");
    await f.expectRevert(f.send(client, "escrow", "rate", [id, 0, hash("x")]), "InvalidRating");
    await f.expectRevert(f.send(client, "escrow", "rate", [id, 6, hash("x")]), "InvalidRating");
    await f.send(client, "escrow", "rate", [id, 5, hash("great work")]);
    await f.send(freelancer, "escrow", "rate", [id, 4, `0x${"0".repeat(64)}`]); // comment optional
    await f.expectRevert(f.send(client, "escrow", "rate", [id, 1, hash("x")]), "AlreadyRated");

    const fr = await record(freelancer);
    assert.equal(fr.ratingSum, 5);
    assert.equal(fr.ratingCount, 1);
    const c = await record(client);
    assert.equal(c.ratingSum, 4);
    assert.equal(await f.read("escrow", "hasRated", [id, client.address]), true);

    // declined offers can't be rated
    const declined = await f.hire({ jobId: hash("job-2") });
    await f.send(freelancer, "escrow", "declineOffer", [declined]);
    await f.expectRevert(f.send(client, "escrow", "rate", [declined, 5, hash("x")]), "WrongContractStatus", [CS.Declined]);
  });

  it("T26 track record matches a mix of paid, disputed and ended contracts", async () => {
    // A: fully paid 1000
    const a = await active();
    for (const i of [0, 1, 2]) {
      await f.send(freelancer, "escrow", "submitWork", [a, i, hash("w")]);
      await f.send(client, "escrow", "approve", [a, i]);
    }
    // B: one milestone disputed and ruled 60/40, then the client ends the rest
    const b = await active({ amounts: [usd(100), usd(200)], jobId: hash("job-b") });
    await f.send(freelancer, "escrow", "submitWork", [b, 0, hash("w")]);
    await f.send(client, "escrow", "reject", [b, 0, hash("no")]);
    await f.increaseTime(DEFAULT_WINDOWS.negotiation + 1);
    await f.send(client, "escrow", "startArbitration", [b, 0]);
    await f.send(arbiter, "escrow", "rule", [b, 0, usd(60), hash("ruling")]);
    await f.send(client, "escrow", "endContract", [b, hash("x")]);
    await f.increaseTime(DEFAULT_WINDOWS.endNotice + 1);
    await f.send(stranger, "escrow", "finalizeEnd", [b]);
    // C: another client's contract with freelancer2 — must not touch these records
    const c = await active({ from: client2, to: freelancer2, name: "Pixel Forge", amounts: [usd(50)], jobId: hash("job-c") });
    await f.send(freelancer2, "escrow", "submitWork", [c, 0, hash("w")]);
    await f.send(client2, "escrow", "approve", [c, 0]);

    const fr = await record(freelancer);
    assert.equal(fr.earned, usd(1060));
    assert.equal(fr.jobsCompletedAsFreelancer, 2);
    assert.equal(fr.disputes, 1);
    assert.equal(fr.contractsEnded, 1);
    const cl = await record(client);
    assert.equal(cl.spent, usd(1060));
    assert.equal(cl.jobsCompletedAsClient, 2);
    assert.equal(cl.disputes, 1);
    assert.equal(cl.contractsEnded, 1);
    assert.equal(cl.earned, 0n);
    assert.equal((await record(freelancer2)).earned, usd(50));
    await f.assertConservation([a, b, c]);
  });

  it("T27 fuzz: review, disputes, endings and quits; invariants hold after every step", async () => {
    let seed = 0xe7d5;
    const rand = (n) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const parties = [
      { c: client, fr: freelancer, name: "Studio North" },
      { c: client2, fr: freelancer2, name: "Pixel Forge" },
    ];
    const W = 60;
    const windows = { review: W, negotiation: W, arbitration: W, endNotice: W };
    const ids = [];
    const meta = new Map();
    for (let k = 0; k < 15; k++) {
      const p = parties[k % 2];
      const n = 1 + rand(3);
      const amounts = Array.from({ length: n }, () => usd(1 + rand(5000)) + BigInt(rand(999_999)));
      const id = await f.hire({ from: p.c, to: p.fr, name: p.name, amounts, jobId: hash(`fe-${k}`), windows });
      await f.send(p.fr, "escrow", "acceptContract", [id]);
      ids.push(id);
      meta.set(id, { ...p, n, lastPaid: 0n });
    }
    const earnedBefore = (await record(freelancer)).earned + (await record(freelancer2)).earned;

    for (let step = 0; step < 150; step++) {
      const id = ids[rand(ids.length)];
      const { c, fr, n } = meta.get(id);
      const j = await job(id);
      const e = await f.read("escrow", "getEnding", [id]);
      const i = rand(n);
      const m = await f.read("escrow", "getMilestone", [id, i]);
      const r = rand(12);

      if (j.status !== CS.Active) {
        await f.expectRevert(f.send(c, "escrow", "approve", [id, i]), "WrongContractStatus", [j.status]);
      } else if (r === 0 && !e.finalized) {
        await f.send(fr, "escrow", "quit", [id, hash(`q-${step}`)]);
      } else if (r === 1 && e.endedBy === PARTY.None) {
        await f.send(c, "escrow", "endContract", [id, hash(`end-${step}`)]);
      } else if (r === 2 && e.endedBy === PARTY.Client && !e.finalized) {
        await f.increaseTime(W + 1);
        await f.send(stranger, "escrow", "finalizeEnd", [id]);
      } else if (m.status === MS.InProgress || m.status === MS.ChangesRequested) {
        await f.send(fr, "escrow", "submitWork", [id, i, hash(`s-${step}`)]);
      } else if (m.status === MS.Submitted) {
        const x = rand(3);
        if (x === 0) await f.send(c, "escrow", "approve", [id, i]);
        else if (x === 1 && !e.finalized) await f.send(c, "escrow", "requestChanges", [id, i, hash(`c-${step}`)]);
        else await f.send(c, "escrow", "reject", [id, i, hash(`r-${step}`)]);
      } else if (m.status === MS.Disputed || m.status === MS.InArbitration) {
        const x = rand(4);
        if (x === 0) {
          await f.send(fr, "escrow", "proposeSplit", [id, i, (m.amount * BigInt(rand(101))) / 100n]);
          const d = await f.read("escrow", "getDispute", [id, i]);
          await f.send(c, "escrow", "acceptSplit", [id, i, d.offerNonce]);
        } else if (m.status === MS.Disputed) {
          await f.increaseTime(W + 1);
          await f.send(c, "escrow", "startArbitration", [id, i]);
        } else if (x === 1) {
          await f.send(arbiter, "escrow", "rule", [id, i, (m.amount * BigInt(rand(101))) / 100n, hash(`rl-${step}`)]);
        } else {
          await f.increaseTime(W + 1);
          await f.send(stranger, "escrow", "claimArbitrationTimeout", [id, i]);
        }
      }

      const after = await job(id);
      assert.ok(after.paidOut >= meta.get(id).lastPaid, "paidOut decreased");
      meta.get(id).lastPaid = after.paidOut;
      await f.assertConservation(ids);
    }

    // track record agrees with the money that actually moved
    let paid = 0n;
    for (const id of ids) paid += (await job(id)).paidOut;
    const earnedAfter = (await record(freelancer)).earned + (await record(freelancer2)).earned;
    assert.equal(earnedAfter - earnedBefore, paid);
  });
});
