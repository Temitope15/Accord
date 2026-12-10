// GET /api/my/jobs → the signed-in client's jobs with proposal counts.
import { listMyJobs } from "@/lib/server/jobs";
import { handle, json, requireSession } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = handle(async () => json({ items: await listMyJobs(await requireSession()) }));
