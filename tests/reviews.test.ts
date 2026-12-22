import { demoSource } from "../fixtures/demo";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, afterEach, it, expect } from "vitest";
import { ingestInbox } from "../src/core/ingest";
import { initialSimulation, previewPolicy, reviewMetrics } from "../src/core/operations";
import { baselineLimits } from "../src/core/shadow";
import { reviewState } from "../src/core/review";
import { connectDatabase, type Database } from "../src/server/db/connection";
import { readInbox, type Mail } from "../src/server/db/inbox";
import { seedSnapshot } from "../src/server/db/seed";
import { actions, auditLogs, drafts, reviews, tickets, workspaces } from "../src/server/db/schema";
import { loadReviews, mutate, requestSchema, startSession, type Change } from "../src/server/db/reviews";

const snapshot = ingestInbox(demoSource);
let db: Database;
let rows: Mail[];
let visitor: Awaited<ReturnType<typeof startSession>>;
const mail = (id: string) => rows.find(m => m.id === id)!;
function command(message: string, change: Change, revision = 0) {
  return {
    action: "save" as const, session: visitor.session, operationId: crypto.randomUUID(),
    message, revision, evidenceHash: mail(message).evidenceHash, change,
  };
}
const save = (id: string, change: Change, rev = 0) =>
  mutate(db, visitor.secret, command(id, change, rev));
const approve = { kind: "approved" } as const;
const edit = { kind: "edited_approved", reason: "tone", greeting: "Hello,", closing: "Thank you." } as const;

beforeEach(async () => {
  db = await connectDatabase({ kind: "sqlite", url: "file::memory:" });
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seedSnapshot(db, snapshot);
  rows = await readInbox(db);
  visitor = await startSession(db, undefined, null);
});
afterEach(() => db.$client.close());

it("previews limits on all messages, preserving existing holds and protected routes", () => {
  const baseline = previewPolicy(rows, baselineLimits);
  expect(baseline).toMatchObject({ tickets: 6, eligible: 0, related: 2, stale: 6, escalations: [] });
  expect(baseline.candidates).toHaveLength(7);
  const stricter = previewPolicy(rows, { ...baselineLimits, freshnessMinutes: 60, contactThreshold: 2 });
  expect(stricter.escalations.map(r => r.mail.id)).toEqual(["m22"]);
  expect(stricter.candidates).toHaveLength(6);
  expect(stricter.stale).toBe(6);
  expect(stricter.eligible).toBe(0);
  const disabled = previewPolicy(rows, { ...baselineLimits, scheduledVisits: false });
  expect(disabled).toMatchObject({ candidates: [], eligible: 0, tickets: 0 });
  expect(mail("m11")).toMatchObject({ priority: "P0", owner: "SAFETY", draft: null });
  const verified = { ...mail("m05"), eligible: true, blockers: [] };
  expect(previewPolicy([verified], { ...baselineLimits, freshnessMinutes: 76 }).eligible).toBe(1);
  expect(previewPolicy([verified], { ...baselineLimits, freshnessMinutes: 75 }).eligible).toBe(0);
  expect(previewPolicy([{ ...verified, newer: true }], baselineLimits).eligible).toBe(0);
  expect(previewPolicy([{ ...verified, evidence: [] }], baselineLimits).eligible).toBe(0);
});

it("rejects attempts to relax pilot limits or add verification or delivery switches", () => {
  const input = { action: "simulate", session: visitor.session, operationId: crypto.randomUUID(), revision: 0 };
  expect(requestSchema.safeParse({ ...input, limits: baselineLimits }).success).toBe(true);
  for (const invalid of [{ freshnessMinutes: 121 }, { freshnessMinutes: 0 }, { contactThreshold: 4 },
    { contactThreshold: 1 }, { contactThreshold: 2.5 }, { scheduledVisits: "true" },
    { senderVerified: true }, { send: true }]) {
    expect(requestSchema.safeParse({ ...input, limits: { ...baselineLimits, ...invalid } }).success).toBe(false);
  }
});

it("keeps versioned simulations private, retry-safe and separate from message history", async () => {
  const other = await startSession(db, undefined, null);
  await save("m17", approve);
  const input = { action: "simulate", session: visitor.session, operationId: crypto.randomUUID(),
    revision: 0, limits: { ...baselineLimits, freshnessMinutes: 60 } } as const;
  await expect(mutate(db, other.secret, input)).rejects.toMatchObject({ status: 401 });
  const saved = await mutate(db, visitor.secret, input);
  expect(await mutate(db, visitor.secret, input)).toEqual(saved);
  expect((await loadReviews(db, other.secret)).simulation).toEqual(initialSimulation);
  expect(await loadReviews(db, visitor.secret)).toMatchObject({
    simulation: { ...input.limits, version: 1 }, revision: 2, history: { m17: [{ kind: "approved" }] },
  });
  await expect(mutate(db, visitor.secret, { ...input, operationId: crypto.randomUUID() }))
    .rejects.toMatchObject({ status: 409 });
  await mutate(db, visitor.secret, { ...input, operationId: crypto.randomUUID(), revision: 1, limits: baselineLimits });
  const result = await loadReviews(db, visitor.secret);
  expect(result.simulation).toEqual({ ...baselineLimits, version: 2 });
  expect(Object.keys(result.history)).toEqual(["m17"]);
  expect(result.history.m17).toHaveLength(1);
  expect(await db.select().from(auditLogs)).toHaveLength(3);
  expect(await readInbox(db)).toEqual(rows);
});

