import type { Analysis, Evidence } from "./analyse";
import type { MessageContext } from "./context";
import { baselineLimits } from "./shadow";

export const policyVersion = "kelvin-v1";
type Priority = "P0" | "P1" | "P2" | "P3" | "P4";
type Owner = "SUPPORT" | "DISPATCH" | "ESCALATIONS" | "FIELD_OPS" | "SAFETY"
  | "WARRANTY" | "REFUNDS" | "INSTALLATION" | "FINANCE" | "NONE";
type Route = "READY" | "HUMAN" | "ACTION" | "TEAM" | "LOOKUP" | "CLARIFY" | "SUPPRESS";
type ResponseMode = "DRAFT_READY" | "DRAFT_REQUIRES_ACTION" | "CLARIFICATION" | "HUMAN_ONLY" | "SUPPRESS";
type Action = "ESCALATE_SAFETY" | "INVESTIGATE_CONDUCT" | "REVIEW_REPAIR" | "VERIFY_DOCUMENTS"
  | "REVIEW_DISPATCH" | "REVIEW_CANCELLATION" | "LOOKUP_REFUND" | "REVIEW_INVOICE"
  | "CHECK_BOOKING_POLICY" | "NO_ACTION" | "REQUEST_REFERENCE" | "VERIFY_TICKET"
  | "ALLOCATE_TECH" | "REVIEW_DRAFT" | "REVIEW_CONTEXT" | "REQUEST_CALLBACK";

function outcome(priority: Priority, owner: Owner, route: Route, primaryAction: Action, reason: string) {
  return { priority, owner, route, primaryAction, reason };
}

function responseMode({ route, owner }: { route: Route; owner: Owner }): ResponseMode {
  if (route === "READY") return "DRAFT_READY";
  if (route === "CLARIFY") return "CLARIFICATION";
  if (route === "SUPPRESS") return "SUPPRESS";
  if ((route === "ACTION" && owner !== "WARRANTY") || (route === "TEAM" && owner === "REFUNDS")) {
    return "DRAFT_REQUIRES_ACTION";
  }
  return "HUMAN_ONLY";
}

function contextEvidence(ctx: MessageContext): Evidence[] {
  const { message, match, snapshotAgeMinutes, visitWindow, contactNumber } = ctx;
  const timestamp = message.receivedAt.toISOString();
  const evidence: Evidence[] = [];
  for (const [field, value] of Object.entries({
    reference: match.reference, referenceState: match.kind, snapshotAgeMinutes, visitWindow, contactNumber,
  })) {
    if (value != null) evidence.push({ source: "calculation", field, value: String(value), timestamp });
  }
  if (match.ticket) {
    const { status, visitDate, slot, product, exportedAt } = match.ticket;
    for (const [field, value] of Object.entries({ status, visitDate, slot, product })) {
      if (value) evidence.push({ source: "ticket", field, value, timestamp: exportedAt.toISOString() });
    }
  }
  return evidence;
}

