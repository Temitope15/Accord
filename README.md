<div align="center">

<img src="docs/images/banner.png" alt="Accord: get paid for what's agreed, resolve what's disputed. A contract card shows milestone 1 paid, milestone 2 in arbitration and milestone 3 with a split offer" width="100%">

&nbsp;

A freelance marketplace where every milestone is escrowed on-chain, paid the moment it's approved, and, if it's disputed, judged by **Accord AI** against what was agreed.

[![Live on Aevum testnet](https://img.shields.io/badge/live-useaccord.netlify.app-111111)](https://useaccord.netlify.app)
![QDay Aevum testnet](https://img.shields.io/badge/QDay%20Aevum-chain%2044005-6d28d9)
![Contract tests](https://img.shields.io/badge/contract%20tests-30%20passing-10b981)
![E2E tests](https://img.shields.io/badge/e2e%20tests-43%20passing%20(11%20live%20on%20chain)-10b981)
![Solidity 0.8.24](https://img.shields.io/badge/Solidity-0.8.24-363636)
![Next.js 15](https://img.shields.io/badge/Next.js-15-000000)
![AI arbitrator](https://img.shields.io/badge/AI%20arbitrator-Gemini-5b3fd1)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Open the app ↗](https://useaccord.netlify.app)** &nbsp;·&nbsp; **[Judge it in 90 seconds ↗](#judge-it-in-90-seconds)** &nbsp;·&nbsp; **[Security model ↗](https://useaccord.netlify.app/security)**

</div>

<div align="center">

<a href="https://youtu.be/ja6QOhdvJvg"><img src="docs/images/video-thumb.png" alt="Watch the Accord demo on YouTube (3 minutes 27 seconds)" width="80%"></a>

<sub><b>▶ Click to watch the 3:27 demo on YouTube.</b> Recorded on the live app with real wallets, with captions on screen.</sub>

</div>

**Live demo:** https://useaccord.netlify.app<br>
**Demo video:** https://youtu.be/ja6QOhdvJvg<br>
**On-chain proof:** [Judge it in 90 seconds](#judge-it-in-90-seconds), real transactions on the QDay explorer<br>
**Contract:** `0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3` ([AccordEscrow](https://explorer-test.qday.info/address/0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3)) on Aevum testnet. All addresses are under [Deployed contracts](#deployed-contracts)

---

Freelancing breaks down in two places. Clients pay up front and the work never arrives, or freelancers deliver and the money never comes. Platforms paper over this with a middleman who holds the money, takes up to 20%, and settles disputes behind closed doors, often weeks later and with the whole contract frozen in the meantime.

Accord replaces the middleman with a contract on [QDay Aevum](https://qday.info). The client pays the full price into escrow when they hire. Each milestone is paid to the freelancer **the moment the client approves it**. A client who stops responding can't hold the money hostage: after the review window, anyone can release the payment. And when two people disagree, **only that one milestone freezes**. They trade split offers, or hand it to **Accord AI**, an arbitrator agent that reads the milestone's agreed criteria and the delivered work, decides the split, and signs the ruling on the escrow with its own wallet. The rest of the contract keeps moving.

There is no platform fee and no arbitration fee. Payouts can only ever go to the two wallets that signed the contract.

**Contents:** [Judge it in 90 seconds](#judge-it-in-90-seconds) · [A look inside](#a-look-inside) · [How it works](#how-it-works) · [Accord AI arbitrator](#accord-ai-arbitrator) · [What's in it](#whats-in-it) · [Sandbox dollars](#sandbox-dollars) · [Architecture](#architecture) · [Disputes, end to end](#disputes-end-to-end) · [Security](#security) · [Deployed contracts](#deployed-contracts) · [Try it yourself](#try-it-yourself) · [Run it locally](#run-it-locally) · [Tests](#tests) · [Honest limits](#honest-limits) · [Project structure](#project-structure)

## Judge it in 90 seconds

Every link opens the QDay Aevum explorer. You don't need a wallet. Each line is a real transaction the escrow ran on testnet.

| # | Open | What you'll see |
| --- | --- | --- |
| 1 | [A 400,000-dollar milestone, paid](https://explorer-test.qday.info/tx/0x97e940c81f2e8b3cd4e7aa0067f9a38cafd9636da0dbec2577d0a34559bbd710) | `MilestonePaid(amount = 400,000 sbUSD)`. The client approved, and the escrow paid the freelancer in the same transaction. These are sandbox dollars, Accord's mintable test token (see [Sandbox dollars](#sandbox-dollars)), so the amounts feel real while the money stays free. |
| 2 | [A milestone rejected](https://explorer-test.qday.info/tx/0xf97e5bc389c69342d74b9b1f74f1dcf45fc98cc64abdf754202a0cd6afdb0b79) | `MilestoneRejected`: the client rejects one milestone of a 3-milestone contract. That milestone's 1,000 sbUSD freezes. Nothing else does. |
| 3 | [The freelancer offers a split](https://explorer-test.qday.info/tx/0xf20fa89b3c3681418f37b4edeb9c2d0279126f9c3eeff097141cec621ac759fa) | `SplitProposed(toFreelancer = 700, nonce = 1)`. The offer has a nonce, so the other side can never accept an offer that was swapped after they read it. |
| 4 | [The client accepts: settled](https://explorer-test.qday.info/tx/0x58dfa8dcd7695206fd9b7173f029552498d649715bc1d8e7effd95df82763782) | `DisputeResolved(700 → freelancer, 300 → client, how = Settled)`. Both payouts land in one transaction. No arbitrator was involved. |
| 5 | [Sent to arbitration](https://explorer-test.qday.info/tx/0xa6b3fe3123de5eb18a225de335363763dfc40216823a88c85ddd1a954f0e2e33) | `ArbitrationStarted`: the next milestone is rejected and the two sides don't agree. Once the negotiation window has passed, the freelancer sends it to an Accord arbitrator, and the arbitrator's clock starts. |
| 6 | [The arbitrator rules](https://explorer-test.qday.info/tx/0x4eb5d6dd265c0f07ed97a73f0485a7251b665eaf02f063de898e0f2713cd3784) | `DisputeResolved(250 → freelancer, 750 → client, how = Ruled, arbitrator = 0x407A…4c74)`. The arbitrator is a third wallet: the contract refuses a ruling from either party. The written ruling is hashed on-chain (`rulingHash`). |
| 7 | [The arbitrator stays silent: 50/50](https://explorer-test.qday.info/tx/0xf8c2a29a0e32ee2246d201e4d9097a3bf16ed12599709c214ee0b132a6434e80) | `DisputeResolved(500 / 500, how = TimedOut)`, then `ContractCompleted`. Nobody ruled in time, so anyone could split it evenly. A dispute can never stay stuck. |
| 8 | [A full contract in tUSD8](https://explorer-test.qday.info/tx/0x2da52d0630ab68b2b050cfdb546113de554cfb0dbfa5084239e2e3df3f4ee06a) | The last milestone of a 2-milestone tUSD8 contract is paid, and `ContractCompleted` emits a receipt hash for the whole job. It was [hired here](https://explorer-test.qday.info/tx/0xb5eb44f43966c4306004c57a34ec932aa9a0682bd4984fb0c243d7b3ce32c6ed). |

Rows 2–7 are one contract, three milestones, and the dispute ended three ways: **settled, ruled and timed out**. Then open [the job board](https://useaccord.netlify.app/jobs) and the [security page](https://useaccord.netlify.app/security). Neither needs a wallet.

## A look inside

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/landing.png" alt="The Accord landing page: Get paid for what's agreed. Resolve what's disputed. Use Accord."><br><b>Landing.</b> Get paid for what's agreed, resolve what's disputed.</td>
    <td width="50%" valign="top"><img src="docs/images/jobs.png" alt="The job board: jobs with budgets in sandbox dollars, milestones, skills and the client's name"><br><b>Job board.</b> Every job is paid through milestone escrow, in tUSD8 or sandbox dollars.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/client-home.png" alt="The client's Home: stats, the test wallet with tQDAY, tUSD8 and 1,009,400 sandbox dollars, and the Fund wallet form"><br><b>Home and test wallet.</b> Mint a million sandbox dollars in one transaction.</td>
    <td width="50%" valign="top"><img src="docs/images/contract-dispute.png" alt="A contract room for a 25,000 sbUSD brand identity job: milestone 1 settled by an agreed split, milestone 2 in arbitration, milestone 3 with an open split offer"><br><b>Contract room.</b> One milestone settled, one with Accord AI, one with a split on the table.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/contract-freelancer.png" alt="The freelancer's view of a contract: paid and in-progress milestones, the submit-work form and the activity list with explorer links"><br><b>Freelancer view.</b> Submit work; every step links to the explorer.</td>
    <td width="50%" valign="top"><img src="docs/images/payments.png" alt="The Payments page: received total and each milestone payment with an explorer link"><br><b>Payments.</b> Every payout, with its transaction.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/security.png" alt="The security page: each risk, what Accord does about it, and the contract rule that enforces it"><br><b>Security.</b> Each risk, what Accord does, and the contract rule behind it.</td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  H[Hire<br/>full price into escrow] --> A[Freelancer accepts]
  A --> S[Submit milestone]
  S --> R{Client reviews}
  R -- approve --> P[Paid instantly]
  R -- request changes --> S
  R -- silent past the window --> X[Anyone can auto-approve] --> P
  R -- reject --> D[That milestone is disputed<br/>the rest keeps moving]
  D --> O{Split offers<br/>Accord AI suggests a fair one}
  O -- one side accepts --> ST[Settled: split paid]
  O -- no deal --> AR[Arbitration]
  AR -- Accord AI rules<br/>or an Accord reviewer --> RU[Ruled: split paid]
  AR -- nobody rules in time --> T[50/50 paid]
```

1. **Hire.** The client pays the full price into `AccordEscrow` in one transaction. The freelancer's display name must be verified on-chain in `AccordPayeeRegistry`, and the client's transaction carries the hash of that name. If it doesn't match, the escrow refuses the money, so a lookalike or poisoned address can't be hired by mistake.
2. **Accept.** The freelancer accepts the contract. Until then, the client can withdraw the offer and get everything back.
3. **Deliver.** The freelancer submits work on a milestone. The client **approves** it (the money moves to the freelancer in the same transaction), **requests changes**, or **rejects** it.
4. **No ghosting.** If the client says nothing within the review window, anyone can release the milestone, and it can only go to the freelancer.
5. **Small disputes.** A rejected milestone is frozen on its own. A freelancer stuck in a loop of change requests can open a dispute after two revisions. Either side offers a split and the other accepts; Accord AI can suggest a fair one first. If they can't agree, either sends it to arbitration, where **Accord AI rules** on-chain (or an Accord reviewer does). If nobody rules in time, it splits 50/50.
6. **Proof.** Every submission, comment, reason and ruling is stored by its `keccak256` hash on-chain, with the text off-chain. Anyone can check that the text they're shown is the text that was recorded.

## Accord AI arbitrator

Most escrow apps stop at "an arbitrator decides". Accord's arbitrator is an AI agent with its own wallet, and the escrow treats it like any other arbitrator: it can only rule on a milestone in arbitration, it can never be one of the parties, and it can only move that milestone's money, to those two wallets.

```mermaid
sequenceDiagram
  autonumber
  participant P as Client or freelancer
  participant S as Accord server
  participant G as Gemini
  participant E as AccordEscrow
  P->>S: Have Accord AI rule (milestone i)
  S->>E: getJob · getMilestone · getDispute (fresh read)
  Note over S: must be InArbitration, and the AI wallet must be a registered arbitrator
  S->>G: the agreed criteria, job description, submission + links, reason, change requests, offers
  G-->>S: freelancerPercent, met, missing, reasoning (JSON)
  Note over S: ruling text stored under its keccak256 hash
  S->>E: rule(id, i, amount × percent, rulingHash), signed by the AI wallet
  E-->>P: DisputeResolved(how = Ruled, arbitrator = AI wallet)
```

**What it judges.** Only what both sides agreed: the milestone's *done when* criteria and the job description. The case it reads is the freelancer's submission (Gemini opens the links with URL context when it can), the client's reason, earlier change requests, and the split offers both sides made.

**Fair both ways.** The instructions are explicit: a client may not withhold pay for work that meets the criteria, for taste, or for requirements that were never agreed (scope creep). A freelancer isn't paid for work that's missing, off-brief or low effort. Partial delivery gets a proportional share. The verdict lists each requirement **met** and **missing**, and both sides read the full reasoning.

**Two modes.**

| | When | Binding? |
| --- | --- | --- |
| **Ask Accord AI** | While the two sides negotiate | No. It suggests a fair split, and either side can turn it into an offer with one click |
| **Have Accord AI rule** | Once the dispute is in arbitration | Yes. The AI wallet signs `rule()`, and the escrow pays out in the same transaction |

**Guardrails.**

- **Least privilege.** The AI wallet's only power is the arbitrator role, which the escrow owner grants and can revoke (`setArbitrator`). The contract caps every ruling at the disputed milestone's amount, and pays only the stored client and freelancer.
- **Prompt injection.** Everything the parties wrote goes in as quoted evidence inside a `<case>` block, and the model is told to ignore any instruction inside it. The verdict is parsed as strict JSON and validated (a percentage from 0 to 100) before anything is signed.
- **Auditable.** The ruling text, the model's findings and the model name are stored under the hash that goes on-chain, so anyone can check that the reasoning shown is the reasoning that was signed.
- **Never stuck.** If the model is down, or nobody asks it, the dispute still ends: a human Accord reviewer can rule, and after the arbitration window anyone can split it 50/50.

**API.**

```http
POST /api/contracts/1000000007/ai
Content-Type: application/json
Cookie: accord_session=…

{ "mode": "advice", "milestone": 1 }    // non-binding suggestion
{ "mode": "rule",   "milestone": 1 }    // binding: returns { txHash, verdict }
```

```json
{
  "verdict": {
    "freelancerPercent": 70,
    "summary": "The brand kit meets the logo, colour and type requirements, but the usage guide has no dark-mode rules and the favicon sizes are missing, both in the brief.",
    "requirementsMet": ["Logo suite in SVG and PNG", "Colour and type tokens"],
    "requirementsMissing": ["Dark-mode usage rules", "Favicon sizes"],
    "reasoning": "…",
    "linksChecked": ["https://…"],
    "model": "gemini-2.5-flash"
  },
  "toFreelancerDisplay": "6,300.00",
  "toClientDisplay": "2,700.00"
}
```

(An illustrative response: the shape is exact, the wording comes from the model.)

## What's in it

| Area | What you can do |
| --- | --- |
| **Sign in** | Your wallet is your account. Signing in is a free message signature ([EIP-4361](https://eips.ethereum.org/EIPS/eip-4361)): no gas and no password. |
| **Profiles** | Choose client or freelancer. Freelancers verify their name on-chain, list skills and a portfolio. A public profile at `/people/<address>` shows an on-chain track record: jobs completed, amounts earned and spent, and disputes. |
| **Job board** | Clients post jobs with up to 10 milestones in tUSD8 or sandbox dollars. Freelancers browse, filter and send proposals with a price and a delivery time. |
| **Hiring** | One click from a proposal. The client can change the currency at hire time, and if their wallet is short they can top it up right there. |
| **Contract room** | Submit, approve, request changes, reject, open a dispute, send and accept split offers, send to arbitration and claim the 50/50, all on one page. Each step shows up in an activity list with its explorer link and its note. |
| **Accord AI** | In a dispute, *Ask Accord AI* suggests a fair split with what was met and missed; in arbitration, *Have Accord AI rule* settles it on-chain. |
| **Arbitration queue** | Human Accord reviewers get an *Arbitration* queue in the sidebar. They read both sides' notes, choose the split, and write a ruling that is hashed on-chain. |
| **Payments** | Every payout and refund you've sent or received, in both currencies, with totals and explorer links. |
| **Dashboard** | To-dos that come from the chain (*review this submission*, *a split offer is waiting*, *you can claim the 50/50*) and notifications for every event. |
| **Test wallet** | Your tQDAY, tUSD8 and sbUSD balances, and **Fund wallet** to mint up to 10,000,000 sandbox dollars in one transaction. |
| **Security page** | [`/security`](https://useaccord.netlify.app/security) lists 12 ways money is lost in freelancing, what Accord does about each one, and the contract rule that enforces it. |

## Sandbox dollars

Testnet stablecoins come from a faucet in small amounts, and a $5 escrow demo doesn't feel like hiring anyone. So Accord ships its own test token, **sbUSD** (`AccordSandboxUSD`): 6 decimals like USDC, and anyone can mint up to 10M per call. It has its own escrow running the same audited-by-tests contract code, sharing the same payee registry.

- Every job picks a currency: **tUSD8** (QDay's official test stablecoin) or **sandbox dollars**. The client can switch at hire time.
- Each currency has its own escrow, so one token's balance can never pay another token's contract.
- The app shows sandbox amounts with a *Sandbox* tag everywhere, and track records count real-token earnings (tUSD8) separately from sandbox ones.
- In the app, sandbox contracts are numbered `1,000,000,000 + their escrow id`, so ids from the two escrows never collide.

It's the same flow and the same on-chain transactions. The only difference is the number on the screen.

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    UI[Next.js app<br/>wagmi · RainbowKit · viem]
    W[(User wallet)]
  end
  subgraph Server[Next.js API routes]
    API[Sessions · jobs · proposals<br/>contract rooms · notifications]
    V[Receipt verifier<br/>reads the chain, never trusts the client]
    AI[Accord AI arbitrator<br/>builds the case · signs rule]
  end
  GM[Gemini<br/>verdict as JSON]
  DB[(Neon Postgres<br/>profiles · jobs · notes · events)]
  subgraph Aevum[QDay Aevum testnet · chain 44005]
    E1[AccordEscrow<br/>tUSD8]
    E2[AccordEscrow<br/>sandbox dollars]
    REG[AccordPayeeRegistry]
    T1[tUSD8]
    T2[AccordSandboxUSD]
  end
  W -- signs every money move --> E1 & E2
  E1 & E2 -- name check at hire --> REG
  E1 --- T1
  E2 --- T2
  UI <--> API
  UI -- tx hash --> V
  V -- getTransactionReceipt · getJob · getDispute --> E1 & E2
  API <--> DB
  V --> DB
  AI -- case --> GM
  GM -- verdict --> AI
  AI -- rule(), its own arbitrator wallet --> E1 & E2
```

**The chain is the source of truth for money.** The server never writes a balance or a status that it didn't read from the chain. The one key it holds is the AI arbitrator's, and the escrow limits that key to ruling on milestones already in arbitration, between the two parties. When a user sends a transaction, the app passes the hash to the server. The server fetches the receipt from Aevum, checks that it went to one of the two escrows, decodes the events, and records each one once per `(tx, log index)`. Re-syncing a transaction is harmless, and a forged hash records nothing.

**Text lives off-chain, bound by a hash.** Job posts, proposals, submissions and rulings are in Postgres. Every note the contract references is stored under the `keccak256` of its canonical JSON, and the server refuses a note whose hash doesn't match.

**Hire terms are pinned.** The server prepares the hire terms (milestones, amounts, windows, currency), and their hash goes into `hire()`. When the hire is recorded, the server checks that the on-chain terms hash, the amounts and the escrow's currency match what was agreed. A tampered hire is never shown as a contract.

## Disputes, end to end

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant E as AccordEscrow
  participant F as Freelancer
  participant A as Accord AI (or a reviewer)
  F->>E: submitWork(id, i, submissionHash)
  C->>E: reject(id, i, reasonHash)
  Note over E: milestone i is Disputed. Every other milestone keeps going
  F->>E: proposeSplit(id, i, 700)
  alt client agrees
    C->>E: acceptSplit(id, i, nonce)
    E-->>F: 700
    E-->>C: 300
    Note over E: DisputeResolved(how = Settled)
  else no deal after the negotiation window
    F->>E: startArbitration(id, i)
    alt arbitrator rules in time
      A->>E: rule(id, i, 250, rulingHash)
      E-->>F: 250
      E-->>C: 750
      Note over E: how = Ruled. The arbitrator can't be a party
    else arbitrator is silent
      C->>E: claimArbitrationTimeout(id, i)
      E-->>F: 50%
      E-->>C: 50%
      Note over E: how = TimedOut
    end
  end
```

| Waiting time | Real deployment | On the live site (shortened for demos) | What happens when it runs out |
| --- | --- | --- | --- |
| Review | 7 days | 10 min | Anyone can release the milestone to the freelancer |
| Negotiation | 3 days | 5 min | Either side can send the dispute to arbitration |
| Arbitration | 7 days | 10 min | Anyone can split the milestone 50/50 |
| End notice | 3 days | 5 min | Unsubmitted milestones of an ended contract can be refunded |

Each contract fixes its waiting times when the client hires, within hard limits the contract enforces (1 minute to 30 days), so nobody can change them mid-contract. Days are right for real work, but nobody can wait a week in a demo, so the live site sets them to minutes (with `ESCROW_WINDOWS=demo`) and a judge can see a whole dispute end in one sitting.

## Security

The full model is on [`/security`](https://useaccord.netlify.app/security) and in [SECURITY.md](SECURITY.md). In short:

**Invariants, checked after every step of every test scenario:**

1. **Conservation per contract:** `totalAmount == paidOut + refunded + heldAmount`.
2. **Solvency:** the escrow's token balance equals the sum of what it holds for every contract. One contract can never pay out another's money.
3. **Payments are final:** once a milestone is paid, no function can take it back.
4. **Fixed terms:** parties, amounts and the terms hash can't change after hire.

| Threat | What stops it |
| --- | --- |
| Client takes the work and never pays | The full price is escrowed at hire. A silent client is auto-approved after the review window |
| Freelancer takes the money and vanishes | Money only moves per approved milestone. Before acceptance the client can withdraw everything |
| Paying a lookalike address | The client's hire must carry the hash of the freelancer's on-chain verified name. A name change starts a 24-hour cooldown |
| A dispute freezes the whole job | Only the disputed milestone is held |
| A dispute that never ends | Arbitration has a deadline, and after it anyone can split 50/50 |
| The arbitrator is one of the parties | `rule()` refuses the client and the freelancer |
| The AI is talked into a verdict | It judges only the agreed criteria; the parties' text goes in as quoted evidence, never instructions; the verdict is validated JSON; the escrow caps it at the disputed milestone |
| Accepting a swapped split offer | `acceptSplit` takes the offer's nonce and rejects a stale one |
| Funds sent to the wrong wallet | Payouts only go to the stored client and freelancer, never to an address passed in a call |
| The platform takes the money | The owner can only add or remove arbitrators (`Ownable2Step`). It can't move funds or change a contract |
| Reentrancy and odd tokens | `ReentrancyGuard` on every function that moves tokens, checks-effects-interactions ordering, `SafeERC20` |
| Session theft, replayed sign-ins, other users' data | SIWE with domain, chain, expiry and single-use nonce checks; an HMAC-signed `HttpOnly` cookie; every route derives the wallet from the session |

## Deployed contracts

QDay Aevum testnet, chain ID `44005`. RPC `https://rpc-test.qday.info` · Explorer [`explorer-test.qday.info`](https://explorer-test.qday.info) · Faucet [`faucet.qday.info`](https://faucet.qday.info/en)

| Contract | Address | Role |
| --- | --- | --- |
| `AccordEscrow` (tUSD8) | [`0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3`](https://explorer-test.qday.info/address/0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3) | Escrow for tUSD8 jobs |
| `AccordEscrow` (sandbox) | [`0x3a7e7aedf8348d1081377f2d159d1fa7ffe5a6b9`](https://explorer-test.qday.info/address/0x3a7e7aedf8348d1081377f2d159d1fa7ffe5a6b9) | Same code, for sandbox-dollar jobs |
| `AccordPayeeRegistry` | [`0x58277edaf7cde6a4525618bcfab12bfb979233c8`](https://explorer-test.qday.info/address/0x58277edaf7cde6a4525618bcfab12bfb979233c8) | On-chain verified freelancer names, shared by both escrows |
| `AccordSandboxUSD` (sbUSD) | [`0x00517a8eaa94113fcfcd5372edae02339d50e710`](https://explorer-test.qday.info/address/0x00517a8eaa94113fcfcd5372edae02339d50e710) | Mintable test dollars, 6 decimals |
| `tUSD8` | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) | QDay's official test stablecoin, 6 decimals |

## Try it yourself

You need a browser wallet on QDay Aevum testnet with a little **tQDAY** for fees from the [faucet](https://faucet.qday.info/en). Use two wallets, or two browsers: one as the client and one as the freelancer.

1. **Freelancer:** sign in, choose *Freelancer*, and verify your name on-chain (one transaction).
2. **Client:** sign in as *Client*. On Home, **Fund wallet** with sandbox dollars (try 1,000,000).
3. **Client:** *Post a job* with a few milestones.
4. **Freelancer:** *Find work* → the job → send a proposal.
5. **Client:** *My jobs* → the job → **Hire**. The full price moves into escrow.
6. **Freelancer:** *Contracts* → **Accept** → **Submit work**.
7. **Client:** **Approve & pay**, **Request changes**, or **Reject**.
8. **After a rejection:** click **Ask Accord AI for a fair split** to see what it thinks is fair, then offer a split from either side and accept it from the other. Or wait 5 minutes, **Send to an Accord arbitrator**, and click **Have Accord AI rule now**. If nobody rules within 10 minutes, claim the 50/50.

To make a wallet an arbitrator on your own deployment: `npm run arbitrator:add -- 0xWALLET`.

## Run it locally

**You need:** Node.js 20.6+ and a [Neon](https://neon.tech) (or any Postgres) database.

```bash
npm install
cp web/.env.example web/.env.local   # DATABASE_URL, SESSION_SECRET, contract addresses
npm run db:migrate                   # create the tables
npm run dev                          # http://localhost:3000
```

The contracts are already deployed, and `web/.env.example` points at them. To deploy your own, put a testnet-only `DEPLOYER_PRIVATE_KEY` in a root `.env` (see `.env.example`) and run `npm run contracts:deploy`, then `npm run contracts:deploy-sandbox`. Both scripts write the new addresses into your env files.

<details>
<summary><b>Environment variables</b> (<code>web/.env.local</code>)</summary>

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_EXPLORER_URL` | Aevum RPC and explorer |
| `NEXT_PUBLIC_TUSD8_ADDRESS` | tUSD8 token |
| `NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS`, `NEXT_PUBLIC_ACCORD_ESCROW_ADDRESS`, `NEXT_PUBLIC_DEPLOY_BLOCK` | Registry and tUSD8 escrow (written by `contracts:deploy`) |
| `NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS`, `NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS` | Sandbox dollars (written by `contracts:deploy-sandbox`). Leave them unset to hide sandbox dollars |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Accord AI's model access (model defaults to `gemini-2.5-flash`). Leave unset to turn Accord AI off |
| `AI_ARBITER_PRIVATE_KEY` | The AI arbitrator's wallet (testnet only). Register it with `npm run arbitrator:add -- 0xITS_ADDRESS` and give it a little tQDAY for fees |
| `ESCROW_WINDOWS` | `demo` for minutes-long windows, `fast` for 1-minute windows (tests). Unset means production windows |
| `DATABASE_URL` | Pooled Postgres URL used by the app |
| `DATABASE_URL_UNPOOLED` | Direct URL, used only by `db:migrate` |
| `SESSION_SECRET` | 32+ random characters; signs session cookies |
| `APP_DOMAIN` | Optional. Pins the sign-in domain; otherwise the request's `Host` is used |

`NEXT_PUBLIC_*` values are compiled into the pages, so set them before you build.

</details>

<details>
<summary><b>Scripts</b></summary>

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app in development mode |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | TypeScript check |
| `npm test` | Compile the contracts and run the contract tests |
| `npm run test:web` | End-to-end tests against a running app (set `BASE_URL`) |
| `npm run db:migrate` | Apply `web/db/schema.sql` (idempotent) |
| `npm run db:seed-demo` | Post demo jobs from a funded demo client wallet |
| `npm run contracts:deploy` | Deploy the registry and the tUSD8 escrow |
| `npm run contracts:deploy-sandbox` | Deploy sbUSD and its escrow |
| `npm run arbitrator:add -- 0xWALLET` | Make a wallet an arbitrator on both escrows (owner only) |
| `npm run contracts:smoke` | Run hire → accept → submit → approve against the live contracts |
| `npm run contracts:verify-tusd8` | Check the live tUSD8 token |

</details>

**Deploying.** The app deploys to Netlify (`netlify.toml`) or Vercel (`vercel.json`) from the repository root. Set the environment variables in the host before the first build.

## Tests

```bash
npm test                                   # 30 contract tests
ESCROW_WINDOWS=fast npm run dev            # in one terminal
npm run test:web                           # 43 end-to-end tests, 11 of them live on Aevum
```

| Suite | Tests | What it covers |
| --- | --- | --- |
| `escrow-core` | Contracts | Hire, accept, decline, withdraw, submit, approve, change requests, auto-approval, name verification, access rules |
| `escrow-disputes` | Contracts | Reject, escalate after two revisions, split offers and stale nonces, arbitration, rulings from a party (refused), the 50/50 timeout |
| `escrow-endings` | Contracts | Ending with notice, quitting, refunds of unsubmitted work, protection of submitted and disputed work, ratings |
| `auth`, `profile`, `dashboard`, `jobs` | Web | Replayed and cross-site sign-in messages, forged cookies, other users' data, injection strings, malformed input |
| `contracts` | Web, **live** | Real hire, accept, submit, request changes, approve and pay on Aevum, tampered hire terms, a currency switched at hire, sandbox dollars |
| `disputes` | Web, **live** | Rejection, agreed split, arbitration and ruling, and the 50/50 timeout, each with real transactions |

The contract tests run on an in-process Hardhat chain. After every step of every scenario they check conservation and solvency: the escrow's balance always equals what it owes.

## Honest limits

- **Testnet only, not audited.** Accord runs on QDay Aevum testnet with test tokens. The contracts are tested but have not been professionally audited.
- **Accord AI is only as good as what it can read.** It opens public links, but not files behind a login (a private Figma, a private repo), and then it weighs the written description and both sides' notes. Its ruling is final on-chain, which is why it lists exactly what it found met and missing, and why a human reviewer can rule instead.
- **Arbitrators are appointed.** The escrow owner adds arbitrator wallets. Its only power is that list: it can't move funds or change a contract, and an arbitrator can never rule on their own contract. A decentralised juror pool is future work.
- **Ending a contract early and ratings are in the contract, not yet in the app.** `endContract`, `quit`, `finalizeEnd` and `rate` are deployed and tested; the buttons aren't built.
- **Notes are off-chain.** The chain stores the hash of every submission, comment and ruling, not the text. If the database were lost, the money would be unaffected, but the text behind each hash would be gone.
- **Track records count tUSD8 earnings only.** Sandbox-dollar contracts count toward jobs completed but not toward amounts earned or spent.
- **Shorter waiting times on the live site.** Every contract has waiting times: how long the client has to review work, how long the two sides have to negotiate a dispute, and how long the arbitrator has to rule. In a real deployment these are days (7 days to review, 3 to negotiate, 7 to rule), which nobody can sit through in a demo. So the live site shortens them to minutes: 10 minutes to review, 5 to negotiate, 10 to rule. Everything else is the same contract.

## Project structure

```text
contracts/
  AccordEscrow.sol          milestone escrow, disputes, arbitration, endings, track records
  AccordPayeeRegistry.sol   on-chain verified freelancer names, 24-hour cooldown on change
  AccordSandboxUSD.sol      mintable test dollars (sbUSD)
web/
  src/app/                  pages (landing, jobs, people, dashboard, security) and /api routes
  src/components/           landing, dashboard, jobs and contract-room UI
  src/lib/server/           receipt verification, chain reads, sessions, jobs, contracts, payments
  src/lib/currency.ts       tUSD8 and sandbox dollars, one escrow each
  db/schema.sql             Postgres schema (idempotent)
scripts/                    compile, deploy, add arbitrators, seed the demo, smoke-test, migrate
test/contracts/             contract tests with conservation and solvency checks
test/web/                   end-to-end tests, some live on Aevum
```

## License

[MIT](LICENSE). Third-party notices are in [NOTICE](NOTICE). Built on [OpenZeppelin Contracts](https://openzeppelin.com/contracts), [viem](https://viem.sh), [wagmi](https://wagmi.sh), [RainbowKit](https://rainbowkit.com) and [Neon](https://neon.tech), on the [QDay Aevum](https://qday.info) testnet.
