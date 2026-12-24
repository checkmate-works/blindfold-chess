'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import type { ActionResult } from '@/lib/action-types';
import { ANNOUNCEMENT_LIKE_TARGET, toggleAnnouncementLike } from '@/lib/db/announcement-likes';
import type { LikeState } from '@/lib/db/like-actions';
import { resolveLikeActor } from '@/lib/likes/like-actor';
import { handleServerActionError } from '@/lib/server-action-error';
import { logActivityEvent } from '@/lib/users/activity-log';

import { getPublishedAnnouncement } from '@/app/[locale]/(public)/announcements/_lib/queries';

/**
 * Like / unlike a published announcement. The like counts toward the slug
 * (every locale variant together — see `@/lib/db/announcement-likes`), and
 * notifies nobody: the author is the operators, who read the totals in admin.
 *
 * No `revalidatePath`: the detail page is `force-dynamic` and the button
 * updates its count optimistically (rationale on `performEntityToggleLike`).
 *
 * The like comes from a signed-in member or a signed-out visitor
 * (`resolveLikeActor`). Only a member's like goes to the activity log, which
 * is keyed by user.
 *
 * @design A visitor can like a public notice but not a members-only one: for
 *   that the answer is `signInRequired`, which makes the button offer
 *   sign-in. A visitor cannot read a members-only notice's body, and likes on
 *   something they could not read would only blur the reaction count the
 *   operators go by. Members keep liking members-only notices as before.
 */
export async function toggleAnnouncementLikeAction(
  slug: string,
  locale: string
): Promise<ActionResult<LikeState>> {
  try {
    assertSupportedLocale(locale);

    const actorResult = await resolveLikeActor();
    if ('error' in actorResult) return { error: actorResult.error };
    const { actor } = actorResult;
    if (typeof slug !== 'string' || slug.length === 0 || slug.length > 255) {
      return { error: 'notFound' };
    }

    // Only a published announcement can be liked; drafts and unknown slugs
    // would otherwise collect likes nobody can see.
    const published = await getPublishedAnnouncement(slug, locale);
    if (!published) return { error: 'notFound' };
    if (actor.kind === 'visitor' && published.announcement.visibility !== 'public') {
      return { error: 'signInRequired' };
    }

    const result = await toggleAnnouncementLike({
      actor,
      slug,
      displayedVariantId: published.announcement.id,
    });

    if ('error' in result) return result;
    const { liked, likeCount } = result;

    if (actor.kind === 'user') {
      logActivityEvent({
        userId: actor.userId,
        action: liked ? 'like' : 'unlike',
        targetType: ANNOUNCEMENT_LIKE_TARGET,
        targetId: published.announcement.id,
      });
    }

    return { success: true, liked, likeCount };
  } catch (error) {
    return handleServerActionError(error, '[toggleAnnouncementLikeAction]');
  }
}
