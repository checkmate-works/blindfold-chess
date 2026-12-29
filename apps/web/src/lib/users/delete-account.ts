import { and, eq, inArray, isNull } from 'drizzle-orm';
import 'server-only';

import { revokeAppleTokens } from '@/lib/apple/refresh-tokens';
import { deleteMemberArticlesOfUser } from '@/lib/articles/member-article-mutations';
import { cancelAllActiveSubscriptions } from '@/lib/billing/cancel-subscriptions';
import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { autoRejectPendingEditRequests } from '@/lib/chunks/chunk-mutation-guards';
import {
  chunks,
  db,
  feedItems,
  gameComments,
  games,
  likes,
  positions,
  profiles,
  repertoires,
  topicPosts,
} from '@/lib/db';
import { deletePositionDraftsForUser } from '@/lib/position-drafts/delete-for-user';
import { deletePushTokensForUser } from '@/lib/push/tokens';
import { captureError } from '@/lib/sentry/capture-error';
import { deleteStreakSettings } from '@/lib/streak/preferences';
import { createAdminClient } from '@/lib/supabase/admin';

import { removeAllAvatarFiles } from './avatar-storage';
import { CLEARED_PROFILE_CONTENT } from './profile-content';

/**
 * Account deletion (退会) — the single source of truth for what happens when a
 * user deletes their account, and the canonical "discovery point" for the whole
 * lifecycle: read this TSDoc before changing any deletion behaviour. The other
 * half of the lifecycle (the retention-delayed physical purge) documents itself
 * in {@link import('./purge-deleted-accounts').purgeDeletedAccounts}, and the
 * manual right-to-erasure procedure lives in
 * `apps/web/docs/account-erasure-runbook.md`.
 *
 * ## Soft delete, not physical delete
 *
 * Deletion is a **soft delete**: `auth.admin.deleteUser(userId, true)` only
 * stamps `auth.users.deleted_at`; the row is NOT physically removed. As a
 * consequence, **FK `ON DELETE CASCADE` / `SET NULL` do not fire at deletion
 * time** — every UGC row keyed by `user_id` stays in place. The actual physical
 * purge (which fires those FK actions) happens after a retention period, in
 * {@link import('./purge-deleted-accounts').purgeDeletedAccounts}. So this
 * function must explicitly perform any
 * cleanup that is desired *immediately* on deletion (PII anonymisation, avatar
 * file removal); it cannot rely on cascade.
 *
 * ## What happens to each kind of data
 *
 * | Class            | Target                                                  | Policy                                   |
 * | ---------------- | ------------------------------------------------------- | ---------------------------------------- |
 * | Keep (identity)  | `profiles.username`, `profiles.bannedAt`                | Never touched (see below)                |
 * | Anonymise (PII)  | every other user-entered `profiles` column              | NULL out immediately (this function)     |
 * | Physical delete  | avatar file in Storage (`avatars/${userId}/...`)        | Best-effort `remove()` (this function)   |
 * | Physical delete  | likes *received* on the user's own content              | Deleted immediately (this function)      |
 * | Soft delete      | the user's *draft* (unpublished) chunks                 | Retired immediately (this function)      |
 * | Physical delete  | the user's *draft* member articles (`articles`)         | Deleted immediately, before the auth delete (this function) |
 * | Keep / delete    | the user's *published* (and `removed`) member articles  | Default: retained, author anonymised (`author_id → NULL` on purge, FK `SET NULL`). Opt-in: deleted immediately with the drafts |
 * | Revoke           | kept Sign in with Apple tokens (`apple_refresh_tokens`) | Revoked at Apple immediately (this fn)   |
 * | Physical delete  | push tokens, streak settings (the reminder's opt-in)    | Deleted immediately (this function)      |
 * | Physical delete  | position drafts (`position_drafts`)                     | Deleted immediately (this function); FK `CASCADE` on purge |
 * | Keep (private)   | practice days (`user_activity_days`)                    | Deleted on purge (FK cascade)            |
 * | Keep (anonymise) | likes the user *gave* to others' content                | Kept; `user_id → NULL` on purge (FK)     |
 * | Keep public UGC  | games, comments, *published* chunks, posts, positions…  | Retained; author anonymised on purge     |
 * | Keep (anonymise) | content reports (`content_reports`)                     | Kept; people → NULL on purge (FK)        |
 * | Physical delete  | terms acceptances (`terms_acceptances`)                 | Deleted on purge (FK `CASCADE`)          |
 *
 * ### Content reports outlive the people in them; terms acceptances do not
 * A report is a moderation record, like `moderation_actions`, so it stays
 * after either side deletes their account: `reporter_id`,
 * `target_author_id` and `resolved_by` are `ON DELETE SET NULL`, removing only
 * the link to the person. Its snapshot never contains the author's username
 * (except for a reported profile, where the name is what was reported), so
 * the anonymisation above still reaches it. A terms acceptance means nothing
 * once the member is gone, so `terms_acceptances.user_id` is `ON DELETE
 * CASCADE`. Nothing here deletes either immediately; both follow the purge.
 *
 * ### Likes — given vs. received (the two halves are split by mechanism)
 * The product rule is: a like the user *gave* survives (anonymised), and a like
 * the user *received* on their own content is erased. The FK
 * `likes.user_id → auth.users ON DELETE SET NULL` covers the *given* half on
 * physical purge. The *received* half has no FK to ride — `likes` is
 * polymorphic over `(target_type, target_id)` with no constraint on the target —
 * so it is deleted explicitly here, synchronously at deletion time, by
 * {@link deleteReceivedLikes}.
 *
 * ### Member articles: drafts go, published ones stay unless the member says otherwise
 * A draft article is visible to nobody, so there is no reason to keep it —
 * the same reasoning as draft chunks. A published article is public UGC and
 * follows the policy for games, chunks and topic posts: it stays, and the
 * author is anonymised, first through the profile anonymisation (the byline
 * shows a withdrawn member) and then by `articles.author_id → auth.users ON
 * DELETE SET NULL` at the physical purge, so nothing in the purge code
 * handles articles. Articles hidden by moderation (`removed`) are kept the
 * same way, as the moderation record they belong to. A member who does not
 * want their writing left behind ticks "also delete my published articles"
 * (`options.deleteArticles`), and then every article of theirs is deleted.
 * {@link deleteMemberArticlesOfUser} removes the article rows, their
 * `feed_items` rows and their Storage images.
 *
 * ### Sign in with Apple is revoked at Apple
 * Apple asks an app offering Sign in with Apple to revoke the user's tokens
 * through its REST API when the account is deleted; that is what removes the
 * app from the user's "Sign in with Apple" list in their Apple account. The
 * tokens it takes are kept in `apple_refresh_tokens` (its TSDoc says how they
 * get there) and revoked by {@link revokeAppleTokens}. It runs after the auth
 * soft-delete with the other cleanup steps, so a failure (Apple unreachable,
 * the key missing) never keeps an account alive; the purge tries again before
 * the hard delete and holds the hard delete back until it succeeds, because
 * the cascade would otherwise drop the only copy of a token Apple still
 * honours.
 *
 * ### Why `username` is kept (NOT nulled)
 * Retained deliberately to prevent re-registration under the same handle and
 * impersonation of a former user. `username` is `NOT NULL UNIQUE`, so it cannot
 * be nulled anyway — but the intent is the point: we want the handle reserved.
 *
 * ### Why `bannedAt` is kept
 * Same rationale as `username`: keeping the moderation flag prevents a banned
 * user from evading the ban by deleting and re-creating an account.
 *
 * ### Why account deletion is NOT written to `activity_log`
 * A soft delete is fully derivable from `profiles.deletedAt` / the nulled PII —
 * logging it would be redundant. This matches the activity-log inclusion
 * criterion (log only non-derivable, reversible, or overwrite events).
 *
 * ## Ordering / failure mode
 *
 * 1. **Stripe subscriptions are canceled first**, before anything irreversible.
 *    The whole point is to never leave a deleted account being billed, so we
 *    must confirm billing has stopped *before* completing the deletion. A real
 *    cancellation failure aborts the entire flow and returns an error (→ 500),
 *    leaving the account fully intact so the user can retry. "No subscription"
 *    and "already canceled" are not failures (handled idempotently in
 *    {@link cancelAllActiveSubscriptions}); subscription-less users (the vast
 *    majority) pass straight through. This step is deliberately NOT written to
 *    `activity_log`, for the same reason the deletion itself is not (above):
 *    the cancellation is derivable from the `subscriptions` row it updates.
 * 2. **Member articles are deleted next, still before the auth soft-delete**
 *    (drafts always, every article when the member opted in). A failure
 *    aborts the deletion with `failed_to_delete_articles`, so the member can
 *    retry with the account intact; the deletion is idempotent, so a retry
 *    after a partial failure finishes the job. It is deliberately NOT one of
 *    the post-delete cleanup steps in {@link cleanUpDeletedAccount}: the
 *    purge's recovery sweep re-runs those without knowing the member's
 *    choice, so the "delete my published articles" option would be lost on a
 *    retry, and a failure there could not be reported to the member at all.
 *    Done after the Stripe cancellation, because an article deleted for an
 *    account that then stays (billing could not be stopped) is lost for
 *    nothing, while the reverse order only leaves the account to retry.
 * 3. **Auth soft-delete** runs next; profile cleanup runs only if it succeeds.
 *    That way a failed auth delete leaves profile data intact, and a failed
 *    profile cleanup leaves a user that can no longer log in with leftover
 *    data — the safer failure direction.
 * 4. **The cleanup steps after the auth soft-delete never fail the call.**
 *    Once `deleteUser` has succeeded the account is gone: the user cannot sign
 *    in again, and a retry would be refused as signed out. Reporting a failure
 *    at that point would tell the user their account still exists when it
 *    does not, so each step (profile anonymisation, draft retirement,
 *    received-like deletion) runs on its own, a throw is reported to Sentry
 *    via {@link captureError} and swallowed, the remaining steps still run, and
 *    the call returns `{ ok: true }`.
 * 5. **Avatar file removal** is best-effort too: `removeAllAvatarFiles` logs
 *    and swallows its own Storage failure.
 *
 * ### A failed cleanup step is retried by the daily purge cron
 * Every step is idempotent, and
 * {@link import('./purge-deleted-accounts').purgeDeletedAccounts} re-runs them,
 * so a failure here costs at most a day of leftover data, never a permanently
 * stranded account. The Sentry event is a signal, not a to-do item. The cron
 * covers the two ways a step can be left undone, because they need different
 * selectors:
 * - **Profile anonymisation** failed: `profiles.deleted_at` is still NULL, so
 *   nothing keyed on that column — the public profile filter, the purge's own
 *   eligibility query — knows the account is gone. The only remaining record
 *   of the deletion is `auth.users.deleted_at`, so the cron starts with a
 *   recovery sweep that selects profiles whose auth user is soft-deleted but
 *   whose `deleted_at` is NULL, and runs {@link cleanUpDeletedAccount} for
 *   each. It stamps the auth user's `deleted_at` rather than the time of the
 *   retry, so the retention window still counts from the real deletion.
 *   Until that sweep runs the profile stays visible: that is the price of
 *   reusing the daily cron instead of adding a more frequent one.
 * - **Draft retirement or received-like deletion** failed while anonymisation
 *   succeeded: the profile looks finished, so no selector can tell this
 *   account apart from a clean one. Instead the purge runs both steps again
 *   ({@link retireOwnedLeftovers}) immediately before each hard delete, and
 *   skips the hard delete if they fail. The ordering matters: the hard delete
 *   sets `user_id` to NULL on the drafts and on the content the received
 *   likes point at, after which nothing can find them as this user's.
 *
 * ### Why not a DB transaction
 * The flow spans three systems (Stripe, Supabase Auth/GoTrue, Postgres); a DB
 * transaction can only cover the Postgres writes. A succeeded Stripe cancellation
 * is irreversible, so there is nothing to "roll back" — atomicity is achieved by
 * ordering (irreversible external call first) + idempotent retry instead.
 */
