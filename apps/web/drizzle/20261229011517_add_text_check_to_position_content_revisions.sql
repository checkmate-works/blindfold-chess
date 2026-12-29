ALTER TABLE "position_content_revisions" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "position_content_revisions" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "position_content_revisions" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "position_content_revisions" ADD CONSTRAINT "position_content_revisions_chk_content_check_verdict" CHECK ("position_content_revisions"."content_check_verdict" IN ('passed', 'flagged'));