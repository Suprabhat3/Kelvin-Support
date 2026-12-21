CREATE TABLE `actions` (
	`workspace_id` text NOT NULL,
	`source_version` text NOT NULL,
	`decision_id` integer NOT NULL,
	`task_type` text NOT NULL,
	`owner` text NOT NULL,
	`state` text NOT NULL,
	`revision` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `decision_id`, `task_type`),
	FOREIGN KEY (`source_version`,`workspace_id`) REFERENCES `workspaces`(`source_version`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_version`,`decision_id`) REFERENCES `decisions`(`source_version`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "action_state" CHECK("actions"."state" in ('pending', 'in_progress', 'reviewed')),
	CONSTRAINT "action_owner" CHECK("actions"."owner" in ('SUPPORT', 'DISPATCH', 'ESCALATIONS', 'FIELD_OPS', 'SAFETY', 'WARRANTY', 'REFUNDS', 'INSTALLATION', 'FINANCE', 'NONE')),
	CONSTRAINT "action_revision" CHECK("actions"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`workspace_id` text NOT NULL,
	`source_version` text NOT NULL,
	`operation_id` text NOT NULL,
	`event_type` text NOT NULL,
	`decision_id` integer,
	`revision` integer NOT NULL,
	`created_at` integer NOT NULL,
	`metadata` text,
	PRIMARY KEY(`workspace_id`, `operation_id`),
	FOREIGN KEY (`source_version`,`workspace_id`) REFERENCES `workspaces`(`source_version`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_version`,`decision_id`) REFERENCES `decisions`(`source_version`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "audit_revision" CHECK("audit_logs"."revision" >= 0)
);
--> statement-breakpoint
CREATE INDEX `audit_target` ON `audit_logs` (`workspace_id`,`decision_id`,`revision`);--> statement-breakpoint
CREATE TABLE `decisions` (
	`id` integer PRIMARY KEY NOT NULL,
	`source_version` text NOT NULL,
	`message_id` text NOT NULL,
	`policy_version` text NOT NULL,
	`analysis_version` text NOT NULL,
	`analysis_outcome` text NOT NULL,
	`reference` text,
	`matched_ticket` text,
	`contact_number` integer,
	`priority` text NOT NULL,
	`owner` text NOT NULL,
	`route` text NOT NULL,
	`response_mode` text NOT NULL,
	`intents` text NOT NULL,
	`risks` text NOT NULL,
	`reasons` text NOT NULL,
	`evidence` text NOT NULL,
	`primary_action` text NOT NULL,
	`actions` text NOT NULL,
	`scheduled_candidate` integer NOT NULL,
	`eligible_now` integer NOT NULL,
	`blockers` text NOT NULL,
	FOREIGN KEY (`source_version`,`message_id`) REFERENCES `messages`(`source_version`,`message_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_version`,`matched_ticket`) REFERENCES `tickets`(`source_version`,`reference`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "decision_match" CHECK("decisions"."matched_ticket" is null or "decisions"."matched_ticket" is "decisions"."reference"),
	CONSTRAINT "decision_priority" CHECK("decisions"."priority" in ('P0', 'P1', 'P2', 'P3', 'P4')),
	CONSTRAINT "decision_route" CHECK("decisions"."route" in ('READY', 'ACTION', 'HUMAN', 'TEAM', 'CLARIFY', 'LOOKUP', 'SUPPRESS')),
	CONSTRAINT "decision_owner" CHECK("decisions"."owner" in ('SUPPORT', 'DISPATCH', 'ESCALATIONS', 'FIELD_OPS', 'SAFETY', 'WARRANTY', 'REFUNDS', 'INSTALLATION', 'FINANCE', 'NONE')),
	CONSTRAINT "decision_response" CHECK("decisions"."response_mode" in ('DRAFT_READY', 'DRAFT_REQUIRES_ACTION', 'CLARIFICATION', 'HUMAN_ONLY', 'SUPPRESS')),
	CONSTRAINT "decision_analysis" CHECK("decisions"."analysis_outcome" in ('offline', 'restricted', 'success', 'timeout', 'invalid', 'unavailable')),
	CONSTRAINT "decision_shadow" CHECK(
    "decisions"."scheduled_candidate" in (0, 1) and
    ("decisions"."eligible_now" = 0 or
      ("decisions"."eligible_now" = 1 and "decisions"."scheduled_candidate" = 1 and "decisions"."route" = 'READY'
       and json_type("decisions"."blockers") = 'array' and json_array_length("decisions"."blockers") = 0))
  )
);
--> statement-breakpoint
CREATE INDEX `decisions_queue` ON `decisions` (`source_version`,`policy_version`,`analysis_version`,`priority`);--> statement-breakpoint
CREATE INDEX `decisions_reference` ON `decisions` (`source_version`,`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `decision_evaluation` ON `decisions` (`source_version`,`message_id`,`policy_version`,`analysis_version`);--> statement-breakpoint
CREATE UNIQUE INDEX `decision_snapshot` ON `decisions` (`source_version`,`id`);--> statement-breakpoint
CREATE TABLE `drafts` (
	`decision_id` integer PRIMARY KEY NOT NULL,
	`template_version` text NOT NULL,
	`language` text NOT NULL,
	`body` text NOT NULL,
	`validated` integer NOT NULL,
	`validation_issues` text NOT NULL,
	FOREIGN KEY (`decision_id`) REFERENCES `decisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`source_version` text NOT NULL,
	`message_id` text NOT NULL,
	`received_at` integer NOT NULL,
	`masked_subject` text NOT NULL,
	`masked_body` text NOT NULL,
	`redaction_types` text NOT NULL,
	PRIMARY KEY(`source_version`, `message_id`)
);
--> statement-breakpoint
CREATE INDEX `messages_timeline` ON `messages` (`source_version`,`received_at`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`workspace_id` text NOT NULL,
	`source_version` text NOT NULL,
	`decision_id` integer NOT NULL,
	`revision` integer NOT NULL,
	`result` text NOT NULL,
	`edited_text` text,
	`corrected_owner` text,
	`corrected_action` text,
	`feedback` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `decision_id`, `revision`),
	FOREIGN KEY (`source_version`,`workspace_id`) REFERENCES `workspaces`(`source_version`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_version`,`decision_id`) REFERENCES `decisions`(`source_version`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "review_revision" CHECK("reviews"."revision" > 0),
	CONSTRAINT "review_result" CHECK("reviews"."result" in ('approved', 'edited_approved', 'rejected', 'rerouted')),
	CONSTRAINT "review_owner" CHECK("reviews"."corrected_owner" in ('SUPPORT', 'DISPATCH', 'ESCALATIONS', 'FIELD_OPS', 'SAFETY', 'WARRANTY', 'REFUNDS', 'INSTALLATION', 'FINANCE', 'NONE')),
	CONSTRAINT "review_change_reason" CHECK("reviews"."result" = 'approved' or length(trim(coalesce("reviews"."feedback", ''))) > 0),
	CONSTRAINT "review_edit" CHECK("reviews"."result" != 'edited_approved' or length(trim(coalesce("reviews"."edited_text", ''))) > 0),
	CONSTRAINT "review_routing" CHECK("reviews"."result" != 'rerouted' or "reviews"."corrected_owner" is not null)
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`source_version` text NOT NULL,
	`reference` text NOT NULL,
	`exported_at` integer NOT NULL,
	`product` text NOT NULL,
	`status` text NOT NULL,
	`visit_date` text,
	`slot` text,
	PRIMARY KEY(`source_version`, `reference`)
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`session_token_hash` text NOT NULL,
	`source_version` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer,
	`revision` integer DEFAULT 0 NOT NULL,
	`simulation` text,
	CONSTRAINT "workspace_expiry" CHECK("workspaces"."expires_at" is null or "workspaces"."expires_at" > "workspaces"."created_at"),
	CONSTRAINT "workspace_revision" CHECK("workspaces"."revision" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspaces_session_token_hash_unique` ON `workspaces` (`session_token_hash`);--> statement-breakpoint
CREATE INDEX `workspaces_expiry` ON `workspaces` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_snapshot` ON `workspaces` (`source_version`,`id`);