export async function deleteAccount(
  userId: string,
  options: {
    /**
     * Also delete the member's published (and moderation-removed) articles.
     * Off by default, which keeps them with the author anonymised; drafts are
     * deleted either way. Callers that offer no choice (the mobile API) get
     * the default.
     */
    deleteArticles?: boolean;
  } = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminClient = createAdminClient();

  // Cancel any active Stripe subscription BEFORE the irreversible auth delete.
  // If this fails (anything other than "already gone"), abort the whole deletion
  // so the user can retry — we must confirm billing has stopped first.
  try {
    await cancelAllActiveSubscriptions(userId);
  } catch (err) {
    captureError(err, `Failed to cancel subscriptions for user ${userId} during deletion`);
    return { ok: false, error: 'failed_to_cancel_subscription' };
  }

  // Delete member articles while the account still exists, so a failure can
  // abort the deletion and the member's choice survives a retry (the
  // post-delete cleanup is re-run by the purge without it).
  try {
    await deleteMemberArticlesOfUser(userId, options.deleteArticles ? 'all' : 'drafts');
  } catch (err) {
    captureError(err, `Failed to delete member articles for user ${userId} during deletion`);
    return { ok: false, error: 'failed_to_delete_articles' };
  }

  // Soft-delete the auth user. If this fails, profile data stays intact.
  const { error } = await adminClient.auth.admin.deleteUser(userId, true);
  if (error) {
    return { ok: false, error: 'failed_to_delete_auth_user' };
  }

  // The account is gone from here on, so nothing below may turn the result
  // into a failure (see "Ordering / failure mode" above).
  await cleanUpDeletedAccount(adminClient, userId, new Date());

  return { ok: true };
}

