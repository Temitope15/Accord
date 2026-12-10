// GET /api/auth/nonce → a fresh single-use nonce for a sign-in message (valid 10 minutes).
import { generateSiweNonce } from "viem/siwe";
import { sql } from "@/lib/server/db";
import { handle, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const nonce = generateSiweNonce();
  await sql`DELETE FROM login_nonces WHERE expires_at < now() - interval '1 hour'`;
  await sql`INSERT INTO login_nonces (nonce, expires_at) VALUES (${nonce}, now() + interval '10 minutes')`;
  return json({ nonce });
});
