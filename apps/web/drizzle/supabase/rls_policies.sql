-- RLS Policies and Triggers
-- This file enables RLS and creates policies for tables that require
-- row-level security in Supabase environments.
--
-- This file is automatically applied by scripts/migrate.ts on Supabase environments.
-- It requires Supabase-managed roles (supabase_auth_admin, authenticated, anon)
-- and auth.uid() — it will fail on local PostgreSQL. This is intentional.
--
-- All statements are convergent-idempotent (safe to run multiple times).
-- Re-running will recreate policies and triggers to match the expected
-- definitions, correcting any configuration drift.
--
-- Read-only for client roles
-- --------------------------
-- Every policy this file creates is FOR SELECT. `anon` and `authenticated` hold
-- no INSERT / UPDATE / DELETE on any `public` table (see the closing block of
-- foreign_keys_and_grants.sql), and no write policy exists for a re-added grant
-- to fall through to: RLS enabled with no matching policy denies. Every write
-- runs through a Server Action or cron on the Drizzle connection, which
-- bypasses RLS.
--
-- The write policies that used to exist are still dropped by name below, so a
-- database that has them (production) converges on the next deploy. They were
-- removed because a policy can only answer "is this row yours?", while what
-- the Server Actions enforce is everything else: format and reserved-name
-- checks, content filters, rate limits, bans, blocks. Any table a
-- client could write through PostgREST was a way around all of it — a user
-- without a profile yet could, for example, INSERT one with a reserved or
-- malformed username directly.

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
CREATE POLICY "profiles_select_policy" ON "profiles"
  FOR SELECT USING (deleted_at IS NULL);

DROP POLICY IF EXISTS "profiles_insert_policy" ON "profiles";

-- No UPDATE policy: `auth.uid() = id` reads like "your own profile" but grants
-- "any column of your own row", and the columns that matter here (`username`,
-- `banned_at`, `deleted_at`, `hidden_from_leaderboard`) are not the user's to
-- set. See foreign_keys_and_grants.sql for the full list. Profile edits go
-- through the validating Server Actions on the service-role connection; dropping
-- the policy makes a re-added grant deny instead of reopening this.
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
CREATE POLICY "likes_select" ON "likes"
  FOR SELECT USING (true);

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
CREATE POLICY "user_follows_select" ON "user_follows"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "user_follows_insert" ON "user_follows";

DROP POLICY IF EXISTS "user_follows_delete" ON "user_follows";

-- =============================================================================
-- user_blocks
-- =============================================================================
ALTER TABLE "user_blocks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_blocks_select" ON "user_blocks";
CREATE POLICY "user_blocks_select" ON "user_blocks"
  FOR SELECT USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "user_blocks_insert" ON "user_blocks";

DROP POLICY IF EXISTS "user_blocks_delete" ON "user_blocks";

-- =============================================================================
-- moderation_actions
-- =============================================================================
ALTER TABLE "moderation_actions" ENABLE ROW LEVEL SECURITY;

-- Only admins can read moderation actions (check user_roles)
DROP POLICY IF EXISTS "moderation_actions_select" ON "moderation_actions";
CREATE POLICY "moderation_actions_select" ON "moderation_actions"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_roles
      WHERE user_roles.user_id = auth.uid()
      AND user_roles.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "moderation_actions_insert" ON "moderation_actions";

-- =============================================================================
-- topic_posts
-- =============================================================================
-- Direct API reads must exclude soft-deleted content just like app queries.
-- The service-role connection bypasses RLS for moderation and retention.
--
-- A comment on a repertoire, or on one of its moves, is as visible as the
-- repertoire: the same "public parent or owner" gate as repertoire_lines.
-- Without it the comments of a private or followers-only course could be
-- listed with the publishable key, repertoire id included, while the course
-- itself stayed hidden. followers_only is not opened here either — fail-closed
-- for direct API reads, like the parent's own policy; the app reads comments
-- through the service role and applies the follower tier itself.
--
-- topic_key is the repertoire id for 'repertoire' and
-- `<repertoire id>_<position hash>` for 'repertoire_move', so the text before
-- the first underscore is the id in both.
--
-- The attachment tables and the post-images bucket gate on
-- `EXISTS (SELECT 1 FROM topic_posts ...)`, which runs under this policy, so
-- they inherit the restriction without repeating it.
ALTER TABLE "topic_posts" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "topic_posts_select" ON "topic_posts";
CREATE POLICY "topic_posts_select" ON "topic_posts"
  FOR SELECT USING (
    deleted_at IS NULL
    AND (
      topic_type NOT IN ('repertoire', 'repertoire_move')
      OR EXISTS (
        SELECT 1 FROM public.repertoires r
        WHERE r.id::text = split_part(topic_posts.topic_key, '_', 1)
          AND r.deleted_at IS NULL
          AND (r.status = 'public' OR auth.uid() = r.user_id)
      )
    )
  );

