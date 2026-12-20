ALTER TABLE "games" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_chk_content_check_verdict" CHECK ("games"."content_check_verdict" IN ('passed', 'flagged'));