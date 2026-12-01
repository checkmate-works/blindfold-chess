import {
  RANK_SLUGS,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";
import { learnTableOfContents } from "@blindfold-chess/features/practice-articles";

import { LEARN_CATEGORIES, type LearnArticle } from "./types";

/** One rank's part of the learn tab: its guide, then its articles. */
export type LearnTocSection = {
  rank: RankSlug;
  /** Whether the rank has a guide (教本), drawn as the section's first row. */
  hasGuide: boolean;
  /** The articles first met at this rank, in the order the rank asks for them. */
  articles: readonly LearnArticle[];
};

export type LearnToc = {
  /** The ranks with anything to read, in ladder order. */
  sections: readonly LearnTocSection[];
  /** The articles no rank asks for, by category, then as given. */
  columns: readonly LearnArticle[];
};

/**
 * The learn tab's table of contents: every article exactly once, under the
 * first rank (in ladder order) whose requirements' practices build on it,
 * and the ones no rank asks for as columns at the end.
 *
 * @description
 * Each article sits in one place so the contents are a partition of the
 * articles: an article listed under two ranks would make it unclear how
 * much is left to read. The split is `learnTableOfContents`'s; this only
 * attaches the app's articles and guides to it.
 *
 * A rank with neither a guide nor an article (today 1dan, as the guides run
 * from mukyu to 1kyu) gets no section: a heading with nothing under it has
 * nothing to press, and a contents entry that leads nowhere is not one. A
 * rank with only its guide (1kyu) keeps its section with the guide's row.
 *
 * The columns keep the old category order of the tab (`LEARN_CATEGORIES`,
 * then the order given), so related columns stay next to each other.
 */
export function learnToc(
  guideRanks: readonly RankSlug[],
  articles: readonly LearnArticle[],
): LearnToc {
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const toc = learnTableOfContents(articles.map((a) => a.slug));
  const lookup = (slugs: readonly string[]) =>
    slugs.flatMap((slug) => {
      const article = bySlug.get(slug);
      return article ? [article] : [];
    });

  const sections = RANK_SLUGS.flatMap((rank): LearnTocSection[] => {
    const hasGuide = guideRanks.includes(rank);
    const rankArticles = lookup(toc.byRank[rank]);
    if (!hasGuide && rankArticles.length === 0) return [];
    return [{ rank, hasGuide, articles: rankArticles }];
  });

  const categoryOrder = (article: LearnArticle) => {
    const index = (LEARN_CATEGORIES as readonly string[]).indexOf(
      article.category,
    );
    return index === -1 ? LEARN_CATEGORIES.length : index;
  };
  // Array#sort is stable, so articles of one category keep the order given.
  const columns = [...lookup(toc.columns)].sort(
    (a, b) => categoryOrder(a) - categoryOrder(b),
  );

  return { sections, columns };
}

/** Neighbouring topics within the same rank (or the columns), in TOC order. */
export function adjacentLearnArticles(toc: LearnToc, slug: string) {
  const group = [
    ...toc.sections.map((section) => section.articles),
    toc.columns,
  ].find((articles) => articles.some((article) => article.slug === slug));
  const index = group?.findIndex((article) => article.slug === slug) ?? -1;
  return {
    previous: index > 0 ? group?.[index - 1] : undefined,
    next: index >= 0 ? group?.[index + 1] : undefined,
  };
}
