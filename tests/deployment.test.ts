import { afterEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { hostedTarget, prepareDemo } from "../scripts/hosted";
import { connectDatabase } from "../src/server/db/connection";
import { loadReviews, mutate, startSession } from "../src/server/db/reviews";
import { readInbox } from "../src/server/db/inbox";
import { auditLogs, reviews, workspaces } from "../src/server/db/schema";
import { GET } from "../src/app/api/cron/cleanup/route";
import { getDb } from "../src/server/db";

vi.mock("../src/server/db", () => ({ getDb: vi.fn() }));
const env = {
  DATABASE_URL: "libsql://demo.turso.io",
  DATABASE_AUTH_TOKEN: "test-placeholder",
};
const local = () => connectDatabase({ kind: "sqlite", url: "file::memory:" });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("prepares only the configured Turso database from a trusted local shell", () => {
  expect(hostedTarget(env, []).url).toBe(env.DATABASE_URL);
  expect(() => hostedTarget(env, ["preview"])).toThrow();
  for (const overrides of [
    { DATABASE_URL: "file:./data/kelvin.db" },
    { DATABASE_AUTH_TOKEN: "" },
    { DATABASE_URL: "libsql://unrelated.example.org" },
    { VERCEL: "1" }, { VERCEL_ENV: "preview" }, { KELVIN_LOCAL_CLIENT: "1" },
  ]) expect(() => hostedTarget({ ...env, ...overrides }, [])).toThrow();
});

it("leaves an unrelated database untouched", async () => {
  const db = await local();
  try {
    await db.$client.execute("CREATE TABLE unrelated (id integer)");
    await expect(prepareDemo(db)).rejects.toThrow(/empty database/);
    expect((await db.$client.execute("SELECT name FROM sqlite_master WHERE type='table'")).rows).toHaveLength(1);
  } finally { db.$client.close(); }
});

function runCron(token = "") {
  return GET(new Request("https://example.test/api/cron/cleanup", { headers: { authorization: "Bearer " + token } }));
}

it("rejects unauthorized, short, missing and preview cron secrets before database access", async () => {
  const token = "a".repeat(48);
  vi.stubEnv("VERCEL_ENV", "preview").stubEnv("CRON_SECRET", token);
  expect((await runCron(token)).status).toBe(401);
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await runCron("b".repeat(48))).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "short");
  expect((await runCron("short")).status).toBe(401);
  vi.stubEnv("CRON_SECRET", undefined);
  expect((await runCron("undefined")).status).toBe(401);
  expect(getDb).not.toHaveBeenCalled();
});

it("prepares twice, then expires only the targeted workspace and its private rows", async () => {
  const db = await local();
  try {
    const totals = { messages: 24, drafts: 14, candidates: 7, eligible: 0 };
    expect(await prepareDemo(db)).toEqual(totals);
    const before = await readInbox(db);
    const mail = before.find(m => m.id === "m17")!;
    const expired = await startSession(db, undefined, 24);
    const active = await startSession(db, undefined, 24);
    const permanent = await startSession(db, undefined, null);
    for (const visitor of [expired, active, permanent]) {
      await mutate(db, visitor.secret, {
        action: "save", session: visitor.session, message: mail.id, revision: 0, operationId: crypto.randomUUID(),
        evidenceHash: mail.evidenceHash, change: { kind: "approved" },
      });
    }
    expect(await prepareDemo(db)).toEqual(totals);
    await db.update(workspaces).set({ createdAt: new Date(1), expiresAt: new Date(2) })
      .where(eq(workspaces.sessionTokenHash, createHash("sha256").update(expired.secret!).digest("hex")));
    const token = "a".repeat(48);
    vi.stubEnv("VERCEL_ENV", "production").stubEnv("CRON_SECRET", token);
    vi.mocked(getDb).mockResolvedValue(db);
    const response = await runCron(token);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ removed: 1 });
    expect(await (await runCron(token)).json()).toEqual({ removed: 0 });
    expect(await db.select().from(reviews)).toHaveLength(2);
    expect(await db.select().from(auditLogs)).toHaveLength(2);
    expect((await loadReviews(db, expired.secret)).session).toBeNull();
    for (const visitor of [active, permanent]) {
      expect((await loadReviews(db, visitor.secret)).history.m17).toMatchObject([{ kind: "approved" }]);
    }
    expect(await readInbox(db)).toEqual(before);
  } finally { db.$client.close(); }
});
