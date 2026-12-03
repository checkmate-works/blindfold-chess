'use server';

import { getRepertoireVisibleTo } from '@/lib/repertoires/queries';

import type { LoadMoreCommentsResult } from '@/app/[locale]/(public)/topics/_lib/load-more-comments';
import { loadMoreCommentsBase } from '@/app/[locale]/(public)/topics/_lib/load-more-comments-base';
import { validateSort } from '@/app/[locale]/(public)/topics/_lib/pagination';

import { repertoireCommentThread } from '../_lib/comment-thread';

/**
 * Fetch + render the next comment-tree batch for `/repertoires/[id]`
 * (issue #81).
 *
 * `repertoireId`, `locale` and `sort` are bound server-side at render time
 * (`loadMoreRepertoireComments.bind(null, repertoireId, locale, sortBy)`),
 * but arrive over the wire like any action argument, so they are
 * re-validated here.
 */
export async function loadMoreRepertoireComments(
  repertoireId: string,
  locale: string,
  sort: string,
  offset: number
): Promise<LoadMoreCommentsResult> {
  return loadMoreCommentsBase({
    locale,
    sortBy: validateSort(sort),
    offset,
    topicType: 'repertoire',
    resolveWiring: async ({ viewerId, locale }) => {
      // Malformed key, the repertoire was deleted between render and click, or
      // this viewer may not see it: the id is an action argument, so the
      // visibility gate the page passed has to be passed again here.
      if (!(await getRepertoireVisibleTo(repertoireId, viewerId ?? null))) return null;
      return repertoireCommentThread(locale, repertoireId);
    },
  });
}
