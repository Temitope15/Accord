// GET /api/my/contracts → my contracts (as client or freelancer) with live on-chain status and money.
import { listMyContracts } from "@/lib/server/contracts";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async () => json({ items: await listMyContracts(await requireSession()) }));
