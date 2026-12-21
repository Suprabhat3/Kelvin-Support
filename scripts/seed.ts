import { readFile } from "node:fs/promises";
import { buildContexts } from "../src/core/context";
import { InboxError, ingestInbox } from "../src/core/ingest";
import { DatabaseConfigError } from "../src/server/db/config";
import { connectDatabase } from "../src/server/db/connection";
import { seedSnapshot } from "../src/server/db/seed";
import { commandTarget } from "./target";

async function main() {
  const config = commandTarget("db:seed");
  const source = await readFile("../data/client-inbox.json", "utf8").catch(() => {
    throw new InboxError("Cannot read ../data/client-inbox.json.");
  });
  const snapshot = ingestInbox(source);
  const matched = buildContexts(snapshot).filter((row) => row.match.kind === "matched").length;
  const db = await connectDatabase(config);
  try {
    const { messagesAdded, ticketsAdded, decisionsAdded, draftsAdded } = await seedSnapshot(db, snapshot);
    const masked = snapshot.messages.filter((m) => m.redactionTypes.length > 0).length;
    console.log(`Snapshot ${snapshot.sourceVersion} (${config.kind})`);
    console.log(`Validated ${snapshot.messages.length} messages (${masked} masked) and ${snapshot.tickets.length} tickets.`);
    console.log(`${matched} messages matched an exact service ticket at receipt.`);
    console.log(`Added ${messagesAdded} messages and ${ticketsAdded} tickets.`);
    console.log(`Added ${decisionsAdded} decisions and ${draftsAdded} original drafts.`);
  } finally {
    db.$client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof DatabaseConfigError || error instanceof InboxError
    ? error.message
    : "Seed failed. Check the database connection and run pnpm db:migrate first.");
  process.exitCode = 1;
});
