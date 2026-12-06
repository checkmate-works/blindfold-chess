CREATE TABLE "terms_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"terms_version" varchar(20) NOT NULL,
	"platform" varchar(10),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_terms_acceptance_user_version" UNIQUE("user_id","terms_version")
);
--> statement-breakpoint
CREATE TABLE "content_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid,
	"target_type" varchar(50) NOT NULL,
	"target_id" uuid NOT NULL,
	"target_author_id" uuid,
	"reason" varchar(30) NOT NULL,
	"details" text,
	"content_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"status" varchar(20) DEFAULT 'open' NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"notified_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_content_report_reporter_target_content" UNIQUE("reporter_id","target_type","target_id","content_hash"),
	CONSTRAINT "content_reports_chk_status" CHECK ("content_reports"."status" IN ('open', 'actioned', 'dismissed')),
	CONSTRAINT "content_reports_chk_resolved_at_with_status" CHECK (("content_reports"."status" = 'open') = ("content_reports"."resolved_at" IS NULL))
);
--> statement-breakpoint
CREATE INDEX "idx_content_reports_status_created" ON "content_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_content_reports_target" ON "content_reports" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "idx_content_reports_reporter" ON "content_reports" USING btree ("reporter_id");--> statement-breakpoint
CREATE INDEX "idx_content_reports_target_author" ON "content_reports" USING btree ("target_author_id");