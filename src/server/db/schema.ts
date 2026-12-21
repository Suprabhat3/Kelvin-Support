import { inArray, sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

const priorities = ["P0", "P1", "P2", "P3", "P4"] as const;
const owners = [
  "SUPPORT", "DISPATCH", "ESCALATIONS", "FIELD_OPS", "SAFETY",
  "WARRANTY", "REFUNDS", "INSTALLATION", "FINANCE", "NONE",
] as const;
const routes = ["READY", "ACTION", "HUMAN", "TEAM", "CLARIFY", "LOOKUP", "SUPPRESS"] as const;
const responseModes = [
  "DRAFT_READY", "DRAFT_REQUIRES_ACTION", "CLARIFICATION", "HUMAN_ONLY", "SUPPRESS",
] as const;
const outcomes = ["offline", "restricted", "success", "timeout", "invalid", "unavailable"] as const;
const reviewResults = ["approved", "edited_approved", "rejected", "rerouted"] as const;
const taskStates = ["pending", "in_progress", "reviewed"] as const;

type Evidence = {
  source: "message" | "ticket" | "calculation";
  field: string;
  value: string;
  timestamp?: string;
};

const strings = (name: string) => text(name, { mode: "json" }).$type<string[]>().notNull();
const instant = (name: string) => integer(name, { mode: "timestamp_ms" });

// A source version fingerprints the entire input, including the ticket export.
export const messages = sqliteTable("messages", {
  sourceVersion: text("source_version").notNull(),
  messageId: text("message_id").notNull(),
  receivedAt: instant("received_at").notNull(),
  maskedSubject: text("masked_subject").notNull(),
  maskedBody: text("masked_body").notNull(),
  redactionTypes: strings("redaction_types"),
}, (t) => [
  primaryKey({ columns: [t.sourceVersion, t.messageId] }),
  index("messages_timeline").on(t.sourceVersion, t.receivedAt),
]);

export const tickets = sqliteTable("tickets", {
  sourceVersion: text("source_version").notNull(),
  reference: text("reference").notNull(),
  exportedAt: instant("exported_at").notNull(),
  product: text("product").notNull(),
  status: text("status").notNull(),
  // Keep local calendar values in the original Asia/Kolkata representation.
  visitDate: text("visit_date"),
  slot: text("slot"),
}, (t) => [primaryKey({ columns: [t.sourceVersion, t.reference] })]);

export const decisions = sqliteTable("decisions", {
  id: integer("id").primaryKey(),
  sourceVersion: text("source_version").notNull(),
  messageId: text("message_id").notNull(),
  policyVersion: text("policy_version").notNull(),
  analysisVersion: text("analysis_version").notNull(),
  analysisOutcome: text("analysis_outcome", { enum: outcomes }).notNull(),
  // A reported order, malformed ID or unknown ticket must survive a failed match.
  reference: text("reference"),
  matchedTicket: text("matched_ticket"),
  contactNumber: integer("contact_number"),
  priority: text("priority", { enum: priorities }).notNull(),
  owner: text("owner", { enum: owners }).notNull(),
  route: text("route", { enum: routes }).notNull(),
  responseMode: text("response_mode", { enum: responseModes }).notNull(),
  intents: strings("intents"),
  risks: strings("risks"),
  reasons: strings("reasons"),
  evidence: text("evidence", { mode: "json" }).$type<Evidence[]>().notNull(),
  primaryAction: text("primary_action").notNull(),
  actions: strings("actions"),
  scheduledCandidate: integer("scheduled_candidate", { mode: "boolean" }).notNull(),
  eligibleNow: integer("eligible_now", { mode: "boolean" }).notNull(),
  blockers: strings("blockers"),
}, (t) => [
  unique("decision_evaluation").on(t.sourceVersion, t.messageId, t.policyVersion, t.analysisVersion),
  unique("decision_snapshot").on(t.sourceVersion, t.id),
  foreignKey({
    columns: [t.sourceVersion, t.messageId],
    foreignColumns: [messages.sourceVersion, messages.messageId],
  }),
  foreignKey({
    columns: [t.sourceVersion, t.matchedTicket],
    foreignColumns: [tickets.sourceVersion, tickets.reference],
  }),
  index("decisions_queue").on(t.sourceVersion, t.policyVersion, t.analysisVersion, t.priority),
  index("decisions_reference").on(t.sourceVersion, t.reference),
  check("decision_match", sql`${t.matchedTicket} is null or ${t.matchedTicket} is ${t.reference}`),
  check("decision_priority", inArray(t.priority, [...priorities]).inlineParams()),
  check("decision_route", inArray(t.route, [...routes]).inlineParams()),
  check("decision_owner", inArray(t.owner, [...owners]).inlineParams()),
  check("decision_response", inArray(t.responseMode, [...responseModes]).inlineParams()),
  check("decision_analysis", inArray(t.analysisOutcome, [...outcomes]).inlineParams()),
  check("decision_shadow", sql`
    ${t.scheduledCandidate} in (0, 1) and
    (${t.eligibleNow} = 0 or
      (${t.eligibleNow} = 1 and ${t.scheduledCandidate} = 1 and ${t.route} = 'READY'
       and json_type(${t.blockers}) = 'array' and json_array_length(${t.blockers}) = 0))
  `),
]);

export const drafts = sqliteTable("drafts", {
  decisionId: integer("decision_id").primaryKey().references(() => decisions.id),
  templateVersion: text("template_version").notNull(),
  language: text("language").notNull(),
  body: text("body").notNull(),
  validated: integer("validated", { mode: "boolean" }).notNull(),
  validationIssues: strings("validation_issues"),
});

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  sessionTokenHash: text("session_token_hash").notNull().unique(),
  sourceVersion: text("source_version").notNull(),
  createdAt: instant("created_at").notNull().$defaultFn(() => new Date()),
  expiresAt: instant("expires_at"),
  revision: integer("revision").notNull().default(0),
  simulation: text("simulation", { mode: "json" }).$type<{
    version: number;
    freshnessMinutes: number;
    contactThreshold: number;
    scheduledVisits: boolean;
  }>(),
}, (t) => [
  unique("workspace_snapshot").on(t.sourceVersion, t.id),
  index("workspaces_expiry").on(t.expiresAt),
  check("workspace_expiry", sql`${t.expiresAt} is null or ${t.expiresAt} > ${t.createdAt}`),
  check("workspace_revision", sql`${t.revision} >= 0`),
]);

