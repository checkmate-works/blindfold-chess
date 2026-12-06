-- Foreign Keys and Grants
-- This file configures FK constraints (to auth.users) and table-level
-- permissions for all tables that reference Supabase Auth.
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

-- Grant necessary permissions (public read; profile edits are service-role only)
--
-- No UPDATE for `authenticated`. The old grant was table-wide, and the policy
-- behind it could only check `auth.uid() = id` — so "edit your own profile"
-- silently meant "write any column of your own row" over PostgREST, including
-- three that are not the user's to set:
--
--   * `username` — bypasses the format, reserved-word and impersonation checks in
--     `updateProfile`, and releases the ban-evasion hold that the account-deletion
--     flow depends on holding for the whole retention window (see the
--     profiles_id_fkey note above).
--   * `banned_at` — every in-app ban check reads this column (`@/lib/moderation/ban`),
--     so clearing it neutralises them. Sign-in stays blocked because `banUser`
--     also sets GoTrue's `ban_duration`, which is why this is a partial rather
--     than a total ban escape, but the app-side checks are defeated for the life
--     of an already-issued token.
--   * `deleted_at` / `hidden_from_leaderboard` — deletion state and the
--     leaderboard opt-out become client-toggled.
--
-- All profile writes run through Server Actions on the Drizzle connection
-- (`updateProfile`, `@/lib/users/delete-account`), which bypasses RLS and
-- validates every field first, so the client never needed this privilege.
--
-- SELECT is granted per column, not on the table. A profile row is public, but
-- two of its columns are not the public's to read: `banned_at` says whether and
-- when a member was banned, and `hidden_from_leaderboard` is a member's own
-- privacy choice. With a table-wide grant both were one PostgREST request away
-- for anyone holding the publishable key. Neither the web app nor the mobile app
-- reads profiles through PostgREST — every read goes through the service-role
-- connection — so the only effect on clients is that `select=*` and any request
-- naming either column now fail with a permission error.
--
-- The REVOKE comes first because GRANT is additive and this file is re-applied
-- on every deploy: without it the table-wide grant from an earlier deploy would
-- survive and the column list would restrict nothing.
--
-- A new profiles column is readable by nobody over PostgREST until it is added
-- to this list; `postgrest-write-surface.test.ts` fails until the column is
-- either listed here or named there as private.
REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT (id, username, display_name, avatar_url, bio, country, flair, fide_id, chesscom_username, lichess_username, x_username, instagram_username, youtube_handle, deleted_at, created_at, updated_at) ON TABLE public.profiles TO anon, authenticated;
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;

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

-- Grant necessary permissions
--
-- No UPDATE for `authenticated`. Mirroring the app's privileged connection here
-- was the mistake: the app reaches this table only through Server Actions that
-- validate input, enforce rate limits, and refuse to touch a row an admin has
-- soft-deleted, while a PostgREST UPDATE carries none of that. Because the RLS
-- policy could only express "own row" and not "these columns", an author could
-- PATCH `deleted_at` back to NULL and undo a moderation delete. Writes go
-- through the service-role path (`@/lib/topic-posts/*`), which bypasses RLS, so
-- dropping the grant costs the app nothing. Same posture as games / repertoires.
--
-- No DELETE either. Deleting a post is not just removing a row: `deletePostCore`
-- soft-deletes and revokes the grants the post earned — in one transaction, in
-- application code, with no DB trigger behind it. A physical
-- `DELETE /rest/v1/topic_posts?id=eq.<own>` would therefore let an author keep
-- a grant for content they had removed. Physical deletion is service-role only
-- (the account-purge cron).
GRANT SELECT ON TABLE public.topic_posts TO authenticated;
GRANT SELECT ON TABLE public.topic_posts TO anon;
-- GRANT is additive and this file is re-applied on every deploy, so narrowing
-- the statement above does not withdraw a privilege an earlier deploy handed
-- out. Revoke it explicitly.
REVOKE UPDATE, DELETE ON TABLE public.topic_posts FROM authenticated;

-- =============================================================================
-- post_game_embed_attachments (1:0..1 extension of topic_posts)
-- =============================================================================

-- Until 2026-08 this table had no entry here and rode on the wide default
-- privileges (full CRUD to anon/authenticated) that Supabase's Postgres image
-- baked in when the production database was initialised. Newer images grant
-- no data privileges by default, and default privileges are stamped at
-- initialisation (they survive pg_upgrade), so a freshly initialised database
-- exposed nothing through PostgREST while production exposed everything RLS
-- allowed. Declare the intended surface so both derive it from this file, not
-- from when they were initialised. Authors attach and detach an embed through
-- the post Server Actions, never through PostgREST.
GRANT SELECT ON TABLE public.post_game_embed_attachments TO authenticated;
GRANT SELECT ON TABLE public.post_game_embed_attachments TO anon;
-- Databases initialised before the default-privilege change handed all of
-- these out; withdraw them.
REVOKE UPDATE ON TABLE public.post_game_embed_attachments FROM authenticated, anon;
REVOKE INSERT, DELETE ON TABLE public.post_game_embed_attachments FROM anon;

-- =============================================================================
-- moderation_actions
-- =============================================================================