it("counts only current draft decisions and retains all correction reasons", async () => {
  await save("m17", approve);
  await save("m17", { kind: "rerouted", reason: "team", owner: "DISPATCH" }, 1);
  await save("m05", edit);
  await save("m09", { kind: "rejected", reason: "fact" });
  await save("m11", { kind: "flagged", reason: "context" });
  const { history } = await loadReviews(db, visitor.secret);
  const metrics = reviewMetrics(rows.map(m => {
    const events = history[m.id] ?? [];
    return { ...m, events, review: reviewState(m, events) };
  }));
  expect(metrics).toMatchObject({ reviewed: 2, drafts: 14, unchanged: 0, edited: 1, rejected: 1, rerouted: 1, flagged: 1 });
  expect(metrics.corrections).toHaveLength(4);
});

it("isolates browser histories, checks token ownership and resets only the current visitor", async () => {
  const b = await startSession(db, undefined, 24);
  expect((await db.select().from(workspaces)).some(w => w.sessionTokenHash === visitor.secret)).toBe(false);
  const input = command("m17", approve);
  await expect(mutate(db, b.secret, input)).rejects.toMatchObject({ status: 401 });
  await expect(mutate(db, undefined, input)).rejects.toMatchObject({ status: 401 });
  await save("m17", approve);
  await mutate(db, b.secret, {
    ...command("m17", { kind: "rejected", reason: "context" }), session: b.session,
  });
  expect((await loadReviews(db, visitor.secret)).history.m17).toMatchObject([{ kind: "approved" }]);
  const reset = { action: "reset", session: visitor.session, revision: 1 } as const;
  await expect(mutate(db, visitor.secret, { ...reset, revision: 0 })).rejects.toMatchObject({ status: 409 });
  await mutate(db, visitor.secret, reset);
  expect((await loadReviews(db, visitor.secret)).history).toEqual({});
  await expect(mutate(db, visitor.secret, input)).rejects.toMatchObject({ status: 401 });
  expect((await loadReviews(db, b.secret)).history.m17).toMatchObject([{ kind: "rejected" }]);
  expect(await readInbox(db)).toEqual(rows);
});

it("rejects expired sessions immediately, then purges only expired rows", async () => {
  await save("m17", approve);
  await db.update(workspaces).set({ createdAt: new Date(1), expiresAt: new Date(2) });
  expect((await loadReviews(db, visitor.secret)).history).toEqual({});
  await expect(save("m05", approve)).rejects.toMatchObject({ status: 401 });
  await startSession(db, undefined, 24);
  expect(await db.select().from(auditLogs)).toHaveLength(0);
  expect(await db.select().from(workspaces)).toHaveLength(1);
});

it("keeps edits and original drafts separate, deduplicates retries and rejects stale updates", async () => {
  const input = command("m17", edit);
  const saved = await mutate(db, visitor.secret, input);
  expect(await mutate(db, visitor.secret, input)).toEqual(saved);
  await expect(mutate(db, visitor.secret, { ...input, change: approve })).rejects.toMatchObject({ status: 409 });
  await expect(save("m17", approve)).rejects.toMatchObject({ status: 409 });
  await expect(save("m17", approve, 1)).rejects.toMatchObject({ status: 422 });
  await seedSnapshot(db, snapshot);
  const events = (await loadReviews(db, visitor.secret)).history.m17;
  expect(events).toMatchObject([{ kind: "edited_approved", reason: "tone", revision: 1,
    editedText: "Hello,\n\n" + mail("m17").draft + "\n\nThank you." }]);
  expect(await db.select().from(reviews)).toHaveLength(1);
  const log = await db.select().from(auditLogs);
  expect(log).toHaveLength(1);
  expect(JSON.stringify(log)).not.toContain(mail("m17").draft);
  expect(await readInbox(db)).toEqual(rows);
});

it("invalidates approvals after ticket changes and refuses the old draft even after refresh", async () => {
  await save("m17", approve);
  const pending = command("m05", approve);
  await db.update(tickets).set({ visitDate: "2030-01-01" });
  rows = await readInbox(db);
  const events = (await loadReviews(db, visitor.secret)).history.m17;
  expect(reviewState(mail("m17"), events).status).toBe("stale");
  await expect(mutate(db, visitor.secret, pending)).rejects.toMatchObject({ status: 409 });
  await expect(save("m05", approve)).rejects.toMatchObject({ status: 409 });
});

