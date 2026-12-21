ALTER TABLE "articles" ADD COLUMN "author_id" uuid;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "origin" varchar(20) DEFAULT 'editorial' NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_articles_author" ON "articles" USING btree ("author_id");--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_member_author" CHECK (origin = 'member' OR author_id IS NULL);