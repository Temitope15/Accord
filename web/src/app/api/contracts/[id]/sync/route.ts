// POST /api/contracts/[id]/sync { txHash } → record the escrow events of a confirmed tx and notify the other side.
import { contractId, syncTx } from "@/lib/server/contracts";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json(await syncTx(contractId((await params).id), address, await readJson(req)));
});
