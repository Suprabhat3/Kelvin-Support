import { migrate } from "drizzle-orm/libsql/migrator";
import { verifyForeignKeys, type Database } from "../src/server/db/connection";

export async function applyMigrations(db: Database) {
  await migrate(db, { migrationsFolder: "./drizzle" });
  // libSQL temporarily disables foreign keys during schema migrations.
  await verifyForeignKeys(db.$client);
  const violations = await db.$client.execute("PRAGMA foreign_key_check");
  if (violations.rows.length) throw new Error("Foreign key violations detected.");
}
