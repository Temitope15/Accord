// POST /api/auth/verify { message, signature } → checks a Sign-In with Ethereum (EIP-4361) message
// and sets the session cookie. Checks: domain = this site, chain = Aevum, not expired,
// signature by the stated address, nonce issued by us and never used before.
import { verifyMessage } from "viem";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { AEVUM_CHAIN_ID } from "@/lib/contracts/config";
import { sql } from "@/lib/server/db";
import { HttpError, handle, json, readJson } from "@/lib/server/http";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/server/session";
import { getUser } from "@/lib/server/users";

export const dynamic = "force-dynamic";
const MAX_MESSAGE_AGE_MS = 10 * 60 * 1000;

export const POST = handle(async (req: Request) => {
  const { message, signature } = await readJson<{ message?: unknown; signature?: unknown }>(req);
  if (typeof message !== "string" || message.length > 2000) throw new HttpError(400, "Invalid sign-in message.");
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    throw new HttpError(400, "Invalid signature.");
  }

  const parsed = parseSiweMessage(message);
  // Never trust X-Forwarded-Host here: a client can set it to a phishing site's domain.
  const host = process.env.APP_DOMAIN || req.headers.get("host") || "";
  if (!parsed.address || !parsed.nonce || !parsed.issuedAt) throw new HttpError(400, "Invalid sign-in message.");
  if (!validateSiweMessage({ message: parsed, domain: host })) {
    throw new HttpError(401, "This sign-in request is for a different site or has expired.");
  }
  if (parsed.chainId !== AEVUM_CHAIN_ID) throw new HttpError(401, "Please sign in on QDay Aevum.");
  if (Date.now() - parsed.issuedAt.getTime() > MAX_MESSAGE_AGE_MS) {
    throw new HttpError(401, "This sign-in request has expired. Please try again.");
  }

  const valid = await verifyMessage({
    address: parsed.address,
    message,
    signature: signature as `0x${string}`,
  }).catch(() => false);
  if (!valid) throw new HttpError(401, "The signature doesn't match this wallet.");

  // Consume the nonce atomically: a replayed or forged nonce fails here.
  const used = await sql`
    UPDATE login_nonces SET used_at = now()
    WHERE nonce = ${parsed.nonce} AND used_at IS NULL AND expires_at > now()
    RETURNING nonce`;
  if (used.length === 0) throw new HttpError(401, "This sign-in request was already used or has expired.");

  const address = parsed.address.toLowerCase();
  const res = json({ address, user: await getUser(address) });
  res.cookies.set(SESSION_COOKIE, createSessionToken(address), sessionCookieOptions);
  return res;
});
