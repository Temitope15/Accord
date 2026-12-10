// GET /api/users/:address → a public profile: what the person wrote, plus their on-chain verified name and
// track record. Public, like a job post: no wallet balances or private data.
import { verifiedName } from "@/lib/server/chain";
import { HttpError, handle, json } from "@/lib/server/http";
import { getRecord } from "@/lib/server/track-record";
import { getUser } from "@/lib/server/users";

export const dynamic = "force-dynamic";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ address: string }> }) => {
  const { address: raw } = await ctx.params;
  const address = raw.toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) throw new HttpError(404, "Profile not found.");
  const user = await getUser(address);
  if (!user) throw new HttpError(404, "Profile not found.");
  const [record, name] = await Promise.all([getRecord(address), verifiedName(address).catch(() => null)]);
  return json({ user, record, verifiedName: name });
});
