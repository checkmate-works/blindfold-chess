'use server';

import { isAnnouncementThreadVisibleTo } from '@/lib/db/announcement-comments';

import type { LoadMoreCommentsResult } from '@/app/[locale]/(public)/topics/_lib/load-more-comments';
import { loadMoreCommentsBase } from '@/app/[locale]/(public)/topics/_lib/load-more-comments-base';
import { validateSort } from '@/app/[locale]/(public)/topics/_lib/pagination';

import { announcementCommentThread } from '../_lib/comment-thread';

/**
 * Fetch and render the next comment-tree batch for `/announcements/[slug]`.
 *
 * `slug`, `locale` and `sort` are bound at render time
 * (`loadMoreAnnouncementComments.bind(null, slug, locale, sortBy)`), but
 * arrive over the wire like any action argument, so they are checked again:
 * a signed-out caller must not page through a members-only notice's thread.
 */
export async function loadMoreAnnouncementComments(
  slug: string,
  locale: string,
  sort: string,
  offset: number
): Promise<LoadMoreCommentsResult> {
  return loadMoreCommentsBase({
    locale,
    sortBy: validateSort(sort),
    offset,
    topicType: 'announcement',
    resolveWiring: async ({ viewerId, locale }) => {
      if (!(await isAnnouncementThreadVisibleTo(slug, viewerId ?? null))) return null;
      return announcementCommentThread(locale, slug);
    },
  });
}
