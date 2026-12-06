ALTER TABLE "game_tokens" ADD COLUMN "terms_version" varchar(20);--> statement-breakpoint
ALTER TABLE "game_tokens" ADD COLUMN "terms_accepted_at" timestamp with time zone;