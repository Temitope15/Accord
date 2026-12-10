// PUT /api/jobs/[id]/proposal → send or edit my proposal { price, deliveryDays, coverLetter }.
// DELETE /api/jobs/[id]/proposal → withdraw it.
import { upsertProposal, withdrawProposal } from "@/lib/server/jobs";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = handle(async (req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json({ proposal: await upsertProposal((await params).id, address, await readJson(req)) });
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json({ proposal: await withdrawProposal((await params).id, address) });
});
