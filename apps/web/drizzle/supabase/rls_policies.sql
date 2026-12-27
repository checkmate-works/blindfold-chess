-- RLS on every `public` table, with no policies
--
-- This file is automatically applied by scripts/migrate.ts on Supabase
-- environments. It requires Supabase-managed roles (authenticated, anon) and
-- will fail on plain PostgreSQL. This is intentional.
--
-- All statements are convergent-idempotent (safe to run multiple times).
--
-- The client roles (`anon`, `authenticated`) hold no privilege on any table
-- here (the closing block of foreign_keys_and_grants.sql says why): every read
-- and write runs through the server on the Drizzle connection, which bypasses
-- RLS. RLS is still enabled on every table so that a privilege granted by
-- mistake exposes no row: with RLS on and no policy, PostgreSQL denies.
--
-- So this file creates no policy. It drops, by name, every policy earlier
-- deploys created, so a database that still has them (production) converges
-- on the next deploy. Do not add a policy here without first deciding that a
-- client role should reach the table at all; a policy can only re-implement,
-- and so drift from, the rules the server applies.
--
-- Some tables are also FORCEd, so that even the table owner obeys RLS unless
-- it has BYPASSRLS.

-- =============================================================================
-- user_roles
-- =============================================================================
ALTER TABLE "user_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_roles" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- profiles
-- =============================================================================
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_policy" ON "profiles";

DROP POLICY IF EXISTS "profiles_insert_policy" ON "profiles";

DROP POLICY IF EXISTS "profiles_update_policy" ON "profiles";

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS profiles_updated_at ON "profiles";
CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON "profiles"
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================================================
-- likes
-- =============================================================================
ALTER TABLE "likes" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "likes_select" ON "likes";

DROP POLICY IF EXISTS "likes_insert" ON "likes";

DROP POLICY IF EXISTS "likes_delete" ON "likes";

-- Renaming the table from `topic_post_likes` kept its policies under their old
-- names, so the drops above never matched them and production still carried
-- this owner-scoped INSERT / DELETE pair after the write grants were revoked.
DROP POLICY IF EXISTS "topic_post_likes_select" ON "likes";
DROP POLICY IF EXISTS "topic_post_likes_insert" ON "likes";
DROP POLICY IF EXISTS "topic_post_likes_delete" ON "likes";

-- =============================================================================
-- user_follows
-- =============================================================================
ALTER TABLE "user_follows" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_follows_select" ON "user_follows";

DROP POLICY IF EXISTS "user_follows_insert" ON "user_follows";

DROP POLICY IF EXISTS "user_follows_delete" ON "user_follows";

-- =============================================================================
-- user_blocks
-- =============================================================================
ALTER TABLE "user_blocks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_blocks_select" ON "user_blocks";

DROP POLICY IF EXISTS "user_blocks_insert" ON "user_blocks";

DROP POLICY IF EXISTS "user_blocks_delete" ON "user_blocks";

-- =============================================================================
-- moderation_actions
-- =============================================================================
ALTER TABLE "moderation_actions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "moderation_actions_select" ON "moderation_actions";

DROP POLICY IF EXISTS "moderation_actions_insert" ON "moderation_actions";

-- =============================================================================
-- topic_posts
-- =============================================================================
ALTER TABLE "topic_posts" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "topic_posts_select" ON "topic_posts";

DROP POLICY IF EXISTS "topic_posts_insert" ON "topic_posts";

DROP POLICY IF EXISTS "topic_posts_delete" ON "topic_posts";

DROP POLICY IF EXISTS "topic_posts_update" ON "topic_posts";

-- =============================================================================
-- user_activity_log
-- =============================================================================
ALTER TABLE "user_activity_log" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_activity_log_select" ON "user_activity_log";

DROP POLICY IF EXISTS "user_activity_log_insert" ON "user_activity_log";

-- =============================================================================
-- notifications
-- =============================================================================
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select" ON "notifications";

