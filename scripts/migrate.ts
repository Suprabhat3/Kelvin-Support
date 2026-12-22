import { DatabaseConfigError } from "../src/server/db/config";
import { connectDatabase } from "../src/server/db/connection";
import { applyMigrations } from "./migrations";
import { commandTarget } from "./target";

async function main() {
  const config = commandTarget("db:migrate");

  const db = await connectDatabase(config);
  try {
    await applyMigrations(db);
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
