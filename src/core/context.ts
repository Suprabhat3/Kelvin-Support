import type { InboxSnapshot, ServiceTicket } from "./ingest";
import type { References } from "./references";

const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function visitWindow(ticket: ServiceTicket | null, receivedAt: Date) {
  if (!ticket?.visitDate || !ticket.slot) return null;
  const { year, month, day, hour, minute } = Object.fromEntries(
    localTime.formatToParts(receivedAt).map(({ type, value }) => [type, value]),
  );
  const date = [year, month, day].join("-");
  if (date < ticket.visitDate) return "future";
  if (date > ticket.visitDate) return "past";
  const time = [hour, minute].join(":");
  const [start, end] = ticket.slot.split("-");
  if (time < start) return "before";
  return time < end ? "during" : "after";
}

function resolveReference(refs: References, index: Map<string, ServiceTicket>, ageMs: number) {
  const { service, orders, malformed } = refs;
  const all = [...service, ...orders, ...malformed];
  if (!all.length) return { kind: "none", reference: null, ticket: null } as const;
  if (all.length > 1) return { kind: "ambiguous", reference: null, ticket: null } as const;
  const reference = all[0];
  if (malformed.length) return { kind: "malformed", reference, ticket: null } as const;
  if (orders.length) return { kind: "order", reference, ticket: null } as const;
  if (ageMs < 0) return { kind: "future_snapshot", reference, ticket: null } as const;
  const ticket = index.get(reference);
  if (!ticket) return { kind: "missing", reference, ticket: null } as const;
  return { kind: "matched", reference, ticket } as const;
}

// Walk the stable receipt order once. Repeated references indicate related
// contacts, never proof of a shared sender, identity or ticket ownership.
export function buildContexts(snapshot: InboxSnapshot) {
  const index = new Map(snapshot.tickets.map((row) => [row.reference, row]));
  const contacts = new Map<string, number>();
  return snapshot.messages.map((message) => {
    const ageMs = message.receivedAt.getTime() - snapshot.exportedAt.getTime();
    const match = resolveReference(message.references, index, ageMs);
    let contactNumber = null;
    if (match.reference && match.kind !== "malformed") {
      contactNumber = (contacts.get(match.reference) ?? 0) + 1;
      contacts.set(match.reference, contactNumber);
    }
    return {
      message,
      match,
      contactNumber,
      snapshotAgeMinutes: ageMs / 60_000,
      visitWindow: visitWindow(match.ticket, message.receivedAt),
    };
  });
}

export type MessageContext = ReturnType<typeof buildContexts>[number];
