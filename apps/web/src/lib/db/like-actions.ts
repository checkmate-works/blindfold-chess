import { and, eq } from 'drizzle-orm';

import { countRows } from '@/lib/db/list-query';
import type { LikeActor } from '@/lib/likes/like-actor';
import { resolveLikeActor } from '@/lib/likes/like-actor';
import { assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { logActivityEvent } from '@/lib/users/activity-log';
import { validateUUID } from '@/lib/validations/uuid';

import { db, likes } from './index';
import { toggleByInsert } from './toggle-by-insert';

/** The viewer's own like on a target, and how many it has in all. */
export type LikeState = { liked: boolean; likeCount: number };

export type ToggleLikeResult = LikeState | { error: string };

/**
 * Polymorphic like toggle — generic helper shared by all like Server Actions.
 *
 * Performs the core INSERT/DELETE + count + activity log for a
 * `(targetType, targetId)` pair. Topic-specific concerns like notification
 * dispatch, revalidation, and rate limiting are the caller's responsibility.
 *
 * A member's like is keyed by `user_id`, a visitor's by `visitor_hash`; each
 * has its own unique constraint, which is what lets `toggleByInsert` read a
 * duplicate insert as "already liked → unlike". Only a member's like is
 * written to the activity log, whose `user_id` is NOT NULL.
 *
 * @returns `{ liked, likeCount }` after the toggle resolved.
 */
export async function toggleLikeForTarget(params: {
  actor: LikeActor;
  targetType: string;
  targetId: string;
}): Promise<LikeState> {
  const { actor, targetType, targetId } = params;

  const liker =
    actor.kind === 'user' ? { userId: actor.userId } : { visitorHash: actor.visitorHash };
  const likerMatches =
    actor.kind === 'user'
      ? eq(likes.userId, actor.userId)
      : eq(likes.visitorHash, actor.visitorHash);

  const liked = await toggleByInsert(
    () => db.insert(likes).values({ ...liker, targetType, targetId }),
    () =>
      db
        .delete(likes)
        .where(and(likerMatches, eq(likes.targetType, targetType), eq(likes.targetId, targetId)))
  );

  if (actor.kind === 'user') {
    logActivityEvent({
      userId: actor.userId,
      action: liked ? 'like' : 'unlike',
      targetType,
      targetId,
    });
  }

  const likeCount = await countRows(
    likes,
    and(eq(likes.targetType, targetType), eq(likes.targetId, targetId))
  );

  return { liked, likeCount };
}

/**
 * Generic skeleton for entity-level "toggle like" Server Actions.
 *
 * Every "like a polymorphic entity" action (positions, chunks, ...) needs
 * the same orchestration around `toggleLikeForTarget`:
 *   1. UUID-validate the target id.
 *   2. Decide who is liking (`resolveLikeActor`): a signed-in member —
 *      authenticated, not banned, within their rate limit, with a completed
 *      profile — or a signed-out visitor within the per-IP limit.
 *   3. Look up the entity to discover its owner (and any extra context).
 *   4. For a member, refuse when either side has blocked the other.
 *   5. Toggle the like.
 *   6. For a member, notify the owner on a fresh like (skipping self-likes
 *      and unlikes).
 *   7. Return `{ liked, likeCount }`.
 *
 * This factory captures (1)-(2) and delegates the rest to
 * {@link toggleEntityLikeForActor}, letting callers plug in the per-entity
 * bits — the owner-lookup query and the notification metadata shape — via
 * two small callbacks. The shape of `extra` is fully generic so each caller
 * carries through its own derived data (slug for chunks, positionType for
 * positions, etc.).
 *
 * @design A visitor's like notifies nobody, and is neither block-checked nor
 * logged. The notification reads "{actor} liked …", and a visitor has no name
 * to put there; and the recipient can neither block nor mute an anonymous
 * liker, so such a notification would be one they had no way to stop. The
 * activity log's `user_id` is NOT NULL. That a banned or blocked person can
 * sign out and like anyway is accepted: a visitor's like carries no name and
 * sends no notification — the count goes up by one, nothing more.
 *
 * @design No `revalidatePath` — deliberate, do not re-add.
 * A like only moves a counter that every reader re-queries anyway: each page
 * rendering a like count is uncached, either by an explicit
 * `export const dynamic = 'force-dynamic'` or because it reads auth cookies
 * (`getOptionalUser()` / `auth.getUser()`) to decide `likedByMe`. No like
 * count sits behind `unstable_cache` / `use cache` either — the only cache
 * tags in this app are leaderboard, exp-leaderboard and daily-puzzle
 * (see `@/lib/cache-tags`). So revalidation bought exactly nothing.
 *
 * It cost a great deal, though. `revalidatePath` inside a Server Action makes
 * Next.js re-render the *caller's current page* server-side and ship its whole
 * RSC tree back alongside the action result. Measured on the home feed
 * (2026-07-29, Next 16.2): 256,249 B per like with it vs 94 B without —
 * plus a full `getFeedData()` / `auth.getUser()`
 * round-trip on every tap, and a wipe of the client Router Cache. The
 * client already applies the new count optimistically (`useLikeToggle`),
 * so the extra render never even reached the screen.
 */
export async function performEntityToggleLike<TExtra>(
  params: EntityLikeTarget<TExtra>
): Promise<ToggleLikeResult> {
  const uuidError = validateUUID(params.id, params.fieldName);
  if (uuidError) return uuidError;

  // A member's like is publicly attributed twice over: it names the liker in
  // the owner's notification and it counts toward the liker's public
  // activity. A provisional member (session, no `profiles` row) has no name
  // to render, so the notification would arrive with an empty actor; they get
  // `profileRequired` rather than a like. Topic likes have always required a
  // profile — requiring one here stops the same gesture from being gated
  // differently depending on what is being liked.
  const actorResult = await resolveLikeActor();
  if ('error' in actorResult) return { error: actorResult.error };

  return toggleEntityLikeForActor(actorResult.actor, params);
}

/** The per-entity half of a like toggle; see {@link performEntityToggleLike}. */
export type EntityLikeTarget<TExtra> = {
  id: string;
  /** camelCase field name used to build the `invalid<Field>` error key. */
  fieldName: string;
  /** Polymorphic target type passed to `toggleLikeForTarget` and `createNotification`. */
  targetType: string;
  /**
   * Look up the target row's owner plus any extra context the caller will
   * need in `notificationMeta`. Returning `null` means the row is gone;
   * what happens then is `missingTarget`'s call.
   */
  fetchOwner: (id: string) => Promise<{ userId: string | null; extra: TExtra } | null>;
  /** Build notification metadata. Only called on a fresh like to a non-self. */
  notificationMeta: (id: string, extra: TExtra) => Record<string, unknown>;
  /**
   * What to do when `fetchOwner` finds no row. `'skipNotification'` (the
   * default) still records the like — right for content that is soft-deleted
   * or anonymised, where the row persists and a later cleanup can find the
   * like by it. `'reject'` answers `{ error: 'notFound' }` and writes
   * nothing — for a target that is physically deleted (an arrival
   * announcement, gone with its owner's "⋯ → delete" or the 30-day reaper),
   * where a like on a missing id would never be cleaned up.
   */
  missingTarget?: 'skipNotification' | 'reject';
};

/**
 * Steps (3)-(7) of {@link performEntityToggleLike}, for a caller that has
 * already decided who is liking (and so authenticated and rate-limited them)
 * and validated `id`.
 *
 * `fetchOwner` and `missingTarget: 'reject'` apply to every liker alike: a
 * visitor can no more like a physically deleted target than a member can.
 * The block check and the owner's notification are for a member only (see
 * the `@design` note on {@link performEntityToggleLike}).
 */
export async function toggleEntityLikeForActor<TExtra>(
  actor: LikeActor,
  params: EntityLikeTarget<TExtra>
): Promise<ToggleLikeResult> {
  const { id, targetType, fetchOwner, notificationMeta } = params;
  const missingTarget = params.missingTarget ?? 'skipNotification';

  // Look up the owner BEFORE toggling so a block can reject the like outright:
  // once either party has blocked the other, neither may like the other's
  // content. (The target row isn't deleted by liking, so fetching the owner
  // before vs after the toggle is equivalent.)
  const owner = await fetchOwner(id);
  if (!owner && missingTarget === 'reject') return { error: 'notFound' };

  if (actor.kind === 'user') {
    const blocked = await assertNotBlocked(actor.userId, owner?.userId);
    if (blocked) return blocked;
  }

  const { liked, likeCount } = await toggleLikeForTarget({ actor, targetType, targetId: id });

  // (createNotification no-ops when owner.userId is null — anonymised owner.)
  if (actor.kind === 'user' && liked && owner && owner.userId !== actor.userId) {
    createNotification({
      userId: owner.userId,
      actorId: actor.userId,
      type: 'like',
      targetType,
      targetId: id,
      metadata: notificationMeta(id, owner.extra),
    });
  }

  return { liked, likeCount };
}

/**
 * {@link toggleEntityLikeForActor} for a member, for a caller that has
 * already authenticated the liker, rate-limited them, checked that they have
 * a profile and validated `id` — the mobile API, which authenticates by
 * bearer token rather than the cookie session the web's guard reads.
 *
 * @design The mobile app's likes stay members-only, so this keeps its
 * `userId` signature rather than taking a `LikeActor`. The app authenticates
 * by bearer token and carries no cookie; giving it a visitor identity would
 * be a different design (a device id, and what the store privacy labels then
 * have to declare).
 */
export async function toggleEntityLikeForUser<TExtra>(
  userId: string,
  params: EntityLikeTarget<TExtra>
): Promise<ToggleLikeResult> {
  return toggleEntityLikeForActor({ kind: 'user', userId }, params);
}
