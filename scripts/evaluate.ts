import { mkdir, writeFile } from "node:fs/promises";
import { InboxError } from "../src/core/ingest";
import { readSample } from "./sample";
import { buildReport, reviewCsv } from "../src/core/report";

async function main() {
  const args = process.argv.slice(2);
  const client = args[0] === "--client";
  if (args.length > 1 || (args.length && !client)) throw new InboxError("Usage: pnpm evaluate [--client]");
  const report = buildReport(await readSample(client));
  const dir = client ? "out/client" : "out/demo";
  await mkdir(dir, { recursive: true });
  await writeFile(dir + "/triage.json", JSON.stringify(report, null, 2) + "\n");
  await writeFile(dir + "/review.csv", reviewCsv(report));
  console.log(client ? "Local client sample." : "Synthetic demo.", "Offline replay complete. Delivery disabled.");
  console.log(report.totals);
  console.log("Wrote " + dir + "/triage.json and " + dir + "/review.csv");
}

main().catch((error: unknown) => {
  console.error(error instanceof InboxError ? error.message :
    "Evaluation failed. Check the input and output directory.");
  process.exitCode = 1;
});