// Both composite keys must agree on the source version. Only workspace cleanup cascades.
function workspaceLinks(t: {
  sourceVersion: AnySQLiteColumn;
  workspaceId: AnySQLiteColumn;
  decisionId: AnySQLiteColumn;
}) {
  return [
    foreignKey({
      columns: [t.sourceVersion, t.workspaceId],
      foreignColumns: [workspaces.sourceVersion, workspaces.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.sourceVersion, t.decisionId],
      foreignColumns: [decisions.sourceVersion, decisions.id],
    }),
  ];
}

export const reviews = sqliteTable("reviews", {
  workspaceId: text("workspace_id").notNull(),
  sourceVersion: text("source_version").notNull(),
  decisionId: integer("decision_id").notNull(),
  revision: integer("revision").notNull(),
  result: text("result", { enum: reviewResults }).notNull(),
  editedText: text("edited_text"),
  correctedOwner: text("corrected_owner", { enum: owners }),
  correctedAction: text("corrected_action"),
  feedback: text("feedback"),
  createdAt: instant("created_at").notNull().$defaultFn(() => new Date()),
}, (t) => [
  ...workspaceLinks(t),
  primaryKey({ columns: [t.workspaceId, t.decisionId, t.revision] }),
  check("review_revision", sql`${t.revision} > 0`),
  check("review_result", inArray(t.result, [...reviewResults]).inlineParams()),
  check("review_owner", inArray(t.correctedOwner, [...owners]).inlineParams()),
  check("review_change_reason", sql`${t.result} = 'approved' or length(trim(coalesce(${t.feedback}, ''))) > 0`),
  check("review_edit", sql`${t.result} != 'edited_approved' or length(trim(coalesce(${t.editedText}, ''))) > 0`),
  check("review_routing", sql`${t.result} != 'rerouted' or ${t.correctedOwner} is not null`),
]);

export const actions = sqliteTable("actions", {
  workspaceId: text("workspace_id").notNull(),
  sourceVersion: text("source_version").notNull(),
  decisionId: integer("decision_id").notNull(),
  taskType: text("task_type").notNull(),
  owner: text("owner", { enum: owners }).notNull(),
  state: text("state", { enum: taskStates }).notNull(),
  revision: integer("revision").notNull(),
}, (t) => [
  ...workspaceLinks(t),
  primaryKey({ columns: [t.workspaceId, t.decisionId, t.taskType] }),
  check("action_state", inArray(t.state, [...taskStates]).inlineParams()),
  check("action_owner", inArray(t.owner, [...owners]).inlineParams()),
  check("action_revision", sql`${t.revision} > 0`),
]);

export const auditLogs = sqliteTable("audit_logs", {
  workspaceId: text("workspace_id").notNull(),
  sourceVersion: text("source_version").notNull(),
  operationId: text("operation_id").notNull(),
  eventType: text("event_type").notNull(),
  // Workspace-level events, such as simulation changes, have no decision.
  decisionId: integer("decision_id"),
  revision: integer("revision").notNull(),
  createdAt: instant("created_at").notNull().$defaultFn(() => new Date()),
  metadata: text("metadata", { mode: "json" }).$type<{
    taskType?: string;
    reasonCode?: string;
    policyVersion?: string;
    previousOwner?: (typeof owners)[number];
    owner?: (typeof owners)[number];
    evidenceHash?: string;
    requestHash?: string;
    simulationVersion?: number;
  }>(),
}, (t) => [
  ...workspaceLinks(t),
  primaryKey({ columns: [t.workspaceId, t.operationId] }),
  index("audit_target").on(t.workspaceId, t.decisionId, t.revision),
  check("audit_revision", sql`${t.revision} >= 0`),
]);
