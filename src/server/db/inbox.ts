import { createHash } from "node:crypto";
import { and, asc, eq, exists, gt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { policyVersion } from "../../core/decide";
import { analysisVersion } from "../../core/replay";
import { templateVersion } from "../../core/draft";
import { clientVersion, demoVersion, localClient } from "../sample";
import type { Database } from "./connection";
import { decisions, drafts, messages, tickets } from "./schema";

// Public demo scope. Importing another inbox must never publish it automatically.
export const sample = localClient(process.env) ? clientVersion : demoVersion;
export const reviewCookie = sample === clientVersion ? "kelvin-review" : "kelvin-demo-review";

export async function readInbox(db: Pick<Database, "select">, messageId?: string) {
  // A save reads only its target, while still checking for later contacts
  // on the exact ticket within this evaluation.
  const other = alias(decisions, "other");
  const contact = alias(messages, "contact");
  const laterContact = db.select({ one: sql`1` }).from(other)
    .innerJoin(contact, and(eq(contact.sourceVersion, other.sourceVersion), eq(contact.messageId, other.messageId)))
    .where(and(
      eq(other.sourceVersion, decisions.sourceVersion), eq(other.policyVersion, decisions.policyVersion),
      eq(other.analysisVersion, decisions.analysisVersion), eq(other.reference, decisions.matchedTicket),
      eq(other.matchedTicket, decisions.matchedTicket), gt(contact.receivedAt, messages.receivedAt),
    ));
  const rows = await db.select({
    newer: exists(laterContact).mapWith(Boolean),
    decisionId: decisions.id,
    id: messages.messageId,
    received: messages.receivedAt,
    subject: messages.maskedSubject,
    body: messages.maskedBody,
    redactions: messages.redactionTypes,
    reference: decisions.reference,
    priority: decisions.priority,
    owner: decisions.owner,
    route: decisions.route,
    mode: decisions.responseMode,
    action: decisions.primaryAction,
    actions: decisions.actions,
    reasons: decisions.reasons,
    evidence: decisions.evidence,
    blockers: decisions.blockers,
    candidate: decisions.scheduledCandidate,
    eligible: decisions.eligibleNow,
    ticket: {
      reference: tickets.reference,
      product: tickets.product,
      status: tickets.status,
      visit: tickets.visitDate,
      slot: tickets.slot,
      exported: tickets.exportedAt,
    },
    draft: drafts.body,
    language: drafts.language,
  }).from(decisions)
    .innerJoin(messages, and(
      eq(messages.sourceVersion, decisions.sourceVersion),
      eq(messages.messageId, decisions.messageId),
    ))
    .leftJoin(tickets, and(
      eq(tickets.sourceVersion, decisions.sourceVersion),
      eq(tickets.reference, decisions.matchedTicket),
    ))
    .leftJoin(drafts, and(
      eq(drafts.decisionId, decisions.id),
      eq(drafts.templateVersion, templateVersion),
      eq(drafts.validated, true),
      eq(drafts.validationIssues, []),
    ))
    .where(and(
      eq(decisions.sourceVersion, sample),
      eq(decisions.policyVersion, policyVersion),
      eq(decisions.analysisVersion, analysisVersion),
      messageId === undefined ? undefined : eq(decisions.messageId, messageId),
    ))
    .orderBy(asc(decisions.priority), asc(messages.receivedAt), asc(decisions.id));

  return rows.map(({ newer, ...row }) => {
    const evidenceHash = createHash("sha256")
      .update(JSON.stringify([sample, policyVersion, analysisVersion, row, newer])).digest("hex");
    return { ...row, newer, evidenceHash };
  });
}

export type Mail = Awaited<ReturnType<typeof readInbox>>[number];
