// Server-only: opaque paging cursor "<microsecond UTC time>_<uuid>" for lists ordered by (created_at, id) DESC.
// Microseconds matter: JS dates stop at milliseconds, and paging on a rounded time would skip rows created
// in the same millisecond.
import { z } from "zod";

export const CursorSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

/** [time, id] from a cursor, or [null, null] for the first page. */
export const splitCursor = (before: string | undefined): [string | null, string | null] =>
  before ? (before.split("_") as [string, string]) : [null, null];
