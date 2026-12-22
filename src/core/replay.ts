import { analyse, type Analysis } from "./analyse";
import { buildContexts, type MessageContext } from "./context";
import { decide, type Recommendation } from "./decide";
import { buildDraft, templateVersion } from "./draft";
import type { InboxSnapshot } from "./ingest";
import { evaluateShadow } from "./shadow";

export const analysisVersion = "offline-v2+" + templateVersion;

export function evaluate(ctx: MessageContext, analysis: Analysis, version: string, baseline?: Recommendation) {
  const proposed = decide(ctx, analysis);
  // A new conflict can add tasks but must never downgrade an urgent handoff.
  if (baseline?.route === "HUMAN" && (proposed.priority > baseline.priority || proposed.route !== "HUMAN")) {
    proposed.priority = baseline.priority;
    proposed.owner = baseline.owner;
    proposed.route = baseline.route;
    proposed.responseMode = baseline.responseMode;
    proposed.primaryAction = baseline.primaryAction;
    proposed.actions = [...new Set([...baseline.actions, ...proposed.actions])];
    proposed.reasons = [...new Set([...baseline.reasons, ...proposed.reasons])];
  }
  const { draft, validation } = buildDraft(ctx, proposed);
  const result: Recommendation = validation === "failed" ? {
    ...proposed, route: "HUMAN", priority: "P2", owner: "SUPPORT", responseMode: "HUMAN_ONLY",
    primaryAction: "REVIEW_CONTEXT", actions: ["REVIEW_CONTEXT", ...proposed.actions],
    reasons: ["TEMPLATE_VALIDATION_FAILED", ...proposed.reasons],
  } : proposed;
  return {
    ...result,
    analysisVersion: version,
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
  return buildContexts(snapshot).map(ctx => evaluate(ctx, analyse(ctx.message), analysisVersion));
}

export type Decision = ReturnType<typeof evaluate>;
