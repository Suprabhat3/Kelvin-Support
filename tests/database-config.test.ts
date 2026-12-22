import { describe, expect, it } from "vitest";
import { databaseConfig, verifyDatabaseTarget } from "../src/server/db/config";

const remote = {
  DATABASE_URL: "libsql://preview.turso.io",
  DATABASE_AUTH_TOKEN: "test-only",
};

describe("database target selection", () => {
  it("defaults to a local file with no environment variables", () => {
    expect(databaseConfig({})).toEqual({ kind: "sqlite", url: "file:./data/demo.db" });
  });

  it.each([
    { VERCEL: "1" },
    { VERCEL_ENV: "preview", DATABASE_URL: "file:preview.db" },
    { VERCEL_ENV: "production", DATABASE_URL: remote.DATABASE_URL },
    { ...remote, VERCEL_ENV: "preview", DATABASE_URL: "libsql://fake.turso.io.example.test" },
    { DATABASE_AUTH_TOKEN: remote.DATABASE_AUTH_TOKEN },
    { ...remote, DATABASE_URL: "libsql://token@preview.example.test" },
    { ...remote, DATABASE_URL: "libsql://preview.example.test?tls=0" },
  ])("rejects incomplete or unsafe settings (case %i)", (env) => {
    expect(() => databaseConfig(env)).toThrow(/DATABASE_/);
  });

  it("requires an explicit matching host for migration and seed commands", () => {
    const config = databaseConfig({ ...remote, VERCEL: "1" });
    expect(config.kind).toBe("turso");
    expect(() => verifyDatabaseTarget(config)).toThrow(/mismatch/);
    expect(() => verifyDatabaseTarget(config, "production.example.test")).toThrow(/mismatch/);
    expect(() => verifyDatabaseTarget(databaseConfig({}), "preview.example.test")).toThrow();
    expect(() => verifyDatabaseTarget(config, "preview.turso.io")).not.toThrow();
  });
});
