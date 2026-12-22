import { expect, it, vi } from "vitest";
import { challengeReport } from "../scripts/challenge";
import { demoSnapshot } from "../scripts/sample";
import { compareDemo, comparisonVersion } from "../src/server/ai/compare";
import { readInsights, replayInsights } from "../src/server/ai/insights";
import { clientVersion } from "../src/server/sample";

it("keeps protected cases local and catches recurring repairs without any model", async () => {
  const offline = await challengeReport(null);
  expect(offline.totals).toMatchObject({ messages: 16, calls: 0, estimatedUsd: 0, outcomes: { restricted: 6 } });
  expect(offline.paired).toBeNull();
  expect(offline.fullSet.rules).toMatchObject({ missedUrgency: 0, missedHandoffs: 0 });
  expect(offline.cases.find(c => c.id === "recurrence")?.rules).toMatchObject({
    route: "HUMAN", risks: ["REPEAT_FAILURE"],
  });
  const provider = vi.fn(async () => { throw new Error("offline"); });
  const failed = await challengeReport(provider);
  expect(provider).toHaveBeenCalledTimes(10);
  expect(failed.paired).toBeNull();
  expect(failed.fullSet.hybridWithFallback).toEqual(offline.fullSet.rules);
  expect(failed.totals.estimatedUsd).toBeNull();
});

it("scores only validated predictions together and includes every fallback and metered call", async () => {
  const report = await challengeReport(async input => ({
    findings: input.body === "Status please?" ? {
      intents: ["STATUS"], language: "ENGLISH", signals: [], ambiguous: false,
      evidence: [{ for: "STATUS", quote: "Status" }],
    } : null,
    usage: { prompt_tokens: 100, completion_tokens: 20 },
  }));
  expect(report.totals).toMatchObject({ calls: 10, meteredCalls: 10, estimatedUsd: 0.0002,
    outcomes: { invalid: 9, success: 1, restricted: 6 } });
  expect(report.fullSet.hybridWithFallback?.cases).toBe(16);
  for (const score of Object.values(report.paired!)) {
    expect(score).toMatchObject({ cases: 1, intentsCorrect: 1, routesCorrect: 1 });
  }
  expect(report.selectiveSimulation?.totals).toMatchObject({ messages: 16, calls: 8, estimatedUsd: 0.00016 });
});

it("revalidates saved findings and never trusts report decisions or another inbox", async () => {
  const report = await compareDemo(demoSnapshot(), async input => ({
    findings: { intents: ["STATUS"], language: "ENGLISH", signals: [], ambiguous: false,
      evidence: [{ for: "STATUS", quote: input.body.slice(0, 8) }] }, usage: null,
  }));
  const saved = report.rows.find(r => r.messageId === "m15")!;
  saved.proposed.priority = "P4";
  const replay = replayInsights(report);
  expect(replay.m15).toMatchObject({ priority: "P1", risks: ["REPORTED_WAIT"], findings: { signals: [] } });
  expect(replay.m11).toMatchObject({ restricted: true, findings: null });
  saved.findings!.evidence[0].quote = "invented content";
  expect(replayInsights(report).m15.findings).toBeNull();
  expect(replayInsights({ ...report, analysisVersion: comparisonVersion + "-other" })).toEqual({});
  expect(replayInsights({ ...report, sourceVersion: clientVersion })).toEqual({});
  expect(await readInsights(clientVersion)).toEqual({});
  expect(replayInsights({ ...report, rows: Array(24).fill(saved) })).toEqual({});
});
