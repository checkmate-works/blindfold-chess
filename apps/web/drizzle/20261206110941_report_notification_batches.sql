CREATE TABLE "report_notification_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payload" jsonb NOT NULL,
	"new_report_ids" jsonb NOT NULL,
	"reminder_report_ids" jsonb NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_report_notification_batches_pending" ON "report_notification_batches" USING btree ("created_at") WHERE "report_notification_batches"."sent_at" IS NULL;--> statement-breakpoint
ALTER TABLE "report_notification_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_notification_batches" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.report_notification_batches FROM authenticated, anon;
