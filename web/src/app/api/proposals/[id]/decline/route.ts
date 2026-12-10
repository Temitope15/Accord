// POST /api/proposals/[id]/decline → the job's client declines a proposal; the freelancer is notified.
import { declineProposal } from "@/lib/server/jobs";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json({ proposal: await declineProposal((await params).id, address) });
});
