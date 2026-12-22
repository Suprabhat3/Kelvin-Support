import { readFile } from "node:fs/promises";
import { demoSource } from "../fixtures/demo";
import { InboxError, ingestInbox } from "../src/core/ingest";
import { clientVersion, demoVersion } from "../src/server/sample";

export function demoSnapshot() {
  const snapshot = ingestInbox(demoSource);
  if (snapshot.sourceVersion !== demoVersion) throw new InboxError("Unrecognised demo fixture.");
  return snapshot;
}

export async function readSample(client: boolean) {
  if (!client) return demoSnapshot();
  const input = await readFile("../data/client-inbox.json", "utf8").catch(() => {
    throw new InboxError("Missing local sample at ../data/client-inbox.json.");
  });
  const snapshot = ingestInbox(input);
  if (snapshot.sourceVersion !== clientVersion) throw new InboxError("Unrecognised client snapshot.");
  return snapshot;
}
