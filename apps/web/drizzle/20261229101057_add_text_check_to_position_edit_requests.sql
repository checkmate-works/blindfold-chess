ALTER TABLE "position_edit_requests" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "position_edit_requests" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "position_edit_requests" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "position_edit_requests" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "position_edit_requests" ADD CONSTRAINT "position_edit_requests_chk_content_check_verdict" CHECK ("position_edit_requests"."content_check_verdict" IN ('passed', 'flagged'));