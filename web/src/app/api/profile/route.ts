// PUT /api/profile → create or update the signed-in wallet's profile (used by onboarding and "Edit profile").
import { handle, json, readJson, requireSession } from "@/lib/server/http";
import { saveProfile } from "@/lib/server/profile";

export const dynamic = "force-dynamic";

export const PUT = handle(async (req: Request) => {
  const address = await requireSession();
  const user = await saveProfile(address, await readJson(req));
  return json({ address, user });
});
