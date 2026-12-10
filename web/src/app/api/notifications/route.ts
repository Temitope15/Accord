// GET /api/notifications?limit=10&before=<nextBefore> → { items, unread, nextBefore }. Only the caller's own.
import { handle, json, requireSession } from "@/lib/server/http";
import { listNotifications } from "@/lib/server/notifications";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  const address = await requireSession();
  return json(await listNotifications(address, new URL(req.url).searchParams));
});
