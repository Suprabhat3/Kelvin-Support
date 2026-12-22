import { loadEnvConfig } from "@next/env";
import { DatabaseConfigError } from "../src/server/db/config";
import { connectDatabase } from "../src/server/db/connection";
import { hostedTarget, prepareDemo } from "./hosted";

async function main() {
  loadEnvConfig(process.cwd(), true);
  const config = hostedTarget(process.env, process.argv.slice(2));
  const db = await connectDatabase(config);
  try {
    const totals = await prepareDemo(db);
    console.log("Verified synthetic inbox on Turso. Sending disabled.", totals);
  } finally {
    db.$client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof DatabaseConfigError ? error.message :
    "Turso setup failed. Check access, database permissions, migrations and foreign keys. No driver details logged.");
  process.exitCode = 1;
});
