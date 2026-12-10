// GET /api/dashboard → { todos, stats } for the signed-in wallet's Home.
import { getStats, getTodos } from "@/lib/server/dashboard";
import { HttpError, handle, json, requireSession } from "@/lib/server/http";
import { getUser } from "@/lib/server/users";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const user = await getUser(await requireSession());
  if (!user) throw new HttpError(409, "Finish onboarding first.");
  const [todos, stats] = await Promise.all([getTodos(user), getStats(user)]);
  return json({ todos, stats });
});