/**
 * Every cleanup step that follows the auth soft-delete, each isolated so one
 * failure does not skip the others: a throw is reported to Sentry and
 * swallowed. Shared by {@link deleteAccount} and the purge cron's recovery
 * sweep, which is why every step must stay idempotent — the sweep re-runs all
 * of them for an account where only some failed.
 *
 * @param deletedAt - stamped as `profiles.deleted_at`. The purge's retention
 *   window counts from it, so a retry passes the auth user's original
 *   `deleted_at`, not the time of the retry.
 * @returns `true` when every step succeeded. The avatar removal swallows its
 *   own failure and does not count.
 */
export async function cleanUpDeletedAccount(
  adminClient: ReturnType<typeof createAdminClient>,
  userId: string,
  deletedAt: Date
): Promise<boolean> {
  const anonymised = await runCleanupStep(userId, 'anonymise profile', () =>
    anonymiseProfile(userId, deletedAt)
  );
  const draftsRetired = await runCleanupStep(userId, 'retire draft chunks', () =>
    softDeleteDraftChunks(userId)
  );
  const likesDeleted = await runCleanupStep(userId, 'delete received likes', () =>
    deleteReceivedLikes(userId)
  );
  // Not part of the result: the recovery sweep re-runs this function only for
  // an account whose anonymisation failed, while the purge retries the
  // revocation before every hard delete regardless (`retireOwnedLeftovers`).
  await runCleanupStep(userId, 'revoke Apple tokens', async () => {
    await revokeAppleTokens(userId);
  });
  // Not part of the result either: a leftover token or reminder setting sends
  // nothing, because the reminder job skips deleted profiles, and the purge's
  // cascade removes both rows. Deleting them now is so the device stops being
  // addressable the moment the member leaves.
  await runCleanupStep(userId, 'delete push tokens and streak settings', async () => {
    await deletePushTokensForUser(userId);
    await deleteStreakSettings(userId);
  });
  // Not part of the result: a leftover draft is visible to nobody and the
  // purge's cascade removes it. Deleted now because it is the member's private
  // work in progress, which there is no reason to keep through the grace period.
  await runCleanupStep(userId, 'delete position drafts', () => deletePositionDraftsForUser(userId));
  await removeAllAvatarFiles(adminClient, userId); // swallows its own failure
  return anonymised && draftsRetired && likesDeleted;
}