-- FK constraint: moderation_actions.actor_id → auth.users(id)
SELECT public.ensure_auth_users_fk('moderation_actions', 'moderation_actions_actor_id_fkey', 'actor_id', 'CASCADE');

-- Grant necessary permissions
GRANT SELECT ON TABLE public.moderation_actions TO authenticated;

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

-- Grant necessary permissions
GRANT SELECT ON TABLE public.user_follows TO authenticated;
GRANT SELECT ON TABLE public.user_follows TO anon;
GRANT SELECT ON TABLE public.user_blocks TO authenticated;

-- =============================================================================
-- notifications
-- =============================================================================

-- FK constraint: notifications.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('notifications', 'notifications_user_id_fkey', 'user_id', 'CASCADE');

-- FK constraint: notifications.actor_id → auth.users(id) ON DELETE SET NULL
SELECT public.ensure_auth_users_fk('notifications', 'notifications_actor_id_fkey', 'actor_id', 'SET NULL');

-- Grant necessary permissions (no INSERT — controlled by server-side only)
GRANT SELECT ON TABLE public.notifications TO authenticated;

-- =============================================================================
-- notification_mutes
-- =============================================================================

-- FK constraint: notification_mutes.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('notification_mutes', 'notification_mutes_user_id_fkey', 'user_id', 'CASCADE');

-- Grant necessary permissions (own-row read; mutes are toggled via Server Actions)
GRANT SELECT ON TABLE public.notification_mutes TO authenticated;

-- =============================================================================
-- rate_limit_events
-- =============================================================================

