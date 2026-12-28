ALTER TABLE "positions" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_chk_content_check_verdict" CHECK ("positions"."content_check_verdict" IN ('passed', 'flagged'));