/**
 * The cleanup steps whose leftovers the physical purge would make
 * unreachable: draft retirement and received-like deletion both find their
 * rows through the user's `user_id` / author column, which the purge's
 * `ON DELETE SET NULL` erases, and the Apple tokens to revoke live in a table
 * the purge's `ON DELETE CASCADE` empties. The purge calls this right before
 * each hard delete so a step that failed at deletion time gets one more
 * chance while the rows are still there. Every step is a no-op when it
 * already succeeded. Throws on failure, so the caller can hold the hard
 * delete back.
 */
export async function retireOwnedLeftovers(userId: string): Promise<void> {
  await softDeleteDraftChunks(userId);
  await deleteReceivedLikes(userId);
  await revokeAppleTokens(userId);
}

/**
 * Run one post-auth-delete cleanup step, reporting a throw to Sentry instead
 * of propagating it. The report names the step and the user id, so the event
 * says which leftover the next purge run is going to retry.
 *
 * @returns `true` when the step succeeded.
 */
async function runCleanupStep(
  userId: string,
  step: string,
  run: () => Promise<void>
): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (err) {
    captureError(err, `[deleteAccount] cleanup step "${step}" failed after auth delete`, {
      tags: { step },
      extra: { userId },
    });
    return false;
  }
}

/**
 * Soft-delete the user's *draft* chunks. Published chunks are public catalog
 * content and are kept (anonymised on purge by the SET NULL FK), but a draft is
 * unpublished, author-only WIP: once the author is gone it can never leave draft
 * (publish / edit / delete are all gated on `chunk.userId === caller`), so a
 * retained draft is an invisible, unpublishable dead row. We retire it with the
 * same soft-delete the author's own `deleteChunkEntry` uses — an UPDATE, so it
 * never trips the `position_chunks` / `game_chunks` chunk_id RESTRICT FKs
 * (drafts cannot be attached anyway; attachment is published-only).
 *
 * As there, the edit requests still pending on the drafts are rejected in the
 * same transaction, in the leaving member's name. A retry finds no draft that
 * is not deleted, so the two must not be able to succeed separately.
 */