DROP POLICY IF EXISTS "topic_posts_insert" ON "topic_posts";

-- No DELETE policy: user-initiated deletion is a soft-delete plus grant revoke
-- in one transaction (`@/lib/topic-posts/delete-core`), neither of which a
-- row-level DELETE performs. Physical deletion belongs to the
-- account-purge cron on the service role.
DROP POLICY IF EXISTS "topic_posts_delete" ON "topic_posts";

-- No UPDATE policy: `authenticated` has no UPDATE grant on this table (see
-- foreign_keys_and_grants.sql). Dropped rather than left in place so that
-- re-adding the grant by mistake fails closed (RLS enabled + no matching policy
-- = deny) instead of restoring the "own row, any column" hole that let an author
-- clear `deleted_at` and undo a moderation delete. Owner edits run through the
-- service-role Server Actions, which bypass RLS.
DROP POLICY IF EXISTS "topic_posts_update" ON "topic_posts";

-- =============================================================================
-- user_activity_log
-- =============================================================================
ALTER TABLE "user_activity_log" ENABLE ROW LEVEL SECURITY;

-- Only admins can read activity logs
DROP POLICY IF EXISTS "user_activity_log_select" ON "user_activity_log";
CREATE POLICY "user_activity_log_select" ON "user_activity_log"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_roles
      WHERE user_roles.user_id = auth.uid()
      AND user_roles.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "user_activity_log_insert" ON "user_activity_log";

-- =============================================================================
-- notifications
-- =============================================================================
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;

-- Users can read their own notifications
DROP POLICY IF EXISTS "notifications_select" ON "notifications";
CREATE POLICY "notifications_select" ON "notifications"
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_update" ON "notifications";

DROP POLICY IF EXISTS "notifications_delete" ON "notifications";

-- =============================================================================
-- notification_mutes
-- =============================================================================
ALTER TABLE "notification_mutes" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_mutes_select" ON "notification_mutes";
CREATE POLICY "notification_mutes_select" ON "notification_mutes"
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notification_mutes_insert" ON "notification_mutes";

DROP POLICY IF EXISTS "notification_mutes_delete" ON "notification_mutes";

-- =============================================================================
-- chess_openings (master data — public read, service role only write)
-- =============================================================================
ALTER TABLE "chess_openings" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chess_openings_select" ON "chess_openings";
CREATE POLICY "chess_openings_select" ON "chess_openings"
  FOR SELECT USING (true);

-- =============================================================================
-- challenge_results
-- =============================================================================
ALTER TABLE "challenge_results" ENABLE ROW LEVEL SECURITY;

-- A result removed by moderation (deleted_at set) is unreadable to `anon` and
-- `authenticated`: both hold a SELECT grant, so without this condition the
-- removed score would still be served through PostgREST after every ranking
-- query in the app stopped showing it. The admin pages are unaffected because
-- the server reads over its direct database connection, which bypasses RLS.
DROP POLICY IF EXISTS "challenge_results_select" ON "challenge_results";
CREATE POLICY "challenge_results_select" ON "challenge_results"
  FOR SELECT USING (deleted_at IS NULL);

-- No INSERT policy: scores are written by the service role only. A client
-- INSERT is a self-reported achievement that RLS cannot validate — it can prove
-- the row is yours, not that you earned it. Dropped rather than kept so a
-- re-added grant denies instead of trusting the client again.
DROP POLICY IF EXISTS "challenge_results_insert" ON "challenge_results";

-- =============================================================================
-- challenge_best_scores
-- =============================================================================
ALTER TABLE "challenge_best_scores" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "challenge_best_scores_select" ON "challenge_best_scores";
CREATE POLICY "challenge_best_scores_select" ON "challenge_best_scores"
  FOR SELECT USING (true);

-- No INSERT / UPDATE policy — see challenge_results above. This table is also
-- the source the `challenge_score` rank requirement evaluates, so a client-
-- writable score is a client-writable belt rank.
DROP POLICY IF EXISTS "challenge_best_scores_insert" ON "challenge_best_scores";
DROP POLICY IF EXISTS "challenge_best_scores_update" ON "challenge_best_scores";

-- =============================================================================
-- challenge_attempts (server-side only; deny-by-default)
-- =============================================================================
ALTER TABLE "challenge_attempts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "challenge_attempts" FORCE ROW LEVEL SECURITY;

-- No policies. A row holds every question of a running challenge, including
-- the ones not yet shown to the player; a client that could read it would know
-- every answer in advance, and one that could write it would set its own
-- score. Only the server's Drizzle connection reads and writes it (the grants
-- are revoked in foreign_keys_and_grants.sql too).

-- =============================================================================
-- article_images (admin-only write, public read)
-- =============================================================================
ALTER TABLE "article_images" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "article_images_select" ON "article_images";
CREATE POLICY "article_images_select" ON "article_images"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "article_images_insert_admin" ON "article_images";

DROP POLICY IF EXISTS "article_images_delete_admin" ON "article_images";

