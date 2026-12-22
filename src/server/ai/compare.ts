import { analyse, type Analysis } from "../../core/analyse";
import { buildContexts, type MessageContext } from "../../core/context";
import type { InboxSnapshot } from "../../core/ingest";
import { analysisVersion, evaluate } from "../../core/replay";
import { combine, prepareInput, semanticVersion, validateFindings, type Findings } from "../../core/semantic";
import { demoVersion } from "../sample";
import { model, type Provider } from "./openai";

export const comparisonVersion = [analysisVersion, semanticVersion, model].join("+");

export async function compareOne(ctx: MessageContext, provider: Provider | null, timeoutMs = 8000) {
  const local = analyse(ctx.message);
  const baseline = evaluate(ctx, local, analysisVersion);
  const input = prepareInput(ctx.message, local);
  let analysis: Analysis = { ...local, analysisOutcome: input ? "offline" : "restricted" };
  let usage: Awaited<ReturnType<Provider>>["usage"] = null;
  let findings: Findings | null = null;
  const start = performance.now();
  if (input && provider) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("Timed out")); }, timeoutMs);
      });
      const response = await Promise.race([provider(input, controller.signal), deadline]);
      usage = response.usage;
      findings = validateFindings(response.findings, input);
      analysis = findings ? combine(local, findings, baseline.receivedAt) : { ...local, analysisOutcome: "invalid" };
    } catch {
      analysis = { ...local, analysisOutcome: controller.signal.aborted ? "timeout" : "unavailable" };
    } finally {
      clearTimeout(timer);
    }
  }

  const latencyMs = input && provider ? Math.round(performance.now() - start) : 0;
  const proposed = evaluate(ctx, analysis, provider ? comparisonVersion : analysisVersion, baseline);
  const changed = baseline.route !== proposed.route || baseline.priority !== proposed.priority ||
    baseline.owner !== proposed.owner || baseline.primaryAction !== proposed.primaryAction;
  return {
    messageId: baseline.messageId, changed, latencyMs, usage, findings,
    baseline: { route: baseline.route, priority: baseline.priority, owner: baseline.owner, primaryAction: baseline.primaryAction },
    proposed,
  };
}

export async function compareDemo(snapshot: InboxSnapshot, provider: Provider) {
  if (snapshot.sourceVersion !== demoVersion || snapshot.messages.length !== 24) throw new Error("Demo required");
  const contexts = buildContexts(snapshot);
  const rows = [];
  for (let i = 0; i < contexts.length; i += 3) {
    rows.push(...await Promise.all(contexts.slice(i, i + 3).map(ctx => compareOne(ctx, provider))));
  }
  return { sourceVersion: snapshot.sourceVersion, model, analysisVersion: comparisonVersion, deliveryEnabled: false,
    totals: summarize(rows), rows };
}

export type Comparison = Awaited<ReturnType<typeof compareOne>>;

export function summarize(rows: Comparison[]) {
  const outcomes = { success: 0, invalid: 0, timeout: 0, unavailable: 0, restricted: 0, offline: 0 };
  for (const row of rows) outcomes[row.proposed.analysisOutcome]++;
  const totals = {
    messages: rows.length, changed: rows.filter(row => row.changed).length, outcomes,
    calls: rows.length - outcomes.restricted - outcomes.offline,
    meteredCalls: rows.filter(row => row.usage).length,
    inputTokens: rows.reduce((sum, row) => sum + (row.usage?.prompt_tokens ?? 0), 0),
    outputTokens: rows.reduce((sum, row) => sum + (row.usage?.completion_tokens ?? 0), 0),
  };
  // Standard short-context list rates per million tokens. No caching or regional adjustments.
  const times = rows.filter(r => !["offline", "restricted"].includes(r.proposed.analysisOutcome))
    .map(r => r.latencyMs).sort((a, b) => a - b);
  return { ...totals,
    p95Ms: times[Math.ceil(times.length * 0.95) - 1] ?? null,
    estimatedUsd: totals.calls === totals.meteredCalls
      ? Number(((totals.inputTokens * 0.10 + totals.outputTokens * 0.50) / 1_000_000).toFixed(8)) : null,
  };
}