async function softDeleteDraftChunks(userId: string): Promise<void> {
  const deletedAt = new Date();
  await db.transaction(async (tx) => {
    const retired = await tx
      .update(chunks)
      .set({ deletedAt })
      .where(and(eq(chunks.userId, userId), eq(chunks.status, 'draft'), isNull(chunks.deletedAt)))
      .returning({ id: chunks.id });
    if (retired.length === 0) return;
    await autoRejectPendingEditRequests(
      tx,
      retired.map(({ id }) => id),
      userId,
      deletedAt
    );
  });
}

/**
 * Anonymise the profile: NULL out every user-entered column except the
 * intentionally-retained `username` and `bannedAt` (see {@link deleteAccount}),
 * and stamp `deletedAt`. `PROFILE_ANONYMISED_VALUES` is the exhaustive PII list,
 * so a future PII column is a compile error (and a test failure) until handled.
 *
 * Only a profile not yet marked deleted is touched, so running it again on a
 * finished account is a no-op and cannot move the retention clock forward.
 */
async function anonymiseProfile(userId: string, deletedAt: Date): Promise<void> {
  const [updated] = await db
    .update(profiles)
    .set({
      ...PROFILE_ANONYMISED_VALUES,
      deletedAt,
      updatedAt: new Date(),
    })
    .where(and(eq(profiles.id, userId), isNull(profiles.deletedAt)))
    .returning({ username: profiles.username });

  // `/u/[username]` caches the row under a per-username tag and filters
  // `deleted_at IS NULL`, so without this expiry the withdrawn account's
  // profile — PII included — keeps rendering for up to an hour. The username
  // survives anonymisation (see the TSDoc above), which is what makes it
  // available as the tag here. The leaderboards cache the name and avatar
  // beside the score, so they are expired with it.
  if (updated) {
    expireProfileCache(updated.username);
    expireLeaderboards();
  }
}

