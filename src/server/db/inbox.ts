import { and, asc, eq } from "drizzle-orm";
import { policyVersion } from "../../core/decide";
import { analysisVersion } from "../../core/replay";
import { templateVersion } from "../../core/draft";
import type { Database } from "./connection";
import { decisions, drafts, messages, tickets } from "./schema";

// Public demo scope. Importing another inbox must never publish it automatically.
const sample = "4ce813356bda29bce8187cd764f2aa40e42209c1b5b63e44c99adcf371ee65d8";

export async function readInbox(db: Database) {
  return db.select({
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
    ))
    .orderBy(asc(decisions.priority), asc(messages.receivedAt), asc(decisions.id));
}

export type Mail = Awaited<ReturnType<typeof readInbox>>[number];