DROP POLICY IF EXISTS "notifications_update" ON "notifications";

DROP POLICY IF EXISTS "notifications_delete" ON "notifications";

-- =============================================================================
-- notification_mutes
-- =============================================================================
ALTER TABLE "notification_mutes" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_mutes_select" ON "notification_mutes";

DROP POLICY IF EXISTS "notification_mutes_insert" ON "notification_mutes";

DROP POLICY IF EXISTS "notification_mutes_delete" ON "notification_mutes";

-- =============================================================================
-- chess_openings
-- =============================================================================
ALTER TABLE "chess_openings" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chess_openings_select" ON "chess_openings";

-- =============================================================================
-- challenge_results
-- =============================================================================
ALTER TABLE "challenge_results" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "challenge_results_select" ON "challenge_results";

DROP POLICY IF EXISTS "challenge_results_insert" ON "challenge_results";

-- =============================================================================
-- challenge_best_scores
-- =============================================================================
ALTER TABLE "challenge_best_scores" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "challenge_best_scores_select" ON "challenge_best_scores";

DROP POLICY IF EXISTS "challenge_best_scores_insert" ON "challenge_best_scores";
DROP POLICY IF EXISTS "challenge_best_scores_update" ON "challenge_best_scores";

-- =============================================================================
-- challenge_attempts
-- =============================================================================
ALTER TABLE "challenge_attempts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "challenge_attempts" FORCE ROW LEVEL SECURITY;

-- No policies. A row holds every question of a running challenge, including
-- the ones not yet shown to the player; a client that could read it would know
-- every answer in advance, and one that could write it would set its own
-- score. Only the server's Drizzle connection reads and writes it (the grants
-- are revoked in foreign_keys_and_grants.sql too).

-- =============================================================================
-- article_images
-- =============================================================================
ALTER TABLE "article_images" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "article_images_select" ON "article_images";

DROP POLICY IF EXISTS "article_images_insert_admin" ON "article_images";

DROP POLICY IF EXISTS "article_images_delete_admin" ON "article_images";

-- =============================================================================
-- feed_items
-- =============================================================================
ALTER TABLE "feed_items" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feed_items_select" ON "feed_items";

DROP POLICY IF EXISTS "feed_items_insert" ON "feed_items";

-- =============================================================================
-- join_announcement_decisions
-- =============================================================================
ALTER TABLE "join_announcement_decisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "join_announcement_decisions" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- content_reports (server-side only; deny-by-default)
-- =============================================================================
-- RLS on with no policy, so a grant re-added by mistake still exposes no row.
-- The app's Drizzle connection bypasses RLS, so this does not decide what a
-- viewer may report; `loadReportTarget` does.
ALTER TABLE "content_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_reports" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- terms_acceptances (server-side only; deny-by-default)
-- =============================================================================
ALTER TABLE "terms_acceptances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "terms_acceptances" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- position_drafts (server-side only; deny-by-default)
-- =============================================================================
-- A member's unpublished work, visible to its author alone. RLS on and forced
-- with no policy, so a client grant re-added by mistake still exposes no row.
-- The app's Drizzle connection bypasses RLS; ownership is enforced by every
-- query filtering on both id and user_id, so a draft's existence is never
-- revealed to anyone else.
ALTER TABLE "position_drafts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "position_drafts" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- stripe_customers
-- =============================================================================
ALTER TABLE "stripe_customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stripe_customers" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stripe_customers_select" ON "stripe_customers";

-- =============================================================================
-- subscriptions
-- =============================================================================
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscriptions_select" ON "subscriptions";

-- =============================================================================
-- stripe_webhook_events
-- =============================================================================
ALTER TABLE "stripe_webhook_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stripe_webhook_events" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- user_interview_answers
-- =============================================================================
ALTER TABLE "user_interview_answers" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_interview_answers_select" ON "user_interview_answers";

