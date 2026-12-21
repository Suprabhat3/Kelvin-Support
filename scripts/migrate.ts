import { migrate } from "drizzle-orm/libsql/migrator";
import { DatabaseConfigError } from "../src/server/db/config";
import { connectDatabase, verifyForeignKeys } from "../src/server/db/connection";
import { commandTarget } from "./target";

async function main() {
  const config = commandTarget("db:migrate");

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
