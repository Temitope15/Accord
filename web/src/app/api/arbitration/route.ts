// GET /api/arbitration → { isArbitrator, items }: the disputes waiting for a ruling (arbitrators only;
// everyone else gets isArbitrator: false and no items).
import { isArbitrator, listArbitrationCases } from "@/lib/server/contracts";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export const GET = handle(async () => {
  const who = await requireSession();
  if (!(await isArbitrator(who))) return json({ isArbitrator: false, items: [] });
  return json({ isArbitrator: true, items: await listArbitrationCases(who) });
});
