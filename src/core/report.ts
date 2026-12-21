import { policyVersion } from "./decide";
import type { InboxSnapshot } from "./ingest";
import { analysisVersion, replay, type Decision } from "./replay";

function counts(keys: string[]) {
  const totals: Record<string, number> = {};
  for (const key of keys) totals[key] = (totals[key] ?? 0) + 1;
  return totals;
}

export function buildReport(snapshot: InboxSnapshot) {
  const decisions = replay(snapshot);
  const candidates = decisions.filter((row) => row.shadow.scheduledCandidate);
  return {
    sourceVersion: snapshot.sourceVersion,
    exportedAt: snapshot.exportedAt.toISOString(),
    analysisMode: "offline",
    policyVersion, analysisVersion,
    deliveryEnabled: false,
    totals: {
      messages: decisions.length,
      routes: counts(decisions.map((row) => row.route)),
      priorities: counts(decisions.map((row) => row.priority)),
      validatedDrafts: decisions.filter((row) => row.validation === "validated").length,
      scheduledCandidates: candidates.length,
      distinctScheduledTickets: new Set(candidates.map((row) => row.matchedTicket)).size,
      eligibleNow: decisions.filter((row) => row.shadow.eligibleNow).length,
      sent: 0,
    },
    decisions,
  };
}

function csvCell(value: string | boolean | null) {
  const text = String(value ?? "");
  const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return /[,"\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

export function reviewCsv(report: ReturnType<typeof buildReport>) {
  const columns = [
    "message_id", "reference", "priority", "owner", "route", "primary_action",
    "scheduled_candidate", "eligible_now", "response_mode", "actions", "reasons",
    "draft", "validation", "blockers", "received_at", "exported_at",
  ];
  const line = (row: Decision) => [
    row.messageId, row.reference, row.priority, row.owner, row.route, row.primaryAction,
    row.shadow.scheduledCandidate, row.shadow.eligibleNow, row.responseMode, row.actions.join("|"),
    row.reasons.join("|"), row.draft?.body ?? "", row.validation, row.shadow.blockers.join("|"),
    row.receivedAt, report.exportedAt,
  ].map(csvCell).join(",");
  return [columns.join(","), ...report.decisions.map(line)].join("\r\n") + "\r\n";
}
