// GET /api/jobs/[id]/proposals → every proposal on the job. Only the job's client.
import { listJobProposals } from "@/lib/server/jobs";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json({ items: await listJobProposals((await params).id, address) });
});
