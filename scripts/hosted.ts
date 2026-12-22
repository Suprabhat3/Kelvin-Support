import { databaseConfig, DatabaseConfigError } from "../src/server/db/config";
import type { Database } from "../src/server/db/connection";
import { readInbox, sample } from "../src/server/db/inbox";
import { seedSnapshot } from "../src/server/db/seed";
import { demoVersion } from "../src/server/sample";
import { applyMigrations } from "./migrations";
import { demoSnapshot } from "./sample";

export function hostedTarget(env: Record<string, string | undefined>, args: string[]) {
  if (env.VERCEL || env.VERCEL_ENV || env.KELVIN_LOCAL_CLIENT === "1" || args.length > 0) {
    throw new DatabaseConfigError("Run pnpm db:prepare locally without arguments and outside client mode.");
  }
  return databaseConfig({ ...env, VERCEL: "1" });
}

export async function prepareDemo(db: Database) {
  if (sample !== demoVersion) throw new DatabaseConfigError("Only the synthetic demo can be hosted.");
  const snapshot = demoSnapshot();
  const tables = await db.$client.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
  const names = tables.rows.map(row => String(row.name)).filter(name => !name.startsWith("sqlite_"));
  if (names.some(name => name !== "__drizzle_migrations") && !(names.includes("__drizzle_migrations") && names.includes("messages") &&
      names.includes("decisions") && names.includes("workspaces"))) {
    throw new DatabaseConfigError("Use an empty database or an existing Kelvin demo.");
  }
  if (names.includes("messages")) {
    const other = await db.$client.execute({
      sql: "SELECT 1 FROM messages WHERE source_version <> ? LIMIT 1", args: [demoVersion],
    });
    if (other.rows.length) throw new DatabaseConfigError("Unexpected inbox in target. Use a dedicated demo database.");
  }
  await applyMigrations(db);
  await seedSnapshot(db, snapshot);
  const inbox = await readInbox(db);
  const totals = {
    messages: inbox.length,
    drafts: inbox.filter(m => m.draft).length,
    candidates: inbox.filter(m => m.candidate).length,
    eligible: inbox.filter(m => m.eligible).length,
  };
  if (totals.messages !== 24 || totals.drafts !== 14 || totals.candidates !== 7 || totals.eligible !== 0) {
    throw new DatabaseConfigError("Stored demo counts differ from the reviewed baseline. Stop before deploying.");
  }
  return totals;
}
