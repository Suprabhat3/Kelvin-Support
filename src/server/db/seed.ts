import type { InboxSnapshot } from "../../core/ingest";
import { replay } from "../../core/replay";
import type { Database } from "./connection";
import { decisions, drafts, messages, tickets } from "./schema";

// Keep each INSERT below 999 SQL parameters even for a week's worth of mail.
const chunkSize = 100;

export async function seedSnapshot(db: Database, snapshot: InboxSnapshot) {
  const { sourceVersion } = snapshot;
  // Complete evaluation before holding a database write transaction.
  const results = replay(snapshot);
  const byMessage = new Map(results.map((row) => [row.messageId, row]));
  return db.transaction(async (tx) => {
    let messagesAdded = 0;
    let ticketsAdded = 0;
    for (let i = 0; i < snapshot.messages.length; i += chunkSize) {
      const rows = snapshot.messages.slice(i, i + chunkSize).map((message) => ({
        sourceVersion,
        messageId: message.messageId,
        receivedAt: message.receivedAt,
        maskedSubject: message.maskedSubject,
        maskedBody: message.maskedBody,
        redactionTypes: message.redactionTypes,
      }));
      const result = await tx.insert(messages).values(rows).onConflictDoNothing().run();
      messagesAdded += result.rowsAffected;
    }
    for (let i = 0; i < snapshot.tickets.length; i += chunkSize) {
      const rows = snapshot.tickets.slice(i, i + chunkSize).map((ticket) => ({
        sourceVersion, ...ticket,
      }));
      const result = await tx.insert(tickets).values(rows).onConflictDoNothing().run();
      ticketsAdded += result.rowsAffected;
    }
    let decisionsAdded = 0;
    let draftsAdded = 0;
    // The wider decisions table needs smaller batches. Only insert originals
    // for newly created decisions, preserving all previous evaluation versions.
    const batchSize = 40;
    for (let i = 0; i < results.length; i += batchSize) {
      const rows = results.slice(i, i + batchSize).map((row) => ({
        sourceVersion, messageId: row.messageId, policyVersion: row.policyVersion,
        analysisVersion: row.analysisVersion, analysisOutcome: row.analysisOutcome,
        reference: row.reference, matchedTicket: row.matchedTicket, contactNumber: row.contactNumber,
        priority: row.priority, owner: row.owner, route: row.route, responseMode: row.responseMode,
        intents: row.intents, risks: row.risks, reasons: row.reasons, evidence: row.evidence,
        primaryAction: row.primaryAction, actions: row.actions, ...row.shadow,
      }));
      const inserted = await tx.insert(decisions).values(rows).onConflictDoNothing()
        .returning({ id: decisions.id, messageId: decisions.messageId });
      decisionsAdded += inserted.length;
      const originals = inserted.flatMap(({ id, messageId }) => {
        const draft = byMessage.get(messageId)?.draft;
        return draft ? [{ decisionId: id, ...draft, validated: true, validationIssues: [] }] : [];
      });
      if (originals.length) {
        const result = await tx.insert(drafts).values(originals).run();
        draftsAdded += result.rowsAffected;
      }
    }
    return { messagesAdded, ticketsAdded, decisionsAdded, draftsAdded };
  });
}
