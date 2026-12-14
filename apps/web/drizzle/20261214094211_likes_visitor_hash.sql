ALTER TABLE "likes" ADD COLUMN "visitor_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "likes" ADD CONSTRAINT "uq_like_visitor" UNIQUE("visitor_hash","target_type","target_id");--> statement-breakpoint
ALTER TABLE "likes" ADD CONSTRAINT "likes_single_actor" CHECK ("likes"."user_id" IS NULL OR "likes"."visitor_hash" IS NULL);