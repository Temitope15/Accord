// Server-only: stateless session cookie = base64url(payload) "." base64url(HMAC-SHA256(payload)).
// The payload holds only the wallet address and an expiry; nothing secret is stored in it.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "accord_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

type Payload = { a: string; exp: number };

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (at least 32 characters).");
  return s;
}

const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function createSessionToken(address: string, now = Date.now()): string {
  const payload: Payload = { a: address.toLowerCase(), exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

/** Returns the lowercase address for a valid, unexpired token; otherwise null. */
export function readSessionToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [data, mac] = token.split(".");
  if (!data || !mac) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString()) as Payload;
    if (typeof p.a !== "string" || !/^0x[0-9a-f]{40}$/.test(p.a)) return null;
    if (typeof p.exp !== "number" || p.exp * 1000 <= now) return null;
    return p.a;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

/** The signed-in wallet (lowercase) for the current request, or null. */
export async function getSessionAddress(): Promise<string | null> {
  const store = await cookies();
  return readSessionToken(store.get(SESSION_COOKIE)?.value);
}
