# Security

Accord runs on the **QDay Aevum testnet** with test tokens only. The contracts have not been professionally audited. Don't use them with real funds.

## Reporting a vulnerability

Please report security issues privately through GitHub's **Security → Report a vulnerability** on this repository, not in a public issue. Include steps to reproduce. We aim to reply within 72 hours.

---

## Smart contracts

### Invariants

These hold after every transaction. The test suite checks them after each step of every scenario.

1. **Conservation, per contract:** `totalAmount == paidOut + refunded + heldAmount`.
2. **Solvency:** the escrow's tUSD8 balance equals the sum of `heldAmount` across all contracts. One contract can never pay out another's money.
3. **Payments are final:** once a milestone is paid, no function can take that money back.
4. **Fixed terms:** the client, freelancer, milestone amounts and terms hash can't be changed after hire.

### Who can do what

| Action | Allowed caller | Guard |
|---|---|---|
| Hire | Any wallet except the freelancer | Freelancer's name must match `AccordPayeeRegistry` (`NameNotVerified`) |
| Accept / decline offer, submit work, quit | That contract's freelancer | `NotFreelancer` |
| Escalate to a dispute | That contract's freelancer, after 2 change requests | `NotEnoughRevisions` |
| Withdraw offer, approve, request changes, reject, end contract | That contract's client | `NotClient` |
| Auto-approve after the review window | Anyone | `TooEarly` until the window passes. The money can only go to the freelancer |
| Propose / accept a split | Either party. Never your own offer | `OwnOffer`. `StaleOffer` blocks accepting an offer that was swapped |
| Rule on a dispute | A registered arbitrator who is **not** a party | `NotArbitrator`. Only for milestones in arbitration, and capped at the milestone amount |
| 50/50 after the arbitration window | Anyone | `TooEarly` until the window passes |
| Add or remove arbitrators | Owner (`Ownable2Step`) | The owner's only power: it can't move funds or change contracts |

Payouts only ever go to the contract's stored `client` or `freelancer`, never to an address passed in by the caller.

### Implementation safeguards

- OpenZeppelin `ReentrancyGuard` on every function that moves tokens, plus checks-effects-interactions ordering. State is updated before any transfer.
- `SafeERC20` for all token transfers.
- Time windows are bounded (1 minute to 30 days) and set per contract at hire, so they can't change mid-contract.
- Custom errors throughout. The web app maps each one to a plain-English message (`web/src/lib/errors.ts`).

### Name verification

Freelancers register a display name in `AccordPayeeRegistry`. At hire, the client's wallet sends `keccak256(name)`, and the escrow refuses to fund unless it matches the freelancer's registered name. This blocks lookalike or poisoned addresses. A name change starts a 24-hour cooldown (`isInCooldown`), so clients can be warned about recent changes.

---

## Web application

| Area | Control |
|---|---|
| Sign-in | EIP-4361 message. Checked: domain (never `X-Forwarded-Host`), chain 44005, expiry and age (10 minutes), signature, and a single-use server nonce consumed atomically |
| Sessions | `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production): `payload.HMAC-SHA256(SESSION_SECRET)`, compared in constant time, 7-day expiry |
| Authorization | Every route derives the wallet from the session, never from the request body. Users can only read or change their own data |
| Input | Zod validation on every write, with length limits. Links must be `http(s)` |
| SQL | Parameterized queries only (tagged templates with bind parameters) |
| Database constraints | Lowercase address format, length limits, a fixed list of notification kinds, and notification links limited to same-site paths (no `//` or `\`) |
| On-chain names | A freelancer's profile name must equal their on-chain verified name exactly |
| Headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` |
| Secrets | Private keys and database URLs are server-only (never `NEXT_PUBLIC_`), and `.env` files are git-ignored |

The end-to-end suite (`test/web`) exercises these controls. It includes replayed and cross-site sign-in messages, forged cookies, cross-user access, injection strings and malformed input.
