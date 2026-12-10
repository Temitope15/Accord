// Server-only: small helpers shared by API route handlers.
import { NextResponse } from "next/server";
import { getSessionAddress } from "@/lib/server/session";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Wraps a handler: HttpError → its status; anything else → 500 without leaking internals. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  };
}

/** The signed-in wallet (lowercase), or a 401. */
export async function requireSession(): Promise<string> {
  const address = await getSessionAddress();
  if (!address) throw new HttpError(401, "Please sign in with your wallet.");
  return address;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid request body.");
  }
}
