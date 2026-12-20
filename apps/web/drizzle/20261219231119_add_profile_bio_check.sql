ALTER TABLE "profiles" ADD COLUMN "bio_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "bio_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "bio_check_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_chk_bio_check_verdict" CHECK ("profiles"."bio_check_verdict" IN ('passed', 'flagged'));