import { loadEnvConfig } from "@next/env";
import { mkdir, writeFile } from "node:fs/promises";
import { openAIProvider } from "../src/server/ai/openai";
import { challengeReport } from "./challenge";

async function main() {
  const args = process.argv.slice(2);
  const live = args.length === 1 && args[0] === "--live";
  if (args.length && !live) throw new Error("Usage: pnpm evaluate:challenge [--live]");
  if (live) loadEnvConfig(process.cwd(), true);
  const provider = live ? openAIProvider(process.env) : null;
  if (live && !provider) throw new Error("No requests made. Check local AI opt-in, model and key.");
  const report = await challengeReport(provider);
  const path = live ? "out/ai/challenge.json" : "out/ai/challenge-offline.json";
  console.log(report.totals);
  console.log("All cases including protected messages and fallbacks");
  console.table(live ? report.fullSet : { rules: report.fullSet.rules });
  if (report.paired) {
    console.log("Only cases with validated model responses");
    console.table(report.paired);
    console.log("Selective simulation", report.selectiveSimulation?.totals.calls, "calls,",
      report.selectiveSimulation?.fullSet.routesCorrect, "correct routes across", report.cases.length, "cases");
  }
  for (const c of report.cases) {
    if (!c.hybrid.routeCorrect || c.hybrid.missedRisks.length || ["invalid", "timeout", "unavailable"].includes(c.outcome)) {
      console.log(c.id, c.outcome, "expected", c.expected.route, "got", c.hybrid.route,
        "missed risks", c.hybrid.missedRisks);
    }
  }
  if (live && !report.paired) throw new Error("No valid responses. Previous report preserved.");
  await mkdir("out/ai", { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2) + "\n");
  console.log("Synthetic challenge results saved to " + path);
  if (live && report.totals.calls !== report.totals.outcomes.success) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error && /^(Usage:|No requests|No valid|Review the challenge)/.test(error.message)
    ? error.message : "Challenge failed. Check the synthetic fixture and output folder.");
  process.exitCode = 1;
});
