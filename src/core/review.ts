import type { Mail } from "../server/db/inbox";

export const correctionReasons = {
  ticket: "Wrong ticket", intent: "Wrong intent", fact: "Incorrect fact",
  unsafe: "Unsafe wording", language: "Language", tone: "Tone",
  context: "Missing context", team: "Wrong team", duplicate: "Duplicate contact",
};
export const destinations = [
  "SUPPORT", "DISPATCH", "ESCALATIONS", "FIELD_OPS", "SAFETY",
  "WARRANTY", "REFUNDS", "INSTALLATION", "FINANCE",
] as const satisfies readonly Mail["owner"][];
export const greetings = ["", "Hello,", "Namaste,"] as const;
export const closings = ["", "Thank you.", "Regards,\nKelvin Support", "Dhanyavaad."] as const;

export function composeReply(body: string, greeting: string, closing: string) {
  return [greeting, body, closing].filter(Boolean).join("\n\n");
}

export const statuses = {
  pending: "Pending", approved: "Approved", edited_approved: "Edited & approved",
  rejected: "Rejected", rerouted: "Rerouted", flagged: "Flagged", stale: "Recheck needed",
  in_progress: "In progress", reviewed: "Reviewed",
};

export type EventKind = Exclude<keyof typeof statuses, "pending" | "stale">;
export type ReviewEvent = {
  kind: EventKind;
  revision: number;
  at: number;
  task?: string;
  reason?: keyof typeof correctionReasons;
  owner: Mail["owner"];
  previousOwner: Mail["owner"];
  policy: string;
  editedText: string | null;
  evidenceHash: string;
};
export type ReviewHistory = Record<string, ReviewEvent[]>;

export function reviewState(mail: Mail, events: ReviewEvent[]) {
  const last = events.at(-1);
  const routing = events.findLast(e => e.kind === "rerouted");
  const owner = routing?.owner ?? mail.owner;
  const protectedRoute = mail.route === "HUMAN" || mail.priority === "P0" ||
    mail.priority === "P1" || mail.actions.includes("VERIFY_DOCUMENTS") ||
    ["SAFETY", "ESCALATIONS", "FIELD_OPS"].includes(owner);
  const decision = events.findLast(e =>
    ["approved", "edited_approved", "rejected", "rerouted"].includes(e.kind));
  const stale = !!decision && ["approved", "edited_approved"].includes(decision.kind) &&
    decision.evidenceHash !== mail.evidenceHash;
  const pendingDraft = !!mail.draft && !decision && !["HUMAN_ONLY", "SUPPRESS"].includes(mail.mode);
  let hold = "";
  if (mail.newer) hold = "A newer message needs review.";
  else if (mail.mode === "DRAFT_REQUIRES_ACTION") hold = "An external check is required.";
  else if (mail.blockers.includes("RELATED_CONTACT")) hold = "Verify the related contact first.";
  else if (protectedRoute || !["DRAFT_READY", "CLARIFICATION"].includes(mail.mode))
    hold = "Specialist review is required.";

  const types = routing ? [routing.task!, ...mail.actions.slice(1)] :
    mail.actions.filter(a => !["REVIEW_DRAFT", "REQUEST_REFERENCE"].includes(a));
  const tasks = [...new Set(types)].map(type => {
    const event = events.findLast(e => e.task === type &&
      (!routing || e.revision > routing.revision) && ["in_progress", "reviewed"].includes(e.kind));
    const state = event?.kind === "reviewed" ? "reviewed" : event ? "in_progress" : "pending";
    return { type, state };
  });
  const complete = tasks.length > 0 && tasks.every(t => t.state === "reviewed");
  const status: keyof typeof statuses = stale ? "stale" : last?.kind === "reviewed" && !complete
    ? "in_progress" : last?.kind ?? "pending";
  return {
    status, tasks, owner, protectedRoute, pendingDraft, hold, stale,
    revision: last?.revision ?? 0, decision,
    canApprove: pendingDraft && !hold,
    canFlag: protectedRoute && !events.some(e => e.kind === "flagged"),
  };
}

export type ReviewedMail = Mail & { review: ReturnType<typeof reviewState>; events: ReviewEvent[] };
