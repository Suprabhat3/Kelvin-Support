import { loadEnvConfig } from "@next/env";
import { databaseConfig, DatabaseConfigError, verifyDatabaseTarget } from "../src/server/db/config";

export function commandTarget(command: "db:migrate" | "db:seed") {
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const config = databaseConfig(process.env);
  const args = process.argv.slice(2);
  if (args.length > 1) {
    throw new DatabaseConfigError(`Usage: pnpm ${command} [turso-hostname]`);
  }
  verifyDatabaseTarget(config, args[0]);
  return config;
}
