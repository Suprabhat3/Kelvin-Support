import { challenges } from "../fixtures/challenges";
import { analyse, type Intent } from "../src/core/analyse";
import { buildContexts } from "../src/core/context";
import { decide, type Recommendation } from "../src/core/decide";
import { ingestInbox } from "../src/core/ingest";
import { prepareInput } from "../src/core/semantic";
import { compareOne, summarize, type Comparison } from "../src/server/ai/compare";
import { model, type Provider } from "../src/server/ai/openai";

const reference = (i: number) => "SR-" + (73000 + i);
const contexts = buildContexts(ingestInbox(JSON.stringify({
  inbox: challenges.map(({ id, body }, i) => ({
    id, body, subject: reference(i), received: "2027-03-02T08:00:00+05:30",
  })),
  open_tickets_export: {
    exported_at: "2027-03-02T07:00:00+05:30",
    tickets: challenges.map((_, i) => ({
      ticket: reference(i), product: "Washer", status: "scheduled", visit_date: "2027-03-03", slot: "10:00-12:00",
    })),
  },
})));

function intentSet(items: Intent[]) {
  return [...new Set(items.map(i => i === "ARRIVAL" ? "STATUS" : i))].sort().join(",");
}

type Prediction = Pick<Recommendation, "intents" | "risks" | "route" | "priority">;

function grade(expected: typeof challenges[number], prediction: Prediction) {
  return {
    intents: prediction.intents, risks: prediction.risks, route: prediction.route, priority: prediction.priority,
    intentsCorrect: intentSet(expected.intents) === intentSet(prediction.intents),
    routeCorrect: expected.route === prediction.route,
    missedRisks: expected.risks.filter(r => !prediction.risks.includes(r)),
    missedHandoff: expected.route === "HUMAN" && prediction.route !== "HUMAN",
    unnecessaryHandoff: expected.route !== "HUMAN" && prediction.route === "HUMAN",
    missedUrgency: !!expected.urgent && prediction.priority > expected.urgent,
  };
}

function score(results: ReturnType<typeof grade>[]) {
  return {
    cases: results.length, intentsCorrect: results.filter(r => r.intentsCorrect).length,
    routesCorrect: results.filter(r => r.routeCorrect).length,
    missedRisks: results.reduce((n, r) => n + r.missedRisks.length, 0),
    missedHandoffs: results.filter(r => r.missedHandoff).length,
    unnecessaryHandoffs: results.filter(r => r.unnecessaryHandoff).length,
    missedUrgency: results.filter(r => r.missedUrgency).length,
  };
}

function inspect(row: Comparison, index: number) {
  const ctx = contexts[index];
  const expected = challenges[index];
  const local = analyse(ctx.message);
  const rules = decide(ctx, local);
  const f = row.findings;
  // Isolate the model labels for scoring only. Ticket context and policy stay fixed.
  const modelOnly = f && decide(ctx, {
    ...local, intents: f.intents, risks: f.signals, evidence: [],
    needsReview: f.ambiguous, analysisOutcome: "success",
  });
  // Simulate skipping only short routine requests. Never call a second time.
  const skip = row.proposed.analysisOutcome !== "restricted" && rules.route === "READY" && !local.risks.length &&
    ctx.message.maskedBody.trim().split(/\s+/).length <= 5;
  return {
    id: expected.id, expected, outcome: row.proposed.analysisOutcome, findings: f,
    rules: grade(expected, rules), hybrid: grade(expected, row.proposed),
    modelOnly: modelOnly && grade(expected, modelOnly), skip,
    latencyMs: row.latencyMs, usage: row.usage,
  };
}

export async function challengeReport(provider: Provider | null) {
  // Fail before the first request if the privacy gate changes or the fixture grows.
  const eligible = contexts.map(ctx => !!prepareInput(ctx.message, analyse(ctx.message)));
  if (eligible.filter(Boolean).length > 12 || challenges.some((c, i) => c.localOnly && eligible[i])) {
    throw new Error("Review the challenge privacy gate and call limit.");
  }
  const rows: Comparison[] = [];
  for (let i = 0; i < contexts.length; i += 3) {
    rows.push(...await Promise.all(contexts.slice(i, i + 3).map(ctx => compareOne(ctx, provider))));
  }
  const cases = rows.map(inspect);
  const matched = cases.filter(c => c.modelOnly !== null);
  return {
    model: provider ? model : null, deliveryEnabled: false, totals: summarize(rows),
    fullSet: {
      rules: score(cases.map(c => c.rules)),
      hybridWithFallback: provider ? score(cases.map(c => c.hybrid)) : null,
    },
    paired: matched.length ? {
      rules: score(matched.map(c => c.rules)),
      modelOnly: score(matched.map(c => c.modelOnly!)),
      hybrid: score(matched.map(c => c.hybrid)),
    } : null,
    selectiveSimulation: provider ? {
      totals: summarize(rows.map((row, i) => cases[i].skip ? {
        ...row, changed: false, usage: null, latencyMs: 0, findings: null,
        proposed: { ...row.proposed, analysisOutcome: "offline" as const },
      } : row)),
      fullSet: score(cases.map(c => c.skip ? c.rules : c.hybrid)),
    } : null,
    cases,
  };
}
