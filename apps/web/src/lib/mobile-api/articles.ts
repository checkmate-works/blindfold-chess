/**
 * Editorial articles for the app (アプリの運営記事) — the list and one
 * article as `GET /api/mobile/v1/articles` and `…/articles/[slug]` send
 * them, the app's counterpart of the web's `/articles` and
 * `/articles/[slug]`.
 *
 * @description
 * Public, like the web pages: an editorial article is written by the
 * operator, so a signed-out reader gets it, images and links included. A
 * member article shares the web's URL but not these reads: it is sent only
 * to a signed-in member, by `./member-articles.ts`, and the public read
 * says no more of one than that its slug is a member article's.
 *
 * Each slug appears once, in the reader's language when it has that row,
 * else in the default one, else in whichever it was written: the web
 * listing's rule, so the app and the web show the same text side by side.
 */
import { unstable_cache } from 'next/cache';

import { DEFAULT_LOCALE } from '@/config';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import type {
  MobileArticle,
  MobileArticleBody,
  MobileArticlePage,
  MobileArticleSummary,
} from '@blindfold-chess/features/mobile-api';
import { and, eq, sql } from 'drizzle-orm';
import 'server-only';

import { ARTICLES_CACHE_TAG } from '@/lib/cache-tags';
import { articles, db } from '@/lib/db';
import {
  publiclyVisibleEditorialArticle,
  publiclyVisibleMemberArticle,
} from '@/lib/db/articles-visibility';
import { paginateItems } from '@/lib/pagination';

import { pickByLocale } from '@/app/[locale]/_lib/locale-utils';

import { toMobileArticleBlocks } from './article-blocks';

/**
 * How many articles one page holds: the web's `/articles` page size, so page
 * N of the app is page N of the web.
 */
export const MOBILE_ARTICLES_PER_PAGE = 20;

/** The listing row as the query hands it back. */
export type ArticleListingRow = {
  slug: string;
  title: string;
  locale: string;
  pinnedAt: Date | string | null;
  publishedAt: Date | string | null;
};

/** One language version of an editorial article, body included. */
export type EditorialArticleRow = ArticleListingRow & {
  content: string;
  contentJson: unknown;
  contentFormat: string;
};

const toIso = (value: Date | string | null): string | null =>
  value instanceof Date ? value.toISOString() : value;