-- =============================================================================
-- feed_items (public timeline — public read, service-role write)
-- =============================================================================
ALTER TABLE "feed_items" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feed_items_select" ON "feed_items";
CREATE POLICY "feed_items_select" ON "feed_items"
  FOR SELECT USING (true);

-- No INSERT policy: feed rows are emitted by the service role alongside the
-- entity they announce. A per-row owner check is not a meaningful guard here
-- because the damage lives in the other columns (`entity_type` / `entity_id` /
-- `metadata` / `created_at`), which RLS cannot constrain. Dropped so a re-added
-- grant denies instead of reopening timeline forgery.
DROP POLICY IF EXISTS "feed_items_insert" ON "feed_items";

-- =============================================================================
-- join_announcement_decisions (server-side only; deny-by-default)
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
-- stripe_customers (server-side only; deny-by-default)
-- =============================================================================
ALTER TABLE "stripe_customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stripe_customers" FORCE ROW LEVEL SECURITY;

-- The owner-scoped SELECT policy is dropped and not recreated. No PostgREST
-- client reads this table (the grant is revoked in foreign_keys_and_grants.sql
-- too), and a policy with no grant behind it is a policy someone will one day
-- "fix" by adding the grant back.
DROP POLICY IF EXISTS "stripe_customers_select" ON "stripe_customers";

-- =============================================================================
-- subscriptions (server-side only; deny-by-default)
-- =============================================================================
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;

-- Dropped for the same reason as stripe_customers_select above.
DROP POLICY IF EXISTS "subscriptions_select" ON "subscriptions";

-- =============================================================================
-- stripe_webhook_events (server-side only; deny-by-default)
-- =============================================================================
ALTER TABLE "stripe_webhook_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stripe_webhook_events" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- user_interview_answers (public read, service-role write)
-- =============================================================================
ALTER TABLE "user_interview_answers" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_interview_answers_select" ON "user_interview_answers";
CREATE POLICY "user_interview_answers_select" ON "user_interview_answers"
  FOR SELECT USING (deleted_at IS NULL);

DROP POLICY IF EXISTS "user_interview_answers_insert" ON "user_interview_answers";

DROP POLICY IF EXISTS "user_interview_answers_delete" ON "user_interview_answers";

DROP POLICY IF EXISTS "user_interview_answers_update" ON "user_interview_answers";

-- =============================================================================
-- ranks (master data — read-only for all, write via service role only)
-- =============================================================================
ALTER TABLE "ranks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ranks_select_policy" ON "ranks";
CREATE POLICY "ranks_select_policy" ON "ranks"
  FOR SELECT USING (true);

-- =============================================================================
-- user_ranks (read-only for authenticated, write via service role only)
-- =============================================================================
ALTER TABLE "user_ranks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_ranks_select_policy" ON "user_ranks";
CREATE POLICY "user_ranks_select_policy" ON "user_ranks"
  FOR SELECT USING (true);

-- =============================================================================
-- dojo_step_completions (completed dojo steps — own-row SELECT, server-only write)
-- =============================================================================
-- Only the user reads their own progress; no screen shows another user's.
-- There are no write policies: rows are written by the server on the Drizzle
-- connection, and `exam:` rows only after the server grades the answer.
ALTER TABLE "dojo_step_completions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dojo_step_completions_select_policy" ON "dojo_step_completions";
CREATE POLICY "dojo_step_completions_select_policy" ON "dojo_step_completions"
  FOR SELECT USING (auth.uid() = user_id);

-- =============================================================================
-- apple_refresh_tokens (Sign in with Apple tokens — no client access at all)
-- =============================================================================
-- RLS on with no policy, so a grant re-added by mistake still exposes no row.
ALTER TABLE "apple_refresh_tokens" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- signup_platforms (where a member registered — server only)
-- =============================================================================
-- RLS on with no policy, so a grant re-added by mistake still exposes no row.
ALTER TABLE "signup_platforms" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- user_activity_days (the days a member practised — server only)
-- =============================================================================
-- RLS on with no policy, so a grant re-added by mistake still exposes no row.
ALTER TABLE "user_activity_days" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- user_streak_preferences (streak settings — server only)
-- =============================================================================
-- RLS on with no policy, so a grant re-added by mistake still exposes no row.
ALTER TABLE "user_streak_preferences" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- push_tokens (push addresses — no client access at all)
-- =============================================================================
-- RLS on with no policy, so a grant re-added by mistake still exposes no row.
ALTER TABLE "push_tokens" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- achievements (master data — public read, service role only write)
-- =============================================================================
ALTER TABLE "achievements" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "achievements_select_policy" ON "achievements";
CREATE POLICY "achievements_select_policy" ON "achievements"
  FOR SELECT USING (true);

-- =============================================================================
-- user_achievements (immutable log — public read, service role only write)
-- =============================================================================
ALTER TABLE "user_achievements" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_achievements_select_policy" ON "user_achievements";
CREATE POLICY "user_achievements_select_policy" ON "user_achievements"
  FOR SELECT USING (true);