DROP POLICY IF EXISTS "user_interview_answers_insert" ON "user_interview_answers";

DROP POLICY IF EXISTS "user_interview_answers_delete" ON "user_interview_answers";

DROP POLICY IF EXISTS "user_interview_answers_update" ON "user_interview_answers";

-- =============================================================================
-- ranks
-- =============================================================================
ALTER TABLE "ranks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ranks_select_policy" ON "ranks";

-- =============================================================================
-- user_ranks
-- =============================================================================
ALTER TABLE "user_ranks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_ranks_select_policy" ON "user_ranks";

-- =============================================================================
-- dojo_step_completions
-- =============================================================================
ALTER TABLE "dojo_step_completions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dojo_step_completions_select_policy" ON "dojo_step_completions";

-- =============================================================================
-- apple_refresh_tokens
-- =============================================================================
ALTER TABLE "apple_refresh_tokens" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- signup_platforms
-- =============================================================================
ALTER TABLE "signup_platforms" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- user_activity_days
-- =============================================================================
ALTER TABLE "user_activity_days" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- user_streak_preferences
-- =============================================================================
ALTER TABLE "user_streak_preferences" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- push_tokens
-- =============================================================================
ALTER TABLE "push_tokens" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- achievements
-- =============================================================================
ALTER TABLE "achievements" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "achievements_select_policy" ON "achievements";

-- =============================================================================
-- user_achievements
-- =============================================================================
ALTER TABLE "user_achievements" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_achievements_select_policy" ON "user_achievements";

-- =============================================================================
-- exp_events
-- =============================================================================
ALTER TABLE "exp_events" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exp_events_select_policy" ON "exp_events";

-- =============================================================================
-- user_exp
-- =============================================================================
ALTER TABLE "user_exp" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_exp_select_policy" ON "user_exp";

-- =============================================================================
-- positions
-- =============================================================================
ALTER TABLE "positions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "positions_select" ON "positions";

DROP POLICY IF EXISTS "positions_insert" ON "positions";

DROP POLICY IF EXISTS "positions_update" ON "positions";

-- =============================================================================
-- chunks
-- =============================================================================
ALTER TABLE "chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chunks_select" ON "chunks";

DROP POLICY IF EXISTS "chunks_insert" ON "chunks";

DROP POLICY IF EXISTS "chunks_update" ON "chunks";

-- =============================================================================
-- chunk_edit_requests
-- =============================================================================
ALTER TABLE "chunk_edit_requests" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chunk_edit_requests_select" ON "chunk_edit_requests";

DROP POLICY IF EXISTS "chunk_edit_requests_insert" ON "chunk_edit_requests";

DROP POLICY IF EXISTS "chunk_edit_requests_update" ON "chunk_edit_requests";

-- =============================================================================
-- position_edit_requests
-- =============================================================================
ALTER TABLE "position_edit_requests" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_edit_requests_select" ON "position_edit_requests";

DROP POLICY IF EXISTS "position_edit_requests_insert" ON "position_edit_requests";

DROP POLICY IF EXISTS "position_edit_requests_update" ON "position_edit_requests";

-- =============================================================================
-- position_content_revisions
-- =============================================================================
ALTER TABLE "position_content_revisions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_content_revisions_select" ON "position_content_revisions";

-- =============================================================================
-- chunk_feedback_topics
-- =============================================================================
ALTER TABLE "chunk_feedback_topics" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chunk_feedback_topics_select" ON "chunk_feedback_topics";

DROP POLICY IF EXISTS "chunk_feedback_topics_insert" ON "chunk_feedback_topics";

DROP POLICY IF EXISTS "chunk_feedback_topics_delete" ON "chunk_feedback_topics";

-- =============================================================================
-- position_chunks
-- =============================================================================
ALTER TABLE "position_chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_chunks_select" ON "position_chunks";

DROP POLICY IF EXISTS "position_chunks_insert" ON "position_chunks";

