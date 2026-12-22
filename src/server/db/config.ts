type Environment = Record<string, string | undefined>;

export type DatabaseConfig =
  | { kind: "sqlite"; url: string }
  | { kind: "turso"; url: string; authToken: string };

export class DatabaseConfigError extends Error {}

export function databaseConfig(env: Environment): DatabaseConfig {
  const hosted = env.VERCEL === "1" || ["preview", "production"].includes(env.VERCEL_ENV ?? "");
  const url = env.DATABASE_URL?.trim();
  const authToken = env.DATABASE_AUTH_TOKEN?.trim();

  if (hosted && !url?.startsWith("libsql://")) {
    throw new DatabaseConfigError("Vercel requires a libsql:// DATABASE_URL.");
  }
  if (url === undefined || /^file:[^?#]+$/.test(url)) {
    if (authToken) {
      throw new DatabaseConfigError("Set a Turso DATABASE_URL or remove DATABASE_AUTH_TOKEN.");
    }
    return { kind: "sqlite", url: url ?? "file:./data/demo.db" };
  }

  // Accept only a host. In particular, reject inline credentials and TLS overrides.
  if (!/^libsql:\/\/[a-z0-9.-]+\/?$/i.test(url)) {
    throw new DatabaseConfigError("Use a file: path or a libsql:// hostname for DATABASE_URL.");
  }
  if (hosted && !/^libsql:\/\/(?:[a-z0-9-]+\.)+turso\.io\/?$/i.test(url)) {
    throw new DatabaseConfigError("Use the libsql:// DATABASE_URL from your Turso dashboard.");
  }
  if (!authToken) {
    throw new DatabaseConfigError("Turso requires DATABASE_AUTH_TOKEN.");
  }
  return { kind: "turso", url, authToken };
}

export function verifyDatabaseTarget(config: DatabaseConfig, expectedHost?: string) {
  const actualHost = config.kind === "turso" ? new URL(config.url).hostname : undefined;
  if (actualHost !== expectedHost) {
    throw new DatabaseConfigError(
      "Target mismatch. For Turso, pass the exact database hostname as an argument. For SQLite, omit it.",
    );
  }
}
