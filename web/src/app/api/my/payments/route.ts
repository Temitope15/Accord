// GET /api/my/payments → every escrow payment on my contracts (verified on-chain events), with totals per currency.
import { listMyPayments } from "@/lib/server/contracts";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async () => json(await listMyPayments(await requireSession())));
