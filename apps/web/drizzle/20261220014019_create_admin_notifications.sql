CREATE TABLE "admin_notification_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"digest" varchar(20) NOT NULL,
	"payload" jsonb NOT NULL,
	"notification_ids" jsonb NOT NULL,
	"reminder_ids" jsonb NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_notification_deliveries_chk_digest" CHECK ("admin_notification_deliveries"."digest" IN ('action', 'info'))
);
--> statement-breakpoint
CREATE TABLE "admin_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(50) NOT NULL,
	"urgency" varchar(20) NOT NULL,
	"dedupe_key" text,
	"target_type" varchar(50),
	"target_id" uuid,
	"read_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"emailed_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_notifications_chk_urgency" CHECK ("admin_notifications"."urgency" IN ('action', 'info'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_admin_notification_deliveries_pending" ON "admin_notification_deliveries" USING btree ("digest") WHERE "admin_notification_deliveries"."sent_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_admin_notification_deliveries_digest_created" ON "admin_notification_deliveries" USING btree ("digest","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_admin_notifications_open_dedupe" ON "admin_notifications" USING btree ("dedupe_key") WHERE "admin_notifications"."resolved_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_admin_notifications_unread" ON "admin_notifications" USING btree ("created_at") WHERE "admin_notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_admin_notifications_unmailed" ON "admin_notifications" USING btree ("urgency","created_at") WHERE "admin_notifications"."emailed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_admin_notifications_created" ON "admin_notifications" USING btree ("created_at");--> statement-breakpoint
-- Carry over what the previous digest (report_notification_batches, and
-- content_reports.notified_at / reminded_at) already knew, so the first
-- emails built from admin_notifications repeat nothing.
--
-- One notification per target that has open reports, as notifyAdmins writes
-- them. It counts as already emailed only when every open report on the
-- target had been counted by an earlier digest; a target with a report no
-- digest had reached is emailed once more, as new. The reminder state is
-- that of the target's oldest open report, the first to reach 12 hours.
INSERT INTO "admin_notifications" ("kind", "urgency", "dedupe_key", "target_type", "target_id", "emailed_at", "reminded_at", "created_at")
SELECT
	'content_report',
	'action',
	'report:' || r."target_type" || ':' || r."target_id"::text,
	r."target_type",
	r."target_id",
	CASE WHEN bool_and(r."notified_at" IS NOT NULL) THEN max(r."notified_at") END,
	(array_agg(r."reminded_at" ORDER BY r."created_at", r."id"))[1],
	min(r."created_at")
FROM "content_reports" r
WHERE r."status" = 'open'
GROUP BY r."target_type", r."target_id";
--> statement-breakpoint
-- One notification per block made after the last digest that was sent had
-- counted blocks (or in the last 24 hours when none had), so those blocks
-- reach the first daily email. A block has no end to wait for, so its row is
-- written resolved, as notifyAdmins does for such kinds.
INSERT INTO "admin_notifications" ("kind", "urgency", "resolved_at", "created_at")
SELECT 'member_block', 'info', b."created_at", b."created_at"
FROM "user_blocks" b
WHERE b."created_at" > COALESCE(
	(
		SELECT max((n."payload" -> 'blocks' ->> 'countedUntil')::timestamptz)
		FROM "report_notification_batches" n
		WHERE n."sent_at" IS NOT NULL AND n."payload" -> 'blocks' IS NOT NULL
	),
	now() - interval '24 hours'
);
