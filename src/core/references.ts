export type References = {
  service: string[];
  orders: string[];
  malformed: string[];
};

// Consume the whole candidate before testing validity. A five-digit prefix
// inside a longer token must never unlock a ticket.
const candidate = /(?<![\p{L}\p{N}_])(?:SR|KH)[ -]*\d[\p{L}\p{N}_]*(?:-[\p{L}\p{N}_]+)*/giu;
const valid = /^(SR|KH)[ -](\d{5})$/i;

export function parseReferences(subject: string, body: string): References {
  const service = new Set<string>();
  const orders = new Set<string>();
  const malformed = new Set<string>();
  for (const field of [subject, body]) {
    for (const token of field.match(candidate) ?? []) {
      const upper = token.toUpperCase();
      const match = valid.exec(upper);
      if (!match) {
        malformed.add(upper);
        continue;
      }
      const [, prefix, digits] = match;
      (prefix === "SR" ? service : orders).add(prefix + "-" + digits);
    }
  }
  return { service: [...service], orders: [...orders], malformed: [...malformed] };
}
