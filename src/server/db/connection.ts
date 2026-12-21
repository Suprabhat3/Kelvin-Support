import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { DatabaseConfig } from "./config";
import * as schema from "./schema";

export async function verifyForeignKeys(client: Client) {
  const { rows } = await client.execute("PRAGMA foreign_keys");
  if (rows[0]?.foreign_keys !== 1) {
    throw new Error("Database requires foreign key enforcement.");
  }
}

export async function connectDatabase(config: DatabaseConfig) {
  if (config.kind === "sqlite") {
    await mkdir(dirname(config.url.slice("file:".length)), { recursive: true });
  }
  const client = createClient(
    config.kind === "sqlite"
      ? { url: config.url }
      : { url: config.url, authToken: config.authToken },
  );
  try {
    // Remote requests may use different connections. Require the server default.
    if (config.kind === "sqlite") await client.execute("PRAGMA foreign_keys = ON");
    await verifyForeignKeys(client);
    return drizzle(client, { schema });
  } catch (error) {
    client.close();
    throw error;
  }
}

export type Database = Awaited<ReturnType<typeof connectDatabase>>;
