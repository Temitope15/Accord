// Escrow core: hire, accept/decline/withdraw, submit, approve & pay, request changes, auto-approval.
import assert from "node:assert/strict";
import { before, beforeEach, describe, it } from "node:test";
import { CS, DAY, DEFAULT_WINDOWS, MS, hash, setup, usd } from "./fixture.mjs";

let f; // fixture
let client, freelancer, stranger, client2, freelancer2;

before(async () => {
  f = await setup();
  ({ client, freelancer, stranger, client2, freelancer2 } = f.accounts);
});
beforeEach(() => f.reset());

const job = (id) => f.read("escrow", "getJob", [id]);
const milestone = (id, i) => f.read("escrow", "getMilestone", [id, i]);

const assertConservation = (ids) => f.assertConservation(ids);

describe("Escrow core", () => {
  it("T1 happy path: hire 3 milestones → accept → submit & approve each → Completed", async () => {
    const before = await f.balance(freelancer);
    const id = await f.hire();
    assert.equal((await job(id)).status, CS.Offered);
    assert.equal(await f.balance(f.addr.escrow), usd(1000));

    await f.send(freelancer, "escrow", "acceptContract", [id]);
    assert.equal((await job(id)).status, CS.Active);

    for (let i = 0; i < 3; i++) {
      await f.send(freelancer, "escrow", "submitWork", [id, i, hash(`work-${i}`)]);
      assert.equal((await milestone(id, i)).status, MS.Submitted);
      const paidBefore = await f.balance(freelancer);
      await f.send(client, "escrow", "approve", [id, i]);
      // paid instantly, in the same transaction
      assert.equal(await f.balance(freelancer), paidBefore + (await milestone(id, i)).amount);
      assert.equal((await milestone(id, i)).status, MS.Paid);
    }

    const j = await job(id);
    assert.equal(j.status, CS.Completed);
    assert.equal(j.paidOut, usd(1000));
    assert.equal(await f.read("escrow", "heldAmount", [id]), 0n);
    assert.equal(await f.balance(freelancer), before + usd(1000));
    await assertConservation([id]);
  });

  it("T2 request changes → resubmit → approve pays once", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v1")]);
    await f.send(client, "escrow", "requestChanges", [id, 0, hash("please fix the header")]);

    let m = await milestone(id, 0);
    assert.equal(m.status, MS.ChangesRequested);
    assert.equal(m.revisions, 1);
    assert.equal(await f.read("escrow", "reviewDeadline", [id, 0]), 0n); // not awaiting review

    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v2")]);
    m = await milestone(id, 0);
    assert.equal(m.status, MS.Submitted);
    assert.equal(m.submissionHash, hash("v2"));

    await f.send(client, "escrow", "approve", [id, 0]);
    assert.equal((await job(id)).paidOut, usd(333));
    await f.expectRevert(f.send(client, "escrow", "approve", [id, 0]), "WrongMilestoneStatus", [MS.Paid]);
    await assertConservation([id]);
  });

  it("T2b client may approve while changes are requested (no resubmission needed)", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v1")]);
    await f.send(client, "escrow", "requestChanges", [id, 0, hash("hmm")]);
    await f.send(client, "escrow", "approve", [id, 0]);
    assert.equal((await milestone(id, 0)).status, MS.Paid);
  });

  it("T3 auto-approval: too early reverts; after the review window anyone can trigger payment", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.send(freelancer, "escrow", "submitWork", [id, 1, hash("work")]);
    const deadline = await f.read("escrow", "reviewDeadline", [id, 1]);
    assert.equal(deadline, (await milestone(id, 1)).submittedAt + BigInt(DEFAULT_WINDOWS.review));

    await f.expectRevert(f.send(stranger, "escrow", "claimAutoApproval", [id, 1]), "TooEarly", [deadline + 1n]);
    await f.increaseTime(DEFAULT_WINDOWS.review + 1);

    const receipt = await f.send(stranger, "escrow", "claimAutoApproval", [id, 1]);
    assert.equal((await milestone(id, 1)).status, MS.Paid);
    const { parseEventLogs } = await import("viem");
    const [paid] = parseEventLogs({ abi: f.art.escrow.abi, logs: receipt.logs, eventName: "MilestonePaid" });
    assert.equal(paid.args.autoApproved, true);
    assert.equal(paid.args.amount, usd(333));
    await assertConservation([id]);
  });

  it("T3b auto-approval does not apply while changes are requested", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("v1")]);
    await f.send(client, "escrow", "requestChanges", [id, 0, hash("fix")]);
    await f.increaseTime(DEFAULT_WINDOWS.review + 1);
    await f.expectRevert(
      f.send(stranger, "escrow", "claimAutoApproval", [id, 0]),
      "WrongMilestoneStatus",
      [MS.ChangesRequested]
    );
  });

  it("T4 decline offer and withdraw offer refund the client in full and freeze the contract", async () => {
    const start = await f.balance(client);

    const a = await f.hire();
    await f.send(freelancer, "escrow", "declineOffer", [a]);
    assert.equal((await job(a)).status, CS.Declined);
    assert.equal((await job(a)).refunded, usd(1000));

    const b = await f.hire();
    await f.send(client, "escrow", "withdrawOffer", [b]);
    assert.equal((await job(b)).status, CS.Withdrawn);

    assert.equal(await f.balance(client), start);
    assert.equal(await f.balance(f.addr.escrow), 0n);
    await f.expectRevert(f.send(freelancer, "escrow", "acceptContract", [a]), "WrongContractStatus", [CS.Declined]);
    await f.expectRevert(f.send(freelancer, "escrow", "acceptContract", [b]), "WrongContractStatus", [CS.Withdrawn]);
    await f.expectRevert(f.send(client, "escrow", "withdrawOffer", [b]), "WrongContractStatus", [CS.Withdrawn]);
    await assertConservation([a, b]);
  });

  it("T4b the client cannot withdraw once the freelancer has accepted", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.expectRevert(f.send(client, "escrow", "withdrawOffer", [id]), "WrongContractStatus", [CS.Active]);
  });

  it("T5 wrong callers are rejected", async () => {
    const id = await f.hire();
    await f.expectRevert(f.send(stranger, "escrow", "acceptContract", [id]), "NotFreelancer");
    await f.expectRevert(f.send(client, "escrow", "acceptContract", [id]), "NotFreelancer");
    await f.expectRevert(f.send(stranger, "escrow", "declineOffer", [id]), "NotFreelancer");
    await f.expectRevert(f.send(freelancer, "escrow", "withdrawOffer", [id]), "NotClient");
    await f.send(freelancer, "escrow", "acceptContract", [id]);

    await f.expectRevert(f.send(client, "escrow", "submitWork", [id, 0, hash("x")]), "NotFreelancer");
    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("x")]);
    await f.expectRevert(f.send(freelancer, "escrow", "approve", [id, 0]), "NotClient");
    await f.expectRevert(f.send(stranger, "escrow", "approve", [id, 0]), "NotClient");
    await f.expectRevert(f.send(freelancer, "escrow", "requestChanges", [id, 0, hash("c")]), "NotClient");
    await assertConservation([id]);
  });

  it("T6 no double payment: approve twice, approve after auto-approval, approve unsubmitted", async () => {
    const id = await f.hire();
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.expectRevert(f.send(client, "escrow", "approve", [id, 0]), "WrongMilestoneStatus", [MS.InProgress]);

    await f.send(freelancer, "escrow", "submitWork", [id, 0, hash("a")]);
    await f.send(client, "escrow", "approve", [id, 0]);
    await f.expectRevert(f.send(client, "escrow", "approve", [id, 0]), "WrongMilestoneStatus", [MS.Paid]);
    await f.expectRevert(f.send(freelancer, "escrow", "submitWork", [id, 0, hash("b")]), "WrongMilestoneStatus", [MS.Paid]);

    await f.send(freelancer, "escrow", "submitWork", [id, 1, hash("c")]);
    await f.increaseTime(DEFAULT_WINDOWS.review + 1);
    await f.send(stranger, "escrow", "claimAutoApproval", [id, 1]);
    await f.expectRevert(f.send(client, "escrow", "approve", [id, 1]), "WrongMilestoneStatus", [MS.Paid]);
    await f.expectRevert(f.send(stranger, "escrow", "claimAutoApproval", [id, 1]), "WrongMilestoneStatus", [MS.Paid]);

    assert.equal((await job(id)).paidOut, usd(666));
    await assertConservation([id]);
  });

  it("T7 invalid hire inputs each revert with their error", async () => {
    const t = await f.now();
    const due = (n) => Array.from({ length: n }, (_, k) => BigInt(t + (k + 1) * DAY));
    const amt = (n) => Array.from({ length: n }, () => usd(10));

    await f.expectRevert(f.hire({ amounts: [], dueDates: [] }), "InvalidMilestones");
    await f.expectRevert(f.hire({ amounts: amt(11), dueDates: due(11) }), "InvalidMilestones");
    await f.expectRevert(f.hire({ amounts: [usd(10), 0n], dueDates: due(2) }), "InvalidMilestones");
    await f.expectRevert(f.hire({ amounts: amt(2), dueDates: due(1) }), "InvalidMilestones");
    await f.expectRevert(f.hire({ amounts: amt(1), dueDates: [BigInt(t - 1)] }), "InvalidMilestones");
    await f.expectRevert(f.hire({ to: client }), "InvalidParties");
    await f.expectRevert(f.hire({ name: "Studio N0rth" }), "NameNotVerified");
    await f.expectRevert(f.hire({ to: stranger, name: "Anyone" }), "NameNotVerified");
    await f.expectRevert(f.hire({ jobId: `0x${"0".repeat(64)}` }), "InvalidHash");
    await f.expectRevert(f.hire({ termsHash: `0x${"0".repeat(64)}` }), "InvalidHash");
    await f.expectRevert(f.hire({ windows: { ...DEFAULT_WINDOWS, review: 59 } }), "InvalidWindows");
    await f.expectRevert(f.hire({ windows: { ...DEFAULT_WINDOWS, arbitration: 31 * DAY } }), "InvalidWindows");

    // boundaries are accepted: exactly 10 milestones, 60-second windows
    const id = await f.hire({
      amounts: amt(10),
      dueDates: due(10),
      windows: { review: 60, negotiation: 60, arbitration: 60, endNotice: 60 },
    });
    assert.equal((await job(id)).milestoneCount, 10);
    await f.expectRevert(f.read("escrow", "getJob", [99n]), "NotFound");
    await f.expectRevert(f.read("escrow", "getMilestone", [id, 10]), "BadMilestone");
  });

  it("T8 milestone actions require an Active contract; empty submission rejected", async () => {
    const id = await f.hire();
    await f.expectRevert(f.send(freelancer, "escrow", "submitWork", [id, 0, hash("x")]), "WrongContractStatus", [CS.Offered]);
    await f.expectRevert(f.send(client, "escrow", "approve", [id, 0]), "WrongContractStatus", [CS.Offered]);
    await f.send(freelancer, "escrow", "acceptContract", [id]);
    await f.expectRevert(f.send(freelancer, "escrow", "acceptContract", [id]), "WrongContractStatus", [CS.Active]);
    await f.expectRevert(
      f.send(freelancer, "escrow", "submitWork", [id, 0, `0x${"0".repeat(64)}`]),
      "InvalidHash"
    );
    await f.expectRevert(f.send(freelancer, "escrow", "submitWork", [id, 3, hash("x")]), "BadMilestone");
  });

  it("T9 two contracts at once never mix funds", async () => {
    const a = await f.hire();
    const b = await f.hire({ from: client2, to: freelancer2, name: "Pixel Forge", amounts: [usd(500)], jobId: hash("job-2") });
    await f.send(freelancer, "escrow", "acceptContract", [a]);
    await f.send(freelancer2, "escrow", "acceptContract", [b]);

    // a party of one contract has no power over the other
    await f.expectRevert(f.send(freelancer, "escrow", "submitWork", [b, 0, hash("x")]), "NotFreelancer");
    await f.send(freelancer2, "escrow", "submitWork", [b, 0, hash("x")]);
    await f.expectRevert(f.send(client, "escrow", "approve", [b, 0]), "NotClient");

    await f.send(client2, "escrow", "approve", [b, 0]);
    assert.equal((await job(b)).status, CS.Completed);
    assert.equal((await job(a)).paidOut, 0n);
    assert.equal(await f.read("escrow", "heldAmount", [a]), usd(1000));
    await assertConservation([a, b]);
  });

  it("T10 fuzz: 30 random contracts, random valid and invalid actions; invariants hold after every step", async () => {
    let seed = 0xacc0d; // deterministic, so failures are reproducible
    const rand = (n) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const parties = [
      { c: client, fr: freelancer, name: "Studio North" },
      { c: client2, fr: freelancer2, name: "Pixel Forge" },
    ];

    const ids = [];
    const meta = new Map();
    for (let k = 0; k < 30; k++) {
      const p = parties[k % 2];
      const n = 1 + rand(4);
      const amounts = Array.from({ length: n }, () => usd(1 + rand(5000)) + BigInt(rand(999_999)));
      const id = await f.hire({ from: p.c, to: p.fr, name: p.name, amounts, jobId: hash(`fuzz-${k}`), windows: { review: 60, negotiation: 60, arbitration: 60, endNotice: 60 } });
      ids.push(id);
      meta.set(id, { ...p, n, lastPaid: 0n });
    }

    for (let step = 0; step < 150; step++) {
      const id = ids[rand(ids.length)];
      const { c, fr, n } = meta.get(id);
      const j = await job(id);
      const i = rand(n);
      const m = await milestone(id, i);
      const roll = rand(10);

      if (roll === 0) {
        // invalid action by a stranger must always revert
        await f.expectRevert(f.send(stranger, "escrow", "approve", [id, i]), "NotClient");
      } else if (j.status === CS.Offered) {
        const r = rand(10);
        if (r < 8) await f.send(fr, "escrow", "acceptContract", [id]);
        else if (r === 8) await f.send(fr, "escrow", "declineOffer", [id]);
        else await f.send(c, "escrow", "withdrawOffer", [id]);
      } else if (j.status === CS.Active) {
        if (m.status === MS.InProgress || m.status === MS.ChangesRequested) {
          await f.send(fr, "escrow", "submitWork", [id, i, hash(`s-${step}`)]);
        } else if (m.status === MS.Submitted) {
          const r = rand(3);
          if (r === 0) await f.send(c, "escrow", "approve", [id, i]);
          else if (r === 1) await f.send(c, "escrow", "requestChanges", [id, i, hash(`c-${step}`)]);
          else {
            await f.increaseTime(61);
            await f.send(stranger, "escrow", "claimAutoApproval", [id, i]);
          }
        } else {
          await f.expectRevert(f.send(c, "escrow", "approve", [id, i]), "WrongMilestoneStatus", [MS.Paid]);
        }
      }

      // "paid is final": paidOut never decreases
      const after = await job(id);
      assert.ok(after.paidOut >= meta.get(id).lastPaid, "paidOut decreased");
      meta.get(id).lastPaid = after.paidOut;
      await assertConservation(ids);
    }
  });
});
