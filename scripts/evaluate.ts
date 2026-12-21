import { mkdir, readFile, writeFile } from "node:fs/promises";
import { InboxError, ingestInbox } from "../src/core/ingest";
import { buildReport, reviewCsv } from "../src/core/report";

async function main() {
  const source = await readFile("../data/client-inbox.json", "utf8");
  const report = buildReport(ingestInbox(source));
  await mkdir("out", { recursive: true });
  await writeFile("out/triage.json", JSON.stringify(report, null, 2) + "\n");
  await writeFile("out/review.csv", reviewCsv(report));
  console.log("Offline replay complete. Delivery disabled.");
  console.log(report.totals);
  console.log("Wrote out/triage.json and out/review.csv");
}

main().catch((error: unknown) => {
  console.error(error instanceof InboxError ? error.message :
    "Evaluation failed. Check ../data/client-inbox.json and the output directory.");
  process.exitCode = 1;
});
