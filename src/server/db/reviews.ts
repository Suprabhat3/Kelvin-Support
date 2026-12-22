import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { policyVersion } from "../../core/decide";
import { renderTemplate } from "../../core/draft";
import { analysisVersion } from "../../core/replay";
import { initialSimulation } from "../../core/operations";
import { baselineLimits } from "../../core/shadow";
import {
  closings, composeReply, correctionReasons, destinations, greetings, reviewState,
  type EventKind, type ReviewEvent, type ReviewHistory,
} from "../../core/review";
import type { Database } from "./connection";
import { readInbox, sample, type Mail } from "./inbox";
import { actions, auditLogs, decisions, reviews, workspaces } from "./schema";

type Reader = Pick<Database, "select">;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const reason = z.enum(Object.keys(correctionReasons) as (keyof typeof correctionReasons)[]);
const task = z.string().regex(/^[A-Z_]{1,60}$/);
const revision = z.int().nonnegative();
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const change = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("approved") }),
  z.strictObject({ kind: z.literal("edited_approved"), reason, greeting: z.enum(greetings), closing: z.enum(closings) }),
  z.strictObject({ kind: z.literal("rejected"), reason }),
  z.strictObject({ kind: z.literal("rerouted"), reason, owner: z.enum(destinations) }),
  z.strictObject({ kind: z.literal("flagged"), reason }),
  z.strictObject({ kind: z.literal("in_progress"), task }),
  z.strictObject({ kind: z.literal("reviewed"), task }),
]);
export const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start") }),
  z.strictObject({ action: z.literal("reset"), session: digest, revision }),
  z.strictObject({
    action: z.literal("simulate"), session: digest, operationId: z.uuid(), revision,
    limits: z.strictObject({
      scheduledVisits: z.boolean(),
      freshnessMinutes: z.int().min(1).max(baselineLimits.freshnessMinutes),
      contactThreshold: z.int().min(2).max(baselineLimits.contactThreshold),
    }),
  }),
  z.strictObject({
    action: z.literal("save"), session: digest, operationId: z.uuid(),
    message: z.string().max(128), revision, evidenceHash: digest, change,
  }),
]);
export type Change = z.infer<typeof change>;
export type ReviewRequest = z.infer<typeof requestSchema>;
export class ReviewError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function conflict(): never {
  throw new ReviewError(409, "This review changed in another tab or the evidence changed. Reload before continuing.");
}
function forbidden(): never {
  throw new ReviewError(422, "This change is unavailable for the current decision. Check the draft, team and required tasks.");
}

async function active(db: Reader, token?: string) {
  if (!token) return;
  const [workspace] = await db.select().from(workspaces).where(and(
    eq(workspaces.sessionTokenHash, hash(token)), eq(workspaces.sourceVersion, sample),
    or(isNull(workspaces.expiresAt), gt(workspaces.expiresAt, new Date())),
  ));
  return workspace;
}

export async function cleanupExpired(db: Database, now = new Date()) {
  const result = await db.delete(workspaces).where(and(
    eq(workspaces.sourceVersion, sample), lte(workspaces.expiresAt, now),
  ));
  return result.rowsAffected;
}

export async function startSession(db: Database, token: string | undefined, ttlHours: number | null) {
  const existing = await active(db, token);
  if (existing) return { session: hash(existing.id) };
  const secret = randomBytes(32).toString("hex");
  const expiresAt = ttlHours === null ? null : new Date(Date.now() + ttlHours * 3600000);
  if (expiresAt) await cleanupExpired(db);
  const [row] = await db.insert(workspaces).values({
    sessionTokenHash: hash(secret), sourceVersion: sample, expiresAt,
  }).returning({ id: workspaces.id });
  return { session: hash(row.id), secret };
}