-- =============================================================================
-- exp_events (append-only Exp log — authenticated SELECT own rows, service role only write)
-- =============================================================================
ALTER TABLE "exp_events" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "exp_events_select_policy" ON "exp_events";
CREATE POLICY "exp_events_select_policy" ON "exp_events"
  FOR SELECT USING (auth.uid() = user_id);

-- =============================================================================
-- user_exp (cumulative Exp cache — public read, service role only write)
-- =============================================================================
ALTER TABLE "user_exp" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_exp_select_policy" ON "user_exp";
CREATE POLICY "user_exp_select_policy" ON "user_exp"
  FOR SELECT USING (true);

-- =============================================================================
-- positions (UGC — public read for catalog, service-role write)
-- =============================================================================
-- Positions are user-submitted chess boards used across multiple practice
-- modules. SELECT is public for non-deleted rows, matching catalog listings.
-- Owners DO create, edit and deprecate their own
-- positions, but only through the Server Actions, which re-validate and keep
-- the revision history. RLS cannot express "own row except `deleted_at`", so an
-- owner-writable UPDATE policy would let an author undo an admin soft-delete.
ALTER TABLE "positions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "positions_select" ON "positions";
CREATE POLICY "positions_select" ON "positions"
  FOR SELECT USING (deleted_at IS NULL);

DROP POLICY IF EXISTS "positions_insert" ON "positions";

-- No UPDATE policy — see the topic_posts note above. Deny-by-default keeps a
-- future re-grant from reopening the `deleted_at` restore path.
DROP POLICY IF EXISTS "positions_update" ON "positions";

-- =============================================================================
-- chunks (UGC public catalog — open read, service-role write)
-- =============================================================================
-- Chunks are user-submitted but function as a global public catalog: anyone
-- can SELECT non-deleted rows, including drafts used for collaboration.
-- Creating, editing and logical delete via `deleted_at` are
-- owner-initiated yet service-role-executed, for the same reason as positions
-- above. Physical DELETE is service-role only.
-- RLS also excludes soft-deleted rows from direct API reads. Admin tooling
-- uses the service-role connection, which bypasses RLS and can still see them.
ALTER TABLE "chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chunks_select" ON "chunks";
CREATE POLICY "chunks_select" ON "chunks"
  FOR SELECT USING (deleted_at IS NULL);

DROP POLICY IF EXISTS "chunks_insert" ON "chunks";

-- No UPDATE policy — see the topic_posts note above.
DROP POLICY IF EXISTS "chunks_update" ON "chunks";

