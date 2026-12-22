ALTER TABLE "profiles" ADD COLUMN "avatar_check_labels" text[];--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "bio_check_categories" text[];--> statement-breakpoint
ALTER TABLE "topic_posts" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "game_comments" ADD COLUMN "content_check_categories" text[];--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "content_check_categories" text[];