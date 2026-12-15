ALTER TABLE "profiles" ADD COLUMN "avatar_check_url" varchar(1024);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "avatar_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_chk_avatar_check_verdict" CHECK ("profiles"."avatar_check_verdict" IN ('passed', 'flagged'));