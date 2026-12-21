import { and, inArray } from 'drizzle-orm';

import { SOCIAL_AUTHOR_COLUMNS, articles, db, presentableProfileJoinOn, profiles } from '@/lib/db';
import { publiclyVisibleMemberArticle } from '@/lib/db/articles-visibility';
import { toSocialAuthorProfile } from '@/lib/users/author-profile';

import type { ArticleFeedData } from '../types';

/**
 * Bulk-load the member articles referenced by a slice of `article` feed rows.
 * Returns `Map<articleId, data>`.
 *
 * Only articles that are published member articles right now are returned
 * (`publiclyVisibleMemberArticle()`): an editorial article is never announced
 * in the feed, and an unpublished or `removed` one must not render even if a
 * row for it slips past `liveFeedRow()` (the state can change between that
 * query and this one). A missing article is dropped by `assembleFeedItems`,
 * like every other loader's missing entity.
 *
 * The author is attached through `presentableProfileJoinOn`, the same LEFT
 * JOIN the chunk and position loaders use, so a deleted or private author
 * comes back as `null` and the card draws the anonymous author.
 *
 * `currentUserId` is unused today: the card has no like or reply meta. It is
 * accepted so that the orchestrator calls every loader the same way and a
 * per-viewer field can be added without touching the call site.
 */
export async function loadArticlesForFeed(
  ids: string[],
  _currentUserId: string | null
): Promise<Map<string, ArticleFeedData>> {
  const map = new Map<string, ArticleFeedData>();
  if (ids.length === 0) return map;

  const rows = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      title: articles.title,
      excerpt: articles.excerpt,
      author: SOCIAL_AUTHOR_COLUMNS,
    })
    .from(articles)
    .leftJoin(profiles, presentableProfileJoinOn(articles.authorId))
    .where(and(inArray(articles.id, ids), publiclyVisibleMemberArticle()));

  for (const row of rows) {
    map.set(row.id, {
      id: row.id,
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt,
      author: toSocialAuthorProfile(row.author),
    });
  }

  return map;
}
