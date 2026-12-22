import type { MessageContext } from "./context";
import type { Recommendation } from "./decide";

export const baselineLimits = { scheduledVisits: true, freshnessMinutes: 120, contactThreshold: 3 } as const;

type Verification = {
  liveSource: boolean;
  senderVerified: boolean;
  ownershipVerified: boolean;
  threadVerified: boolean;
  newerMessage: boolean;
  pendingIntervention: boolean;
  duplicateResolved: boolean;
};

// Replay only knows the static export. A separate verified simulation can
// exercise the gates without providing any delivery capability.
const sample: Verification = {
  liveSource: false, senderVerified: false, ownershipVerified: false, threadVerified: false,
  newerMessage: false, pendingIntervention: false, duplicateResolved: false,
};

export function evaluateShadow(
  ctx: MessageContext, result: Recommendation, originalTemplateValidated: boolean,
  verification: Verification = sample,
) {
  const scheduledCandidate = result.route === "READY" && ctx.match.ticket?.status === "scheduled"
    && ctx.visitWindow === "future";
  const blockers: string[] = [];
  if (!scheduledCandidate) blockers.push("OUTSIDE_SCHEDULED_CATEGORY");
  if (!verification.senderVerified) blockers.push("UNVERIFIED_SENDER");
  if (!verification.ownershipVerified) blockers.push("UNVERIFIED_OWNERSHIP");
  if (!verification.threadVerified) blockers.push("UNVERIFIED_THREAD");
  if (!verification.liveSource) blockers.push("STATIC_EXPORT");
  if (ctx.match.kind !== "matched") blockers.push("NO_UNIQUE_MATCH");
  if (ctx.snapshotAgeMinutes < 0) blockers.push("FUTURE_SNAPSHOT");
  if (ctx.snapshotAgeMinutes > baselineLimits.freshnessMinutes) blockers.push("STALE_SNAPSHOT");
  if ((ctx.contactNumber ?? 0) > 1 && !verification.duplicateResolved) blockers.push("RELATED_CONTACT");
  if (verification.newerMessage) blockers.push("NEWER_MESSAGE");
  if (verification.pendingIntervention || result.responseMode === "DRAFT_REQUIRES_ACTION") {
    blockers.push("PENDING_INTERVENTION");
  }
  if (result.risks.length) blockers.push("RISK_PRESENT");
  if (!originalTemplateValidated) blockers.push("NO_VALIDATED_TEMPLATE");
  return { scheduledCandidate, eligibleNow: scheduledCandidate && blockers.length === 0, blockers };
}
