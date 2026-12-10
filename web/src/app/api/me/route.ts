// GET /api/me → { address, user } for the signed-in wallet; { address: null } when signed out.
// `user` is null until onboarding is finished.
import { handle, json } from "@/lib/server/http";
import { getSessionAddress } from "@/lib/server/session";
import { getUser } from "@/lib/server/users";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const address = await getSessionAddress();
  if (!address) return json({ address: null, user: null });
  return json({ address, user: await getUser(address) });
});
