// GET /api/contracts/[id] → the contract room (chain state + terms + notes + activity). The two parties only.
import { contractId, getContractRoom } from "@/lib/server/contracts";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json(await getContractRoom(contractId((await params).id), address));
});
