// POST /api/notifications/read  { ids: uuid[] } | { all: true } → { unread }. Only the caller's own rows change.
import { handle, json, readJson, requireSession } from "@/lib/server/http";
import { markRead } from "@/lib/server/notifications";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: Request) => {
  const address = await requireSession();
  return json({ unread: await markRead(address, await readJson(req)) });
});
