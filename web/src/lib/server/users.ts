// Server-only: user profile reads. Writes live in profile.ts.
import { sql } from "@/lib/server/db";
import type { User } from "@/lib/types";

export async function getUser(address: string): Promise<User | null> {
  const rows = await sql`
    SELECT address, role, display_name, headline, bio, skills, portfolio, links, company, created_at
    FROM users WHERE address = ${address.toLowerCase()}`;
  return (rows[0] as unknown as User | undefined) ?? null;
}
