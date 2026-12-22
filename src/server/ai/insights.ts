import { readFile } from "node:fs/promises";
import { z } from "zod";
import { analyse, type Intent, type Signal } from "../../core/analyse";
import type { Recommendation } from "../../core/decide";
import { buildContexts } from "../../core/context";
import { ingestInbox } from "../../core/ingest";
import { analysisVersion, evaluate } from "../../core/replay";
import { combine, prepareInput, semanticVersion, validateFindings, type Findings } from "../../core/semantic";
import { demoSource } from "../../../fixtures/demo";
import { demoVersion } from "../sample";
import { model } from "./openai";

const reportSchema = z.object({
  sourceVersion: z.literal(demoVersion), model: z.literal(model), deliveryEnabled: z.literal(false),
  analysisVersion: z.string().endsWith("+" + semanticVersion + "+" + model),
  rows: z.array(z.object({
    messageId: z.string(), findings: z.unknown(),
    proposed: z.object({ language: z.string(), analysisOutcome: z.string() }),
  })).length(24),
});

// Only replay evidence against today's rules. Never trust saved routes, drafts or HTML.
export type Insight = Pick<Recommendation, "priority" | "owner"> & {
  restricted: boolean;
  findings: Findings | null;
  changed: boolean;
  review: boolean;
  intents: Intent[];
  risks: Signal[];
  action: Recommendation["primaryAction"];
};
export type Insights = Record<string, Insight>;

export function replayInsights(raw: unknown): Insights {
  const report = reportSchema.safeParse(raw).data;
  if (!report) return {};
  const snapshot = ingestInbox(demoSource);
  const rows = new Map(report.rows.map(row => [row.messageId, row]));
  if (snapshot.sourceVersion !== demoVersion || rows.size !== snapshot.messages.length ||
    snapshot.messages.some(m => !rows.has(m.messageId))) return {};

  return Object.fromEntries(buildContexts(snapshot).map(ctx => {
    const m = ctx.message;
    const saved = rows.get(m.messageId)!;
    const local = analyse(m);
    const input = prepareInput(m, local);
    const findings = input && saved.proposed.language === input.languageHint &&
      saved.proposed.analysisOutcome === "success" ? validateFindings(saved.findings, input) : null;
    const baseline = evaluate(ctx, local, analysisVersion);
    const result = findings ? evaluate(ctx, combine(local, findings, baseline.receivedAt), analysisVersion, baseline) : baseline;
    const changed = result.route !== baseline.route || result.priority !== baseline.priority ||
      result.primaryAction !== baseline.primaryAction || result.owner !== baseline.owner;
    return [m.messageId, {
      restricted: !input, findings, changed, intents: local.intents, risks: local.risks,
      priority: result.priority, owner: result.owner, action: result.primaryAction,
      review: result.reasons.includes("SEMANTIC_DISAGREEMENT"),
    }] as const;
  }));
}

export async function readInsights(sample: string): Promise<Insights> {
  if (sample !== demoVersion || process.env.NODE_ENV !== "development" ||
      process.env.VERCEL || process.env.VERCEL_ENV) return {};
  try {
    const json = await readFile("out/ai/comparison.json", "utf8");
    return replayInsights(JSON.parse(json));
  } catch {
    return {};
  }
}