/**
 * The likeable content kinds keyed by their polymorphic `likes.target_type`
 * value, each paired with the table and owner column that decide whose content
 * it is. This is the exhaustive set of targets `toggleLikeForTarget` /
 * `performEntityToggleLike` can write — keep it in sync if a new likeable
 * entity is added. The string values are stored data (`likes.target_type`),
 * matching the constants the like actions use: `'game'` = `GAME_LIKE_TARGET`
 * (`@/lib/db/like-queries`), `'game_comment'` = `GAME_COMMENT_LIKE_TARGET`
 * (`@/lib/db/game-comments`); `topic_post` / `position` / `chunk` / `repertoire`
 * are written as literals by their respective `like-actions.ts`.
 */
const LIKEABLE_OWNED_CONTENT = [
  { targetType: 'topic_post', table: topicPosts, ownerColumn: topicPosts.userId },
  { targetType: 'position', table: positions, ownerColumn: positions.userId },
  { targetType: 'chunk', table: chunks, ownerColumn: chunks.userId },
  { targetType: 'repertoire', table: repertoires, ownerColumn: repertoires.userId },
  { targetType: 'game', table: games, ownerColumn: games.authorId },
  { targetType: 'game_comment', table: gameComments, ownerColumn: gameComments.authorId },
  // Arrival announcements are liked by their feed row id (see
  // `MEMBER_JOINED_LIKE_TARGET`), so the owned rows are the member's feed rows.
  { targetType: 'member_joined', table: feedItems, ownerColumn: feedItems.actorId },
  // Rank-update cards are liked by their feed row id too (`RANK_UPDATE_LIKE_TARGET`).
  { targetType: 'challenge_rank_update', table: feedItems, ownerColumn: feedItems.actorId },
] as const;

/**
 * Physically delete every like that targets content owned by `userId` — i.e.
 * the likes the withdrawing user *received*. One scoped DELETE per likeable
 * content kind: drop `likes` rows whose `(target_type, target_id)` points at a
 * row the user owns. Runs synchronously at deletion time; soft-deleted content
 * still counts as owned, so its received likes go too. The content rows
 * themselves are untouched — they are kept, and their author is anonymised
 * later by the purge's `ON DELETE SET NULL`.
 */
async function deleteReceivedLikes(userId: string): Promise<void> {
  for (const { targetType, table, ownerColumn } of LIKEABLE_OWNED_CONTENT) {
    await db
      .delete(likes)
      .where(
        and(
          eq(likes.targetType, targetType),
          inArray(
            likes.targetId,
            db.select({ id: table.id }).from(table).where(eq(ownerColumn, userId))
          )
        )
      );
  }
}

/**
 * The exhaustive set of user-entered `profiles` columns that hold PII and must
 * be anonymised on account deletion: what the member wrote on the profile, and
 * the country. `username` and `bannedAt` are deliberately
 * excluded (kept) — see {@link deleteAccount}. Non-PII bookkeeping columns
 * (`id`, `createdAt`, `deletedAt`, `updatedAt`) are also excluded.
 */
const PROFILE_ANONYMISED_VALUES = { ...CLEARED_PROFILE_CONTENT, country: null } as const;

export const PROFILE_PII_COLUMNS = Object.keys(
  PROFILE_ANONYMISED_VALUES
) as (keyof typeof PROFILE_ANONYMISED_VALUES)[];
