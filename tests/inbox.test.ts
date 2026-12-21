import { readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { filterInbox, initialFilters, relatedMail } from "../src/components/inbox/queue";
import { ingestInbox } from "../src/core/ingest";
import { connectDatabase } from "../src/server/db/connection";
import { readInbox } from "../src/server/db/inbox";
import { drafts } from "../src/server/db/schema";
import { seedSnapshot } from "../src/server/db/seed";

it("limits the review queue to one trusted sample and joins only exact matches and validated drafts", async () => {
  const db = await connectDatabase({ kind: "sqlite", url: "file::memory:" });
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    const source = readFileSync("../data/client-inbox.json", "utf8");
    const other = JSON.parse(source);
    other.inbox[0].subject = "Private copy";
    await seedSnapshot(db, ingestInbox(JSON.stringify(other)));
    expect(await readInbox(db)).toEqual([]);
    await seedSnapshot(db, ingestInbox(source));
    const rows = await readInbox(db);
    expect(rows).toHaveLength(24);
    expect(rows[0]).toMatchObject({ id: "m11", ticket: null, draft: null, priority: "P0" });
    expect(rows.filter((m) => m.draft)).toHaveLength(14);
    expect(rows.filter((m) => m.ticket)).toHaveLength(16);
    const mail = (id: string) => rows.find((m) => m.id === id)!;
    expect(mail("m03").body).toContain("[PHONE]");
    expect(mail("m08").body).toContain("[AADHAAR]");
    expect(mail("m14").ticket).toBeNull();
    expect(mail("m21").ticket).toBeNull();
    expect(relatedMail(rows, mail("m14"))).toEqual([]);
    expect(relatedMail(rows, mail("m07")).map((m) => m.id)).toEqual(["m01", "m07", "m15"]);
    expect(rows.filter(m => m.newer).map(m => m.id).sort()).toEqual(["m01", "m07", "m12"]);
    expect(await readInbox(db, "m12")).toEqual([mail("m12")]);
    expect(filterInbox(rows, { ...initialFilters, team: "DISPATCH", priority: "P1", query: "sr-40112" }))
      .toEqual([mail("m07"), mail("m15")]);
    await db.update(drafts).set({ validated: false }).where(eq(drafts.body, mail("m17").draft!));
    expect((await readInbox(db)).find((m) => m.id === "m17")?.draft).toBeNull();
  } finally {
    db.$client.close();
  }
});
