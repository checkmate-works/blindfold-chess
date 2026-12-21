/**
 * Reads behind the admin member article list.
 *
 * Every status is listed, `removed` included, and none of the public
 * visibility predicates is applied: the list exists to find an article to take
 * down and to review the ones already taken down, so drafts and removals are
 * part of what an admin needs to see. Only `origin = 'member'` narrows it;
 * editorial articles are listed on `/admin/articles`.
 */
import { desc, eq } from 'drizzle-orm';

import { ARTICLE_STATUS_REMOVED } from '@/lib/articles/constants';
import { articles, db, profiles } from '@/lib/db';
import { countRows } from '@/lib/db/list-query';
import { getPaginationParams } from '@/lib/pagination';

/** One member article as the admin list shows it. */
export type MemberArticleListRow = {
  id: string;
  title: string;
  slug: string;
  status: string | null;
  publishedAt: Date | null;
  updatedAt: Date;
  /** NULL once the author's account has been purged (`ON DELETE SET NULL`). */
  authorId: string | null;
  authorUsername: string | null;
};

export type MemberArticleListPage = {
  rows: MemberArticleListRow[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  pageSize: number;
};

const memberArticle = eq(articles.origin, 'member');

/**
 * One page of member articles, most recently updated first. `id` breaks ties
 * so a page boundary never repeats or skips a row with the same timestamp.
 */
export async function getMemberArticleListPage(
  requestedPage: number
): Promise<MemberArticleListPage> {
  const totalCount = await countRows(articles, memberArticle);
  const { currentPage, totalPages, limit, offset } = getPaginationParams(requestedPage, totalCount);

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      status: articles.status,
      publishedAt: articles.publishedAt,
      updatedAt: articles.updatedAt,
      authorId: articles.authorId,
      authorUsername: profiles.username,
    })
    .from(articles)
    .leftJoin(profiles, eq(profiles.id, articles.authorId))
    .where(memberArticle)
    .orderBy(desc(articles.updatedAt), desc(articles.id))
    .limit(limit)
    .offset(offset);

  return { rows, totalCount, currentPage, totalPages, pageSize: limit };
}

/** Whether the admin can still take this article down. */
export function isRemovable(row: Pick<MemberArticleListRow, 'status'>): boolean {
  return row.status !== ARTICLE_STATUS_REMOVED;
}
