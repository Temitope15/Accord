// POST /api/contracts/prepare { proposalId, amounts? } → the exact terms and hashes for the hire transaction.
import { prepareHire } from "@/lib/server/contracts";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: Request) => {
  const address = await requireSession();
  return json(await prepareHire(address, await readJson(req)));
});
