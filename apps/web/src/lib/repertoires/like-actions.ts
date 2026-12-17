import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import { getOptionalUser } from '@/lib/auth';
import { performEntityToggleLike } from '@/lib/db/like-actions';
import type { ToggleLikeResult } from '@/lib/db/like-actions';

import { getRepertoireVisibleTo } from './queries';

export type { ToggleLikeResult };

/**
 * Core "toggle like" for a repertoire (型). Thin wrapper around the generic
 * `performEntityToggleLike` (auth, rate limit, INSERT/DELETE, owner
 * notification) with the repertoire-specific owner lookup.
 * `targetType = 'repertoire'` is the polymorphic key shared with the `likes`
 * table and notifications.
 *
 * A repertoire this viewer cannot see is refused rather than liked
 * (`missingTarget: 'reject'`). The id is an action argument that can name any
 * repertoire, so recording the like would let anyone put likes on a private
 * or deleted one and read its like count back from the answer.
 */
export async function toggleRepertoireLike(
  repertoireId: string,
  locale: string
): Promise<ToggleLikeResult> {
  assertSupportedLocale(locale);

  return performEntityToggleLike<Record<never, never>>({
    id: repertoireId,
    fieldName: 'repertoireId',
    targetType: 'repertoire',
    fetchOwner: async (id) => {
      // Visible to this viewer, not merely present: a like notifies the owner,
      // and the id is an action argument that can name any repertoire.
      const viewer = await getOptionalUser();
      const row = await getRepertoireVisibleTo(id, viewer?.id ?? null);
      if (!row) return null;
      return { userId: row.userId, extra: {} };
    },
    notificationMeta: (id) => ({ repertoireId: id }),
    missingTarget: 'reject',
  });
}
