CREATE TABLE "text_check_usage" (
	"day" date PRIMARY KEY NOT NULL,
	"units" integer DEFAULT 0 NOT NULL,
	"half_notified_at" timestamp with time zone,
	"exhausted_notified_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "topic_posts" ADD COLUMN "content_check_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "topic_posts" ADD COLUMN "content_check_verdict" varchar(16);--> statement-breakpoint
ALTER TABLE "topic_posts" ADD CONSTRAINT "topic_posts_chk_content_check_verdict" CHECK ("topic_posts"."content_check_verdict" IN ('passed', 'flagged'));
--> statement-breakpoint
ALTER TABLE "text_check_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "text_check_usage" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.text_check_usage FROM authenticated, anon;