/** The `?locale=` the app sent, or the default for a missing or unknown one. */
export function mobileArticleLocale(value: string | null): string {
  return value !== null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

function toSummary(row: ArticleListingRow): MobileArticleSummary | null {
  const publishedAt = toIso(row.publishedAt);
  if (publishedAt === null) return null;
  return { slug: row.slug, title: row.title, publishedAt, pinned: row.pinnedAt !== null };
}

/**
 * One page of the list from every editorial row, already in the listing's
 * order (pinned first, then newest first). A slug stays where its first row
 * sits, which is where the order puts the slug as a whole. `page` comes from
 * `parsePageParam`; a page past the end is clamped to the last, and an empty
 * list answers as one empty page (`MobileArticlePage.totalPages`).
 */
export function toMobileArticlePage(
  rows: readonly ArticleListingRow[],
  locale: string,
  page: number
): MobileArticlePage {
  const bySlug = new Map<string, ArticleListingRow[]>();
  for (const row of rows) {
    const group = bySlug.get(row.slug);
    if (group) group.push(row);
    else bySlug.set(row.slug, [row]);
  }
  const items = [...bySlug.values()].flatMap((group): MobileArticleSummary[] => {
    const summary = toSummary(pickByLocale(group, locale));
    return summary ? [summary] : [];
  });
  const { paginatedItems, currentPage, totalPages } = paginateItems(
    items,
    MOBILE_ARTICLES_PER_PAGE,
    page
  );
  return { items: paginatedItems, page: currentPage, totalPages: Math.max(1, totalPages) };
}

/**
 * The body in the form the row stores it: the block tree for an article
 * written in the editor, the Markdown source for an older one. An editor
 * article whose document is missing falls back to its plain text, read as
 * Markdown, as the web's page does.
 */
export function toEditorialArticleBody(row: {
  content: string;
  contentJson: unknown;
  contentFormat: string;
}): MobileArticleBody {
  return row.contentFormat === 'tiptap_json' && row.contentJson
    ? { format: 'blocks', blocks: toMobileArticleBlocks(row.contentJson, 'editorial') }
    : { format: 'markdown', source: row.content };
}

/**
 * The article in the reader's language out of a slug's editorial rows (the
 * list's rule), or `null` when there is none to show.
 */
export function toMobileArticle(
  rows: readonly EditorialArticleRow[],
  locale: string
): MobileArticle | null {
  if (rows.length === 0) return null;
  const row = pickByLocale([...rows], locale);
  const summary = toSummary(row);
  if (summary === null) return null;
  return { ...summary, locale: row.locale, body: toEditorialArticleBody(row) };
}

/**
 * Every editorial article's listing columns, every language. Cached on the
 * articles tag, which the admin's create, update and delete expire; the
 * timer is the safety net. The body is left out: the list shows none of it.
 */
const getEditorialArticleRows = unstable_cache(
  async (): Promise<ArticleListingRow[]> => {
    const rows = await db
      .select({
        slug: articles.slug,
        title: articles.title,
        locale: articles.locale,
        pinnedAt: articles.pinnedAt,
        publishedAt: articles.publishedAt,
      })
      .from(articles)
      .where(publiclyVisibleEditorialArticle())
      .orderBy(sql`${articles.pinnedAt} DESC NULLS LAST`, sql`${articles.publishedAt} DESC`);
    // The Data Cache round-trips its value through JSON, so a hit hands back
    // strings where a miss hands back Dates; normalise both to strings.
    return rows.map((row) => ({
      ...row,
      pinnedAt: toIso(row.pinnedAt),
      publishedAt: toIso(row.publishedAt),
    }));
  },
  ['mobile-editorial-articles'],
  { tags: [ARTICLES_CACHE_TAG], revalidate: 1800 }
);

export async function listMobileArticles(locale: string, page: number): Promise<MobileArticlePage> {
  return toMobileArticlePage(await getEditorialArticleRows(), locale, page);
}

const getEditorialArticleVariants = unstable_cache(
  async (slug: string): Promise<EditorialArticleRow[]> => {
    const rows = await db
      .select({
        slug: articles.slug,
        title: articles.title,
        locale: articles.locale,
        pinnedAt: articles.pinnedAt,
        publishedAt: articles.publishedAt,
        content: articles.content,
        contentJson: articles.contentJson,
        contentFormat: articles.contentFormat,
      })
      .from(articles)
      .where(and(eq(articles.slug, slug), publiclyVisibleEditorialArticle()));
    return rows.map((row) => ({
      ...row,
      pinnedAt: toIso(row.pinnedAt),
      publishedAt: toIso(row.publishedAt),
    }));
  },
  ['mobile-editorial-article'],
  { tags: [ARTICLES_CACHE_TAG], revalidate: 1800 }
);

/** Whether `slug` names a published member article. Not cached: a takedown must show at once. */
async function isPublishedMemberArticleSlug(slug: string): Promise<boolean> {
  const rows = await db
    .select({ id: articles.id })
    .from(articles)
    .where(and(eq(articles.slug, slug), publiclyVisibleMemberArticle()))
    .limit(1);
  return rows.length > 0;
}

/**
 * What the public read answers for `slug`: the editorial article in the
 * reader's language, `'memberArticle'` when the slug is a published member
 * article's (nothing of which is sent here), or `null`.
 */
export async function getMobileArticle(
  slug: string,
  locale: string
): Promise<MobileArticle | 'memberArticle' | null> {
  const article = toMobileArticle(await getEditorialArticleVariants(slug), locale);
  if (article) return article;
  return (await isPublishedMemberArticleSlug(slug)) ? 'memberArticle' : null;
}
