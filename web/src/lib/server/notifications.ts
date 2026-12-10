// Server-only: notifications. There is no public route that creates them: server code calls notify().
import { z } from "zod";
import { sql } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { NOTIFICATION_KINDS, type Notification, type NotificationKind } from "@/lib/types";

/** True for an internal path ("/dashboard/…"), never for another site ("//evil", "/\evil", "https://…"). */
export const isInternalPath = (link: string) => link.startsWith("/") && !link.startsWith("//") && !link.includes("\\");

const NotifySchema = z.object({
  recipient: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  kind: z.enum(NOTIFICATION_KINDS),
  title: z.string().trim().min(1).max(200),
  link: z.string().max(300).refine((l) => l === "" || isInternalPath(l), "link must be an internal path"),
  dedupeKey: z.string().min(1).max(120).optional(),
});

/**
 * Sends a notification. With a dedupeKey, a second call with the same key does nothing, so callers that
 * re-process on-chain events can't notify anyone twice.
 */
export async function notify(input: {
  recipient: string;
  kind: NotificationKind;
  title: string;
  link?: string;
  dedupeKey?: string;
}): Promise<void> {
  const n = NotifySchema.parse({ link: "", ...input });
  await sql`
    INSERT INTO notifications (recipient, kind, title, link, dedupe_key)
    VALUES (${n.recipient.toLowerCase()}, ${n.kind}, ${n.title}, ${n.link}, ${n.dedupeKey ?? null})
    ON CONFLICT (dedupe_key) DO NOTHING`;
}

const toNotification = (r: Record<string, unknown>): Notification => ({
  id: r.id as string,
  kind: r.kind as NotificationKind,
  title: r.title as string,
  link: r.link as string,
  read: r.read_at !== null,
  createdAt: new Date(r.created_at as string).toISOString(),
});

export async function unreadCount(recipient: string): Promise<number> {
  const rows = await sql`SELECT count(*)::int AS n FROM notifications WHERE recipient = ${recipient} AND read_at IS NULL`;
  return rows[0].n as number;
}

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  // Opaque cursor from nextBefore: "<microsecond UTC time>_<id>". Microseconds matter: JS dates stop at
  // milliseconds, and paging on a rounded time would skip rows created in the same millisecond.
  before: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    .optional(),
});

/** Newest first, ties broken by id, so paging never skips or repeats a row. */
export async function listNotifications(recipient: string, params: URLSearchParams) {
  const parsed = ListQuery.safeParse({
    limit: params.get("limit") ?? undefined,
    before: params.get("before") ?? undefined,
  });
  if (!parsed.success) throw new HttpError(400, "limit must be 1–50 and before must be a nextBefore value.");
  const { limit, before } = parsed.data;
  const [cursorTime, cursorId] = before ? before.split("_") : [null, null];

  const rows = await sql`
    SELECT id, kind, title, link, read_at, created_at,
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '_' || id AS cursor
    FROM notifications
    WHERE recipient = ${recipient}
      AND (${cursorTime}::timestamptz IS NULL OR (created_at, id) < (${cursorTime}::timestamptz, ${cursorId}::uuid))
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit + 1}`;

  const more = rows.length > limit;
  return {
    items: rows.slice(0, limit).map(toNotification),
    unread: await unreadCount(recipient),
    nextBefore: more ? (rows[limit - 1].cursor as string) : null,
  };
}

const ReadBody = z.union([
  z.object({ all: z.literal(true) }).strict(),
  z.object({ ids: z.array(z.uuid()).min(1).max(50) }).strict(),
]);

/** Marks the caller's own notifications read; ids belonging to anyone else are ignored. */
export async function markRead(recipient: string, body: unknown): Promise<number> {
  const parsed = ReadBody.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Send { ids: [up to 50 notification ids] } or { all: true }.");
  if ("all" in parsed.data) {
    await sql`UPDATE notifications SET read_at = now() WHERE recipient = ${recipient} AND read_at IS NULL`;
  } else {
    await sql`
      UPDATE notifications SET read_at = now()
      WHERE recipient = ${recipient} AND read_at IS NULL AND id = ANY(${parsed.data.ids}::uuid[])`;
  }
  return unreadCount(recipient);
}
