import type { Mail } from "../../server/db/inbox";
import type { ReviewedMail } from "../../core/review";

export const priorities = {
  P0: "Critical", P1: "High", P2: "Medium", P3: "Normal", P4: "Low",
};
export const routes = {
  HUMAN: "Human review", READY: "Ready for review", ACTION: "Action needed",
  TEAM: "Team referral", CLARIFY: "Clarification", LOOKUP: "Internal lookup", SUPPRESS: "No reply",
};
export const teams = {
  SUPPORT: "Support", DISPATCH: "Dispatch", ESCALATIONS: "Escalations", SAFETY: "Safety",
  FIELD_OPS: "Field operations", REFUNDS: "Refunds", WARRANTY: "Warranty",
  INSTALLATION: "Installation", FINANCE: "Finance", NONE: "Unassigned",
};
export const queues = {
  all: "All messages", urgent: "Urgent", drafts: "Ready drafts", actions: "Needs action",
  referrals: "Team referrals", other: "Other",
};
export type Queue = keyof typeof queues;

export function inQueue(mail: Mail, queue: Queue) {
  switch (queue) {
    case "all": return true;
    case "urgent": return mail.priority === "P0" || mail.priority === "P1";
    case "drafts": return mail.route === "READY";
    case "actions": return mail.route === "ACTION";
    case "referrals": return mail.route === "TEAM";
    case "other": return ["CLARIFY", "LOOKUP", "SUPPRESS"].includes(mail.route);
  }
}

export const initialFilters = {
  queue: "all" as Queue, team: "", priority: "", route: "", review: "", query: "", sort: "priority",
};

export function filterInbox<T extends Mail & Partial<Pick<ReviewedMail, "review">>>(inbox: T[], filters: typeof initialFilters) {
  const { queue, team, priority, route, query, sort } = filters;
  const words = query.trim().toLowerCase().split(/\s+/);
  const rows = inbox.filter((m) => {
    if (!inQueue(m, queue) || (team && m.owner !== team) || (filters.review && filters.review !== m.review?.status) ||
      (priority && priority !== m.priority) || (route && route !== m.route)) return false;
    const index = [m.id, m.reference, m.subject, m.body, m.ticket?.product, teams[m.owner]]
      .join(" ").toLowerCase();
    return words.every((word) => index.includes(word));
  });
  if (sort !== "priority") {
    rows.sort((a, b) => (a.received.getTime() - b.received.getTime()) * (sort === "newest" ? -1 : 1));
  }
  return rows;
}

export function relatedMail(inbox: Mail[], mail: Mail) {
  if (!mail.ticket) return [];
  return inbox.filter((m) => m.ticket?.reference === mail.ticket?.reference)
    .sort((a, b) => a.received.getTime() - b.received.getTime());
}

const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});
export function clock(date: Date) { return time.format(date); }
export function calendar(date: Date) { return day.format(date); }

export function label(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase().replaceAll("_", " ");
}
