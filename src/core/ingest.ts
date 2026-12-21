import { createHash } from "node:crypto";
import { z } from "zod";
import { redact } from "./redact";
import { parseReferences } from "./references";

export class InboxError extends Error {}

const timestamp = z.iso.datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)))
  .transform((value) => new Date(value));

const slot = z.string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/)
  .refine((value) => value.slice(0, 5) < value.slice(6));

const message = z.object({
  id: z.string().regex(/^[\w-]{1,128}$/).refine((id) => !redact(id).types.length),
  received: timestamp,
  subject: z.string().max(2_000),
  body: z.string().max(100_000),
});

const ticket = z.object({
  ticket: z.string().regex(/^SR-\d{5}$/),
  product: z.string().trim().min(1).max(200).refine((name) => !redact(name).types.length),
  status: z.string().regex(/^[a-z_]{1,64}$/),
  visit_date: z.iso.date().nullable(),
  slot: slot.nullable(),
});

// Select only operational fields. Brief, notes, attachments and extra metadata
// participate in the source fingerprint but never enter the sanitised snapshot.
const batch = z.object({
  inbox: z.array(message).min(1),
  open_tickets_export: z.object({
    exported_at: timestamp,
    tickets: z.array(ticket),
  }),
});

function requireUnique(keys: string[], field: string) {
  if (new Set(keys).size !== keys.length) throw new InboxError("Duplicate " + field + ".");
}

function prepareMessage(input: z.output<typeof message>) {
  const subject = redact(input.subject);
  const body = redact(input.body);
  return {
    messageId: input.id,
    receivedAt: input.received,
    maskedSubject: subject.masked,
    maskedBody: body.masked,
    redactionTypes: [...new Set([...subject.types, ...body.types])],
    references: parseReferences(subject.masked, body.masked),
  };
}

export function ingestInbox(json: string) {
  let source: unknown;
  try {
    source = JSON.parse(json);
  } catch {
    throw new InboxError("Invalid inbox JSON.");
  }

  const result = batch.safeParse(source);
  if (!result.success) {
    // Zod's diagnostic messages may contain unredacted input. Only expose
    // schema-owned field names and array positions.
    const path = result.error.issues[0].path.join(".") || "root";
    throw new InboxError("Invalid inbox field at " + path + ".");
  }

  const { inbox, open_tickets_export: snapshot } = result.data;
  requireUnique(inbox.map((row) => row.id), "message ID");
  requireUnique(snapshot.tickets.map((row) => row.ticket), "ticket reference");

  // Ignore file formatting and platform line endings. Keep original array
  // order in the fingerprint because it breaks ties on equal received times.
  const sourceVersion = createHash("sha256").update(JSON.stringify(source)).digest("hex");
  const messages = inbox.map(prepareMessage)
    .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  const tickets = snapshot.tickets.map((row) => ({
    reference: row.ticket,
    product: row.product,
    status: row.status,
    visitDate: row.visit_date,
    slot: row.slot,
    exportedAt: snapshot.exported_at,
  }));

  return { sourceVersion, messages, tickets, exportedAt: snapshot.exported_at };
}

export type InboxSnapshot = ReturnType<typeof ingestInbox>;
export type InboxMessage = InboxSnapshot["messages"][number];
export type ServiceTicket = InboxSnapshot["tickets"][number];
