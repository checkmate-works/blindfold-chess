/**
 * Utility functions for learn section
 */
import enMessages from '@/messages/en.json';
import { type LearnContents, learnContents } from '@blindfold-chess/features/practice-articles';

import { ALL_RANK_SLUGS, type RankSlug } from '@/lib/db/data/ranks';
import { getRankGuide } from '@/lib/guides';

import { createContentManager } from '@/app/[locale]/(public)/_lib/content-manager';
import type { Locale } from '@/app/[locale]/_lib/types';

import { contentRegistry, metadataRegistry } from './content-registry';
import type { Article, ArticleCategory, ArticleMetadata } from './types';
import { ARTICLE_CATEGORIES } from './types';

const learnContentManager = createContentManager<ArticleMetadata>({
  metadataRegistry,
  contentRegistry,
  sort: (a, b) => {
    // Sort by custom order first, then by published date (newest first)
    if (a.order !== undefined && b.order !== undefined) {
      return a.order - b.order;
    }
    if (a.order !== undefined) return -1;
    if (b.order !== undefined) return 1;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  },
});

/**
 * Get a single article with its content
 * @param slug - Article slug
 * @param locale - Locale
 * @returns Article or null if not found
 */
export async function getArticle(slug: string, locale: Locale): Promise<Article | null> {
  return learnContentManager.getArticle(slug, locale);
}

/**
 * Get all articles metadata for a given locale
 * @param locale - Locale
 * @returns Sorted array of article metadata
 */
export async function getAllArticles(locale: Locale): Promise<ArticleMetadata[]> {
  return learnContentManager.getAllArticles(locale);
}

/**
 * Return the locales for which a given learn article has both metadata and
 * content loaders registered — i.e. the locales whose
 * `/learn/<category>/<slug>` URL should appear in hreflang alternates and the
 * sitemap. Used by the article page metadata and the sitemap builder.
 */
export function getLearnArticleAvailableLocales(slug: string): Locale[] {
  return learnContentManager.getAvailableLocales(slug);
}

/**
 * Get all available categories
 * @returns Array of category strings
 */
export function getAvailableCategories(): ArticleCategory[] {
  return Object.values(ARTICLE_CATEGORIES);
}

/**
 * Get articles filtered by category
 * @param category - The category to filter by
 * @param locale - Locale
 * @returns Array of article metadata matching the category
 */
export async function getArticlesByCategory(
  category: ArticleCategory,
  locale: Locale
): Promise<ArticleMetadata[]> {
  const allArticles = await getAllArticles(locale);
  return allArticles.filter((article) => article.category === category);
}

/**
 * Get count of articles per category
 * @param locale - Locale
 * @returns Record of category to count
 */
export async function getCategoryCounts(locale: Locale): Promise<Record<ArticleCategory, number>> {
  const allArticles = await getAllArticles(locale);

  // Totality comes from the category list itself, not from a zero-fill pass
  // behind an `as` cast: with the cast, dropping the fill (or missing a
  // category in it) made `counts[category]++` evaluate `undefined + 1`, and
  // `NaN` rendered straight into the category chips with no compile error.
  return Object.fromEntries(
    Object.values(ARTICLE_CATEGORIES).map((category) => [
      category,
      allArticles.filter((article) => article.category === category).length,
    ])
  ) as Record<ArticleCategory, number>;
}

/**
 * The ranks with a guide (教本), in ladder order. Read from the English
 * copy: the dictionaries share their key sets, so every language has the
 * same guides, as the app's `GUIDE_RANKS` says too.
 */
export const GUIDE_RANKS: readonly RankSlug[] = ALL_RANK_SLUGS.filter(
  (rank) => getRankGuide(enMessages.guides.pages as Record<string, unknown>, rank) !== null
);

/**
 * The learn contents in `locale`: a section per rank (its guide, then the
 * articles first met there) and the columns, as the app's learn screen
 * lists them (`learnContents` is shared).
 *
 * The articles go in by slug, the order the app's bundled articles have, so
 * the columns of one category stand in the same order on both; this site's
 * own sort (`order`, then date) would put them otherwise.
 */
export async function getLearnContents(locale: Locale): Promise<LearnContents<ArticleMetadata>> {
  const articles = [...(await getAllArticles(locale))].sort((a, b) => a.slug.localeCompare(b.slug));
  return learnContents(GUIDE_RANKS, articles);
}
