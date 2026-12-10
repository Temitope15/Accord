// Escrow disputes: reject, escalate, split offers, arbitration, arbitration timeout.
import assert from "node:assert/strict";
import { before, beforeEach, describe, it } from "node:test";
import { parseEventLogs } from "viem";
import { CS, DEFAULT_WINDOWS, MS, hash, setup, usd } from "./fixture.mjs";

let f;
let client, freelancer, stranger, client2, freelancer2, owner, arbiter;

before(async () => {
  f = await setup();
  ({ client, freelancer, stranger, client2, freelancer2, owner, arbiter } = f.accounts);
});
beforeEach(() => f.reset());

const job = (id) => f.read("escrow", "getJob", [id]);
const milestone = (id, i) => f.read("escrow", "getMilestone", [id, i]);
const dispute = (id, i) => f.read("escrow", "getDispute", [id, i]);
const RESOLUTION = { Settled: 0, Ruled: 1, TimedOut: 2 };

function resolvedEvent(receipt) {
  const [e] = parseEventLogs({ abi: f.art.escrow.abi, logs: receipt.logs, eventName: "DisputeResolved" });
  return e.args;
}

/** Hire, accept, submit milestone `i`, reject it. Returns the contract id. */
async function rejected(opts = {}, i = 0) {
  const id = await f.hire(opts);
  await f.send(opts.to ?? freelancer, "escrow", "acceptContract", [id]);
  await f.send(opts.to ?? freelancer, "escrow", "submitWork", [id, i, hash("work")]);
  await f.send(opts.from ?? client, "escrow", "reject", [id, i, hash("not what we agreed")]);
  return id;
}

