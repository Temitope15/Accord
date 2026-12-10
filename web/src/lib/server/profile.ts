// Server-only: profile validation + save.
import { z } from "zod";
import { publicClient } from "@/lib/aevum";
import { ACCORD_PAYEE_REGISTRY_ABI } from "@/lib/contracts/abis";
import { PAYEE_REGISTRY_ADDRESS } from "@/lib/contracts/config";
import { sql } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { getUser } from "@/lib/server/users";
import type { User } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);
const httpUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Links must start with https://");
const optionalUrl = z.union([z.literal(""), httpUrl]).optional();

export const ProfileSchema = z.object({
  role: z.enum(["client", "freelancer"]),
  display_name: z.string().trim().min(1, "Please enter your name.").max(80),
  headline: text(120).default(""),
  bio: text(2000).default(""),
  skills: z.array(z.string().trim().min(1).max(30)).max(15).default([]),
  portfolio: z
    .array(z.object({ title: text(80).min(1, "Each portfolio item needs a title."), url: httpUrl, description: text(300).default("") }))
    .max(6)
    .default([]),
  links: z
    .object({ website: optionalUrl, github: optionalUrl, linkedin: optionalUrl, x: optionalUrl })
    .default({}),
  company: text(80).default(""),
});
export type ProfileInput = z.infer<typeof ProfileSchema>;

/** The verified name this wallet registered on-chain, or null. */
export async function onChainName(address: string): Promise<string | null> {
  const record = await publicClient.readContract({
    address: PAYEE_REGISTRY_ADDRESS,
    abi: ACCORD_PAYEE_REGISTRY_ABI,
    functionName: "getPayee",
    args: [address as `0x${string}`],
  });
  return record.exists ? record.displayName : null;
}

export async function saveProfile(address: string, raw: unknown): Promise<User> {
  const parsed = ProfileSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Please check your answers.");
  const p = parsed.data;

  // A freelancer's profile name must be exactly the name clients will verify on-chain before paying.
  if (p.role === "freelancer") {
    const chainName = await onChainName(address);
    if (chainName === null) throw new HttpError(409, "Register your verified name on-chain first.");
    if (chainName !== p.display_name) {
      throw new HttpError(409, `Your verified name on-chain is "${chainName}". Your profile name must match it.`);
    }
  }

  const links = Object.fromEntries(Object.entries(p.links).filter(([, v]) => v));
  const skills = [...new Set(p.skills)];
  await sql`
    INSERT INTO users (address, role, display_name, headline, bio, skills, portfolio, links, company)
    VALUES (${address}, ${p.role}, ${p.display_name}, ${p.headline}, ${p.bio}, ${skills},
            ${JSON.stringify(p.portfolio)}::jsonb, ${JSON.stringify(links)}::jsonb, ${p.company})
    ON CONFLICT (address) DO UPDATE SET
      role = EXCLUDED.role, display_name = EXCLUDED.display_name, headline = EXCLUDED.headline,
      bio = EXCLUDED.bio, skills = EXCLUDED.skills, portfolio = EXCLUDED.portfolio,
      links = EXCLUDED.links, company = EXCLUDED.company, updated_at = now()`;
  return (await getUser(address))!;
}
