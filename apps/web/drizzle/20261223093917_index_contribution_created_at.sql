-- `IF NOT EXISTS` lets an operator create any of these beforehand with CREATE
-- INDEX CONCURRENTLY, which the migrator's transaction cannot run; a plain
-- CREATE INDEX blocks writes to its table while it builds.
CREATE INDEX IF NOT EXISTS "idx_chunk_edit_requests_created_at" ON "chunk_edit_requests" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_position_edit_requests_created_at" ON "position_edit_requests" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_game_comments_created_at" ON "game_comments" USING btree ("created_at") WHERE deleted_at IS NULL;
