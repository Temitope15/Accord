// Server-only: Neon Postgres access. Never import this from a client component.
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let client: NeonQueryFunction<false, false> | null = null;

/** Tagged-template SQL (parameterised: interpolated values are always sent as bind parameters). */
export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set.");
    client = neon(url);
  }
  return withRetry(() => client!(strings, ...values) as Promise<Record<string, unknown>[]>);
}

/** Neon is reached over HTTPS; a dropped connection ("fetch failed") gets one more try after a short pause. */
async function withRetry<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (!/Error connecting to database|fetch failed/i.test((err as Error)?.message ?? "")) throw err;
    await new Promise((r) => setTimeout(r, 400));
    return run();
  }
}