// Reviews contain the edited text. Audit metadata holds only codes, versions and hashes.
async function history(db: Reader, workspaceId: string, id?: number) {
  const records = await db.select({
    message: decisions.messageId, kind: auditLogs.eventType, revision: auditLogs.revision,
    at: auditLogs.createdAt, meta: auditLogs.metadata, editedText: reviews.editedText,
  }).from(auditLogs).innerJoin(decisions, eq(decisions.id, auditLogs.decisionId))
    .leftJoin(reviews, and(eq(reviews.workspaceId, auditLogs.workspaceId),
      eq(reviews.decisionId, auditLogs.decisionId), eq(reviews.revision, auditLogs.revision)))
    .where(and(eq(auditLogs.workspaceId, workspaceId), eq(auditLogs.sourceVersion, sample),
      eq(decisions.policyVersion, policyVersion), eq(decisions.analysisVersion, analysisVersion),
      id === undefined ? undefined : eq(auditLogs.decisionId, id)))
    .orderBy(asc(auditLogs.revision));
  const result: ReviewHistory = {};
  for (const { message, kind, at, revision, meta, editedText } of records) {
    if (!meta?.owner || !meta.previousOwner || !meta.policyVersion || !meta.evidenceHash) continue;
    (result[message] ??= []).push({
      kind: kind as EventKind, at: at.getTime(), revision, editedText,
      owner: meta.owner, previousOwner: meta.previousOwner, policy: meta.policyVersion,
      evidenceHash: meta.evidenceHash, reason: meta.reasonCode as ReviewEvent["reason"], task: meta.taskType,
    });
  }
  return result;
}

export async function loadReviews(db: Database, token?: string) {
  const workspace = await active(db, token);
  return {
    session: workspace ? hash(workspace.id) : null,
    revision: workspace?.revision ?? 0,
    simulation: workspace?.simulation ?? initialSimulation,
    history: workspace ? await history(db, workspace.id) : {} as ReviewHistory,
  };
}

// Compare the original against the live joined fields, even on a fresh page load.
function checkTemplate(mail: Mail) {
  const { ticket, reference, action, language } = mail;
  if (!language) forbidden();
  if (mail.mode === "CLARIFICATION" && action === "REQUEST_REFERENCE" && !ticket) {
    if (mail.draft !== renderTemplate({ ticket: null, kind: "malformed", reference }, null, action, language)) forbidden();
    return;
  }
  if (!ticket || action !== "REVIEW_DRAFT" || mail.route !== "READY") forbidden();
  const facts: Record<string, string | null> = {
    status: ticket.status, product: ticket.product, slot: ticket.slot, visitDate: ticket.visit,
  };
  const original = mail.evidence.filter(e => e.source === "ticket");
  if (Object.entries(facts).some(([key, value]) =>
    (original.find(e => e.field === key)?.value ?? null) !== value) ||
    !original.length || original.some(e => e.timestamp !== ticket.exported.toISOString())) conflict();
  const expected = renderTemplate({
    kind: "matched", reference,
    ticket: { ...ticket, visitDate: ticket.visit, exportedAt: ticket.exported },
  }, "future", action, language);
  if (mail.draft !== expected) conflict();
}