-- =============================================================================
-- chunk_edit_requests (Qiita-style suggestions on a draft chunk)
-- =============================================================================
-- SELECT is open so the discussion is visible to anyone (the owner reviews
-- on the chunk page, and other users can see what's already been proposed).
-- Proposing (rate limit, draft-only check, non-owner check), withdrawing, and
-- accepting / rejecting (pending only, idempotence on terminal states) all run
-- in the Server Actions on the service role.
ALTER TABLE "chunk_edit_requests" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chunk_edit_requests_select" ON "chunk_edit_requests";
CREATE POLICY "chunk_edit_requests_select" ON "chunk_edit_requests"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "chunk_edit_requests_insert" ON "chunk_edit_requests";

DROP POLICY IF EXISTS "chunk_edit_requests_update" ON "chunk_edit_requests";

-- =============================================================================
-- position_edit_requests (Qiita-style tag-link suggestions on a position)
-- =============================================================================
-- SELECT is open so anyone can see what's already been proposed. Proposing
-- (non-owner, non-deleted position, rate limit, one-pending check, and
-- validation that the proposed themes are is_theme = true and the proposed
-- chunks are published / non-deleted) and the withdraw / accept / reject
-- transitions all run in the Server Actions on the service role.
ALTER TABLE "position_edit_requests" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_edit_requests_select" ON "position_edit_requests";
CREATE POLICY "position_edit_requests_select" ON "position_edit_requests"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "position_edit_requests_insert" ON "position_edit_requests";

DROP POLICY IF EXISTS "position_edit_requests_update" ON "position_edit_requests";

-- =============================================================================
-- position_content_revisions (append-only edit-history trail; read-only for all, write via the app's own server-side mutation path only)
-- =============================================================================
ALTER TABLE "position_content_revisions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_content_revisions_select" ON "position_content_revisions";
CREATE POLICY "position_content_revisions_select" ON "position_content_revisions"
  FOR SELECT USING (true);

-- =============================================================================
-- chunk_feedback_topics (author-flagged "I want feedback on these fields")
-- =============================================================================
-- SELECT is open so visitors can see which fields the author is workshopping
-- (the detail-page callout and the suggestion form both read this). The chunk
-- save Server Action rewrites the row set, owner-only and drafts-only.
ALTER TABLE "chunk_feedback_topics" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chunk_feedback_topics_select" ON "chunk_feedback_topics";
CREATE POLICY "chunk_feedback_topics_select" ON "chunk_feedback_topics"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "chunk_feedback_topics_insert" ON "chunk_feedback_topics";

DROP POLICY IF EXISTS "chunk_feedback_topics_delete" ON "chunk_feedback_topics";

-- =============================================================================
-- position_chunks (junction — public read, service-role write)
-- =============================================================================
-- Attaching and detaching is the POSITION owner's call, not the chunk owner's
-- (enforced in the Server Actions): chunk creators have no veto over which
-- positions reference their chunks.
ALTER TABLE "position_chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_chunks_select" ON "position_chunks";
CREATE POLICY "position_chunks_select" ON "position_chunks"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "position_chunks_insert" ON "position_chunks";

DROP POLICY IF EXISTS "position_chunks_delete" ON "position_chunks";

-- =============================================================================
-- position_themes (junction — public read, service-role write)
-- =============================================================================
-- Mirrors `position_chunks`: attaching is the POSITION owner's call, and only
-- `glossary_terms.is_theme = true` entries may be attached as theme tags —
-- both enforced in the Server Actions.
ALTER TABLE "position_themes" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "position_themes_select" ON "position_themes";
CREATE POLICY "position_themes_select" ON "position_themes"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "position_themes_insert" ON "position_themes";

DROP POLICY IF EXISTS "position_themes_delete" ON "position_themes";

-- =============================================================================
-- puzzle_solutions (public read, service role only write)
-- =============================================================================
ALTER TABLE "puzzle_solutions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "puzzle_solutions_select_policy" ON "puzzle_solutions";
CREATE POLICY "puzzle_solutions_select_policy" ON "puzzle_solutions"
  FOR SELECT USING (true);

-- =============================================================================
-- featured_puzzles (admin-curated Daily Puzzle pool; deny-by-default)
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
-- featured_memory_positions (admin-curated set the mobile app lists; deny-by-default)
-- =============================================================================
-- Same reasoning as featured_puzzles above: membership must live where a
-- position's author cannot reach it via PostgREST.
ALTER TABLE "featured_memory_positions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "featured_memory_positions" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- user_grants (admin-only write, server-side only read; deny-by-default)
-- =============================================================================
ALTER TABLE "user_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_grants" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- announcements (admin-only write; deny-by-default)
-- =============================================================================
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "announcements" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- ad_creatives (admin-only write; deny-by-default)
-- =============================================================================
-- Reads go through server-side Drizzle (BYPASSRLS role), same posture as
-- articles/positions, so no SELECT policy is defined for anon/authenticated.
ALTER TABLE "ad_creatives" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ad_creatives" FORCE ROW LEVEL SECURITY;

-- Per-locale copy for the rows above: same posture, same reader.
ALTER TABLE "ad_creative_translations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ad_creative_translations" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- articles (admin-only write; deny-by-default)
-- =============================================================================
ALTER TABLE "articles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "articles" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- positions (UGC public catalog — open read, service-role write; FORCE RLS)
-- =============================================================================
-- Belt-and-suspenders half of the entry above — see the chunks entry below for
-- what FORCE buys.
ALTER TABLE "positions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "positions" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- chunks (UGC public catalog — open read, service-role write; FORCE RLS)
-- =============================================================================
-- Belt-and-suspenders pair on top of the chunks_select policy defined above.
-- FORCE makes the table owner also obey RLS when it connects via the standard
-- pooler — only BYPASSRLS roles (service_role, supabase_admin) can write.
-- Mirrors the `positions` entry.
ALTER TABLE "chunks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chunks" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- position_chunks (UGC junction — open read, service-role write; FORCE RLS)
-- =============================================================================
-- Mirrors the chunks entry: adds FORCE on top of position_chunks_select above
-- so even the table owner obeys it.
ALTER TABLE "position_chunks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "position_chunks" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- topic_post_ratings (server-side only writes; deny-by-default)
-- =============================================================================
ALTER TABLE "topic_post_ratings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "topic_post_ratings" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- rate_limit_events (server-side only writes; deny-by-default)
-- =============================================================================
ALTER TABLE "rate_limit_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_events" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- rate_limit_key_events (server-side only writes; deny-by-default)
-- =============================================================================
ALTER TABLE "rate_limit_key_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_key_events" FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- post_game_pgn_attachments (1:0..1 extension of topic_posts)
-- =============================================================================
-- Public read is gated on the parent post NOT being soft-deleted. The
-- application layer also filters `topic_posts.deleted_at IS NULL`, but
-- a direct PostgREST hit on this table by REST clients would otherwise
-- expose attachments belonging to soft-deleted posts. Two-layer defense.
ALTER TABLE "post_game_pgn_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_game_pgn_attachments_select" ON "post_game_pgn_attachments";
CREATE POLICY "post_game_pgn_attachments_select" ON "post_game_pgn_attachments"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM topic_posts p
      WHERE p.id = post_game_pgn_attachments.post_id
        AND p.deleted_at IS NULL
    )
  );
