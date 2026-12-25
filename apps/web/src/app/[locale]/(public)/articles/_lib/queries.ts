import { cache } from 'react';

import { unstable_cache } from 'next/cache';

import { DEFAULT_LOCALE } from '@/config';
import { and, desc, eq, sql } from 'drizzle-orm';

import { ARTICLES_CACHE_TAG } from '@/lib/cache-tags';
import { PUBLIC_ARTICLE_COLUMNS, type PublicArticle, articles, db } from '@/lib/db';
import {
  publiclyVisibleArticle,
  publiclyVisibleEditorialArticle,
} from '@/lib/db/articles-visibility';

import { pickByLocale } from '@/app/[locale]/_lib/locale-utils';

// Two visibility predicates, by surface. The list, its count, the home page's
// latest articles, the sitemap and the detail page's prerendered params read
// editorial articles only: member articles are kept off `/articles` by product
// decision and off the sitemap so that a spam article is never submitted to
// search engines by us. Only `getPublishedArticle` (the detail page) reads both
// origins, because a member article's public URL is the same
// `/[locale]/articles/[slug]` as an editorial one's.
//
// Every read here selects named columns, never the whole row: the rows go to
// pages and into their payload, and the text check's columns on `articles`
// (a classifier's judgement about a member's article) are for the
// moderators' own queries. `PublicArticle` declares those columns absent, so
// a whole row does not typecheck as a result of these functions.

/**
 * An article as the list queries read it: {@link PublicArticle} without the
 * rich-text document, which only the detail page renders.
 */
export type ListedArticle = Omit<PublicArticle, 'contentJson' | 'contentFormat'>;

// NOTE: Currently articles have a flat structure without categories.
// If categories are needed in the future, add an `article_categories` table,
// update routes (e.g., /articles/[category]/[slug]), and set up 301 redirects
// from the current /articles/[slug] URLs.

const pinnedFirstOrdering = [sql`${articles.pinnedAt} DESC NULLS LAST`, desc(articles.publishedAt)];

/**
 * Build a SQL query that deduplicates articles by slug, keeping the best
 * locale variant for each slug. Uses ROW_NUMBER() window function to rank
 * locale variants per slug by priority:
 *   1. Requested locale
 *   2. Default locale (en)
 *   3. Any other locale
 *
 * The result is ordered by pinned_at DESC NULLS LAST, published_at DESC,
 * then paginated with LIMIT/OFFSET applied after deduplication.
 */
async function getDeduplicatedArticles(
  locale: string,
  limit: number,
  offset: number
): Promise<ListedArticle[]> {
  const rows = await db.execute<ListedArticle>(sql`
    SELECT
      id,
      slug,
      title,
      excerpt,
      description,
      content,
      locale,
      status,
      category_id AS "categoryId",
      display_order AS "displayOrder",
      icon,
      pinned_at AS "pinnedAt",
      published_at AS "publishedAt",
      created_at AS "createdAt",
      updated_at AS "updatedAt",
      author_id AS "authorId",
      origin
    FROM (
      SELECT *,
        ROW_NUMBER() OVER (
          PARTITION BY ${articles.slug}
          ORDER BY
            CASE ${articles.locale}
              WHEN ${locale} THEN 0
              WHEN ${DEFAULT_LOCALE} THEN 1
              ELSE 2
            END
        ) AS rn
      FROM ${articles}
      WHERE ${publiclyVisibleEditorialArticle()}
    ) ranked
    WHERE rn = 1
    ORDER BY pinned_at DESC NULLS LAST, published_at DESC
    LIMIT ${limit}
    OFFSET ${offset}
  `);

  return rows;
}

/**
 * Get all published editorial articles (used by generateStaticParams).
 * Does NOT deduplicate by slug — callers extract unique slugs themselves.
 * Member articles are excluded, so the detail page prerenders editorial
 * articles only.
 */
export async function getPublishedArticles(): Promise<PublicArticle[]> {
  return db
    .select(PUBLIC_ARTICLE_COLUMNS)
    .from(articles)
    .where(publiclyVisibleEditorialArticle())
    .orderBy(...pinnedFirstOrdering);
}

/**
 * Get latest published articles for the home page, deduplicated by slug.
 * Each slug appears once, preferring the requested locale version.
 *
 * Uses SQL ROW_NUMBER() to deduplicate and paginate in the database,
 * avoiding fetching all articles into application memory.
 */
export const getLatestPublishedArticles = unstable_cache(
  async (locale: string, limit: number): Promise<ListedArticle[]> => {
    return getDeduplicatedArticles(locale, limit, 0);
  },
  ['latest-published-articles'],
  { tags: [ARTICLES_CACHE_TAG], revalidate: 300 }
);

/**
 * Count published editorial articles deduplicated by slug.
 */
export const getPublishedArticleCount = unstable_cache(
  async (): Promise<number> => {
    const [result] = await db
      .select({ count: sql<number>`COUNT(DISTINCT ${articles.slug})` })
      .from(articles)
      .where(publiclyVisibleEditorialArticle());

    return Number(result.count);
  },
  ['published-article-count'],
  { tags: [ARTICLES_CACHE_TAG], revalidate: 300 }
);

/**
 * Get paginated articles for the listing page, deduplicated by slug.
 * Each slug appears once, preferring the requested locale version.
 *
 * Uses SQL ROW_NUMBER() to deduplicate and paginate in the database,
 * avoiding fetching all articles into application memory.
 */
export async function getPublishedArticlesPaginated(
  locale: string,
  limit: number,
  offset: number
): Promise<ListedArticle[]> {
  return getDeduplicatedArticles(locale, limit, offset);
}

/**
 * Get a single published article by slug, editorial or member — the only
 * public read that returns member articles under `/articles/[slug]`.
 * Fetches all locale variants for the slug and picks the best match:
 *   1. Requested locale
 *   2. Default locale (en)
 *   3. Any available locale
 */
export const getPublishedArticle = cache(
  async (
    slug: string,
    locale: string
  ): Promise<{ article: PublicArticle; availableLocales: string[] } | null> => {
    const results = await db
      .select(PUBLIC_ARTICLE_COLUMNS)
      .from(articles)
      .where(and(eq(articles.slug, slug), publiclyVisibleArticle()));

    if (results.length === 0) return null;

    const availableLocales = results.map((r) => r.locale);
    return { article: pickByLocale(results, locale), availableLocales };
  }
);

/**
 * Get all published editorial articles for sitemap generation (all locales).
 * Member articles are left out so that a spam article is never handed to
 * search engines by us; they are reached from the author's profile or by a
 * direct link.
 */
export async function getPublishedArticlesForSitemap(): Promise<
  Pick<PublicArticle, 'slug' | 'locale' | 'updatedAt' | 'publishedAt'>[]
> {
  return db
    .select({
      slug: articles.slug,
      locale: articles.locale,
      updatedAt: articles.updatedAt,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(publiclyVisibleEditorialArticle());
}
