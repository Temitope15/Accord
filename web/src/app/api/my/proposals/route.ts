// GET /api/my/proposals → the signed-in freelancer's own proposals, with the job each one is for.
import { listMyProposals } from "@/lib/server/jobs";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async () => json({ items: await listMyProposals(await requireSession()) }));
