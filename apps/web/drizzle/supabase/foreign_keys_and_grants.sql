-- Foreign Keys and Grants
-- This file configures FK constraints (to auth.users) on the tables that
-- reference Supabase Auth, and ends by withdrawing every privilege the client
-- roles (anon, authenticated) could hold on the `public` schema.
--
-- This file is automatically applied by scripts/migrate.ts on Supabase environments.
-- It requires Supabase-managed roles (supabase_auth_admin, authenticated, anon)
-- and will fail on local PostgreSQL — this is intentional.

-- =============================================================================
-- Helper: idempotent FK to auth.users(id)
-- =============================================================================
-- Almost every user-owned table carries a single FK to auth.users(id) that
-- differs only by (table, constraint, column, ON DELETE action). This helper
-- collapses ~40 near-identical DO blocks into one call each.
--
-- Self-healing and idempotent: it no-ops when the constraint already exists
-- with the desired ON DELETE action, and otherwise (re)creates it. So a policy
-- change (e.g. CASCADE → SET NULL) is applied on the next migrate run with no
-- manual DROP, while an unchanged FK is left untouched (no needless
-- re-validation / locking on every deploy). The action keyword is mapped to a
-- vetted `confdeltype` code first, so only a known keyword ever reaches the
-- dynamic ALTER (no injection surface). Tables whose FK is NOT a plain
-- auth.users(id) reference (self-references, ON UPDATE actions) keep their own
-- explicit block below.
CREATE OR REPLACE FUNCTION public.ensure_auth_users_fk(
  p_table text,
  p_constraint text,
  p_column text,
  p_on_delete text
) RETURNS void
LANGUAGE plpgsql
AS $fn$
DECLARE
  v_want text;
  v_have text;
BEGIN
  v_want := CASE upper(p_on_delete)
    WHEN 'CASCADE'   THEN 'c'
    WHEN 'SET NULL'  THEN 'n'
    WHEN 'RESTRICT'  THEN 'r'
    WHEN 'NO ACTION' THEN 'a'
    ELSE NULL
  END;
  IF v_want IS NULL THEN
    RAISE EXCEPTION 'ensure_auth_users_fk: unsupported ON DELETE action %', p_on_delete;
  END IF;

  SELECT confdeltype::text INTO v_have
  FROM pg_constraint
  WHERE conname = p_constraint
    AND conrelid = format('public.%I', p_table)::regclass;

  IF v_have IS NOT DISTINCT FROM v_want THEN
    RETURN; -- already present with the desired action
  END IF;

  IF v_have IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', p_table, p_constraint);
  END IF;

  EXECUTE format(
    'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES auth.users(id) ON DELETE %s',
    p_table, p_constraint, p_column, upper(p_on_delete)
  );
END;
$fn$;

-- =============================================================================
-- profiles
-- =============================================================================

-- Cleanup: remove legacy trigger and function (moved to app layer)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();

-- FK constraint: profiles.id → auth.users(id) ON DELETE CASCADE
--
-- CASCADE so the controlled physical purge (SPEC5: the
-- `purge-deleted-accounts` cron → `auth.admin.deleteUser(id)` *hard* delete)
-- can remove the auth.users row and have the profile go with it, which in turn
-- lets every other user-data FK fire (CASCADE for private data, SET NULL for
-- public content). This was previously RESTRICT, which *blocked* the hard
-- delete outright (the profile row kept auth.users pinned), so the purge could
-- never fire the cascade the policy depends on.
--
-- This is safe because the ONLY hard-delete path is the retention-gated purge
-- cron; the退会 (account-deletion) flow uses `deleteUser(id, true)` (soft), which
-- never removes the auth.users row and so never triggers this cascade. The
-- username/bannedAt ban-evasion hold therefore lasts for the whole soft-delete
-- retention window and is released only when the account is finally purged.
SELECT public.ensure_auth_users_fk('profiles', 'profiles_id_fkey', 'id', 'CASCADE');

-- =============================================================================
-- topic_posts
-- =============================================================================

-- FK constraint: topic_posts.user_id → auth.users(id) ON DELETE SET NULL
-- Public forum content: an author's physical purge anonymises the post
-- (user_id → NULL, rendered "(deleted user)") rather than cascading the thread
-- away. Mirrors games.author_id / chunks.user_id.
SELECT public.ensure_auth_users_fk('topic_posts', 'topic_posts_user_id_fkey', 'user_id', 'SET NULL');

