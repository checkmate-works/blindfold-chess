/**
 * The learn contents both apps draw: a section per rank (its guide, then
 * the articles first met there), and the columns no rank asks for.
 *
 * @description
 * The split of the articles is {@link learnTableOfContents}'s; this adds
 * what a contents screen needs on top of it, so the web's `/learn` and the
 * app's learn screen list the same entries in the same order:
 *
 * - A rank's section opens with its guide (教本) where it has one, as the
 *   guide is the reading of the rank's learn stage.
 * - A rank with neither a guide nor an article (1dan today, as the guides
 *   run from mukyu to 1kyu) gets no section: a heading with nothing under
 *   it leads nowhere. A rank with only its guide (1kyu) keeps its section.
 * - The columns are ordered by {@link LEARN_CATEGORY_ORDER}, then as given,
 *   so related columns stand next to each other.
 *
 * Generic over the article type, so each app passes its own article records
 * (the app's bundled articles, the web's metadata) and gets them back.
 */
import { RANK_SLUGS, type RankSlug } from "../dojo-ranks/ranks";
import { learnTableOfContents } from "./rank-articles";

/**
 * The order of the article categories where the contents still group by
 * category: the columns. A category not listed sorts after these.
 */
export const LEARN_CATEGORY_ORDER = [
  "moves",
  "coordinates",
  "notation",
  "memory",
  "practice",
] as const;

/** What the contents read of an article. */
export type LearnContentsArticle = {
  readonly slug: string;
  readonly category: string;
};

/** One rank's part of the contents: its guide, then its articles. */
export type LearnContentsSection<A> = {
  readonly rank: RankSlug;
  /** Whether the rank has a guide, drawn as the section's first row. */
  readonly hasGuide: boolean;
  /** The articles first met at this rank, in the order the rank asks for them. */
  readonly articles: readonly A[];
};

export type LearnContents<A> = {
  /** The ranks with anything to read, in ladder order. */
  readonly sections: readonly LearnContentsSection<A>[];
  /** The articles no rank asks for, by category, then as given. */
  readonly columns: readonly A[];
};

/**
 * The learn contents over a platform's guides and articles: every article
 * exactly once, under the first rank (in ladder order) whose requirements'
 * practices build on it, and the rest as columns.
 *
 * @param guideRanks The ranks that have a guide on this platform.
 * @param articles Every article the platform publishes.
 */
export function learnContents<A extends LearnContentsArticle>(
  guideRanks: readonly RankSlug[],
  articles: readonly A[],
): LearnContents<A> {
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const toc = learnTableOfContents(articles.map((a) => a.slug));
  const lookup = (slugs: readonly string[]) =>
    slugs.flatMap((slug) => {
      const article = bySlug.get(slug);
      return article ? [article] : [];
    });

  const sections = RANK_SLUGS.flatMap((rank): LearnContentsSection<A>[] => {
    const hasGuide = guideRanks.includes(rank);
    const rankArticles = lookup(toc.byRank[rank]);
    if (!hasGuide && rankArticles.length === 0) return [];
    return [{ rank, hasGuide, articles: rankArticles }];
  });

  const categoryOrder = (article: A) => {
    const index = (LEARN_CATEGORY_ORDER as readonly string[]).indexOf(
      article.category,
    );
    return index === -1 ? LEARN_CATEGORY_ORDER.length : index;
  };
  // Array#sort is stable, so articles of one category keep the order given.
  const columns = [...lookup(toc.columns)].sort(
    (a, b) => categoryOrder(a) - categoryOrder(b),
  );

  return { sections, columns };
}

/**
 * The articles either side of `slug` in the contents, within its own rank's
 * section (or the columns): the next article of a rank is the next thing
 * that rank asks to read, and the first article of the following rank is
 * not, so the links stop at a section's ends.
 */
export function adjacentLearnArticles<A extends { readonly slug: string }>(
  contents: LearnContents<A>,
  slug: string,
): { previous: A | undefined; next: A | undefined } {
  const group = [
    ...contents.sections.map((section) => section.articles),
    contents.columns,
  ].find((articles) => articles.some((article) => article.slug === slug));
  const index = group?.findIndex((article) => article.slug === slug) ?? -1;
  return {
    previous: index > 0 ? group?.[index - 1] : undefined,
    next: index >= 0 ? group?.[index + 1] : undefined,
  };
}
