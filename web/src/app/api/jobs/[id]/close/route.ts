// POST /api/jobs/[id]/close → the job's client stops taking proposals.
import { closeJob } from "@/lib/server/jobs";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const address = await requireSession();
  await closeJob((await params).id, address);
  return json({ ok: true });
});
