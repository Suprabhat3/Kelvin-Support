import { readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ingestInbox } from "../src/core/ingest";
import { connectDatabase, type Database } from "../src/server/db/connection";
import { decisions, drafts, messages, tickets } from "../src/server/db/schema";
import { seedSnapshot } from "../src/server/db/seed";

const source = readFileSync("../data/client-inbox.json", "utf8");
const snapshot = ingestInbox(source);
const first = { messagesAdded: 24, ticketsAdded: 13, decisionsAdded: 24, draftsAdded: 14 };
const unchanged = { messagesAdded: 0, ticketsAdded: 0, decisionsAdded: 0, draftsAdded: 0 };
let db: Database;

beforeEach(async () => {
  db = await connectDatabase({ kind: "sqlite", url: "file::memory:" });
  await migrate(db, { migrationsFolder: "./drizzle" });
});

afterEach(() => db.$client.close());

it("persists only masked text, ignores an identical replay and versions changed exports", async () => {
  expect(await seedSnapshot(db, snapshot)).toEqual(first);
  const formatted = ingestInbox(JSON.stringify(JSON.parse(source)));
  expect(formatted.sourceVersion).toBe(snapshot.sourceVersion);
  expect(await seedSnapshot(db, formatted)).toEqual(unchanged);
  expect(await db.$count(decisions)).toBe(24);
  expect(await db.$count(drafts)).toBe(14);

  const saved = await db.select().from(messages);
  expect(saved).toHaveLength(24);
  expect(saved.find((m) => m.messageId === "m03")?.maskedBody).toContain("[PHONE]");
  expect(saved.find((m) => m.messageId === "m08")?.maskedBody).toContain("[AADHAAR]");
  for (const row of saved) {
    expect(row.maskedSubject + " " + row.maskedBody).not.toMatch(/\d(?:[ -]?\d){9,}/);
  }
  const changed = ingestInbox(source.replace("07:00:00+05:30", "07:01:00+05:30"));
  expect(changed.sourceVersion).not.toBe(snapshot.sourceVersion);
  expect(await seedSnapshot(db, changed)).toEqual(first);
  expect(await db.$count(decisions)).toBe(48);
  expect(await db.$count(drafts)).toBe(28);
  expect(await db.$count(messages)).toBe(48);
  expect(await db.$count(tickets)).toBe(26);
});

it("rolls back the entire batch if inserting the final drafts fails", async () => {
  await db.$client.execute(
    "CREATE TRIGGER fail_draft BEFORE INSERT ON drafts BEGIN SELECT RAISE(ABORT, 'test'); END",
  );
  await expect(seedSnapshot(db, snapshot)).rejects.toThrow();
  expect(await db.$count(messages)).toBe(0);
  expect(await db.$count(tickets)).toBe(0);
  expect(await db.$count(decisions)).toBe(0);
});

it("imports 1,800 synthetic contacts across batches without duplicating them on replay", async () => {
  const input = JSON.parse(source);
  input.inbox = Array.from({ length: 1800 }, (_, i) => ({ ...input.inbox[0], id: "mail-" + i }));
  const week = ingestInbox(JSON.stringify(input));
  expect(await seedSnapshot(db, week)).toEqual({
    messagesAdded: 1800, ticketsAdded: 13, decisionsAdded: 1800, draftsAdded: 1,
  });
  expect(await seedSnapshot(db, week)).toEqual(unchanged);
  expect(await db.$count(messages)).toBe(1800);
  expect(await db.$count(decisions)).toBe(1800);
}, 30_000);
