// Applies web/db/schema.sql to the Neon database (idempotent). Uses the direct (unpooled) URL.
// Usage: npm run db:migrate
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "@neondatabase/serverless";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL(_UNPOOLED) is not set. Add it to web/.env.local.");

const schema = fs.readFileSync(path.join(rootDir, "web", "db", "schema.sql"), "utf8");
const pool = new Pool({ connectionString: url });
try {
  await pool.query(schema);
  const { rows } = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
  );
  console.log(`Schema applied. Tables: ${rows.map((r) => r.table_name).join(", ")}`);
} finally {
  await pool.end();
}
