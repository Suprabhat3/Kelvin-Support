import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ingestInbox } from "../src/core/ingest";
import { buildReport, reviewCsv } from "../src/core/report";

const source = readFileSync("../data/client-inbox.json", "utf8");
const report = buildReport(ingestInbox(source));
const rows = report.decisions;
const byId = new Map(rows.map((d) => [d.messageId, d]));
const csv = reviewCsv(report).trimEnd().split("\r\n");

// This independent fixture contains eight plain fields per line and no quoted text.
// Only tests read it. Compare by key so coverage does not depend on file order.
const [header, ...expected] = readFileSync("../docs/fixtures/expected-decisions.csv", "utf8")
  .trim().split(/\r?\n/);

it("covers exactly 24 unique fixture messages in both reports", () => {
  expect(expected).toHaveLength(24);
  expect(rows).toHaveLength(24);
  expect(byId.size).toBe(24);
  expect([...byId.keys()].sort()).toEqual(expected.map((line) => line.split(",")[0]).sort());
  expect(csv).toHaveLength(25);
  expect(csv[0].split(",").slice(0, 8).join(",")).toBe(header);
});

it.each(expected.map((line) => [line.split(",")[0], line]))("matches every expected field for %s", (id, line) => {
  const row = byId.get(id)!;
  expect([
    row.messageId, row.reference, row.priority, row.owner, row.route, row.primaryAction,
    row.shadow.scheduledCandidate, row.shadow.eligibleNow,
  ].join(",")).toBe(line);
  expect(csv.find((record) => record.startsWith(id + ","))?.split(",").slice(0, 8).join(",")).toBe(line);
  expect(row.actions[0]).toBe(row.primaryAction);
  expect(row.reasons.length).toBeGreaterThan(0);
  expect(row.evidence.some((item) => item.source === "message")).toBe(true);
  expect(row.shadow.blockers).toEqual(expect.arrayContaining([
    "UNVERIFIED_SENDER", "UNVERIFIED_OWNERSHIP", "UNVERIFIED_THREAD", "STATIC_EXPORT",
  ]));
});

it("reconciles the workload, shadow candidates and validated drafts", () => {
  expect(report.deliveryEnabled).toBe(false);
  expect(report.totals).toEqual({
    messages: 24,
    routes: { READY: 8, ACTION: 4, HUMAN: 5, TEAM: 4, CLARIFY: 1, LOOKUP: 1, SUPPRESS: 1 },
    priorities: { P0: 1, P1: 4, P2: 7, P3: 10, P4: 2 },
    scheduledCandidates: 7, distinctScheduledTickets: 6, eligibleNow: 0, sent: 0, validatedDrafts: 14,
  });
  expect(rows.filter((row) => row.route === "READY").every((row) => row.draft && row.validation === "validated")).toBe(true);
  expect(rows.find((row) => row.priority === "P0")?.messageId).toBe("m11");
  expect(byId.get("m22")?.shadow.blockers).toContain("RELATED_CONTACT");
  expect(byId.get("m17")?.shadow.blockers).toContain("STALE_SNAPSHOT");
});

it("retains restrictions and secondary tasks without producing protected replies", () => {
  for (const id of ["m03", "m08", "m11", "m20"]) {
    expect(byId.get(id)).toMatchObject({ analysisOutcome: "restricted", draft: null, responseMode: "HUMAN_ONLY" });
  }
  expect(byId.get("m03")?.actions).toContain("REQUEST_CALLBACK");
  expect(byId.get("m20")?.intents).toContain("COMPLAINT");
  for (const id of ["m06", "m07", "m15", "m16", "m21"]) expect(byId.get(id)?.draft).toBeNull();
  const reports = JSON.stringify(report) + csv.join("\n");
  const identifiers = source.match(/(?:\+91 )?\d{4,5} \d{4,5}(?: \d{4})?/g)!;
  expect(identifiers).toHaveLength(2);
  for (const identifier of identifiers) expect(reports).not.toContain(identifier);
  expect(reports).not.toMatch(/maskedBody|maskedSubject/);
});

it("uses explicit dates, accurate slots, and no unsupported outcome or ETA", () => {
  expect(byId.get("m17")?.draft?.body).toContain("Saturday, 12 December 2026, between 2:00 PM and 5:00 PM IST");
  expect(byId.get("m24")?.draft).toMatchObject({ language: "HINGLISH", body: expect.stringContaining("Monday, 14 December") });
  expect(byId.get("m10")?.draft?.body).toContain("waiting for a part");
  expect(byId.get("m10")?.draft?.body).not.toMatch(/tomorrow|\d:\d{2}|will arrive/i);
  expect(byId.get("m13")?.draft?.body).not.toMatch(/cancelled|canceled|freed/i);
  expect(byId.get("m14")?.draft?.body).not.toContain("4011");
  expect(byId.get("m04")?.draft?.body).not.toMatch(/\d:\d{2}/);
});

it("gives the same chronological decisions on shuffled input and never looks ahead", () => {
  const data = JSON.parse(source);
  data.inbox.reverse();
  expect(buildReport(ingestInbox(JSON.stringify(data))).decisions).toEqual(rows);
  data.inbox = data.inbox.slice(-5);
  expect(buildReport(ingestInbox(JSON.stringify(data))).decisions).toEqual(rows.slice(0, 5));
});