-- FK constraint: rate_limit_events.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('rate_limit_events', 'rate_limit_events_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only writes; revoke any client-role grants (RLS deny-by-default).
REVOKE ALL ON TABLE public.rate_limit_events FROM authenticated, anon;

-- =============================================================================
-- rate_limit_key_events
-- =============================================================================

-- No FK: subject_key is a free-form namespaced string (e.g. "ip:1.2.3.4",
-- "email:<sha256>"). Writes are server-side only via Drizzle (pooler role,
-- BYPASSRLS). Clients must never touch this table.
REVOKE ALL ON TABLE public.rate_limit_key_events FROM authenticated, anon;

-- =============================================================================
-- user_activity_log
-- =============================================================================

-- FK constraint: user_activity_log.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_activity_log', 'user_activity_log_user_id_fkey', 'user_id', 'CASCADE');

-- Grant necessary permissions
GRANT SELECT ON TABLE public.user_activity_log TO authenticated;

-- =============================================================================
-- user_roles
-- =============================================================================

-- FK constraint: user_roles.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_roles', 'user_roles_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only access; custom_access_token_hook reads via supabase_auth_admin
-- (granted in custom_access_token_hook.sql). Revoke any client-role grants.
REVOKE ALL ON TABLE public.user_roles FROM authenticated, anon;

-- =============================================================================
-- chess_openings (master data — no FK to auth.users, public read)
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

-- Grant read permissions (master data is publicly readable)
GRANT SELECT ON TABLE public.chess_openings TO authenticated;
GRANT SELECT ON TABLE public.chess_openings TO anon;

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

-- Grant necessary permissions
GRANT SELECT ON TABLE public.likes TO authenticated;
GRANT SELECT ON TABLE public.likes TO anon;

-- =============================================================================
-- challenge_results
-- =============================================================================

-- FK constraint: challenge_results.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('challenge_results', 'challenge_results_user_id_fkey', 'user_id', 'CASCADE');

-- Grant necessary permissions (public read for leaderboard display; writes are
-- service-role only).
--
-- No INSERT for `authenticated`: a score row is a claim about something the user
-- did, and the only evidence that it happened is that the server wrote it. RLS
-- can check `auth.uid() = user_id` but cannot check that the score is real, so a
-- client INSERT is an unbounded self-report. This table feeds the monthly
-- leaderboard badge grant (`@/lib/achievements/grant-monthly-leaderboard-badges`
-- ranks the previous month's rows), so fabricated rows win real badges.
GRANT SELECT ON TABLE public.challenge_results TO authenticated;
GRANT SELECT ON TABLE public.challenge_results TO anon;
-- Explicit REVOKE: see the topic_posts note — narrowing the GRANT above does not
-- withdraw what earlier deploys granted.
REVOKE INSERT ON TABLE public.challenge_results FROM authenticated;

-- =============================================================================
-- challenge_best_scores
-- =============================================================================

-- FK constraint: challenge_best_scores.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('challenge_best_scores', 'challenge_best_scores_user_id_fkey', 'user_id', 'CASCADE');

-- Grant necessary permissions (public read for leaderboard display; writes are
-- service-role only).
--
-- The UPSERT this used to grant INSERT/UPDATE for runs in
-- `@/lib/db/save-challenge-result` on the Drizzle connection, which bypasses
-- RLS — the client never needed these privileges. Granting them meant a
-- signed-in user could `PATCH /rest/v1/challenge_best_scores?user_id=eq.<self>`
-- with any score: RLS could confirm the row was theirs but not that the score
-- was earned. That is not only a leaderboard-integrity problem
-- (`@/lib/db/challenge-queries` ranks straight off this table) — the
-- `challenge_score` rank requirement reads it too
-- (`@/lib/db/rank-evaluation`), so a forged score is promoted into a real
-- `user_ranks` grant on the next challenge save.
GRANT SELECT ON TABLE public.challenge_best_scores TO authenticated;
GRANT SELECT ON TABLE public.challenge_best_scores TO anon;
REVOKE INSERT, UPDATE ON TABLE public.challenge_best_scores FROM authenticated;

-- =============================================================================
-- challenge_attempts
-- =============================================================================

-- FK constraint: challenge_attempts.user_id → auth.users(id) ON DELETE CASCADE
-- An attempt is the player's own play record; it means nothing once the
-- account is purged.
SELECT public.ensure_auth_users_fk('challenge_attempts', 'challenge_attempts_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only. A row carries the whole question list of a running
-- challenge (reading it reveals the answers ahead of time) and the state the
-- score is recorded from (writing it forges a result). Started, answered and
-- finished by the challenge Server Actions on the Drizzle connection.
REVOKE ALL ON TABLE public.challenge_attempts FROM authenticated, anon;

-- =============================================================================
-- feed_items
-- =============================================================================

-- FK constraint: feed_items.actor_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('feed_items', 'feed_items_actor_id_fkey', 'actor_id', 'CASCADE');

-- Grant necessary permissions (public read for timeline; INSERT is server-side
-- only, which is what "server-side INSERT" was always meant to say).
--
-- Every feed row is produced inside the transaction that created the thing being
-- announced (see `@/lib/db/games-write`,
-- `@/lib/positions/user-position-mutations`), on the Drizzle connection that
-- bypasses RLS — so the client grant was never used, only exposed. The old
-- policy checked `auth.uid() = actor_id` and nothing else, leaving
-- `entity_type`, `entity_id`, `metadata` and `created_at` free-form. That is
-- enough to post an arbitrary card to everyone's home timeline: the
-- `challenge_rank_update` card renders its rank/score straight out of
-- `metadata` without joining back to the source row, and `created_at` is
-- caller-supplied, so a fabricated "national #1" pins itself to the top. Naming
-- someone else's `entity_id` also reattributes their work to the forger. There
-- was no DB-level rate limit either, so the volume was unbounded.
GRANT SELECT ON TABLE public.feed_items TO authenticated;
GRANT SELECT ON TABLE public.feed_items TO anon;
REVOKE INSERT ON TABLE public.feed_items FROM authenticated;

-- =============================================================================
-- join_announcement_decisions
-- =============================================================================

-- FK constraint: join_announcement_decisions.user_id → auth.users(id) ON DELETE CASCADE
-- The onboarding answer means nothing once the account is purged.
SELECT public.ensure_auth_users_fk('join_announcement_decisions', 'join_announcement_decisions_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only. The answer (and, next to a missing feed card, whether a
-- member declined) is not public information — the reason it is not a
-- `profiles` column, which `anon` can read in full. Read and written by the
-- onboarding page and its Server Action on the Drizzle connection.
REVOKE ALL ON TABLE public.join_announcement_decisions FROM authenticated, anon;

-- =============================================================================
-- stripe_customers
-- =============================================================================

-- FK constraint: stripe_customers.user_id -> auth.users(id)
SELECT public.ensure_auth_users_fk('stripe_customers', 'stripe_customers_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only. Nothing reads this table through the PostgREST client
-- (every reader goes through Drizzle on the pooler role), and the Stripe
-- customer id is a billing identifier, not a profile field. Revoke rather
-- than grant so a client that starts reading it fails instead of succeeding.
REVOKE ALL ON TABLE public.stripe_customers FROM authenticated, anon;

-- =============================================================================
-- subscriptions
-- =============================================================================

-- FK constraint: subscriptions.user_id -> auth.users(id)
SELECT public.ensure_auth_users_fk('subscriptions', 'subscriptions_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only, for the same reason as stripe_customers: the /mypage
-- subscription card is rendered from a Drizzle read, and no PostgREST client
-- reads this table.
REVOKE ALL ON TABLE public.subscriptions FROM authenticated, anon;

-- =============================================================================
-- stripe_webhook_events
-- =============================================================================

-- No FK: the row is keyed by Stripe's event id and references nothing local.
-- Written by the webhook route via Drizzle (pooler role, BYPASSRLS) and read
-- only by that route. Clients must never touch this table.
REVOKE ALL ON TABLE public.stripe_webhook_events FROM authenticated, anon;

-- =============================================================================
-- user_interview_answers
-- =============================================================================

-- FK constraint: user_interview_answers.user_id → auth.users(id) ON DELETE SET NULL
-- Answers are kept as anonymous aggregate statistics: an author's physical purge
-- anonymises the row (user_id → NULL) rather than cascading it away. Per-user
-- reads filter by the live caller's id, so anonymised rows never surface.
SELECT public.ensure_auth_users_fk('user_interview_answers', 'user_interview_answers_user_id_fkey', 'user_id', 'SET NULL');

-- Grant necessary permissions (public read; answers are saved via Server Actions)
GRANT SELECT ON TABLE public.user_interview_answers TO authenticated;
GRANT SELECT ON TABLE public.user_interview_answers TO anon;

-- =============================================================================
-- ranks
-- =============================================================================

-- Grant read permissions (master data is publicly readable)
GRANT SELECT ON TABLE public.ranks TO authenticated;
GRANT SELECT ON TABLE public.ranks TO anon;

-- =============================================================================
-- user_ranks
-- =============================================================================

-- FK constraint: user_ranks.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_ranks', 'user_ranks_user_id_fkey', 'user_id', 'CASCADE');

-- Grant read permissions (read-only for all, write via service role only)
GRANT SELECT ON TABLE public.user_ranks TO authenticated;
GRANT SELECT ON TABLE public.user_ranks TO anon;

-- =============================================================================
-- dojo_step_completions (completed dojo steps — own-row read, server-only write)
-- =============================================================================

-- FK constraint: dojo_step_completions.user_id → auth.users(id) ON DELETE CASCADE
-- A user's completed guide pages and exam passes mean nothing once the
-- account is purged.
SELECT public.ensure_auth_users_fk('dojo_step_completions', 'dojo_step_completions_user_id_fkey', 'user_id', 'CASCADE');

-- Withdraw everything first, then give authenticated SELECT back (RLS limits
-- it to the user's own rows; no screen shows another user's progress, so anon
-- gets nothing). Writes go through the server's Drizzle connection only:
-- `exam:` rows are evidence for a rank and are written after the server grades
-- the answer, so a client write privilege would let anyone earn a rank.
REVOKE ALL ON TABLE public.dojo_step_completions FROM authenticated, anon;
GRANT SELECT ON TABLE public.dojo_step_completions TO authenticated;

-- =============================================================================
-- apple_refresh_tokens (tokens kept to revoke Sign in with Apple — server only)
-- =============================================================================

-- FK constraint: apple_refresh_tokens.user_id → auth.users(id) ON DELETE CASCADE
-- The purge revokes every row before the hard delete and holds it back while
-- a revocation fails, so the cascade only ever removes rows already revoked.
SELECT public.ensure_auth_users_fk('apple_refresh_tokens', 'apple_refresh_tokens_user_id_fkey', 'user_id', 'CASCADE');

-- No client role reads or writes a refresh token: only the server's Drizzle
-- connection touches the table, and the user never needs to see the token.
REVOKE ALL ON TABLE public.apple_refresh_tokens FROM authenticated, anon;

-- =============================================================================
-- signup_platforms (where a member registered — server only)
-- =============================================================================

-- FK constraint: signup_platforms.user_id → auth.users(id) ON DELETE CASCADE
-- Where a purged account registered means nothing once it is gone.
SELECT public.ensure_auth_users_fk('signup_platforms', 'signup_platforms_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only: which device a member registered on is not public, the
-- reason it is not a `profiles` column. Read by the admin user pages and
-- written by `createProfileForUser`, both on the Drizzle connection.
REVOKE ALL ON TABLE public.signup_platforms FROM authenticated, anon;

-- =============================================================================
-- content_reports (members' reports to the moderators — server only)
-- ======================================================================

-- FK constraints: reporter_id / target_author_id / resolved_by → auth.users(id)
-- ON DELETE SET NULL. A report is a moderation record and outlives the people
-- in it, like moderation_actions: deleting an account keeps its reports (and
-- the reports about it) and removes only the link to that person.
SELECT public.ensure_auth_users_fk('content_reports', 'content_reports_reporter_id_fkey', 'reporter_id', 'SET NULL');
SELECT public.ensure_auth_users_fk('content_reports', 'content_reports_target_author_id_fkey', 'target_author_id', 'SET NULL');
SELECT public.ensure_auth_users_fk('content_reports', 'content_reports_resolved_by_fkey', 'resolved_by', 'SET NULL');

-- Server-side only: who reported whom must never reach the reported member or
-- anyone else, so no client role may read the table. Written by the report
-- action and read by the admin queue, both on the Drizzle connection.
REVOKE ALL ON TABLE public.content_reports FROM authenticated, anon;

-- =============================================================================
-- terms_acceptances (which terms version each member accepted — server only)
-- =============================================================================

-- FK constraint: terms_acceptances.user_id → auth.users(id) ON DELETE CASCADE
-- An acceptance means nothing once the member is gone.
SELECT public.ensure_auth_users_fk('terms_acceptances', 'terms_acceptances_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only: whether a member accepted the terms is not public, the
-- reason it is not a `profiles` column. Read and written on the Drizzle
-- connection by the session lookup, the consent prompt and the write gates.
REVOKE ALL ON TABLE public.terms_acceptances FROM authenticated, anon;

-- =============================================================================
-- user_activity_days (the days a member practised — server only)
-- =============================================================================

-- FK constraint: user_activity_days.user_id → auth.users(id) ON DELETE CASCADE
-- A purged member's practice days mean nothing once the account is gone.
SELECT public.ensure_auth_users_fk('user_activity_days', 'user_activity_days_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only: when someone practises says when they are awake and in
-- which time zone they live. Written with an Exp grant and read for the
-- streak, both on the Drizzle connection. Not the `user_exp` pattern, whose
-- anon SELECT exists for the public leaderboard; a streak is never public.
REVOKE ALL ON TABLE public.user_activity_days FROM authenticated, anon;

-- =============================================================================
-- user_streak_preferences (streak display and reminder settings — server only)
-- =============================================================================

-- FK constraint: user_streak_preferences.user_id → auth.users(id) ON DELETE CASCADE
-- Also deleted at account deletion, so reminders stop before the purge.
SELECT public.ensure_auth_users_fk('user_streak_preferences', 'user_streak_preferences_user_id_fkey', 'user_id', 'CASCADE');

-- Server-side only: the reminder time and time zone are personal. Read and
-- written by the settings Server Actions, the mobile API and the reminder
-- cron, all on the Drizzle connection.
REVOKE ALL ON TABLE public.user_streak_preferences FROM authenticated, anon;

-- =============================================================================
-- push_tokens (where a member's devices receive pushes — server only)
-- =============================================================================

-- FK constraint: push_tokens.user_id → auth.users(id) ON DELETE CASCADE
-- Also deleted at account deletion, so a deleted account's devices stop
-- receiving pushes before the purge.
SELECT public.ensure_auth_users_fk('push_tokens', 'push_tokens_user_id_fkey', 'user_id', 'CASCADE');

-- No client role reads or writes a token: anyone holding one can address the
-- device. Registered through the mobile API and read by the senders, on the
-- Drizzle connection.
REVOKE ALL ON TABLE public.push_tokens FROM authenticated, anon;

-- =============================================================================
-- exp_events
-- =============================================================================

-- FK constraint: exp_events.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('exp_events', 'exp_events_user_id_fkey', 'user_id', 'CASCADE');

-- Grant read permissions (authenticated can SELECT own rows via RLS, service role only write)
GRANT SELECT ON TABLE public.exp_events TO authenticated;

-- =============================================================================
-- user_exp
-- =============================================================================

-- FK constraint: user_exp.user_id → auth.users(id) ON DELETE CASCADE
SELECT public.ensure_auth_users_fk('user_exp', 'user_exp_user_id_fkey', 'user_id', 'CASCADE');

-- Grant read permissions (public read for leaderboard, service role only write)
GRANT SELECT ON TABLE public.user_exp TO authenticated;
GRANT SELECT ON TABLE public.user_exp TO anon;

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

-- Grant necessary permissions (public read for catalog listings; every write is
-- service-role only)
--
-- Editing is deliberately NOT granted here even though owners can edit their
-- own positions in the app. An owner edit runs through
-- `@/lib/positions/user-position-mutations`, which re-validates the FEN, keeps
-- the revision history in `position_content_revisions`, and refuses rows an
-- admin has soft-deleted. A PostgREST UPDATE has none of that, and RLS can only
-- say "own row" — not "not the `deleted_at` column" — so the grant let an author
-- clear `deleted_at` and restore a position an admin had removed, with no
-- revision row and no audit-log entry for the restore.
GRANT SELECT ON TABLE public.positions TO authenticated;
GRANT SELECT ON TABLE public.positions TO anon;
-- See the topic_posts note: narrowing the GRANT does not revoke what earlier
-- deploys already granted.
REVOKE UPDATE ON TABLE public.positions FROM authenticated;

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

-- Grant necessary permissions (public read for catalog listing; every write is
-- service-role only). Same reasoning as positions above: owner edits go through
-- `@/lib/chunks/user-chunk-mutations`, and a column-blind RLS UPDATE let an
-- author clear `deleted_at` to undo an admin soft-delete.
GRANT SELECT ON TABLE public.chunks TO authenticated;
GRANT SELECT ON TABLE public.chunks TO anon;
REVOKE UPDATE ON TABLE public.chunks FROM authenticated;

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

-- The FK to chunks is managed by Drizzle (ON DELETE CASCADE — physical
-- chunk deletion takes its requests with it). Grants: open read so
-- anyone can see the discussion; proposals and their transitions are
-- written by the Server Actions.
GRANT SELECT ON TABLE public.chunk_edit_requests TO authenticated;
GRANT SELECT ON TABLE public.chunk_edit_requests TO anon;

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

-- The FK to positions is managed by Drizzle (ON DELETE CASCADE — physical
-- position deletion takes its requests with it). Grants: open read so anyone
-- can see the discussion; proposals and their transitions are written by the
-- Server Actions.
GRANT SELECT ON TABLE public.position_edit_requests TO authenticated;
GRANT SELECT ON TABLE public.position_edit_requests TO anon;

-- =============================================================================
-- position_content_revisions
-- =============================================================================

-- FK constraint: position_content_revisions.editor_id → auth.users(id) ON DELETE SET NULL
-- Preserves the revision (and the fact that *someone* made this edit) when
-- the editor's account is later hard-deleted. Mirrors position_edit_requests.
SELECT public.ensure_auth_users_fk('position_content_revisions', 'position_content_revisions_editor_id_fkey', 'editor_id', 'SET NULL');

-- The FK to positions is managed by Drizzle (ON DELETE CASCADE). Rows are
-- only ever written by the app's own server-side mutation path (inside the
-- same transaction as the positions UPDATE) — never directly by a client —
-- so, like user_ranks / user_achievements, there is no authenticated INSERT
-- grant; this is read-only public history.
GRANT SELECT ON TABLE public.position_content_revisions TO authenticated;
GRANT SELECT ON TABLE public.position_content_revisions TO anon;

-- =============================================================================
-- chunk_feedback_topics
-- =============================================================================

-- The FK to chunks is managed by Drizzle (ON DELETE CASCADE — physical
-- chunk deletion takes its feedback flags with it). Grants: open read so
-- the detail-page callout and the suggestion form can render the flags
-- to anyone; the chunk save Server Action rewrites them.
GRANT SELECT ON TABLE public.chunk_feedback_topics TO authenticated;
GRANT SELECT ON TABLE public.chunk_feedback_topics TO anon;

-- =============================================================================
-- position_chunks
-- =============================================================================

-- FK constraint: position_chunks.attached_by_user_id → auth.users(id) ON DELETE SET NULL
-- Records who attached the chunk to the position. SET NULL on user
-- hard-delete preserves the junction row itself (the chunk-position
-- association remains valid even if the attaching user is gone) and
-- mirrors the rationale used for `chunks.user_id`.
SELECT public.ensure_auth_users_fk('position_chunks', 'position_chunks_attached_by_user_id_fkey', 'attached_by_user_id', 'SET NULL');

-- The FKs to positions and chunks are managed by Drizzle. Grants only: public
-- read.
GRANT SELECT ON TABLE public.position_chunks TO authenticated;
GRANT SELECT ON TABLE public.position_chunks TO anon;

-- =============================================================================
-- position_themes
-- =============================================================================

-- FK constraint: position_themes.attached_by_user_id → auth.users(id) ON DELETE SET NULL
-- Same rationale as position_chunks.attached_by_user_id: preserve the
-- tag association across user hard-deletes.
SELECT public.ensure_auth_users_fk('position_themes', 'position_themes_attached_by_user_id_fkey', 'attached_by_user_id', 'SET NULL');

-- The FKs to positions and glossary_terms are managed by Drizzle. Grants only:
-- public read.
GRANT SELECT ON TABLE public.position_themes TO authenticated;
GRANT SELECT ON TABLE public.position_themes TO anon;

-- =============================================================================
-- games (shared blindfold games — public catalog)
-- =============================================================================

-- FK constraint: games.author_id → auth.users(id) ON DELETE SET NULL
-- Shared games function as a public catalog, so author deletion should NOT
-- cascade the row away. Account-less games have author_id = NULL from the
-- start (owned via game_tokens). Mirrors the chunks.user_id rationale.
SELECT public.ensure_auth_users_fk('games', 'games_author_id_fkey', 'author_id', 'SET NULL');

-- Public catalog read. All writes go through service-role server actions
-- (publish verifies move legality; mutations check token /
-- author ownership), so no INSERT/UPDATE grant to non-service roles.
GRANT SELECT ON TABLE public.games TO authenticated;
GRANT SELECT ON TABLE public.games TO anon;

-- =============================================================================
-- game_tokens (capability secret — service-role only)
-- =============================================================================
-- The hashed ownership token. No FK to auth.users; no GRANT to authenticated /
-- anon so the secret is never readable off the service role. RLS is enabled
-- with no policies (see rls_policies.sql). The FK to games is managed by
-- Drizzle (ON DELETE CASCADE).

-- =============================================================================
-- game_comments (third-party advice — public read)
-- =============================================================================

-- FK constraint: game_comments.author_id → auth.users(id) ON DELETE SET NULL
-- Members-only writes (enforced in the action); nullable only so a hard-deleted
-- commenter's advice survives, rendered "(deleted user)". Mirrors
-- chunk_edit_requests.proposer_id.
SELECT public.ensure_auth_users_fk('game_comments', 'game_comments_author_id_fkey', 'author_id', 'SET NULL');

-- The FK to games is managed by Drizzle (ON DELETE CASCADE). Writes go through
-- a members-only, rate-limited server action, so service-role only.
GRANT SELECT ON TABLE public.game_comments TO authenticated;
GRANT SELECT ON TABLE public.game_comments TO anon;

-- =============================================================================
-- game_chunks (community chunk links on a move — public read)
-- =============================================================================
-- FK constraint: game_chunks.suggested_by_id → auth.users(id) ON DELETE SET NULL
-- Nullable only so a hard-deleted member's link survives (attribution drops to
-- anonymous). FKs to games (cascade) / chunks (restrict) are managed by Drizzle.
SELECT public.ensure_auth_users_fk('game_chunks', 'game_chunks_suggested_by_id_fkey', 'suggested_by_id', 'SET NULL');

-- =============================================================================
-- game_ai_reviews (cached AI coach commentary — public read)
-- =============================================================================
-- FK constraint: game_ai_reviews.generated_by_id → auth.users(id) ON DELETE SET NULL
-- Audit-only attribution of who triggered the generation; the shared cache
-- must survive its generator's account deletion. FK to games (cascade) is
-- managed by Drizzle. Writes go through a members-only, rate-limited server
-- action, so service-role only.
SELECT public.ensure_auth_users_fk('game_ai_reviews', 'game_ai_reviews_generated_by_id_fkey', 'generated_by_id', 'SET NULL');

GRANT SELECT ON TABLE public.game_ai_reviews TO authenticated;
GRANT SELECT ON TABLE public.game_ai_reviews TO anon;

-- =============================================================================
-- game_ai_review_jobs (AI review generation queue — service role only)
-- =============================================================================
-- FK constraint: game_ai_review_jobs.requested_by_id → auth.users(id) ON DELETE CASCADE
-- A purged requester has no review to receive and no wallet to refund, so the
-- job goes with the account. FK to games (cascade) is managed by Drizzle. No
-- GRANT to non-service roles; RLS is enabled with no policies.
SELECT public.ensure_auth_users_fk('game_ai_review_jobs', 'game_ai_review_jobs_requested_by_id_fkey', 'requested_by_id', 'CASCADE');

-- Writes go through a members-only, rate-limited server action, so service-role
-- only; reads are public.
GRANT SELECT ON TABLE public.game_chunks TO authenticated;
GRANT SELECT ON TABLE public.game_chunks TO anon;

-- =============================================================================
-- repertoires (型 — UGC course, private by default) + lines + opening links
-- =============================================================================
-- FK: repertoires.user_id → auth.users(id) ON DELETE SET NULL. Modelled on
-- games: a shared course survives its author's deletion as an orphan rather
-- than cascade away; user_id is nullable for that reason.
SELECT public.ensure_auth_users_fk('repertoires', 'repertoires_user_id_fkey', 'user_id', 'SET NULL');

-- repertoire_lines / repertoire_chapters / repertoire_openings / annotations
-- have no auth.users FK (ownership is the parent repertoire's; their other FKs
-- are Drizzle-managed). Writes go through Drizzle (service role, bypasses RLS),
-- so only SELECT is granted; RLS (see rls_policies.sql) gates direct API reads
-- and is forward-ready for the planned catalog. Content tables are anon-readable
-- (a public course's chapters/lines/annotations).
GRANT SELECT ON TABLE public.repertoires TO authenticated;
GRANT SELECT ON TABLE public.repertoires TO anon;
GRANT SELECT ON TABLE public.repertoire_chapters TO authenticated;
GRANT SELECT ON TABLE public.repertoire_chapters TO anon;
GRANT SELECT ON TABLE public.repertoire_lines TO authenticated;
GRANT SELECT ON TABLE public.repertoire_lines TO anon;
GRANT SELECT ON TABLE public.repertoire_openings TO authenticated;
GRANT SELECT ON TABLE public.repertoire_openings TO anon;
GRANT SELECT ON TABLE public.repertoire_annotations TO authenticated;
GRANT SELECT ON TABLE public.repertoire_annotations TO anon;

-- repertoire_chunks (community chunk links on a repertoire position)
SELECT public.ensure_auth_users_fk('repertoire_chunks', 'repertoire_chunks_suggested_by_id_fkey', 'suggested_by_id', 'SET NULL');
GRANT SELECT ON TABLE public.repertoire_chunks TO authenticated;
GRANT SELECT ON TABLE public.repertoire_chunks TO anon;

-- Per-user learning state (reviews / deviations): user_id → auth.users
-- ON DELETE CASCADE (the state is meaningless without its owner). These are
-- private to the user — SELECT for authenticated only, never anon.
SELECT public.ensure_auth_users_fk('repertoire_reviews', 'repertoire_reviews_user_id_fkey', 'user_id', 'CASCADE');
SELECT public.ensure_auth_users_fk('repertoire_deviations', 'repertoire_deviations_user_id_fkey', 'user_id', 'CASCADE');

GRANT SELECT ON TABLE public.repertoire_reviews TO authenticated;
GRANT SELECT ON TABLE public.repertoire_deviations TO authenticated;

-- =============================================================================
-- achievements (master data — public read, service role only write)
-- =============================================================================
-- Public read for badge display. No write policies: awards are service-role only.
GRANT SELECT ON TABLE public.achievements TO authenticated;
GRANT SELECT ON TABLE public.achievements TO anon;

-- =============================================================================
-- user_achievements (immutable badge log — public read, service role only write)
-- =============================================================================
-- Public read for profile badge display. No write policies: awards are
-- service-role only.
GRANT SELECT ON TABLE public.user_achievements TO authenticated;
GRANT SELECT ON TABLE public.user_achievements TO anon;

-- =============================================================================
-- puzzle_solutions (solution data — public read, service role only write)
-- =============================================================================
-- Public read for puzzle display. No write policies: solutions are seeded/edited
-- via Drizzle (service role).
GRANT SELECT ON TABLE public.puzzle_solutions TO authenticated;
GRANT SELECT ON TABLE public.puzzle_solutions TO anon;

-- =============================================================================
-- article_images (admin-curated article images — public read, service-role write)
-- =============================================================================
-- Public read for article display. The admin image API route records rows.
GRANT SELECT ON TABLE public.article_images TO authenticated;
GRANT SELECT ON TABLE public.article_images TO anon;

-- =============================================================================
-- post_game_pgn_attachments (PGN attachment on topic_posts)
-- =============================================================================
-- SELECT gated on parent post not being soft-deleted. Written with the post.
GRANT SELECT ON TABLE public.post_game_pgn_attachments TO authenticated;
GRANT SELECT ON TABLE public.post_game_pgn_attachments TO anon;

-- =============================================================================
-- post_image_attachments (image attachments on topic_posts, max 3 per post)
-- =============================================================================
-- Mirrors post_game_pgn_attachments posture.
GRANT SELECT ON TABLE public.post_image_attachments TO authenticated;
GRANT SELECT ON TABLE public.post_image_attachments TO anon;

-- =============================================================================
-- post_fen_attachments (FEN attachment on topic_posts)
-- =============================================================================
-- Mirrors post_game_pgn_attachments posture.
GRANT SELECT ON TABLE public.post_fen_attachments TO authenticated;
GRANT SELECT ON TABLE public.post_fen_attachments TO anon;

-- =============================================================================
-- post_video_attachments (video attachment on topic_posts)
-- =============================================================================
-- Mirrors post_game_pgn_attachments posture.
GRANT SELECT ON TABLE public.post_video_attachments TO authenticated;
GRANT SELECT ON TABLE public.post_video_attachments TO anon;

-- =============================================================================
-- Reference / taxonomy master data (public read, service-role-only write)
-- =============================================================================
-- These tables hold app-managed reference data seeded/edited through the
-- privileged Drizzle connection (BYPASSRLS) and admin tooling (service role).
-- Public read for catalog listings and glossary display. No write policies:
-- anon/authenticated may read but cannot write.

-- glossary_terms + related (public content rendered on /glossary)
GRANT SELECT ON TABLE public.glossary_terms TO authenticated;
GRANT SELECT ON TABLE public.glossary_terms TO anon;
GRANT SELECT ON TABLE public.glossary_term_translations TO authenticated;
GRANT SELECT ON TABLE public.glossary_term_translations TO anon;
GRANT SELECT ON TABLE public.glossary_term_aliases TO authenticated;
GRANT SELECT ON TABLE public.glossary_term_aliases TO anon;
GRANT SELECT ON TABLE public.glossary_term_positions TO authenticated;
GRANT SELECT ON TABLE public.glossary_term_positions TO anon;
GRANT SELECT ON TABLE public.glossary_term_relations TO authenticated;
GRANT SELECT ON TABLE public.glossary_term_relations TO anon;

-- article taxonomy (categories / tags / practice-module links — public listings)
GRANT SELECT ON TABLE public.article_categories TO authenticated;
GRANT SELECT ON TABLE public.article_categories TO anon;
GRANT SELECT ON TABLE public.article_category_translations TO authenticated;
GRANT SELECT ON TABLE public.article_category_translations TO anon;
GRANT SELECT ON TABLE public.article_tags TO authenticated;
GRANT SELECT ON TABLE public.article_tags TO anon;
GRANT SELECT ON TABLE public.article_practice_modules TO authenticated;
GRANT SELECT ON TABLE public.article_practice_modules TO anon;

-- tag vocabulary (public catalog filtering)
GRANT SELECT ON TABLE public.tags TO authenticated;
GRANT SELECT ON TABLE public.tags TO anon;
GRANT SELECT ON TABLE public.position_tags TO authenticated;
GRANT SELECT ON TABLE public.position_tags TO anon;

-- =============================================================================
-- Deny-by-default tables (FORCE RLS, no policies)
-- =============================================================================
-- These tables have FORCE RLS enabled with no policies, which makes them
-- inaccessible to anon/authenticated via PostgREST. The explicit REVOKE
-- reinforces the deny-by-default posture and documents the intent.
-- Production had wide default privileges on these tables; the REVOKE withdraws
-- the excess (out of scope for the RLS issue but included for completeness).

REVOKE ALL ON TABLE public.featured_puzzles FROM authenticated, anon;
REVOKE ALL ON TABLE public.featured_memory_positions FROM authenticated, anon;
REVOKE ALL ON TABLE public.user_grants FROM authenticated, anon;
REVOKE ALL ON TABLE public.announcements FROM authenticated, anon;
REVOKE ALL ON TABLE public.ad_creatives FROM authenticated, anon;
REVOKE ALL ON TABLE public.ad_creative_translations FROM authenticated, anon;
REVOKE ALL ON TABLE public.articles FROM authenticated, anon;
REVOKE ALL ON TABLE public.game_tokens FROM authenticated, anon;
REVOKE ALL ON TABLE public.topic_post_ratings FROM authenticated, anon;
REVOKE ALL ON TABLE public.game_ai_review_jobs FROM authenticated, anon;

-- =============================================================================
-- No client writes, anywhere in `public`
-- =============================================================================
-- `anon` and `authenticated` may read what the GRANTs above allow and write
-- nothing. The app never touches a table through the Supabase JS client (that
-- client is used for `auth` and `storage` only): every write is a Server Action
-- or cron on the Drizzle connection, which bypasses RLS. PostgREST, meanwhile,
-- serves `public` to anyone holding the anon key shipped in the browser bundle,
-- so a write privilege here is a second door to the same rows — one with none
-- of the checks the Server Actions make: username format and reserved names,
-- content filters, rate limits, bans, blocks. RLS cannot stand in
-- for them; it can only say whose row it is.
--
-- This is re-applied after the GRANTs above on every deploy, so it also
-- withdraws what earlier deploys granted and what a database initialised
-- before Supabase stopped granting table privileges by default still holds —
-- including on tables created later by migrations. Keep it last.
REVOKE ALL ON TABLE public.report_resolution_claims FROM authenticated, anon;

REVOKE ALL ON TABLE public.report_notification_batches FROM authenticated, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

