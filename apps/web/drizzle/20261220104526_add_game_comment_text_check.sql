ALTER TABLE "game_comments" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "game_comments" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "game_comments" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "game_comments" ADD CONSTRAINT "game_comments_chk_content_check_verdict" CHECK ("game_comments"."content_check_verdict" IN ('passed', 'flagged'));