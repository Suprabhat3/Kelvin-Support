import { loadEnvConfig } from "@next/env";
import { migrate } from "drizzle-orm/libsql/migrator";
import {
  databaseConfig,
  DatabaseConfigError,
  verifyMigrationTarget,
} from "../src/server/db/config";
import { connectDatabase, verifyForeignKeys } from "../src/server/db/connection";

async function main() {
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const config = databaseConfig(process.env);
  const args = process.argv.slice(2);
  if (args.length > 1) throw new DatabaseConfigError("Usage: pnpm db:migrate [turso-hostname]");
  verifyMigrationTarget(config, args[0]);

  const db = await connectDatabase(config);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    // libSQL temporarily disables foreign keys during schema migrations.
    await verifyForeignKeys(db.$client);
    const violations = await db.$client.execute("PRAGMA foreign_key_check");
    if (violations.rows.length) throw new Error("Foreign key violations detected.");
    console.log(`Migrations up to date (${config.kind}). Foreign key checks passed.`);
  } finally {
    db.$client.close();
  }
}

main().catch((error: unknown) => {
  // Do not print driver messages that could contain secrets or query data.
  console.error(error instanceof DatabaseConfigError
    ? error.message
    : "Migration failed. Check the connection, SQL migrations and foreign key integrity.");
  process.exitCode = 1;
});