DROP POLICY IF EXISTS "position_chunks_delete" ON "position_chunks";

-- =============================================================================
-- position_themes
-- =============================================================================
ALTER TABLE "position_themes" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_themes_select" ON "position_themes";

DROP POLICY IF EXISTS "position_themes_insert" ON "position_themes";

DROP POLICY IF EXISTS "position_themes_delete" ON "position_themes";

-- =============================================================================
-- puzzle_solutions
-- =============================================================================
ALTER TABLE "puzzle_solutions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "puzzle_solutions_select_policy" ON "puzzle_solutions";

-- =============================================================================
-- featured_puzzles
-- =============================================================================
-- No policies and no grants: all reads/writes go through server-side Drizzle
-- (BYPASSRLS role). Deny-by-default is load-bearing here, not just posture: pool
-- membership must live where a puzzle's author cannot reach it via PostgREST, or
-- authors could feature their own puzzles. (`positions` itself no longer has an
-- owner-writable UPDATE policy either, but keeping this table unreachable is the
-- guarantee that does not depend on that.)
ALTER TABLE "featured_puzzles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "featured_puzzles" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- featured_memory_positions
-- =============================================================================
-- Same reasoning as featured_puzzles above: membership must live where a
-- position's author cannot reach it via PostgREST.
ALTER TABLE "featured_memory_positions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "featured_memory_positions" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- announcements
-- =============================================================================
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "announcements" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- articles
-- =============================================================================
ALTER TABLE "articles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "articles" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- positions
-- =============================================================================
ALTER TABLE "positions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "positions" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- chunks
-- =============================================================================
ALTER TABLE "chunks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chunks" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- position_chunks
-- =============================================================================
ALTER TABLE "position_chunks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "position_chunks" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- topic_post_ratings
-- =============================================================================
ALTER TABLE "topic_post_ratings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "topic_post_ratings" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- rate_limit_events
-- =============================================================================
ALTER TABLE "rate_limit_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_events" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- rate_limit_key_events
-- =============================================================================
ALTER TABLE "rate_limit_key_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_key_events" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- post_game_pgn_attachments
-- =============================================================================
ALTER TABLE "post_game_pgn_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_game_pgn_attachments_select" ON "post_game_pgn_attachments";

DROP POLICY IF EXISTS "post_game_pgn_attachments_insert" ON "post_game_pgn_attachments";
DROP POLICY IF EXISTS "post_game_pgn_attachments_delete" ON "post_game_pgn_attachments";

-- =============================================================================
-- post_game_embed_attachments
-- =============================================================================
ALTER TABLE "post_game_embed_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_game_embed_attachments_select" ON "post_game_embed_attachments";

DROP POLICY IF EXISTS "post_game_embed_attachments_insert" ON "post_game_embed_attachments";

DROP POLICY IF EXISTS "post_game_embed_attachments_delete" ON "post_game_embed_attachments";

-- =============================================================================
-- post_image_attachments
-- =============================================================================
ALTER TABLE "post_image_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_image_attachments_select" ON "post_image_attachments";

DROP POLICY IF EXISTS "post_image_attachments_insert" ON "post_image_attachments";

DROP POLICY IF EXISTS "post_image_attachments_delete" ON "post_image_attachments";

-- =============================================================================
-- post_fen_attachments
-- =============================================================================
ALTER TABLE "post_fen_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_fen_attachments_select" ON "post_fen_attachments";

DROP POLICY IF EXISTS "post_fen_attachments_insert" ON "post_fen_attachments";

DROP POLICY IF EXISTS "post_fen_attachments_delete" ON "post_fen_attachments";

-- =============================================================================
-- post_video_attachments
-- =============================================================================
ALTER TABLE "post_video_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_video_attachments_select" ON "post_video_attachments";

DROP POLICY IF EXISTS "post_video_attachments_insert" ON "post_video_attachments";

DROP POLICY IF EXISTS "post_video_attachments_delete" ON "post_video_attachments";

