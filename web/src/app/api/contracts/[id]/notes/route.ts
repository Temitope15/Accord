// POST /api/contracts/[id]/notes → store a submission or change request; returns the hash to put on-chain.
import { contractId, createNote } from "@/lib/server/contracts";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const address = await requireSession();
  return json(await createNote(contractId((await params).id), address, await readJson(req)), 201);
});
