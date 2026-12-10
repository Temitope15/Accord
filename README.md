# Accord

**Hire freelancers and pay per milestone, with the money held in escrow on-chain.**

Accord is a freelance marketplace on the [QDay Aevum](https://qday.info) testnet. A client hires a freelancer and pays the full job price into escrow up front. Each milestone is paid to the freelancer the moment the client approves it. If they disagree, the money for that one milestone is frozen until they agree on a split or an arbitrator rules. Everything else keeps moving.

Payments are in **tUSD8**, a 6-decimal test stablecoin on Aevum, or in **sandbox dollars** (sbUSD): Accord's own test token that anyone can mint in any amount, so you can try a $1,000,000 contract on testnet. Every payment, in either currency, is a real on-chain transaction.

**Live app:** https://useaccord.netlify.app

---

## How it works

1. **Hire.** The client picks a freelancer and pays the full price into the `AccordEscrow` contract. The freelancer's name must be verified on-chain, so clients always pay the wallet they expect.
2. **Accept.** The freelancer accepts the contract. Until then, the client can withdraw and get everything back.
3. **Deliver.** For each milestone, the freelancer submits work. The client either **approves** (the milestone is paid instantly) or **requests changes**.
4. **No ghosting.** If the client doesn't respond within the review window, anyone can trigger auto-approval and the freelancer is paid.
5. **Disputes stay small.** A rejected milestone is frozen on its own. The two sides can trade split offers. If they can't agree, either can send it to an Accord arbitrator. If the arbitrator doesn't rule in time, it splits 50/50.
6. **Endings and reputation.** A client can end a contract with notice, and a freelancer can quit. Unfinished milestones are refunded; submitted or disputed work is protected. Both sides rate each other, and each wallet builds an on-chain track record.

## Status

| Part | State |
|---|---|
| Smart contracts (`AccordEscrow`, `AccordPayeeRegistry`, `AccordSandboxUSD`) | Complete, tested and deployed to Aevum testnet |
| Wallet sign-in, onboarding, profiles (edit + public, with on-chain track record) | Live |
| Dashboard, to-dos and notifications | Live |
| Job board, proposals, hiring, contract room (submit, approve, request changes, auto-approval) | Live |
| Disputes: reject, split offers, arbitration queue and rulings, 50/50 timeout | Live |
| Payments history, test wallet with sandbox-dollar funding | Live |
| Ending a contract early and leaving ratings | In the contract; not yet in the app |

## Try it

You need a browser wallet (MetaMask or similar) on QDay Aevum testnet, and a little **tQDAY** for network fees from the [QDay faucet](https://faucet.qday.info/en). Use two wallets (or two browsers): one as the client, one as the freelancer.

1. **Freelancer:** sign in, choose *Freelancer*, and verify your name on-chain (one transaction). Payments can only ever go to that verified wallet.
2. **Client:** sign in as *Client*. On Home, use **Fund wallet** to mint sandbox dollars (e.g. 1,000,000), or get tUSD8 from the QDay faucet.
3. **Client:** *Post a job* with a few milestones, choosing tUSD8 or sandbox dollars.
4. **Freelancer:** *Find work*, open the job, send a proposal.
5. **Client:** *My jobs* → the job → **Hire**. The full price moves into escrow in one transaction.
6. **Freelancer:** *Contracts* → **Accept**, then **Submit work** on a milestone.
7. **Client:** **Approve & pay** (the freelancer is paid instantly), **Request changes**, or **Reject** to open a dispute on just that milestone.
8. **Dispute:** either side offers a split, the other accepts and the escrow pays it out. If they can't agree, either sends it to an Accord arbitrator (*Arbitration* in the sidebar for arbitrator wallets), who rules. No ruling in time means a 50/50 split.

Every step shows up in the contract's activity list with a link to the transaction on the QDay explorer, and in *Payments*.

---

## Architecture

```
web/                 Next.js 15 app (App Router, TypeScript)
  src/app/           Pages and API routes (/api/*)
  src/components/    UI (landing, dashboard, auth provider)
  src/lib/           Chain config, ABIs, hashing, error messages
  src/lib/server/    Server-only code: database, sessions, validation
  db/schema.sql      Postgres schema (idempotent)
contracts/           Solidity 0.8.24 (OpenZeppelin)
scripts/             Compile, deploy, smoke-test and migrate
test/contracts/      Contract tests on an in-process Hardhat chain (Shanghai)
test/web/            End-to-end API tests against a running app
```

**What lives where.** Money and reputation live on-chain. Text lives in Postgres ([Neon](https://neon.tech)): profiles, job posts, proposals, notifications, and the notes behind each hash the contract stores. Every note is stored by its `keccak256` hash, so anyone can check the text matches what was recorded on-chain.

**Sign-in.** A wallet is the account. Signing in is a free message signature ([EIP-4361, Sign-In with Ethereum](https://eips.ethereum.org/EIPS/eip-4361)): no gas and no transaction. The server checks the domain, chain, expiry and a single-use nonce. It then issues an `HttpOnly` session cookie signed with HMAC-SHA256.

**Stack.** Next.js, React, viem, wagmi, RainbowKit, Zod, Neon Postgres, Motion, OpenZeppelin Contracts.

## Deployed contracts (QDay Aevum testnet, chain ID `44005`)

| Contract | Address |
|---|---|
| `AccordEscrow` | [`0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3`](https://explorer-test.qday.info/address/0x74d17c13e683f8ef34d0ea131fe1e010d59e89e3) |
| `AccordPayeeRegistry` | [`0x58277edaf7cde6a4525618bcfab12bfb979233c8`](https://explorer-test.qday.info/address/0x58277edaf7cde6a4525618bcfab12bfb979233c8) |
| `tUSD8` (official) | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| `AccordSandboxUSD` (sbUSD) | [`0x00517a8eaa94113fcfcd5372edae02339d50e710`](https://explorer-test.qday.info/address/0x00517a8eaa94113fcfcd5372edae02339d50e710) |
| `AccordEscrow` for sandbox dollars | [`0x3a7e7aedf8348d1081377f2d159d1fa7ffe5a6b9`](https://explorer-test.qday.info/address/0x3a7e7aedf8348d1081377f2d159d1fa7ffe5a6b9) |

The two escrows run the same contract code and share the payee registry. Sandbox contracts appear in the app as contract `1000000000 + id`, so ids never collide.

RPC: `https://rpc-test.qday.info` · Explorer: `https://explorer-test.qday.info` · Faucet: `https://faucet.qday.info/en`

---

## Getting started

Requires Node.js 20.6+ and a [Neon](https://neon.tech) (or any Postgres) database.

```bash
npm install
cp web/.env.example web/.env.local   # fill in DATABASE_URL and SESSION_SECRET
npm run db:migrate                   # create the tables
npm run dev                          # http://localhost:3000
```

### Environment variables (`web/.env.local`)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_EXPLORER_URL` | Aevum RPC and explorer |
| `NEXT_PUBLIC_TUSD8_ADDRESS` | tUSD8 token |
| `NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS`, `NEXT_PUBLIC_ACCORD_ESCROW_ADDRESS`, `NEXT_PUBLIC_DEPLOY_BLOCK` | Deployed contracts (written by `contracts:deploy`) |
| `NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS`, `NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS` | Sandbox dollars (written by `contracts:deploy-sandbox`); leave unset to hide them |
| `ESCROW_WINDOWS` | `demo` = minutes-long review/dispute windows for live demos; unset = 7 days / 3 days |
| `DATABASE_URL` | Pooled Postgres URL used by the app |
| `DATABASE_URL_UNPOOLED` | Direct URL, used only by `db:migrate` |
| `SESSION_SECRET` | 32+ random characters; signs session cookies |
| `APP_DOMAIN` | Optional. Pins the sign-in domain; otherwise the request's `Host` is used |

`NEXT_PUBLIC_*` values are compiled into the pages, so set them before building.

Contract scripts read a root `.env` (see `.env.example`): `DEPLOYER_PRIVATE_KEY` (testnet only) and the Aevum RPC settings.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Start the app in development mode |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | TypeScript check |
| `npm test` | Compile the contracts and run the contract test suite |
| `npm run test:web` | End-to-end API tests (needs the app running; set `BASE_URL`) |
| `npm run db:migrate` | Apply `web/db/schema.sql` |
| `npm run contracts:deploy` | Deploy the registry and escrow to Aevum testnet |
| `npm run contracts:deploy-sandbox` | Deploy the sandbox-dollar token and its escrow |
| `npm run arbitrator:add -- 0xWALLET` | Make a wallet an Accord arbitrator on both escrows (escrow owner only) |
| `npm run contracts:smoke` | Run a full hire → submit → approve flow against the deployed contracts |
| `npm run contracts:verify-tusd8` | Check the live tUSD8 token (decimals, code) |

## Testing

- **Contracts:** 30 tests across escrow core, disputes and endings. They cover every state transition, access rule and payout path, and check that the escrow's token balance always equals what it owes.
- **Web API:** 43 end-to-end tests: sign-in, profiles, notifications, jobs and proposals, plus 11 that run **live on Aevum** with real transactions (hire, accept, submit, request changes, approve and pay, sandbox dollars, and disputes: rejection, agreed split, arbitration and the 50/50 timeout). They include replayed and cross-site sign-in messages, forged cookies, access to other users' data and contracts, tampered hire terms, injection attempts and malformed input.
- The dispute tests need the app started with `ESCROW_WINDOWS=fast` (1-minute windows).

## Deployment

The app deploys to Netlify (`netlify.toml`) or Vercel (`vercel.json`) from the repository root. Set the environment variables above in the host's settings before the first build.

## Security

See [SECURITY.md](SECURITY.md) for the threat model, the contract invariants, and how to report a vulnerability.

## License

[MIT](LICENSE). Third-party notices are in [NOTICE](NOTICE).