-- =============================================================================
-- games
-- =============================================================================
ALTER TABLE "games" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "games_select" ON "games";

-- =============================================================================
-- game_tokens
-- =============================================================================
ALTER TABLE "game_tokens" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- game_comments
-- =============================================================================
ALTER TABLE "game_comments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_comments_select" ON "game_comments";

-- =============================================================================
-- game_chunks
-- =============================================================================
ALTER TABLE "game_chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_chunks_select" ON "game_chunks";

-- =============================================================================
-- game_ai_reviews
-- =============================================================================
ALTER TABLE "game_ai_reviews" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_ai_reviews_select" ON "game_ai_reviews";

-- =============================================================================
-- game_ai_review_jobs
-- =============================================================================
ALTER TABLE "game_ai_review_jobs" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- repertoires (型 — UGC course) + lines + opening links
-- =============================================================================
ALTER TABLE "repertoires" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoires_select" ON "repertoires";

ALTER TABLE "repertoire_lines" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_lines_select" ON "repertoire_lines";

ALTER TABLE "repertoire_openings" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_openings_select" ON "repertoire_openings";

ALTER TABLE "repertoire_chapters" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_chapters_select" ON "repertoire_chapters";

ALTER TABLE "repertoire_annotations" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_annotations_select" ON "repertoire_annotations";

-- =============================================================================
-- =============================================================================
ALTER TABLE "repertoire_chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_chunks_select" ON "repertoire_chunks";

ALTER TABLE "repertoire_reviews" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_reviews_select" ON "repertoire_reviews";

ALTER TABLE "repertoire_deviations" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_deviations_select" ON "repertoire_deviations";

-- =============================================================================
-- Reference / taxonomy master data
-- =============================================================================

ALTER TABLE "glossary_terms" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_terms_select" ON "glossary_terms";

ALTER TABLE "glossary_term_translations" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_translations_select" ON "glossary_term_translations";

ALTER TABLE "glossary_term_aliases" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_aliases_select" ON "glossary_term_aliases";

ALTER TABLE "glossary_term_positions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_positions_select" ON "glossary_term_positions";

ALTER TABLE "glossary_term_relations" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_relations_select" ON "glossary_term_relations";

ALTER TABLE "article_categories" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_categories_select" ON "article_categories";

ALTER TABLE "article_category_translations" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_category_translations_select" ON "article_category_translations";

ALTER TABLE "article_tags" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_tags_select" ON "article_tags";

ALTER TABLE "article_practice_modules" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_practice_modules_select" ON "article_practice_modules";

ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tags_select" ON "tags";

ALTER TABLE "position_tags" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "position_tags_select" ON "position_tags";

ALTER TABLE "report_resolution_claims" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_resolution_claims" FORCE ROW LEVEL SECURITY;

-- admin_notifications / admin_notification_deliveries (server-side only;
-- deny-by-default). The admin inbox and the emails built from it. No policy
-- and no grant: only the server's Drizzle connection reads and writes them,
-- behind the admin gate of the pages that show them.
ALTER TABLE "admin_notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "admin_notifications" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_notifications FROM authenticated, anon;
ALTER TABLE "admin_notification_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "admin_notification_deliveries" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_notification_deliveries FROM authenticated, anon;

ALTER TABLE "text_check_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "text_check_usage" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.text_check_usage FROM authenticated, anon;

-- consent_answer_counts (server-side only; deny-by-default). Daily totals of
-- the cookie banner's button presses, written by POST /api/consent.
ALTER TABLE "consent_answer_counts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "consent_answer_counts" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.consent_answer_counts FROM authenticated, anon;

-- consent_banner_views (server-side only; deny-by-default). Daily totals of
-- how often the cookie banner was shown, written by POST /api/consent.
ALTER TABLE "consent_banner_views" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "consent_banner_views" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.consent_banner_views FROM authenticated, anon;