it("refuses unsupported wording, personal data, missing reasons and extra fields at the API boundary", () => {
  const input = command("m17", edit);
  expect(requestSchema.safeParse(input).success).toBe(true);
  for (const change of [
    { ...edit, closing: "Your refund is guaranteed." }, { ...edit, greeting: "Contact test@example.com" },
    { kind: "rejected" }, { kind: "rerouted", owner: "NONE", reason: "tone" },
    { ...approve, editedText: "Changed visit date" }, { ...edit, reason: "9876543210" },
  ]) expect(requestSchema.safeParse({ ...input, change }).success).toBe(false);
  expect(requestSchema.safeParse({ ...input, workspaceId: "another" }).success).toBe(false);
});

it("blocks missing, changed, protected and operational drafts, including both duplicate contacts", async () => {
  for (const m of rows.filter(m => !m.draft || m.mode === "DRAFT_REQUIRES_ACTION" || ["m12", "m22"].includes(m.id))) {
    await expect(save(m.id, approve)).rejects.toMatchObject({ status: 422 });
    await expect(save(m.id, edit)).rejects.toMatchObject({ status: 422 });
  }
  await db.update(drafts).set({ body: "Unsupported promise" }).where(eq(drafts.decisionId, mail("m17").decisionId));
  rows = await readInbox(db);
  await expect(save("m17", approve)).rejects.toMatchObject({ status: 409 });
  await expect(mutate(db, visitor.secret, { ...command("m17", approve), message: "private" }))
    .rejects.toMatchObject({ status: 404 });
  expect(await db.select().from(auditLogs)).toHaveLength(0);
});

it("allows six independent routine drafts and one clarification for local review only", async () => {
  const allowed = rows.filter(m => reviewState(m, []).canApprove);
  expect(allowed.map(m => m.id).sort()).toEqual(["m05", "m09", "m10", "m14", "m17", "m19", "m24"]);
  for (const m of allowed) await save(m.id, approve);
  expect(await db.select().from(reviews)).toHaveLength(7);
  expect((await readInbox(db)).some(m => m.eligible)).toBe(false);
});

it("keeps protected ownership fixed and enforces ordered task transitions", async () => {
  for (const id of ["m11", "m08", "m20", "m03"]) {
    await expect(save(id, { kind: "rerouted", reason: "team", owner: "SUPPORT" })).rejects.toMatchObject({ status: 422 });
  }
  const task = "ESCALATE_SAFETY";
  await expect(save("m11", { kind: "reviewed", task })).rejects.toMatchObject({ status: 422 });
  await expect(save("m11", { kind: "in_progress", task: "REVIEW_DRAFT" })).rejects.toMatchObject({ status: 422 });
  await save("m11", { kind: "flagged", reason: "context" });
  await save("m11", { kind: "in_progress", task }, 1);
  await save("m11", { kind: "reviewed", task }, 2);
  expect(await db.select().from(actions)).toMatchObject([{ state: "reviewed", owner: "SAFETY", revision: 3 }]);
  expect((await loadReviews(db, visitor.secret)).history.m11).toHaveLength(3);
  await expect(save("m11", approve, 3)).rejects.toMatchObject({ status: 422 });
  await save("m13", { kind: "in_progress", task: "REVIEW_CANCELLATION" });
  await save("m13", { kind: "reviewed", task: "REVIEW_CANCELLATION" }, 1);
  await expect(save("m13", approve, 2)).rejects.toMatchObject({ status: 422 });
});

it("reroutes into a pending manual task and records the former owner and correction reason", async () => {
  await save("m17", { kind: "rerouted", owner: "DISPATCH", reason: "team" });
  const events = (await loadReviews(db, visitor.secret)).history.m17;
  expect(events).toMatchObject([{ previousOwner: "SUPPORT", owner: "DISPATCH", reason: "team", task: "REVIEW_CONTEXT" }]);
  expect(await db.select().from(actions)).toMatchObject([{ state: "pending", owner: "DISPATCH" }]);
  await expect(save("m17", approve, 1)).rejects.toMatchObject({ status: 422 });
});

it("rolls back review and task writes if the audit insert fails", async () => {
  await db.$client.execute("CREATE TRIGGER fail_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'offline'); END");
  await expect(save("m17", { kind: "rerouted", owner: "DISPATCH", reason: "team" })).rejects.toThrow();
  expect(await db.select().from(reviews)).toHaveLength(0);
  expect(await db.select().from(actions)).toHaveLength(0);
  expect((await loadReviews(db, visitor.secret)).revision).toBe(0);
});