-- Matches `topic_posts_select`: neither the post nor its attachments are
-- visible to client roles after a soft delete.

-- The attachment is inserted in the same transaction as the post (via
-- createPostBase's afterInsert hook) and is immutable once created (mirrors the
-- "no edit on posts" rule from the comment system); it goes away with its post.
DROP POLICY IF EXISTS "post_game_pgn_attachments_insert" ON "post_game_pgn_attachments";
DROP POLICY IF EXISTS "post_game_pgn_attachments_delete" ON "post_game_pgn_attachments";

-- =============================================================================
-- post_game_embed_attachments (1:0..1 extension of topic_posts)
-- =============================================================================
ALTER TABLE "post_game_embed_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_game_embed_attachments_select" ON "post_game_embed_attachments";
CREATE POLICY "post_game_embed_attachments_select" ON "post_game_embed_attachments"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM topic_posts p
      WHERE p.id = post_game_embed_attachments.post_id
        AND p.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "post_game_embed_attachments_insert" ON "post_game_embed_attachments";

-- No UPDATE policy: embed attachments are immutable once created.

DROP POLICY IF EXISTS "post_game_embed_attachments_delete" ON "post_game_embed_attachments";

-- =============================================================================
-- post_image_attachments (N:1 image attachments on topic_posts, max 3 per post)
-- =============================================================================
-- Mirrors the posture of post_game_pgn_attachments / post_game_embed_attachments:
-- defense-in-depth select gated on parent post NOT being soft-deleted;
-- attachments are written with their post and immutable once created.
ALTER TABLE "post_image_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_image_attachments_select" ON "post_image_attachments";
CREATE POLICY "post_image_attachments_select" ON "post_image_attachments"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM topic_posts p
      WHERE p.id = post_image_attachments.post_id
        AND p.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "post_image_attachments_insert" ON "post_image_attachments";

-- No UPDATE policy: image attachments are immutable once created.

DROP POLICY IF EXISTS "post_image_attachments_delete" ON "post_image_attachments";

-- =============================================================================
-- post_fen_attachments (1:0..1 FEN attachment per topic_post)
-- =============================================================================
-- Mirrors the posture of post_game_pgn_attachments / post_game_embed_attachments:
-- defense-in-depth select gated on parent post NOT being soft-deleted;
-- attachments are written with their post and immutable once created.
-- The 1:0..1 invariant is enforced at the DB by the UNIQUE constraint on
-- post_id (set in the migration), not in policy.
ALTER TABLE "post_fen_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_fen_attachments_select" ON "post_fen_attachments";
CREATE POLICY "post_fen_attachments_select" ON "post_fen_attachments"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM topic_posts p
      WHERE p.id = post_fen_attachments.post_id
        AND p.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "post_fen_attachments_insert" ON "post_fen_attachments";

-- No UPDATE policy: FEN attachments are immutable once created.

DROP POLICY IF EXISTS "post_fen_attachments_delete" ON "post_fen_attachments";

-- =============================================================================
-- post_video_attachments (1:0..1 video attachment per topic_post)
-- =============================================================================
-- Mirrors the posture of post_fen_attachments: defense-in-depth select gated
-- on parent post NOT being soft-deleted; attachments are written with their
-- post and immutable once created. The 1:0..1 invariant is
-- enforced at the DB by the UNIQUE constraint on post_id (set in the
-- migration), not in policy.
ALTER TABLE "post_video_attachments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_video_attachments_select" ON "post_video_attachments";
CREATE POLICY "post_video_attachments_select" ON "post_video_attachments"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM topic_posts p
      WHERE p.id = post_video_attachments.post_id
        AND p.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "post_video_attachments_insert" ON "post_video_attachments";

-- No UPDATE policy: video attachments are immutable once created.

DROP POLICY IF EXISTS "post_video_attachments_delete" ON "post_video_attachments";

-- =============================================================================
-- games (shared blindfold games — public catalog, service-role write)
-- =============================================================================
-- Anyone may read only VISIBLE rows: status = 'public' and not soft-deleted.
-- The planned owner-only `private` tier and soft-deleted rows are excluded from
-- anon/authenticated access (a future owner-scoped path will serve `private` to
-- its owner). The privileged application connection (Drizzle) and the service
-- role bypass RLS, so admin tooling and the publish/mutation actions still see
-- everything. No write policies: all mutations go through service-role actions.
ALTER TABLE "games" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "games_select" ON "games";
CREATE POLICY "games_select" ON "games"
  FOR SELECT USING (deleted_at IS NULL AND status = 'public');

