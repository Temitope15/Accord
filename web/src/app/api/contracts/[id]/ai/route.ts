// POST /api/contracts/[id]/ai { milestone, mode: "advice" | "rule" }
//   advice: a non-binding AI opinion on a disputed milestone (what a fair split looks like, and why)
//   rule:   Accord's AI arbitrator rules on a milestone in arbitration and signs rule() on the escrow
import { aiAdvice, contractId, requestAiRuling } from "@/lib/server/contracts";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const address = await requireSession();
  const id = contractId((await params).id);
  const body = (await readJson(req)) as { mode?: string };
  return json(body?.mode === "rule" ? await requestAiRuling(id, address, body) : await aiAdvice(id, address, body));
});
