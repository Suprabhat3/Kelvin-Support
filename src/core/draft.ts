import type { MessageContext } from "./context";
import type { Recommendation } from "./decide";
import { redact } from "./redact";

export const templateVersion = "templates-v1";
const calendar = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const sourceTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});
function clock(value: string) {
  const [hours, minutes] = value.split(":");
  return (Number(hours) % 12 || 12) + ":" + minutes + (Number(hours) < 12 ? " AM" : " PM");
}

// Only validated reference, date and time slots enter the customer text.
// Product names and free-form message content are never interpolated.
export function renderTemplate(
  { ticket, kind, reference }: Pick<MessageContext["match"], "ticket" | "kind" | "reference">,
  visitWindow: MessageContext["visitWindow"], action: string, language: string,
) {
  const hinglish = language === "HINGLISH";
  switch (action) {
    case "REQUEST_REFERENCE":
      return "Please share your full service request number, starting with SR followed by five digits.";
    case "LOOKUP_REFUND":
      return kind === "order"
        ? "We received your refund enquiry for order " + reference + ". The payment status needs to be checked."
        : "We received your refund enquiry. The payment status needs to be checked.";
    case "REVIEW_CANCELLATION":
      return ticket
        ? "We received your request to cancel " + ticket.reference + ". Cancellation still requires verification."
        : "We received your cancellation request. Please share your full service request number for verification.";
    case "ALLOCATE_TECH":
      if (ticket?.status !== "unassigned") return null;
      return hinglish
        ? "Namaste, hamare record mein " + ticket.reference + " ke liye abhi technician assign nahi hua hai. Visit ka samay abhi tay nahi hai."
        : "Our record shows no technician assigned to " + ticket.reference + " yet. A visit time is not available.";
    case "REVIEW_DISPATCH":
    case "REVIEW_DRAFT": {
      if (!ticket) return null;
      if (ticket.status === "awaiting_part") {
        return "Your service request " + ticket.reference + " is waiting for a part. Our record does not list a visit date yet.";
      }
      if (ticket.status !== "scheduled" || !ticket.visitDate || !ticket.slot) return null;
      const date = calendar.format(new Date(ticket.visitDate + "T00:00:00Z"));
      const [start, end] = ticket.slot.split("-").map(clock);
      const time = sourceTime.format(ticket.exportedAt);
      if (hinglish) {
        return "Namaste, " + time + " IST ke record ke mutabik " + ticket.reference +
          " ki visit " + date + " ko " + start + " se " + end + " IST ke beech scheduled hai.";
      }
      const schedule = "Our " + time + " IST record shows a visit for " + ticket.reference +
        " scheduled for " + date + ", between " + start + " and " + end + " IST.";
      return schedule + (visitWindow === "before" ? " The technician’s arrival still needs to be checked." : "");
    }
    default:
      return null;
  }
}

export function buildDraft(ctx: MessageContext, result: Recommendation) {
  if (result.responseMode === "HUMAN_ONLY" || result.responseMode === "SUPPRESS") {
    return { draft: null, validation: "withheld" } as const;
  }
  const body = renderTemplate(ctx.match, ctx.visitWindow, result.primaryAction, result.language);
  if (!body || redact(body).types.length || /\{[^}]*\}/.test(body)) {
    return { draft: null, validation: "failed" } as const;
  }
  return { draft: { templateVersion, body, language: result.language }, validation: "validated" } as const;
}