describe("Escrow disputes", () => {
  it("T11 reject → freelancer offers 70% → client accepts: both paid in one tx, no fee", async () => {
    const id = await f.hire({ amounts: [usd(1000)] });
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("work")]);
    const cBefore = await f.balance(client);
    const frBefore = await f.balance(freelancer);

    await f.send(client, "escrow", "reject", [id, 0, hash("missing pages")]);
    assert.equal((await milestone(id, 0)).status, MS.Disputed);
    assert.equal(await f.balance(client), cBefore, "a rejection must not refund the client");
    assert.equal(await f.read("escrow", "heldAmount", [id]), usd(1000));
    assert.equal((await dispute(id, 0)).reasonHash, hash("missing pages"));

    await f.send(freelancer, "escrow", "proposeSplit", [id, 0, usd(700)]);
    const d = await dispute(id, 0);
    assert.equal(d.offerBy, freelancer.address);
    assert.equal(d.offerNonce, 1);

    const r = resolvedEvent(await f.send(client, "escrow", "acceptSplit", [id, 0, 1]));
    assert.equal(r.toFreelancer, usd(700));
    assert.equal(r.toClient, usd(300));
    assert.equal(r.how, RESOLUTION.Settled);
    assert.equal(await f.balance(freelancer), frBefore + usd(700));
    assert.equal(await f.balance(client), cBefore + usd(300));
    assert.equal((await milestone(id, 0)).status, MS.Resolved);
    assert.equal((await job(id)).status, CS.Completed); // last (only) milestone closed
    await f.assertConservation([id]);
  });

  it("T12 a swapped offer can't be accepted with the old nonce", async () => {
    const id = await rejected();
    await f.send(client, "escrow", "proposeSplit", [id, 0, usd(166)]);
    await f.send(client, "escrow", "proposeSplit", [id, 0, usd(33)]);
    await f.expectRevert(f.send(freelancer, "escrow", "acceptSplit", [id, 0, 1]), "StaleOffer");
    const r = resolvedEvent(await f.send(freelancer, "escrow", "acceptSplit", [id, 0, 2]));
    assert.equal(r.toFreelancer, usd(33));
    await f.assertConservation([id]);
  });

  it("T13 own offer, no offer, outsiders and oversized offers are refused", async () => {
    const id = await rejected();
    await f.expectRevert(f.send(freelancer, "escrow", "acceptSplit", [id, 0, 0]), "NoOpenOffer");
    await f.expectRevert(f.send(stranger, "escrow", "proposeSplit", [id, 0, 1n]), "NotParty");
    await f.expectRevert(f.send(freelancer, "escrow", "proposeSplit", [id, 0, usd(333) + 1n]), "InvalidAmount");
    await f.send(freelancer, "escrow", "proposeSplit", [id, 0, usd(300)]);
    await f.expectRevert(f.send(freelancer, "escrow", "acceptSplit", [id, 0, 1]), "OwnOffer");
    await f.expectRevert(f.send(stranger, "escrow", "acceptSplit", [id, 0, 1]), "NotParty");
    await f.expectRevert(f.send(stranger, "escrow", "startArbitration", [id, 0]), "NotParty");
  });

  it("T14 arbitration only after the negotiation window", async () => {
    const id = await rejected();
    const deadline = await f.read("escrow", "negotiationDeadline", [id, 0]);
    assert.equal(deadline, (await dispute(id, 0)).openedAt + BigInt(DEFAULT_WINDOWS.negotiation));
    await f.expectRevert(f.send(freelancer, "escrow", "startArbitration", [id, 0]), "TooEarly", [deadline + 1n]);

    await f.increaseTime(DEFAULT_WINDOWS.negotiation + 1);
    await f.send(freelancer, "escrow", "startArbitration", [id, 0]);
    assert.equal((await milestone(id, 0)).status, MS.InArbitration);
    assert.equal(await f.read("escrow", "negotiationDeadline", [id, 0]), 0n);
    assert.ok((await f.read("escrow", "arbitrationDeadline", [id, 0])) > 0n);
    await f.expectRevert(
      f.send(client, "escrow", "startArbitration", [id, 0]),
      "WrongMilestoneStatus",
      [MS.InArbitration]
    );
  });

  it("T15 only a non-party arbitrator can rule; the ruling pays both sides", async () => {
    const id = await rejected();
    await f.increaseTime(DEFAULT_WINDOWS.negotiation + 1);
    await f.expectRevert(f.send(arbiter, "escrow", "rule", [id, 0, usd(333), hash("r")]), "WrongMilestoneStatus", [MS.Disputed]);
    await f.send(client, "escrow", "startArbitration", [id, 0]);

    await f.expectRevert(f.send(stranger, "escrow", "rule", [id, 0, usd(333), hash("r")]), "NotArbitrator");
    // a party who is also an arbitrator can't judge their own case
    await f.send(owner, "escrow", "setArbitrator", [client.address, true]);
    await f.expectRevert(f.send(client, "escrow", "rule", [id, 0, 0n, hash("r")]), "NotArbitrator");
    // only the owner manages arbitrators
    await f.expectRevert(f.send(client, "escrow", "setArbitrator", [stranger.address, true]), "OwnableUnauthorizedAccount");
    await f.expectRevert(f.send(arbiter, "escrow", "rule", [id, 0, usd(333) + 1n, hash("r")]), "InvalidAmount");

    const before = await f.balance(freelancer);
    const r = resolvedEvent(await f.send(arbiter, "escrow", "rule", [id, 0, usd(333), hash("work matches the brief")]));
    assert.equal(r.how, RESOLUTION.Ruled);
    assert.equal(r.arbitrator, arbiter.address);
    assert.equal(r.rulingHash, hash("work matches the brief"));
    assert.equal(await f.balance(freelancer), before + usd(333));
    await f.expectRevert(f.send(arbiter, "escrow", "rule", [id, 0, 0n, hash("r")]), "WrongMilestoneStatus", [MS.Resolved]);

    // removed arbitrators lose the power to rule
    await f.send(owner, "escrow", "setArbitrator", [arbiter.address, false]);
    assert.equal(await f.read("escrow", "isArbitrator", [arbiter.address]), false);
    await f.assertConservation([id]);
  });

  it("T16 arbitration timeout splits 50/50, odd unit to the freelancer", async () => {
    const id = await rejected({ amounts: [usd(1) + 1n] }); // 1_000_001 units
    await f.increaseTime(DEFAULT_WINDOWS.negotiation + 1);
    await f.send(freelancer, "escrow", "startArbitration", [id, 0]);
    const deadline = await f.read("escrow", "arbitrationDeadline", [id, 0]);
    await f.expectRevert(f.send(stranger, "escrow", "claimArbitrationTimeout", [id, 0]), "TooEarly", [deadline + 1n]);

    await f.increaseTime(DEFAULT_WINDOWS.arbitration + 1);
    const r = resolvedEvent(await f.send(stranger, "escrow", "claimArbitrationTimeout", [id, 0]));
    assert.equal(r.toFreelancer, 500_001n);
    assert.equal(r.toClient, 500_000n);
    assert.equal(r.how, RESOLUTION.TimedOut);
    assert.equal((await job(id)).status, CS.Completed);
    await f.assertConservation([id]);
  });

  it("T17 the client can give in (approve in full) while Disputed or InArbitration", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    for (const i of [0, 1]) {
      await f.send(freelancer, "escrow", "submitWork", [id, i, hash("w")]);
      await f.send(client, "escrow", "reject", [id, i, hash("no")]);
    }
    await f.increaseTime(DEFAULT_WINDOWS.negotiation + 1);
    await f.send(freelancer, "escrow", "startArbitration", [id, 1]);

    const before = await f.balance(freelancer);
    await f.send(client, "escrow", "approve", [id, 0]);
    const receipt = await f.send(client, "escrow", "approve", [id, 1]);
    const [paid] = parseEventLogs({ abi: f.art.escrow.abi, logs: receipt.logs, eventName: "MilestonePaid" });
    assert.equal(paid.args.autoApproved, false);
    assert.equal(await f.balance(freelancer), before + usd(666));
    // a split can't be accepted afterwards
    await f.expectRevert(f.send(client, "escrow", "proposeSplit", [id, 0, 0n]), "WrongMilestoneStatus", [MS.Paid]);
    await f.assertConservation([id]);
  });

  it("T18 freelancer escalates only after 2 change requests", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v1")]);
    await f.send(client, "escrow", "requestChanges", [id, 0, hash("c1")]);
    await f.expectRevert(f.send(freelancer, "escrow", "escalate", [id, 0, hash("x")]), "NotEnoughRevisions");

    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v2")]);
    await f.send(client, "escrow", "requestChanges", [id, 0, hash("c2")]);
    await f.expectRevert(f.send(client, "escrow", "escalate", [id, 0, hash("x")]), "NotFreelancer");
    await f.expectRevert(f.send(freelancer, "escrow", "escalate", [id, 0, `0x${"0".repeat(64)}`]), "InvalidHash");
    await f.send(freelancer, "escrow", "escalate", [id, 0, hash("endless changes")]);
    assert.equal((await milestone(id, 0)).status, MS.Disputed);
  });

  it("T19 a disputed milestone can't be auto-approved, resubmitted, re-rejected or changed", async () => {
    const id = await rejected();
    await f.increaseTime(DEFAULT_WINDOWS.review + 1);
    const D = [MS.Disputed];
    await f.expectRevert(f.send(stranger, "escrow", "claimAutoApproval", [id, 0]), "WrongMilestoneStatus", D);
    await f.expectRevert(f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v2")]), "WrongMilestoneStatus", D);
    await f.expectRevert(f.send(client, "escrow", "reject", [id, 0, hash("again")]), "WrongMilestoneStatus", D);
    await f.expectRevert(f.send(client, "escrow", "requestChanges", [id, 0, hash("c")]), "WrongMilestoneStatus", D);
    await f.expectRevert(f.send(stranger, "escrow", "claimArbitrationTimeout", [id, 0]), "WrongMilestoneStatus", D);
    // reject needs an actual submission
    await f.expectRevert(f.send(client, "escrow", "reject", [id, 1, hash("x")]), "WrongMilestoneStatus", [MS.InProgress]);
    await f.expectRevert(f.send(freelancer, "escrow", "reject", [id, 0, hash("x")]), "NotClient");
  });

  it("T20 fuzz: random paths through review and disputes; invariants hold after every step", async () => {
    let seed = 0xd15e;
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
    for (let k = 0; k < 20; k++) {
      const p = parties[k % 2];
      const n = 1 + rand(3);
      const amounts = Array.from({ length: n }, () => usd(1 + rand(5000)) + BigInt(rand(999_999)));
      const id = await f.hire({ from: p.c, to: p.fr, name: p.name, amounts, jobId: hash(`fz-${k}`), windows });
      await f.send(p.fr, "escrow", "acceptContract", [id]);
      ids.push(id);
      meta.set(id, { ...p, n, lastPaid: 0n });
    }

    for (let step = 0; step < 200; step++) {
      const id = ids[rand(ids.length)];
      const { c, fr, n } = meta.get(id);
      const i = rand(n);
      const m = await milestone(id, i);
      const r = rand(4);

      if (m.status === MS.InProgress) {
        await f.send(fr, "escrow", "submitWork", [id, i, hash(`s-${step}`)]);
      } else if (m.status === MS.ChangesRequested) {
        if (m.revisions >= 2 && r === 0) await f.send(fr, "escrow", "escalate", [id, i, hash(`e-${step}`)]);
        else await f.send(fr, "escrow", "submitWork", [id, i, hash(`s-${step}`)]);
      } else if (m.status === MS.Submitted) {
        if (r === 0) await f.send(c, "escrow", "approve", [id, i]);
        else if (r === 1) await f.send(c, "escrow", "requestChanges", [id, i, hash(`c-${step}`)]);
        else await f.send(c, "escrow", "reject", [id, i, hash(`r-${step}`)]);
      } else if (m.status === MS.Disputed || m.status === MS.InArbitration) {
        const x = rand(6);
        const offerer = rand(2) ? c : fr;
        const other = offerer === c ? fr : c;
        if (x === 0) await f.send(c, "escrow", "approve", [id, i]);
        else if (x <= 2) {
          await f.send(offerer, "escrow", "proposeSplit", [id, i, (m.amount * BigInt(rand(101))) / 100n]);
          const d = await dispute(id, i);
          await f.send(other, "escrow", "acceptSplit", [id, i, d.offerNonce]);
        } else if (m.status === MS.Disputed) {
          await f.increaseTime(W + 1);
          await f.send(offerer, "escrow", "startArbitration", [id, i]);
        } else if (x === 3) {
          await f.send(arbiter, "escrow", "rule", [id, i, (m.amount * BigInt(rand(101))) / 100n, hash(`rul-${step}`)]);
        } else {
          await f.increaseTime(W + 1);
          await f.send(stranger, "escrow", "claimArbitrationTimeout", [id, i]);
        }
      } else {
        // closed milestones stay closed
        const done = (await job(id)).status === CS.Completed;
        await f.expectRevert(
          f.send(c, "escrow", "approve", [id, i]),
          done ? "WrongContractStatus" : "WrongMilestoneStatus",
          [done ? CS.Completed : m.status]
        );
      }

      const after = await job(id);
      assert.ok(after.paidOut >= meta.get(id).lastPaid, "paidOut decreased");
      meta.get(id).lastPaid = after.paidOut;
      await f.assertConservation(ids);
    }
  });
});
