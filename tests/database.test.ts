import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach, beforeEach, expect, it } from "vitest";
import { connectDatabase, verifyForeignKeys, type Database } from "../src/server/db/connection";
import {
  actions, auditLogs, decisions, drafts, messages, reviews, tickets, workspaces,
} from "../src/server/db/schema";

let db: Database;
const migrations = { migrationsFolder: "./drizzle" };
const sourceVersion = "sample-v1";
const message = {
  sourceVersion,
  messageId: "m17",
  receivedAt: new Date("2026-12-11T13:10:00+05:30"),
  maskedSubject: "Visit",
  maskedBody: "SR-81017",
  redactionTypes: [],
};
const decision = {
  sourceVersion,
  messageId: message.messageId,
  policyVersion: "v1",
  analysisVersion: "offline-v1",
  analysisOutcome: "offline",
  reference: "SR-81017",
  matchedTicket: "SR-81017",
  priority: "P3",
  route: "READY",
  owner: "SUPPORT",
  responseMode: "DRAFT_READY",
  primaryAction: "REVIEW_DRAFT",
  actions: ["REVIEW_DRAFT"],
  intents: ["STATUS"],
  reasons: ["FUTURE_VISIT"],
  risks: [],
  evidence: [],
  scheduledCandidate: true,
  eligibleNow: false,
  blockers: ["UNVERIFIED_IDENTITY"],
} satisfies typeof decisions.$inferInsert;

beforeEach(async () => {
  db = await connectDatabase({ kind: "sqlite", url: "file::memory:" });
  await migrate(db, migrations);
  await verifyForeignKeys(db.$client);
  await db.insert(messages).values(message);
  await db.insert(tickets).values({
    sourceVersion, reference: "SR-81017", product: "Washing machine", status: "scheduled",
    exportedAt: new Date("2026-12-11T07:00:00+05:30"),
    visitDate: "2026-12-12", slot: "14:00-17:00",
  });
});

afterEach(() => db.$client.close());

it("reapplies migrations without losing data and deduplicates each evaluation", async () => {
  await db.insert(decisions).values(decision);
  await migrate(db, migrations);
  await db.insert(messages).values(message).onConflictDoNothing();
  await db.insert(decisions).values(decision).onConflictDoNothing();
  await db.insert(decisions).values({ ...decision, policyVersion: "v2" });
  expect(await db.select().from(messages)).toEqual([message]);
  expect(await db.select().from(decisions)).toHaveLength(2);
  expect((await db.$client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
});

it.each(["SR-8101", "SR-81999"])("keeps %s as an unmatched reference", async (reference) => {
  const unmatched = {
    ...decision, reference, matchedTicket: null, scheduledCandidate: false,
    route: reference === "SR-8101" ? "CLARIFY" : "LOOKUP",
    responseMode: reference === "SR-8101" ? "CLARIFICATION" : "HUMAN_ONLY",
  } satisfies typeof decisions.$inferInsert;
  await expect(db.insert(decisions).values({ ...unmatched, matchedTicket: reference }).run())
    .rejects.toMatchObject({ cause: { message: expect.stringMatching(/FOREIGN KEY/) } });
  await expect(db.insert(decisions).values({ ...unmatched, matchedTicket: "SR-81017" }).run())
    .rejects.toMatchObject({ cause: { message: expect.stringMatching(/decision_match/) } });
  await db.insert(decisions).values(unmatched);
  expect(await db.select().from(decisions)).toMatchObject([{ reference, matchedTicket: null }]);
});

it("rejects shadow eligibility while a blocker remains", async () => {
  await expect(db.insert(decisions).values({ ...decision, eligibleNow: true }).run())
    .rejects.toMatchObject({ cause: { message: expect.stringMatching(/decision_shadow/) } });
});

it("isolates workspace histories and deletes only the selected workspace's changes", async () => {
  const [{ id: decisionId }] = await db.insert(decisions).values(decision).returning();
  await db.insert(drafts).values({
    decisionId, templateVersion: "v1", language: "ENGLISH",
    body: "Original", validated: true, validationIssues: [],
  });
  await db.insert(workspaces).values([
    { id: "a", sourceVersion, sessionTokenHash: "hash-a" },
    { id: "b", sourceVersion, sessionTokenHash: "hash-b" },
    { id: "c", sourceVersion: "sample-v2", sessionTokenHash: "hash-c" },
  ]);
  const target = { sourceVersion, decisionId, workspaceId: "a", revision: 1 };
  const approval = { ...target, result: "approved" } as const;
  for (const version of [sourceVersion, "sample-v2"]) {
    await expect(db.insert(reviews).values({
      ...approval, sourceVersion: version, workspaceId: "c",
    }).run()).rejects.toMatchObject({ cause: { message: expect.stringMatching(/FOREIGN KEY/) } });
  }

  await db.insert(reviews).values([
    approval,
    { ...approval, revision: 2, result: "edited_approved", editedText: "Edited", feedback: "Tone" },
    { ...approval, workspaceId: "b", result: "rejected", feedback: "Recheck" },
  ]);
  await db.insert(actions).values({
    ...target, taskType: "REVIEW_DRAFT", owner: "SUPPORT", state: "reviewed",
  });
  const event = { ...target, operationId: "op1", eventType: "review" };
  await db.insert(auditLogs).values(event);
  // A retried operation must roll back its changes if the event is already recorded.
  await expect(db.transaction(async (tx) => {
    await tx.insert(reviews).values({ ...approval, revision: 3 });
    await tx.insert(auditLogs).values(event);
  })).rejects.toMatchObject({ cause: { message: expect.stringMatching(/UNIQUE/) } });

  expect(await db.select().from(reviews)).toHaveLength(3);
  await db.delete(workspaces).where(eq(workspaces.id, "a"));
  expect(await db.select().from(reviews)).toMatchObject([{ workspaceId: "b", result: "rejected" }]);
  expect(await db.select().from(actions)).toEqual([]);
  expect(await db.select().from(auditLogs)).toEqual([]);
  expect(await db.select().from(drafts)).toMatchObject([{ body: "Original" }]);
});