-- =============================================================================
-- game_tokens (capability secret — service-role only)
-- =============================================================================
-- RLS enabled with NO policies: authenticated/anon cannot read the token hash
-- at all. Only the service role (which bypasses RLS) touches this table.
ALTER TABLE "game_tokens" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- game_comments (third-party advice — public read, service-role write)
-- =============================================================================
-- A comment is anon-visible only when it is not soft-deleted AND its parent
-- game is itself visible (public, not soft-deleted) — so a comment never leaks
-- the content of a hidden/private/deleted game. The app reads via Drizzle
-- (service role, bypasses RLS); this is defense-in-depth for the anon API.
ALTER TABLE "game_comments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_comments_select" ON "game_comments";
CREATE POLICY "game_comments_select" ON "game_comments"
  FOR SELECT USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_comments.game_id
        AND g.deleted_at IS NULL
        AND g.status = 'public'
    )
  );

-- =============================================================================
-- game_chunks (community chunk links — public read, service-role write)
-- =============================================================================
-- Same parent-visibility gate as comments: a chunk link is only exposed while
-- its parent game is publicly visible.
ALTER TABLE "game_chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_chunks_select" ON "game_chunks";
CREATE POLICY "game_chunks_select" ON "game_chunks"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_chunks.game_id
        AND g.deleted_at IS NULL
        AND g.status = 'public'
    )
  );

-- =============================================================================
-- game_ai_reviews (cached AI coach commentary — public read, service-role write)
-- =============================================================================
-- Same parent-visibility gate as comments/chunks: a review is only exposed
-- while its parent game is publicly visible. Writes (generation) go through a
-- members-only, rate-limited server action → service role only.
ALTER TABLE "game_ai_reviews" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "game_ai_reviews_select" ON "game_ai_reviews";
CREATE POLICY "game_ai_reviews_select" ON "game_ai_reviews"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_ai_reviews.game_id
        AND g.deleted_at IS NULL
        AND g.status = 'public'
    )
  );

-- =============================================================================
-- game_ai_review_jobs (AI review generation queue — service role only)
-- =============================================================================
-- No SELECT policy: the row is internal bookkeeping (the author's pending
-- state is served through a members-only server action). RLS enabled with no
-- policies keeps it invisible to authenticated/anon clients.
ALTER TABLE "game_ai_review_jobs" ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- repertoires (型 — UGC course) + lines + opening links
-- =============================================================================
-- Visibility mirrors games: a repertoire is readable when it is live and shared
-- (public) OR when the requester is its owner — so an owner sees their own
-- private courses and anyone may see published ones (forward-ready; nothing is
-- public yet). Its lines and opening-links inherit that visibility. All writes
-- go through service-role server actions (which bypass RLS); these policies are
-- defense-in-depth for direct API access (read-only — no write grant exists).
ALTER TABLE "repertoires" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoires_select" ON "repertoires";
CREATE POLICY "repertoires_select" ON "repertoires"
  FOR SELECT USING (
    deleted_at IS NULL AND (status = 'public' OR auth.uid() = user_id)
  );

-- A line is visible iff its parent repertoire is visible and the line itself is
-- not soft-deleted.
ALTER TABLE "repertoire_lines" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_lines_select" ON "repertoire_lines";
CREATE POLICY "repertoire_lines_select" ON "repertoire_lines"
  FOR SELECT USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.repertoires r
      WHERE r.id = repertoire_lines.repertoire_id
        AND r.deleted_at IS NULL
        AND (r.status = 'public' OR auth.uid() = r.user_id)
    )
  );

-- An opening link is visible iff its parent repertoire is visible.
ALTER TABLE "repertoire_openings" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_openings_select" ON "repertoire_openings";
CREATE POLICY "repertoire_openings_select" ON "repertoire_openings"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.repertoires r
      WHERE r.id = repertoire_openings.repertoire_id
        AND r.deleted_at IS NULL
        AND (r.status = 'public' OR auth.uid() = r.user_id)
    )
  );

-- Chapters / annotations are content: visible iff the parent repertoire is.
ALTER TABLE "repertoire_chapters" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_chapters_select" ON "repertoire_chapters";
CREATE POLICY "repertoire_chapters_select" ON "repertoire_chapters"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.repertoires r
      WHERE r.id = repertoire_chapters.repertoire_id
        AND r.deleted_at IS NULL
        AND (r.status = 'public' OR auth.uid() = r.user_id)
    )
  );

ALTER TABLE "repertoire_annotations" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_annotations_select" ON "repertoire_annotations";
CREATE POLICY "repertoire_annotations_select" ON "repertoire_annotations"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.repertoires r
      WHERE r.id = repertoire_annotations.repertoire_id
        AND r.deleted_at IS NULL
        AND (r.status = 'public' OR auth.uid() = r.user_id)
    )
  );

