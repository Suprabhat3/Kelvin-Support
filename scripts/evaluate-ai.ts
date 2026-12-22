import { loadEnvConfig } from "@next/env";
import { mkdir, writeFile } from "node:fs/promises";
import { compareDemo } from "../src/server/ai/compare";
import { model, openAIProvider } from "../src/server/ai/openai";
import { demoSnapshot } from "./sample";

async function main() {
  loadEnvConfig(process.cwd(), true);
  const provider = openAIProvider(process.env);
  if (process.argv.length !== 2 || !provider) {
    console.error("No requests made. Run pnpm evaluate:ai locally without arguments. Set AI_ENABLED=true, AI_MODEL=" +
      model + " and OPENAI_API_KEY in .env.local. For offline results use pnpm evaluate.");
    process.exitCode = 1;
    return;
  }
  const report = await compareDemo(demoSnapshot(), provider);
  await mkdir("out/ai", { recursive: true });
  await writeFile("out/ai/comparison.json", JSON.stringify(report, null, 2) + "\n");
  console.log("Synthetic comparison using " + model + ". Delivery disabled. See out/ai/comparison.json");
  console.log(report.totals);
  if (!report.totals.outcomes.success) {
    console.error("No valid model results. All decisions used local evidence.");
    process.exitCode = 1;
  }
}

main().catch(() => {
  console.error("Comparison failed. Check the demo fixture and output directory.");
  process.exitCode = 1;
});
