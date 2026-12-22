import type { TiptapJsonContent } from '@/app/admin/articles/_lib/types';
import { and, count, desc, eq } from 'drizzle-orm';
import 'server-only';

import { articles, db, profiles } from '@/lib/db';
import { publiclyVisibleMemberArticle } from '@/lib/db/articles-visibility';
import { AUTHOR_PROFILE_COLUMNS, isPresentableProfile } from '@/lib/db/profile-select';
import type { AuthorProfile } from '@/lib/users/author-profile';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * Member Articles (会員記事) — the read side: the author's own articles in
 * every status, an author's published articles for their profile, and the
 * byline.
 *
 * @design A banned author's articles stay up
 * Nothing here filters on the author's ban. That follows how every other
 * piece of member content is treated: a ban hides the member's profile page,
 * and what they already posted stays. An individual article that has to go
 * is taken down by an admin (`status = 'removed'`), which every public read
 * excludes through `publiclyVisibleMemberArticle()`.
 *
 * The byline does hide a deleted or private profile (`isPresentableProfile`),
 * because that is about the person's identity, not their content: the article
 * is still shown, under the anonymous author.
 */

export type OwnMemberArticleSummary = {
  id: string;
  slug: string;
  title: string;
  status: string;
  locale: string;
  publishedAt: Date | null;
  updatedAt: Date;
};

export type OwnMemberArticle = OwnMemberArticleSummary & {
  contentJson: TiptapJsonContent | null;
};

export type MemberArticleListItem = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  publishedAt: Date;
};

const OWN_SUMMARY_COLUMNS = {
  id: articles.id,
  slug: articles.slug,
  title: articles.title,
  status: articles.status,
  locale: articles.locale,
  publishedAt: articles.publishedAt,
  updatedAt: articles.updatedAt,
};

/** `articles.status` is nullable in the schema, though no member row is ever written without one. */
function toSummary<T extends { status: string | null }>(row: T): T & { status: string } {
  return { ...row, status: row.status ?? 'draft' };
}

/**
 * Predicate: the articles `userId` wrote as a member. An editorial article
 * credited to them (`origin` is not `member`) is not theirs to read as a
 * draft, edit or delete.
 */
export function ownMemberArticles(userId: string) {
  return and(eq(articles.authorId, userId), eq(articles.origin, 'member'));
}

/** Every member article of `userId`, any status, most recently updated first. */
export async function listOwnMemberArticles(userId: string): Promise<OwnMemberArticleSummary[]> {
  const rows = await db
    .select(OWN_SUMMARY_COLUMNS)
    .from(articles)
    .where(ownMemberArticles(userId))
    .orderBy(desc(articles.updatedAt), desc(articles.id));
  return rows.map(toSummary);
}

/**
 * The member article `id` when `userId` wrote it, for the editor. Someone
 * else's article, an editorial article and a malformed id are all `null`.
 */
export async function getOwnMemberArticle(
  id: string,
  userId: string
): Promise<OwnMemberArticle | null> {
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({ ...OWN_SUMMARY_COLUMNS, contentJson: articles.contentJson })
    .from(articles)
    .where(and(eq(articles.id, id), ownMemberArticles(userId)))
    .limit(1);
  if (!row) return null;
  return {
    ...toSummary(row),
    // Written only through `validateMemberArticleContent`, which guarantees the shape.
    contentJson: (row.contentJson as TiptapJsonContent | null) ?? null,
  };
}

/** One page of `authorId`'s publicly visible member articles, newest first. */
export async function listPublishedMemberArticlesByAuthor(
  authorId: string,
  limit: number,
  offset: number
): Promise<MemberArticleListItem[]> {
  const rows = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      title: articles.title,
      excerpt: articles.excerpt,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(and(publiclyVisibleMemberArticle(), eq(articles.authorId, authorId)))
    .orderBy(desc(articles.publishedAt), desc(articles.id))
    .limit(limit)
    .offset(offset);
  // `publiclyVisibleMemberArticle()` requires `published_at IS NOT NULL`.
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt as Date }));
}

/** How many publicly visible member articles `authorId` has. */
export async function countPublishedMemberArticlesByAuthor(authorId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(articles)
    .where(and(publiclyVisibleMemberArticle(), eq(articles.authorId, authorId)));
  return Number(row?.value ?? 0);
}

/**
 * The author's public identity for an article's byline, or `null` when there
 * is none to show: an editorial article or an author whose account is gone
 * (`authorId` null), or a profile that is deleted or not public. The caller
 * shows the anonymous author (`Common.anonymousUser`) for `null`.
 */
export async function getArticleByline(authorId: string | null): Promise<AuthorProfile | null> {
  if (!authorId) return null;
  const [row] = await db
    .select(AUTHOR_PROFILE_COLUMNS)
    .from(profiles)
    .where(and(eq(profiles.id, authorId), isPresentableProfile()))
    .limit(1);
  return row ?? null;
}