-- FK constraint: topic_posts.parent_id → topic_posts(id) (self-reference for replies)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'topic_posts_parent_id_fkey'
  ) THEN
    ALTER TABLE public.topic_posts
      ADD CONSTRAINT topic_posts_parent_id_fkey
      FOREIGN KEY (parent_id) REFERENCES public.topic_posts(id) ON DELETE CASCADE;
  END IF;
END;
$$;

-- =============================================================================
-- post_game_embed_attachments (1:0..1 extension of topic_posts)
-- =============================================================================

-- =============================================================================
-- moderation_actions
-- =============================================================================

-- FK constraint: moderation_actions.actor_id → auth.users(id)
SELECT public.ensure_auth_users_fk('moderation_actions', 'moderation_actions_actor_id_fkey', 'actor_id', 'CASCADE');

-- =============================================================================
-- user_follows & user_blocks
-- =============================================================================

-- FK constraint: user_follows.follower_id → auth.users(id)
SELECT public.ensure_auth_users_fk('user_follows', 'user_follows_follower_id_fkey', 'follower_id', 'CASCADE');

-- FK constraint: user_follows.following_id → auth.users(id)
SELECT public.ensure_auth_users_fk('user_follows', 'user_follows_following_id_fkey', 'following_id', 'CASCADE');

-- FK constraint: user_blocks.blocker_id → auth.users(id)
SELECT public.ensure_auth_users_fk('user_blocks', 'user_blocks_blocker_id_fkey', 'blocker_id', 'CASCADE');

-- FK constraint: user_blocks.blocked_id → auth.users(id)
SELECT public.ensure_auth_users_fk('user_blocks', 'user_blocks_blocked_id_fkey', 'blocked_id', 'CASCADE');

-- =============================================================================
-- notifications
-- =============================================================================

-- FK constraint: notifications.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('notifications', 'notifications_user_id_fkey', 'user_id', 'CASCADE');

-- FK constraint: notifications.actor_id → auth.users(id) ON DELETE SET NULL
SELECT public.ensure_auth_users_fk('notifications', 'notifications_actor_id_fkey', 'actor_id', 'SET NULL');

-- =============================================================================
-- notification_mutes
-- =============================================================================

-- FK constraint: notification_mutes.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('notification_mutes', 'notification_mutes_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- rate_limit_events
-- =============================================================================

-- FK constraint: rate_limit_events.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('rate_limit_events', 'rate_limit_events_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- rate_limit_key_events
-- =============================================================================

-- =============================================================================
-- user_activity_log
-- =============================================================================

-- FK constraint: user_activity_log.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_activity_log', 'user_activity_log_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- user_roles
-- =============================================================================

-- FK constraint: user_roles.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_roles', 'user_roles_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- chess_openings (master data — no FK to auth.users)
-- =============================================================================

-- FK constraint: chess_openings.parent_slug → chess_openings(slug) (self-reference for tree)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_chess_openings_parent_slug'
  ) THEN
    ALTER TABLE public.chess_openings
      ADD CONSTRAINT fk_chess_openings_parent_slug
      FOREIGN KEY (parent_slug) REFERENCES public.chess_openings(slug)
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END;
$$;

-- =============================================================================
-- likes (polymorphic, renamed from topic_post_likes)
-- =============================================================================

-- Drop the legacy FK constraint name if it survived the table rename. The
-- rename + recreate migration drops this in SQL, but we defensively drop here
-- as well so re-runs against older snapshots stay idempotent.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'topic_post_likes_user_id_fkey'
  ) THEN
    ALTER TABLE public.likes DROP CONSTRAINT topic_post_likes_user_id_fkey;
  END IF;
END;
$$;

-- FK constraint: likes.user_id → auth.users(id) ON DELETE SET NULL
-- A *given* like must survive its author's deletion (anonymised), not cascade
-- away — so when auth.users is physically purged (SPEC5) the like is kept with
-- user_id = NULL and still counts toward the liked content's total.
SELECT public.ensure_auth_users_fk('likes', 'likes_user_id_fkey', 'user_id', 'SET NULL');

-- =============================================================================
-- challenge_results
-- =============================================================================

