import "server-only";
import { databaseConfig } from "./config";
import { connectDatabase, type Database } from "./connection";

let connection: Promise<Database> | undefined;

// Defer I/O until a server request needs storage. Retry after a failed connection.
export function getDb() {
  connection ??= connectDatabase(databaseConfig(process.env)).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}
