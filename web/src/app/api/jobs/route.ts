// GET /api/jobs?q=&category=&minBudget=&maxBudget=&limit=&before= → public feed of open jobs.
// POST /api/jobs → a client posts a job. Returns { id }.
import { createJob, listOpenJobs } from "@/lib/server/jobs";
import { handle, json, readJson, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => json(await listOpenJobs(new URL(req.url).searchParams)));

export const POST = handle(async (req: Request) => {
  const address = await requireSession();
  return json(await createJob(address, await readJson(req)), 201);
});
