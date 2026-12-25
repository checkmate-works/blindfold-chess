import { drizzle } from 'drizzle-orm/pg-proxy';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { Article, PublicArticle } from '@/lib/db';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The public pages put every article column they read into the page's
 * payload. The text check's columns (a classifier's judgement about a
 * member's article) are for moderators only, so no read outside the check
 * and the admin queue may select them. This suite runs each read against a
 * driver that records the SQL Drizzle sends and returns no rows.
 */

const statements = vi.hoisted((): string[] => []);

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: drizzle(async (sql) => {
    statements.push(sql);
    return { rows: [] };
  }),
}));
// The shared `next/cache` mock has no `unstable_cache`; the cached reads run uncached here.
vi.mock('next/cache', () => ({
  unstable_cache: <T>(read: T): T => read,
}));

const {
  getLatestPublishedArticles,
  getPublishedArticle,
  getPublishedArticles,
  getPublishedArticlesForSitemap,
  getPublishedArticlesPaginated,
} = await import('./queries');
const { getOwnMemberArticle, listOwnMemberArticles, listPublishedMemberArticlesByAuthor } =
  await import('@/lib/articles/member-article-queries');
const { loadArticlesForFeed } =
  await import('@/app/[locale]/(public)/(home)/_lib/feed-queries/load-articles');

const ID = '11111111-1111-1111-1111-111111111111';

const reads: [string, () => Promise<unknown>][] = [
  ['one article, editorial or member', () => getPublishedArticle('my-article', 'en')],
  ['every editorial article', () => getPublishedArticles()],
  ['the latest articles', () => getLatestPublishedArticles('en', 3)],
  ['a page of the list', () => getPublishedArticlesPaginated('en', 20, 0)],
  ['the sitemap', () => getPublishedArticlesForSitemap()],
  ["a member's own articles", () => listOwnMemberArticles(ID)],
  ["a member's own article in the editor", () => getOwnMemberArticle(ID, ID)],
  ["a member's published articles", () => listPublishedMemberArticlesByAuthor(ID, 20, 0)],
  ['the home feed', () => loadArticlesForFeed([ID], null)],
];

describe('the reads of articles outside the text check', () => {
  beforeEach(() => {
    statements.length = 0;
  });

  it.each(reads)('%s: selects no text check column', async (_name, read) => {
    await read();

    const sql = statements.join('\n');
    expect(sql).toMatch(/from "articles"/i);
    expect(sql).not.toContain('content_check');
    // The list queries rank in a subquery; its `SELECT *` must stay inside it.
    expect(sql).not.toMatch(/^\s*select \*/i);
  });

  it("do not accept a whole row, which carries the check's columns, as a public article", () => {
    expectTypeOf<Article>().not.toExtend<PublicArticle>();
    expectTypeOf<
      Omit<Article, Extract<keyof Article, `contentCheck${string}`>>
    >().toExtend<PublicArticle>();
  });

  it('hands the detail page a row typed as the public shape', () => {
    expectTypeOf(getPublishedArticle).returns.resolves.toEqualTypeOf<{
      article: PublicArticle;
      availableLocales: string[];
    } | null>();
  });
});