-- =============================================================================
-- repertoire_chunks (community chunk links on a repertoire position — read
-- gated by parent visibility, service-role write)
-- =============================================================================
-- Same parent-visibility gate as the repertoires table itself: public parent
-- or owner. followers_only is NOT opened here — fail-closed for direct API
-- reads, matching the parent's own policy (app reads go through service role).
ALTER TABLE "repertoire_chunks" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_chunks_select" ON "repertoire_chunks";
CREATE POLICY "repertoire_chunks_select" ON "repertoire_chunks"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.repertoires r
      WHERE r.id = repertoire_chunks.repertoire_id
        AND r.deleted_at IS NULL
        AND (r.status = 'public' OR auth.uid() = r.user_id)
    )
  );

-- Reviews / deviations are per-user private learning state: owner-only, no
-- public/anon read even when the repertoire itself is public.
ALTER TABLE "repertoire_reviews" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_reviews_select" ON "repertoire_reviews";
CREATE POLICY "repertoire_reviews_select" ON "repertoire_reviews"
  FOR SELECT USING (auth.uid() = user_id);

ALTER TABLE "repertoire_deviations" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "repertoire_deviations_select" ON "repertoire_deviations";
CREATE POLICY "repertoire_deviations_select" ON "repertoire_deviations"
  FOR SELECT USING (auth.uid() = user_id);

-- =============================================================================
-- Reference / taxonomy master data (public read, service-role-only write)
-- =============================================================================
-- These tables hold app-managed reference data: the glossary, the article
-- taxonomy, and the tag vocabulary. They are seeded/edited exclusively through
-- the privileged Drizzle connection (BYPASSRLS) and the admin glossary tooling
-- (service role) — never through the anon/authenticated Supabase client.
--
-- WHY THIS BLOCK EXISTS: in Supabase the `public` schema's default privileges
-- grant ALL (arwdDxtm) to `anon` and `authenticated` on every table created by
-- the `postgres` role. A table that is NOT enrolled in RLS is therefore fully
-- readable AND writable (INSERT/UPDATE/DELETE/TRUNCATE) by anyone holding the
-- public anon key — which ships in the client bundle. These eleven tables were
-- missing from this file, so they were silently exposed for anonymous writes.
--
-- Enabling RLS with a single permissive SELECT policy (and no write policy)
-- closes that hole: anon/authenticated may read but cannot write, while the
-- `postgres` owner and `service_role` (both BYPASSRLS) keep full write access
-- for seeds and admin edits. This mirrors the existing master-data posture of
-- `chess_openings` / `ranks` / `achievements` (RLS on, not FORCEd, public
-- SELECT). FORCE is intentionally omitted so the BYPASSRLS owner connection
-- used by Drizzle seeds is never affected.

-- glossary_terms + related (glossary is public content rendered on /glossary)
ALTER TABLE "glossary_terms" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_terms_select" ON "glossary_terms";
CREATE POLICY "glossary_terms_select" ON "glossary_terms"
  FOR SELECT USING (true);

ALTER TABLE "glossary_term_translations" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_translations_select" ON "glossary_term_translations";
CREATE POLICY "glossary_term_translations_select" ON "glossary_term_translations"
  FOR SELECT USING (true);

ALTER TABLE "glossary_term_aliases" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_aliases_select" ON "glossary_term_aliases";
CREATE POLICY "glossary_term_aliases_select" ON "glossary_term_aliases"
  FOR SELECT USING (true);

ALTER TABLE "glossary_term_positions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_positions_select" ON "glossary_term_positions";
CREATE POLICY "glossary_term_positions_select" ON "glossary_term_positions"
  FOR SELECT USING (true);

ALTER TABLE "glossary_term_relations" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "glossary_term_relations_select" ON "glossary_term_relations";
CREATE POLICY "glossary_term_relations_select" ON "glossary_term_relations"
  FOR SELECT USING (true);

-- article taxonomy (categories / tags / practice-module links — public listings)
ALTER TABLE "article_categories" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_categories_select" ON "article_categories";
CREATE POLICY "article_categories_select" ON "article_categories"
  FOR SELECT USING (true);

ALTER TABLE "article_category_translations" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_category_translations_select" ON "article_category_translations";
CREATE POLICY "article_category_translations_select" ON "article_category_translations"
  FOR SELECT USING (true);

ALTER TABLE "article_tags" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_tags_select" ON "article_tags";
CREATE POLICY "article_tags_select" ON "article_tags"
  FOR SELECT USING (true);

ALTER TABLE "article_practice_modules" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "article_practice_modules_select" ON "article_practice_modules";
CREATE POLICY "article_practice_modules_select" ON "article_practice_modules"
  FOR SELECT USING (true);

-- tag vocabulary (public catalog filtering)
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tags_select" ON "tags";
CREATE POLICY "tags_select" ON "tags"
  FOR SELECT USING (true);

ALTER TABLE "position_tags" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "position_tags_select" ON "position_tags";
CREATE POLICY "position_tags_select" ON "position_tags"
  FOR SELECT USING (true);

ALTER TABLE "report_resolution_claims" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_resolution_claims" FORCE ROW LEVEL SECURITY;

ALTER TABLE "report_notification_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_notification_batches" FORCE ROW LEVEL SECURITY;