export function decide(ctx: MessageContext, analysis: Analysis) {
  const { match, contactNumber, visitWindow, message } = ctx;
  const { risks, intents, warranty } = analysis;
  const has = (intent: Analysis["intents"][number]) => intents.includes(intent);
  const flag = (risk: Analysis["risks"][number]) => risks.includes(risk);
  const status = match.ticket?.status;
  const contacts = contactNumber ?? 0;
  const sameDay = visitWindow === "before" || visitWindow === "during" || visitWindow === "after";
  const enquiry = has("STATUS") || has("ARRIVAL");
  const complaint = has("COMPLAINT");
  const sensitive = flag("SENSITIVE_DOCUMENT") || has("DOCUMENTS");
  const repeat = contacts >= baselineLimits.contactThreshold || (contacts >= 2 && sameDay && enquiry);

  // Collect independent tasks before selecting the highest-priority owner.
  const tasks: Action[] = [];
  if (flag("SAFETY") || has("SAFETY")) tasks.push("ESCALATE_SAFETY");
  if (flag("CONDUCT")) tasks.push("INVESTIGATE_CONDUCT");
  if (complaint) tasks.push("REVIEW_REPAIR");
  if (complaint && message.redactionTypes.includes("PHONE")) tasks.push("REQUEST_CALLBACK");
  if (sensitive) tasks.push("VERIFY_DOCUMENTS");
  if (has("CANCEL")) tasks.push("REVIEW_CANCELLATION");
  if (has("REFUND")) tasks.push("LOOKUP_REFUND");
  if (has("SUPPLIER")) tasks.push("REVIEW_INVOICE");
  if (has("INSTALL")) tasks.push("CHECK_BOOKING_POLICY");
  if (enquiry && (sameDay || repeat) && match.ticket) tasks.push("REVIEW_DISPATCH");

  const issues: string[] = [];
  const requests = [has("CANCEL"), has("REFUND"), has("INSTALL"), has("SUPPLIER"), has("SALES")];
  // "Refund status" is one request. Asking about a service visit too is a conflict.
  const conflicting = requests.filter(Boolean).length > 1 ||
    (enquiry && (has("CANCEL") || has("SALES") || has("SUPPLIER") ||
      (has("REFUND") && (has("ARRIVAL") || match.kind === "matched"))));
  if (conflicting) issues.push("CONFLICTING_INTENTS");
  if (analysis.needsReview) issues.push("SEMANTIC_DISAGREEMENT");
  if (match.kind === "ambiguous") issues.push("AMBIGUOUS_REFERENCE");
  if (match.kind === "future_snapshot") issues.push("FUTURE_SNAPSHOT");
  if (flag("INJECTION") || flag("UNCERTAIN_REDACTION") || flag("CHANGE_REQUEST")) issues.push("UNSAFE_OR_UNSUPPORTED");
  if (status === "scheduled" && !visitWindow) issues.push("INCOMPLETE_SCHEDULE");
  if (status === "awaiting_part" && (match.ticket?.visitDate || match.ticket?.slot)) issues.push("CONFLICTING_SCHEDULE");
  if (issues.length) tasks.push("REVIEW_CONTEXT");

  function select() {
    if (flag("SAFETY") || has("SAFETY")) return outcome("P0", "SAFETY", "HUMAN", "ESCALATE_SAFETY", "POSSIBLE_HAZARD");
    if (flag("CONDUCT")) return outcome("P1", "FIELD_OPS", "HUMAN", "INVESTIGATE_CONDUCT", "CONDUCT_ALLEGATION");
    if (flag("LEGAL_THREAT")) return outcome("P1", "ESCALATIONS", "HUMAN", "REVIEW_REPAIR", "LEGAL_THREAT");
    if (sensitive) {
      if (warranty) return outcome("P2", "WARRANTY", "ACTION", "VERIFY_DOCUMENTS", "WARRANTY_DOCUMENTS");
      return outcome("P2", "SUPPORT", "HUMAN", "VERIFY_DOCUMENTS", "RESTRICTED_DOCUMENTS");
    }
    if (complaint && status === "closed") return outcome("P1", "ESCALATIONS", "HUMAN", "REVIEW_REPAIR", "CLOSED_COMPLAINT");
    if (issues.length) return outcome("P2", "SUPPORT", "HUMAN", "REVIEW_CONTEXT", issues[0]);
    if (repeat) {
      if (has("REFUND")) return outcome("P1", "REFUNDS", "HUMAN", "LOOKUP_REFUND", "REPEAT_CONTACT");
      if (complaint) return outcome("P1", "ESCALATIONS", "HUMAN", "REVIEW_REPAIR", "REPEAT_CONTACT");
      if (has("CANCEL") || (enquiry && status === "scheduled")) {
        return outcome("P1", "DISPATCH", "HUMAN", "REVIEW_DISPATCH", "REPEAT_VISIT_CONTACT");
      }
      return outcome("P1", "SUPPORT", "HUMAN", "REVIEW_CONTEXT", "REPEAT_CONTACT");
    }
    if (complaint) return outcome("P2", "ESCALATIONS", "HUMAN", "REVIEW_REPAIR", "ACTIVE_COMPLAINT");
    if (has("CANCEL")) return outcome("P2", "DISPATCH", "ACTION", "REVIEW_CANCELLATION", "CANCELLATION_REQUEST");
    if (has("REFUND")) return outcome("P2", "REFUNDS", "TEAM", "LOOKUP_REFUND", "REFUND_CHECK_REQUIRED");
    if (has("SUPPLIER")) return outcome("P4", "FINANCE", "TEAM", "REVIEW_INVOICE", "SUPPLIER_PAYMENT");
    if (has("INSTALL")) return outcome("P3", "INSTALLATION", "TEAM", "CHECK_BOOKING_POLICY", "INSTALLATION_REQUEST");
    if (has("SALES") && match.kind === "none" && !risks.length && intents.length === 1) {
      return outcome("P4", "NONE", "SUPPRESS", "NO_ACTION", "SALES_ONLY");
    }
    if (enquiry && !has("SALES")) {
      if (match.kind === "malformed" || match.kind === "none") {
        return outcome("P3", "SUPPORT", "CLARIFY", "REQUEST_REFERENCE", "NEED_FULL_REFERENCE");
      }
      if (match.kind === "missing") return outcome("P2", "SUPPORT", "LOOKUP", "VERIFY_TICKET", "NOT_IN_EXPORT");
      if (status === "scheduled" && sameDay) {
        return outcome(visitWindow === "before" ? "P2" : "P1", "DISPATCH",
          visitWindow === "before" ? "ACTION" : "HUMAN", "REVIEW_DISPATCH", "SAME_DAY_VISIT");
      }
      if (status === "unassigned") return outcome("P2", "DISPATCH", "ACTION", "ALLOCATE_TECH", "UNASSIGNED");
      if (!risks.length && status === "scheduled" && visitWindow === "future") {
        return outcome("P3", "SUPPORT", "READY", "REVIEW_DRAFT", "FUTURE_VISIT");
      }
      if (!risks.length && status === "awaiting_part") {
        return outcome("P3", "SUPPORT", "READY", "REVIEW_DRAFT", "AWAITING_PART");
      }
    }
    return outcome("P2", "SUPPORT", "HUMAN", "REVIEW_CONTEXT", "UNSUPPORTED_OR_UNCERTAIN");
  }

  const { reason, ...primary } = select();
  const reasons = [reason, ...issues, ...risks];
  if (contacts > 1) reasons.push("RELATED_CONTACT");
  if (complaint && status === "closed") reasons.push("CLOSED_COMPLAINT");
  return {
    ...primary,
    policyVersion,
    messageId: message.messageId,
    reference: match.reference,
    matchedTicket: match.ticket?.reference ?? null,
    contactNumber,
    intents, risks,
    analysisOutcome: analysis.analysisOutcome,
    language: analysis.language,
    responseMode: responseMode(primary),
    actions: [...new Set([primary.primaryAction, ...tasks])],
    reasons: [...new Set(reasons)],
    evidence: [...analysis.evidence, ...contextEvidence(ctx)],
  };
}

export type Recommendation = ReturnType<typeof decide>;
