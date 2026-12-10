// GET /api/jobs/[id] → public job details + the viewer's own proposal (never anyone else's).
import { getJobDetails } from "@/lib/server/jobs";
import { handle, json } from "@/lib/server/http";
import { getSessionAddress } from "@/lib/server/session";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  return json(await getJobDetails(id, await getSessionAddress()));
});
