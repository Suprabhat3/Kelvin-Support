import type { Mail } from "../server/db/inbox";
import type { ReviewedMail } from "./review";
import { baselineLimits } from "./shadow";

export type Limits = {
  freshnessMinutes: number;
  contactThreshold: number;
  scheduledVisits: boolean;
};
export type Simulation = Limits & { version: number };
export const initialSimulation: Simulation = { ...baselineLimits, version: 0 };

function calculation(mail: Mail, field: string) {
  const value = mail.evidence.find(e => e.source === "calculation" && e.field === field)?.value;
  return value?.trim() ? Number(value) : NaN;
}

// A preview can only remove candidates or add holds. Never synthesize missing verification.
export function previewPolicy(inbox: Mail[], limits: Limits) {
  const rows = inbox.map(mail => {
    const age = calculation(mail, "snapshotAgeMinutes");
    const contact = calculation(mail, "contactNumber");
    const escalate = contact >= limits.contactThreshold && contact < baselineLimits.contactThreshold
      && mail.priority !== "P0" && mail.priority !== "P1" && mail.route !== "HUMAN"
      && !mail.actions.includes("VERIFY_DOCUMENTS");
    const included = mail.candidate && limits.scheduledVisits && !escalate;
    const stale = age > limits.freshnessMinutes || mail.blockers.includes("STALE_SNAPSHOT");
    const related = mail.newer || contact > 1 || mail.blockers.includes("RELATED_CONTACT");
    const eligible = included && mail.eligible && !mail.blockers.length && !stale && !related
      && Number.isFinite(age) && age >= 0 && contact === 1 && !!mail.draft;
    return { mail, age, contact, escalate, included, stale, related, eligible };
  });
  const visits = rows.filter(r => r.mail.candidate);
  const candidates = visits.filter(r => r.included);
  return {
    visits, candidates,
    tickets: new Set(candidates.map(r => r.mail.ticket?.reference).filter(Boolean)).size,
    escalations: rows.filter(r => r.escalate),
    eligible: candidates.filter(r => r.eligible).length,
    stale: candidates.filter(r => r.stale).length,
    related: candidates.filter(r => r.related).length,
  };
}

export function reviewMetrics(inbox: ReviewedMail[]) {
  const drafts = inbox.filter(m => m.draft);
  const decisions = drafts.filter(m => !m.review.stale &&
    ["approved", "edited_approved", "rejected"].includes(m.review.decision?.kind ?? ""));
  const tasks = inbox.flatMap(m => m.review.tasks);
  const corrections = inbox.flatMap(m => m.events.flatMap(e => e.reason
    ? [{ id: m.id, reason: e.reason, at: e.at, revision: e.revision, kind: e.kind }] : []))
    .sort((a, b) => b.at - a.at);
  return {
    drafts: drafts.length, reviewed: decisions.length,
    unchanged: decisions.filter(m => m.review.decision?.kind === "approved").length,
    edited: decisions.filter(m => m.review.decision?.kind === "edited_approved").length,
    rejected: decisions.filter(m => m.review.decision?.kind === "rejected").length,
    rerouted: inbox.filter(m => m.review.decision?.kind === "rerouted").length,
    flagged: inbox.filter(m => m.events.some(e => e.kind === "flagged")).length,
    completed: tasks.filter(t => t.state === "reviewed").length,
    tasks: tasks.length, corrections,
  };
}