export async function mutate(db: Database, token: string | undefined, input: Exclude<ReviewRequest, {action: "start"}>) {
  return db.transaction(async tx => {
    const workspace = await active(tx, token);
    if (!workspace || hash(workspace.id) !== input.session) {
      throw new ReviewError(401, "This demo session has expired or was reset. Reload to start again.");
    }
    const workspaceId = workspace.id;
    const current = and(eq(workspaces.id, workspaceId), eq(workspaces.revision, workspace.revision));
    if (input.action === "reset") {
      if (workspace.revision !== input.revision) conflict();
      if (!(await tx.delete(workspaces).where(current)).rowsAffected) conflict();
      return { reset: true };
    }

    const requestHash = hash(JSON.stringify(input));
    const [prior] = await tx.select({ meta: auditLogs.metadata }).from(auditLogs)
      .where(and(eq(auditLogs.workspaceId, workspaceId), eq(auditLogs.operationId, input.operationId)));
    if (prior && prior.meta?.requestHash !== requestHash) conflict();

    if (input.action === "simulate") {
      const previous = workspace.simulation ?? initialSimulation;
      if (prior) {
        if (previous.version !== prior.meta?.simulationVersion) conflict();
        return { simulation: previous };
      }
      if (input.revision !== previous.version) conflict();
      if (previous.version >= 100) throw new ReviewError(429, "Preview limit reached for this demo.");
      const simulation = { ...input.limits, version: previous.version + 1 };
      const update = await tx.update(workspaces).set({ simulation, revision: workspace.revision + 1 }).where(current);
      if (!update.rowsAffected) conflict();
      await tx.insert(auditLogs).values({
        workspaceId, sourceVersion: sample, eventType: "simulation", operationId: input.operationId,
        revision: simulation.version, metadata: { policyVersion, simulationVersion: simulation.version, requestHash, limits: input.limits },
      });
      return { simulation };
    }

    const [mail] = await readInbox(tx, input.message);
    if (!mail) throw new ReviewError(404, "Message unavailable.");
    if (input.evidenceHash !== mail.evidenceHash) conflict();
    const decisionId = mail.decisionId;
    const events = (await history(tx, workspaceId, decisionId))[mail.id] ?? [];
    const state = reviewState(mail, events);
    if (prior) {
      return { events, revision: workspace.revision };
    }
    if (state.revision !== input.revision) conflict();
    if (events.length >= 100) throw new ReviewError(429, "Review limit reached for this demo message.");
    const change = input.change;
    const kind = change.kind;
    const reasonCode = "reason" in change ? change.reason : undefined;
    const owner = change.kind === "rerouted" ? change.owner : state.owner;
    const target = { workspaceId, sourceVersion: sample, decisionId, revision: state.revision + 1 };
    const createdAt = new Date();
    let taskType: string | undefined;
    let editedText: string | null = null;

    if (change.kind === "flagged") {
      if (!state.canFlag) forbidden();
    } else if (change.kind === "in_progress" || change.kind === "reviewed") {
      const task = state.tasks.find(t => t.type === change.task);
      if (!task || task.state !== (change.kind === "in_progress" ? "pending" : "in_progress")) forbidden();
      taskType = change.task;
    } else {
      if (change.kind === "rerouted") {
        if (state.protectedRoute || owner === state.owner) forbidden();
        taskType = ["READY", "CLARIFY", "SUPPRESS"].includes(mail.route) ? "REVIEW_CONTEXT" : mail.action;
      } else if (change.kind === "rejected") {
        if (!state.pendingDraft) forbidden();
      } else {
        if (!state.canApprove || !mail.draft) forbidden();
        checkTemplate(mail);
        if (change.kind === "edited_approved") {
          if (!change.greeting && !change.closing) forbidden();
          if (change.greeting && mail.draft.startsWith("Namaste,")) forbidden();
          editedText = composeReply(mail.draft, change.greeting, change.closing);
        }
      }
      await tx.insert(reviews).values({
        ...target, createdAt, result: change.kind, editedText, feedback: reasonCode,
        correctedOwner: change.kind === "rerouted" ? owner : null, correctedAction: taskType,
      });
    }

    if (taskType) {
      const state = kind === "rerouted" ? "pending" : kind === "reviewed" ? "reviewed" : "in_progress";
      await tx.insert(actions).values({ ...target, taskType, owner, state })
        .onConflictDoUpdate({
          target: [actions.workspaceId, actions.decisionId, actions.taskType],
          set: { owner, state, revision: target.revision },
        });
    }
    const event = {
      kind, at: createdAt.getTime(), revision: target.revision, editedText, task: taskType,
      previousOwner: state.owner, owner, reason: reasonCode, policy: policyVersion, evidenceHash: mail.evidenceHash,
    };
    await tx.insert(auditLogs).values({
      ...target, operationId: input.operationId, eventType: kind, createdAt,
      metadata: { taskType, reasonCode, owner, previousOwner: state.owner, policyVersion,
        evidenceHash: mail.evidenceHash, requestHash },
    });
    const update = await tx.update(workspaces).set({ revision: sql`${workspaces.revision} + 1` }).where(current);
    if (!update.rowsAffected) conflict();
    return { events: [...events, event], revision: workspace.revision + 1 };
  });
}
