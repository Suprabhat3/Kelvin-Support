import { analyse } from "./analyse";
import { buildContexts, type MessageContext } from "./context";
import { decide, type Recommendation } from "./decide";
import { buildDraft, templateVersion } from "./draft";
import type { InboxSnapshot } from "./ingest";
import { evaluateShadow } from "./shadow";

export const analysisVersion = "offline-v1+" + templateVersion;

function evaluate(ctx: MessageContext) {
  const analysis = analyse(ctx.message);
  const proposed = decide(ctx, analysis);
  const { draft, validation } = buildDraft(ctx, proposed);
  const result: Recommendation = validation === "failed" ? {
    ...proposed, route: "HUMAN", priority: "P2", owner: "SUPPORT", responseMode: "HUMAN_ONLY",
    primaryAction: "REVIEW_CONTEXT", actions: ["REVIEW_CONTEXT", ...proposed.actions],
    reasons: ["TEMPLATE_VALIDATION_FAILED", ...proposed.reasons],
  } : proposed;
  return {
    ...result,
    analysisVersion,
    receivedAt: ctx.message.receivedAt.toISOString(),
    referenceState: ctx.match.kind,
    ticketStatus: ctx.match.ticket?.status ?? null,
    snapshotAgeMinutes: ctx.snapshotAgeMinutes,
    visitWindow: ctx.visitWindow,
    redactionTypes: ctx.message.redactionTypes,
    draft, validation,
    shadow: evaluateShadow(ctx, result, validation === "validated"),
  };
}

export function replay(snapshot: InboxSnapshot) {
  return buildContexts(snapshot).map(evaluate);
}

export type Decision = ReturnType<typeof evaluate>;
