// POST /api/contracts { txHash, terms } → records a hire after verifying the on-chain event matches the terms.
import { recordHire } from "@/lib/server/contracts";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export const POST = handle(async (req: Request) => {
  const address = await requireSession();
  return json(await recordHire(address, await readJson(req)), 201);
});