-- FK constraint: challenge_results.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('challenge_results', 'challenge_results_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- challenge_best_scores
-- =============================================================================

-- FK constraint: challenge_best_scores.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('challenge_best_scores', 'challenge_best_scores_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- challenge_attempts
-- =============================================================================

-- FK constraint: challenge_attempts.user_id → auth.users(id) ON DELETE CASCADE
-- An attempt is the player's own play record; it means nothing once the
-- account is purged.
SELECT public.ensure_auth_users_fk('challenge_attempts', 'challenge_attempts_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- feed_items
-- =============================================================================

-- FK constraint: feed_items.actor_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('feed_items', 'feed_items_actor_id_fkey', 'actor_id', 'CASCADE');

-- =============================================================================
-- join_announcement_decisions
-- =============================================================================

-- FK constraint: join_announcement_decisions.user_id → auth.users(id) ON DELETE CASCADE
-- The onboarding answer means nothing once the account is purged.
SELECT public.ensure_auth_users_fk('join_announcement_decisions', 'join_announcement_decisions_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- stripe_customers
-- =============================================================================

-- FK constraint: stripe_customers.user_id -> auth.users(id)
SELECT public.ensure_auth_users_fk('stripe_customers', 'stripe_customers_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- subscriptions
-- =============================================================================

-- FK constraint: subscriptions.user_id -> auth.users(id)
SELECT public.ensure_auth_users_fk('subscriptions', 'subscriptions_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- stripe_webhook_events
-- =============================================================================

-- =============================================================================
-- user_interview_answers
-- =============================================================================

-- FK constraint: user_interview_answers.user_id → auth.users(id) ON DELETE SET NULL
-- Answers are kept as anonymous aggregate statistics: an author's physical purge
-- anonymises the row (user_id → NULL) rather than cascading it away. Per-user
-- reads filter by the live caller's id, so anonymised rows never surface.
SELECT public.ensure_auth_users_fk('user_interview_answers', 'user_interview_answers_user_id_fkey', 'user_id', 'SET NULL');

-- =============================================================================
-- ranks
-- =============================================================================

-- =============================================================================
-- user_ranks
-- =============================================================================

-- FK constraint: user_ranks.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_ranks', 'user_ranks_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- dojo_step_completions (completed dojo steps)
-- =============================================================================

-- FK constraint: dojo_step_completions.user_id → auth.users(id) ON DELETE CASCADE
-- A user's completed guide pages and exam passes mean nothing once the
-- account is purged.
SELECT public.ensure_auth_users_fk('dojo_step_completions', 'dojo_step_completions_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- apple_refresh_tokens (tokens kept to revoke Sign in with Apple — server only)
-- =============================================================================

-- FK constraint: apple_refresh_tokens.user_id → auth.users(id) ON DELETE CASCADE
-- The purge revokes every row before the hard delete and holds it back while
-- a revocation fails, so the cascade only ever removes rows already revoked.
SELECT public.ensure_auth_users_fk('apple_refresh_tokens', 'apple_refresh_tokens_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- signup_platforms (where a member registered — server only)
-- =============================================================================

-- FK constraint: signup_platforms.user_id → auth.users(id) ON DELETE CASCADE
-- Where a purged account registered means nothing once it is gone.
SELECT public.ensure_auth_users_fk('signup_platforms', 'signup_platforms_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- content_reports (members' reports to the moderators — server only)
-- =============================================================================

-- FK constraints: reporter_id / target_author_id / resolved_by → auth.users(id)
-- ON DELETE SET NULL. A report is a moderation record and outlives the people
-- in it, like moderation_actions: deleting an account keeps its reports (and
-- the reports about it) and removes only the link to that person.
SELECT public.ensure_auth_users_fk('content_reports', 'content_reports_reporter_id_fkey', 'reporter_id', 'SET NULL');
SELECT public.ensure_auth_users_fk('content_reports', 'content_reports_target_author_id_fkey', 'target_author_id', 'SET NULL');
SELECT public.ensure_auth_users_fk('content_reports', 'content_reports_resolved_by_fkey', 'resolved_by', 'SET NULL');

-- =============================================================================
-- terms_acceptances (which terms version each member accepted — server only)
-- =============================================================================

-- FK constraint: terms_acceptances.user_id → auth.users(id) ON DELETE CASCADE
-- An acceptance means nothing once the member is gone.
SELECT public.ensure_auth_users_fk('terms_acceptances', 'terms_acceptances_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- user_activity_days (the days a member practised — server only)
-- =============================================================================

-- FK constraint: user_activity_days.user_id → auth.users(id) ON DELETE CASCADE
-- A purged member's practice days mean nothing once the account is gone.
SELECT public.ensure_auth_users_fk('user_activity_days', 'user_activity_days_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- user_streak_preferences (streak display and reminder settings — server only)
-- =============================================================================

-- FK constraint: user_streak_preferences.user_id → auth.users(id) ON DELETE CASCADE
-- Also deleted at account deletion, so reminders stop before the purge.
SELECT public.ensure_auth_users_fk('user_streak_preferences', 'user_streak_preferences_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- push_tokens (where a member's devices receive pushes — server only)
-- =============================================================================

-- FK constraint: push_tokens.user_id → auth.users(id) ON DELETE CASCADE
-- Also deleted at account deletion, so a deleted account's devices stop
-- receiving pushes before the purge.
SELECT public.ensure_auth_users_fk('push_tokens', 'push_tokens_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- exp_events
-- =============================================================================

-- FK constraint: exp_events.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('exp_events', 'exp_events_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- user_exp
-- =============================================================================

-- FK constraint: user_exp.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_exp', 'user_exp_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- positions
-- =============================================================================

-- FK constraint: positions.user_id → auth.users(id) ON DELETE SET NULL
-- Matches the topic_posts.user_id pattern: submitted positions are a public
-- catalog, so an author's physical purge anonymises the position (user_id →
-- NULL, rendered "(deleted user)") rather than cascading it away. Mirrors
-- games.author_id / chunks.user_id. Logical delete via `deleted_at` remains the
-- usual deprecation path.
SELECT public.ensure_auth_users_fk('positions', 'positions_user_id_fkey', 'user_id', 'SET NULL');

-- =============================================================================
-- chunks
-- =============================================================================

-- FK constraint: chunks.user_id → auth.users(id) ON DELETE SET NULL
-- Chunks function as a global public catalog, so author deletion should NOT
-- cascade into the catalog. Combined with `position_chunks.chunk_id ON
-- DELETE RESTRICT`, CASCADE here would also deadlock user hard-deletes via
-- the FK graph. Orphaning (user_id → NULL) is the safer fallback; the
-- normal deprecation path remains logical delete via `chunks.deleted_at`.
SELECT public.ensure_auth_users_fk('chunks', 'chunks_user_id_fkey', 'user_id', 'SET NULL');

-- =============================================================================
-- articles
-- =============================================================================

-- FK constraint: articles.author_id → auth.users(id) ON DELETE SET NULL
-- Only member articles carry an author (editorial ones keep NULL, enforced by
-- the CHECK articles_member_author). A published member article is public
-- content like a game, a chunk or a topic post, so it outlives its author's
-- account anonymised rather than disappearing with it. Who wrote the row is
-- read from articles.origin, never from author_id IS NULL, so the orphaned
-- article stays a member article. Drafts are not left behind this way:
-- account deletion removes a member's draft articles before the auth row goes.
SELECT public.ensure_auth_users_fk('articles', 'articles_author_id_fkey', 'author_id', 'SET NULL');

-- =============================================================================
-- chunk_edit_requests
-- =============================================================================

-- FK constraint: chunk_edit_requests.proposer_id → auth.users(id) ON DELETE SET NULL
-- Edit requests carry the proposer's audit trail for the chunk owner; if
-- the proposer's account is hard-deleted, the request survives with
-- `proposer_id = NULL` (the application layer renders such rows as
-- "(deleted user)"). Mirrors the chunks.user_id rationale.
SELECT public.ensure_auth_users_fk('chunk_edit_requests', 'chunk_edit_requests_proposer_id_fkey', 'proposer_id', 'SET NULL');

-- FK constraint: chunk_edit_requests.resolver_id → auth.users(id) ON DELETE SET NULL
-- Same rationale as proposer_id — preserves the history when the
-- accepting / rejecting owner is later hard-deleted.
SELECT public.ensure_auth_users_fk('chunk_edit_requests', 'chunk_edit_requests_resolver_id_fkey', 'resolver_id', 'SET NULL');

-- =============================================================================
-- position_edit_requests
-- =============================================================================

-- FK constraint: position_edit_requests.proposer_id → auth.users(id) ON DELETE SET NULL
-- Edit requests carry the proposer's audit trail for the position owner; if
-- the proposer's account is hard-deleted, the request survives with
-- `proposer_id = NULL` (the application layer renders such rows as
-- "(deleted user)"). Mirrors the chunk_edit_requests.proposer_id rationale.
SELECT public.ensure_auth_users_fk('position_edit_requests', 'position_edit_requests_proposer_id_fkey', 'proposer_id', 'SET NULL');

-- FK constraint: position_edit_requests.resolver_id → auth.users(id) ON DELETE SET NULL
-- Same rationale as proposer_id — preserves the history when the
-- accepting / rejecting owner is later hard-deleted.
SELECT public.ensure_auth_users_fk('position_edit_requests', 'position_edit_requests_resolver_id_fkey', 'resolver_id', 'SET NULL');

-- =============================================================================
-- position_content_revisions
-- =============================================================================

-- FK constraint: position_content_revisions.editor_id → auth.users(id) ON DELETE SET NULL
-- Preserves the revision (and the fact that *someone* made this edit) when
-- the editor's account is later hard-deleted. Mirrors position_edit_requests.
SELECT public.ensure_auth_users_fk('position_content_revisions', 'position_content_revisions_editor_id_fkey', 'editor_id', 'SET NULL');

-- =============================================================================
-- chunk_feedback_topics
-- =============================================================================

-- =============================================================================
-- position_chunks
-- =============================================================================

-- FK constraint: position_chunks.attached_by_user_id → auth.users(id) ON DELETE SET NULL
-- Records who attached the chunk to the position. SET NULL on user
-- hard-delete preserves the junction row itself (the chunk-position
-- association remains valid even if the attaching user is gone) and
-- mirrors the rationale used for `chunks.user_id`.
SELECT public.ensure_auth_users_fk('position_chunks', 'position_chunks_attached_by_user_id_fkey', 'attached_by_user_id', 'SET NULL');

-- =============================================================================
-- position_themes
-- =============================================================================

-- FK constraint: position_themes.attached_by_user_id → auth.users(id) ON DELETE SET NULL
-- Same rationale as position_chunks.attached_by_user_id: preserve the
-- tag association across user hard-deletes.
SELECT public.ensure_auth_users_fk('position_themes', 'position_themes_attached_by_user_id_fkey', 'attached_by_user_id', 'SET NULL');

-- =============================================================================
-- games (shared blindfold games — public catalog)
-- =============================================================================

-- FK constraint: games.author_id → auth.users(id) ON DELETE SET NULL
-- Shared games function as a public catalog, so author deletion should NOT
-- cascade the row away. Account-less games have author_id = NULL from the
-- start (owned via game_tokens). Mirrors the chunks.user_id rationale.
SELECT public.ensure_auth_users_fk('games', 'games_author_id_fkey', 'author_id', 'SET NULL');

-- =============================================================================
-- game_tokens (capability secret — service-role only)
-- =============================================================================
-- The hashed ownership token. No FK to auth.users. The FK to games is managed
-- by Drizzle (ON DELETE CASCADE).

-- =============================================================================
-- game_comments (third-party advice)
-- =============================================================================

-- FK constraint: game_comments.author_id → auth.users(id) ON DELETE SET NULL
-- Members-only writes (enforced in the action); nullable only so a hard-deleted
-- commenter's advice survives, rendered "(deleted user)". Mirrors
-- chunk_edit_requests.proposer_id.
SELECT public.ensure_auth_users_fk('game_comments', 'game_comments_author_id_fkey', 'author_id', 'SET NULL');

-- =============================================================================
-- game_chunks (community chunk links on a move)
-- =============================================================================
-- FK constraint: game_chunks.suggested_by_id → auth.users(id) ON DELETE SET NULL
-- Nullable only so a hard-deleted member's link survives (attribution drops to
-- anonymous). FKs to games (cascade) / chunks (restrict) are managed by Drizzle.
SELECT public.ensure_auth_users_fk('game_chunks', 'game_chunks_suggested_by_id_fkey', 'suggested_by_id', 'SET NULL');

-- =============================================================================
-- game_ai_reviews (cached AI coach commentary)
-- =============================================================================
-- FK constraint: game_ai_reviews.generated_by_id → auth.users(id) ON DELETE SET NULL
-- Audit-only attribution of who triggered the generation; the shared cache
-- must survive its generator's account deletion. FK to games (cascade) is
-- managed by Drizzle. Writes go through a members-only, rate-limited server
-- action, so service-role only.
SELECT public.ensure_auth_users_fk('game_ai_reviews', 'game_ai_reviews_generated_by_id_fkey', 'generated_by_id', 'SET NULL');

-- =============================================================================
-- game_ai_review_jobs (AI review generation queue — service role only)
-- =============================================================================
-- FK constraint: game_ai_review_jobs.requested_by_id → auth.users(id) ON DELETE CASCADE
-- A purged requester has no review to receive and no wallet to refund, so the
-- job goes with the account. FK to games (cascade) is managed by Drizzle.
SELECT public.ensure_auth_users_fk('game_ai_review_jobs', 'game_ai_review_jobs_requested_by_id_fkey', 'requested_by_id', 'CASCADE');

-- =============================================================================
-- repertoires (型 — UGC course, private by default) + lines + opening links
-- =============================================================================
-- FK: repertoires.user_id → auth.users(id) ON DELETE SET NULL. Modelled on
-- games: a shared course survives its author's deletion as an orphan rather
-- than cascade away; user_id is nullable for that reason.
SELECT public.ensure_auth_users_fk('repertoires', 'repertoires_user_id_fkey', 'user_id', 'SET NULL');

-- repertoire_chunks (community chunk links on a repertoire position)
SELECT public.ensure_auth_users_fk('repertoire_chunks', 'repertoire_chunks_suggested_by_id_fkey', 'suggested_by_id', 'SET NULL');

-- Per-user learning state (reviews / deviations): user_id → auth.users
-- ON DELETE CASCADE (the state is meaningless without its owner).
SELECT public.ensure_auth_users_fk('repertoire_reviews', 'repertoire_reviews_user_id_fkey', 'user_id', 'CASCADE');
SELECT public.ensure_auth_users_fk('repertoire_deviations', 'repertoire_deviations_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- position_drafts (unpublished authoring work — server only)
-- =============================================================================
-- FK constraint: position_drafts.user_id → auth.users(id) ON DELETE CASCADE
-- A draft is the author's own unfinished work that nobody else ever sees, so
-- once the account is gone there is no one to keep it for (unlike positions,
-- a public catalog, which is anonymised with SET NULL). Account deletion
-- already removes the rows (cleanUpDeletedAccount); the cascade covers the
-- purge. No client privilege is granted: the REVOKEs at the end of this file
-- cover this table like every other, and the app reads and writes it only on
-- the server, always filtering on both id and user_id so another member's
-- draft is indistinguishable from a missing one.
SELECT public.ensure_auth_users_fk('position_drafts', 'position_drafts_user_id_fkey', 'user_id', 'CASCADE');

-- =============================================================================
-- Client roles: no privilege on any table in `public`
-- =============================================================================
-- Neither app reads or writes a table through the Data API (PostgREST /
-- GraphQL): supabase-js is used for Auth and Storage only, and every table
-- read and write goes through Drizzle on the BYPASSRLS `postgres` connection
-- (Server Actions, route handlers and the mobile API). A privilege held by
-- `anon` or `authenticated` is therefore a second way in that the app never
-- uses and that skips every check the server applies.
--
-- Writes were withdrawn first: an owner-scoped policy can say "your own row"
-- but not "a row the Server Action would have accepted", so authors could
-- restore moderated content, rename themselves past the username checks or
-- clear their own ban. Reads went next: a SELECT policy re-implements, and
-- drifts from, the visibility rules the server applies — a private profile's
-- posts, games and feed stayed attributable to its id, leaderboard opt-outs
-- could be rebuilt from the score tables, and interview answers shown only
-- to their author were readable by anyone.
--
-- GRANT is additive and this file re-runs against databases that earlier
-- deploys (and the wide defaults production was initialised with) already
-- granted, so the withdrawal is spelled as REVOKE ALL over the whole schema.
-- That also covers column-level grants and every table added later. The
-- default-privilege REVOKEs stop a new table from being created with client
-- privileges in the window before this file runs. A table that ever needs a
-- client-facing read must be a deliberate exception added after these lines,
-- together with a policy that encodes the same rule the server applies.
--
-- RLS stays enabled with no policies on every table (rls_policies.sql), so a
-- grant re-added by mistake still exposes no row.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
