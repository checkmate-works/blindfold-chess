ALTER TABLE "articles" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chunk_edit_requests" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "chunk_edit_requests" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "chunk_edit_requests" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "chunk_edit_requests" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "content_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_chk_content_check_verdict" CHECK ("articles"."content_check_verdict" IN ('passed', 'flagged'));--> statement-breakpoint
ALTER TABLE "chunk_edit_requests" ADD CONSTRAINT "chunk_edit_requests_chk_content_check_verdict" CHECK ("chunk_edit_requests"."content_check_verdict" IN ('passed', 'flagged'));--> statement-breakpoint
ALTER TABLE "chunks" ADD CONSTRAINT "chunks_chk_content_check_verdict" CHECK ("chunks"."content_check_verdict" IN ('passed', 'flagged'));