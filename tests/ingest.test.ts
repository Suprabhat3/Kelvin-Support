import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildContexts } from "../src/core/context";
import { ingestInbox } from "../src/core/ingest";
import { parseReferences } from "../src/core/references";

const source = readFileSync("../data/client-inbox.json", "utf8");
const batch = ingestInbox(source);
const contexts = buildContexts(batch);
const byId = new Map(contexts.map((row) => [row.message.messageId, row]));

it("accounts for every message, separates order IDs and retrieves only exact service matches", () => {
  expect(byId.size).toBe(24);
  expect(batch.tickets).toHaveLength(13);
  expect(contexts.filter((c) => c.match.kind === "matched")).toHaveLength(16);
  expect(byId.get("m14")?.match).toEqual({ kind: "malformed", reference: "SR-4011", ticket: null });
  expect(byId.get("m21")?.match).toEqual({ kind: "missing", reference: "SR-40160", ticket: null });
  expect(byId.get("m18")?.match).toEqual({ kind: "order", reference: "KH-77960", ticket: null });
  expect(byId.get("m24")?.match.ticket?.reference).toBe("SR-40133");
  expect(byId.get("m03")?.match.ticket?.status).toBe("closed");
});

it("reports only masked content and metadata for the two sensitive messages", () => {
  const masked = batch.messages.filter((m) => m.redactionTypes.length);
  expect(masked).toMatchObject([
    { messageId: "m03", redactionTypes: ["PHONE"], maskedBody: expect.stringContaining("[PHONE]") },
    { messageId: "m08", redactionTypes: ["AADHAAR"], maskedBody: expect.stringContaining("[AADHAAR]") },
  ]);
  expect(JSON.stringify(contexts)).not.toMatch(/\d(?:[ -]?\d){9,}/);
});

const mail = { id: "test", subject: "", body: "SR-40112", received: "2026-12-11T10:00:00+05:30" };
const ticket = {
  ticket: "SR-40112", product: "AC", status: "scheduled", visit_date: "2026-12-11", slot: "10:00-13:00",
};
const example = {
  inbox: [mail],
  open_tickets_export: { exported_at: "2026-12-11T07:00:00+05:30", tickets: [ticket] },
};
function prepare(inbox: typeof mail[]) {
  return buildContexts(ingestInbox(JSON.stringify({ ...example, inbox })));
}

it("masks both fields before reference extraction and discards extra fields", () => {
  const inbox = [{
    ...mail,
    subject: "Contact sr-12345@example.org or 9876543210",
    body: "Aadhaar 1234-5678-9012. Email a+b@example.org about SR-40112.",
    attachments: ["secret.pdf"],
  }];
  const [{ message, match }] = prepare(inbox);
  expect(message.maskedSubject).toBe("Contact [EMAIL] or [PHONE]");
  expect(message.maskedBody).toBe("Aadhaar [AADHAAR]. Email [EMAIL] about SR-40112.");
  expect(message.redactionTypes).toEqual(["EMAIL", "PHONE", "AADHAAR"]);
  expect(match.kind).toBe("matched");
  expect(JSON.stringify(message)).not.toContain("secret.pdf");
});

it("deduplicates equivalent mentions and never truncates or combines tokens across fields", () => {
  expect(parseReferences("SR-40112. sr 40112 KH-12345", "sr-40112")).toEqual({
    service: ["SR-40112"], orders: ["KH-12345"], malformed: [],
  });
  expect(parseReferences("SR", "40112").service).toEqual([]);
  for (const body of ["SR-401123", "SR-40112X", "SR-40112-1", "XSR-40112", "SR40112", "SR--40112"]) {
    expect(prepare([{ ...mail, body }])[0].match.ticket).toBeNull();
  }
});

it.each(["SR-40113", "SR-4011", "KH-40112"])("withholds ticket facts when another candidate is %s", (subject) => {
  expect(prepare([{ ...mail, subject }])[0].match).toEqual({
    kind: "ambiguous", reference: null, ticket: null,
  });
});

it("orders by instant, keeps input order on ties and counts only contacts so far", () => {
  const rows = prepare([
    { ...mail, id: "last", received: "2026-12-11T07:30:00Z" },
    { ...mail, id: "first" },
    { ...mail, id: "second", received: "2026-12-11T04:30:00Z" },
  ]);
  expect(rows.map((c) => [c.message.messageId, c.contactNumber, c.visitWindow])).toEqual([
    ["first", 1, "during"], ["second", 2, "during"], ["last", 3, "after"],
  ]);
  expect(byId.get("m07")).toMatchObject({ visitWindow: "before", contactNumber: 2 });
  expect(byId.get("m15")).toMatchObject({ visitWindow: "during", contactNumber: 3 });
  expect(byId.get("m17")).toMatchObject({ visitWindow: "future", snapshotAgeMinutes: 370 });
});

it("does not reveal later export data to earlier contacts", () => {
  const [row] = prepare([{ ...mail, received: "2026-12-11T01:29:59Z" }]);
  expect(row.match).toEqual({ kind: "future_snapshot", reference: "SR-40112", ticket: null });
  expect(row.visitWindow).toBeNull();
});

it("rejects duplicate keys and corrupt input with safe diagnostics", () => {
  expect(() => prepare([mail, mail])).toThrow("Duplicate message ID");
  const duplicate = { ...example.open_tickets_export, tickets: [ticket, ticket] };
  expect(() => ingestInbox(JSON.stringify({ ...example, open_tickets_export: duplicate })))
    .toThrow("Duplicate ticket reference");
  expect(() => ingestInbox("secret")).toThrow(/^Invalid inbox JSON\.$/);
  for (const received of ["secret@example.org", "2026-12-11T10:00:00", "2026-02-30T10:00:00Z"]) {
    expect(() => prepare([{ ...mail, received }])).toThrow(/^Invalid inbox field at inbox\.0\.received\.$/);
  }
});

it.each(["14:00-13:00", "13:00-13:00", "09:00-25:00"])("rejects invalid time window %s", (slot) => {
  const snapshot = { ...example.open_tickets_export, tickets: [{ ...ticket, slot }] };
  expect(() => ingestInbox(JSON.stringify({ ...example, open_tickets_export: snapshot }))).toThrow(/slot/);
});
